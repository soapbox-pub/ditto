import { useContext, useRef, useState, useEffect, useCallback, type ReactNode } from 'react';
import type Hls from 'hls.js';
import { useIntl } from 'react-intl';
import { Play, Pause, Volume1, Volume2, VolumeX, Expand, Shrink } from 'lucide-react';
import { BlurhashPlaceholder } from '@/components/BlurhashPlaceholder';
import { PageUnderlayContext } from '@/contexts/PageUnderlayContext';
import { cn } from '@/lib/utils';
import { isValidBlurhash } from '@/lib/blurhash';
import { useBlossomFallback } from '@/hooks/useBlossomFallback';
import { useDecryptedFile } from '@/hooks/useDecryptedFile';
import { EncryptedFileNotice } from '@/components/EncryptedFileNotice';
import { companionEncryption, type FileEncryption } from '@/lib/encryptedFile';
import { PlayerStartButton } from '@/components/PlayerStartButton';
import { usePlayerControls } from '@/hooks/usePlayerControls';
import { usePlayerStart, type DeferredMedia } from '@/hooks/usePlayerStart';
import { useVideoThumbnail } from '@/hooks/useVideoThumbnail';
import { useAppContext } from '@/hooks/useAppContext';
import { formatTime } from '@/lib/formatTime';
import { BLANK_POSTER } from '@/lib/blankPoster';
import { exitFullscreen, fullscreenElement, requestPlayerFullscreen, videoIsNativeFullscreen } from '@/lib/fullscreen';
import { MediaGate } from '@/components/MediaGate';

interface VideoPlayerProps {
  src: string;
  poster?: string;
  className?: string;
  /** NIP-94 `dim` tag value, e.g. "1280x720". Sets the aspect ratio before metadata loads. */
  dim?: string;
  /** NIP-94 `blurhash` tag value. Shown as a placeholder before the video poster/frame loads. */
  blurhash?: string;
  /** Video title shown in OS media controls. */
  title?: string;
  /** Artist / author name shown in OS media controls. */
  artist?: string;
  /** When true, the video auto-plays muted without requiring a click. */
  autoPlay?: boolean;
  /**
   * Present when `src` (and `poster`) serve ciphertext. The player fetches and
   * decrypts them to object URLs before playback; the poster is decrypted with
   * the same key and nonce, per the NIP-94 encryption extension.
   */
  encryption?: FileEncryption;
  /**
   * CSS length capping the player's height, e.g. "320px". The player still
   * fills its container's width and letterboxes the video inside, so tall
   * vertical videos don't dominate compact surfaces like embeds.
   */
  maxHeight?: string;
}

/** Parses a NIP-94 `dim` string like "1280x720" into `{ width, height }`. */
function parseDim(dim: string | undefined): { width: number; height: number } | undefined {
  if (!dim) return undefined;
  const [w, h] = dim.split('x').map(Number);
  if (!w || !h || isNaN(w) || isNaN(h)) return undefined;
  return { width: w, height: h };
}


/** Attaches hls.js to a video element for HLS streams on non-Safari browsers. */
function useHls(videoRef: React.RefObject<HTMLVideoElement | null>, src: string) {
  const hlsRef = useRef<Hls | null>(null);

  const isHls = /\.m3u8(\?|$)/i.test(src);

  const attach = useCallback(() => {
    const video = videoRef.current;
    if (!video || !isHls) return;

    // Safari supports HLS natively
    if (video.canPlayType('application/vnd.apple.mpegurl')) {
      video.src = src;
      return;
    }

    // Dynamically import hls.js to keep it out of the main bundle
    import('hls.js').then(({ default: HlsLib }) => {
      // Guard against stale closure (component unmounted or src changed)
      if (videoRef.current !== video) return;
      if (!HlsLib.isSupported()) return;

      const hls = new HlsLib({ startLevel: -1, autoStartLoad: true });
      hlsRef.current = hls;
      hls.loadSource(src);
      hls.attachMedia(video);
    });
  }, [videoRef, src, isHls]);

  useEffect(() => {
    attach();
    return () => {
      hlsRef.current?.destroy();
      hlsRef.current = null;
    };
  }, [attach]);

  return { isHls };
}

/**
 * Held behind the surrounding post's {@link MediaGate} ("hide media from
 * people I don't follow"): nothing is fetched until the viewer reveals it.
 */
export function VideoPlayer(props: VideoPlayerProps) {
  return (
    <MediaGate>
      <VideoPlayerInner {...props} />
    </MediaGate>
  );
}

/** Finds out where a video, and its poster, can be played from. */
function VideoPlayerInner({ src: originalSrc, poster: originalPoster, encryption, ...view }: VideoPlayerProps) {
  const fallback = useBlossomFallback(originalSrc);

  // An encrypted source is fetched and decrypted to an object URL, which makes
  // cross-server fallback the decryption hook's job rather than the <video>'s.
  const decrypted = useDecryptedFile(originalSrc, encryption);
  const decryptedPoster = useDecryptedFile(
    originalPoster ?? '',
    originalPoster && encryption ? companionEncryption(encryption) : undefined,
  );
  // Nothing to play yet: still decrypting, or the file can't be decrypted at
  // all. Falling back to `originalSrc` would only feed the player ciphertext.
  const unplayable = decrypted.encrypted && !decrypted.src;

  return (
    <VideoPlayerView
      {...view}
      src={decrypted.encrypted ? (decrypted.src ?? '') : fallback.src}
      poster={originalPoster ? decryptedPoster.src : undefined}
      onError={decrypted.encrypted ? undefined : fallback.onError}
      notice={unplayable && (
        <EncryptedFileNotice
          fill
          // The player's own backdrop is black, so the notice brings its own
          // surface rather than tinting through it at half opacity.
          className="bg-background"
          loading={decrypted.loading}
          unsupported={decrypted.unsupported}
          tooLarge={decrypted.tooLarge}
          byteSize={decrypted.byteSize}
          onDecryptAnyway={decrypted.decryptAnyway}
        />
      )}
    />
  );
}

interface VideoPlayerViewProps extends Omit<VideoPlayerProps, 'encryption'> {
  /** Called when `src` doesn't play. */
  onError?: () => void;
  /** Lies over the player while it has nothing to play, and says why. */
  notice?: ReactNode;
  /** For a video that isn't fetched until someone wants to see it. Until then, `src` is empty. */
  deferred?: DeferredMedia;
  /** What's in the video, if its author said so. */
  alt?: string;
  loop?: boolean;
}

/** The player itself, for a video of either protocol. */
export function VideoPlayerView({ src, poster, className, dim, blurhash, title, artist, autoPlay, maxHeight, onError, notice, deferred, alt, loop }: VideoPlayerViewProps) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const progressRef = useRef<HTMLDivElement>(null);
  const containerRef = useRef<HTMLDivElement>(null);
  const intl = useIntl();

  const { isHls } = useHls(videoRef, src);
  const { config } = useAppContext();
  // Never in the hidden copy of the previous page (see BackSwipe).
  const inUnderlay = useContext(PageUnderlayContext);
  const shouldAutoPlay = !inUnderlay && (autoPlay ?? config.autoplayVideos);

  // Generating a poster means decoding frames — pointless against ciphertext,
  // so wait for the decrypted source.
  const generatedPoster = useVideoThumbnail(src, poster);

  const [isPlaying, setIsPlaying] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [hasStarted, setHasStarted] = useState(false);
  // True once the video element has decoded its first frame.
  const [videoReady, setVideoReady] = useState(false);
  // True once the poster <img> overlay has actually finished loading. We render
  // the poster as a separate image (not the native `poster` attribute) because
  // Android WebView paints a big stretched gray play-circle placeholder while a
  // poster-bearing <video> loads, and that shows through behind our controls.
  const [posterLoaded, setPosterLoaded] = useState(false);
  // Aspect ratio discovered at runtime when the note has no NIP-94 `dim` tag —
  // from the thumbnail image's natural size, or failing that the video's own
  // metadata once it loads. Until something real is known we default to 16:9
  // (most videos are landscape) so the player never renders as a square.
  const [discoveredAspect, setDiscoveredAspect] = useState<string | undefined>(undefined);

  const dimensions = parseDim(dim);
  const aspectRatio = dimensions
    ? `${dimensions.width} / ${dimensions.height}`
    : (discoveredAspect ?? '16 / 9');

  const progress = duration > 0 ? (currentTime / duration) * 100 : 0;

  const { showControls, revealControls, scheduleHide, isMuted, volume, toggleMute, handleVolumeChange } = usePlayerControls({
    mediaRef: videoRef,
    containerRef,
    isPlaying,
  });
  const start = usePlayerStart({ mediaRef: videoRef, containerRef, src, deferred });

  // Document listeners attach only from this player's own button press until it
  // exits, rather than two per mounted player.
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [watchingFullscreen, setWatchingFullscreen] = useState(false);
  useEffect(() => {
    if (!watchingFullscreen) return;
    const update = () => {
      const inside = !!containerRef.current && fullscreenElement() === containerRef.current;
      setIsFullscreen(inside);
      if (!inside) setWatchingFullscreen(false);
    };
    document.addEventListener('fullscreenchange', update);
    document.addEventListener('webkitfullscreenchange', update);
    return () => {
      document.removeEventListener('fullscreenchange', update);
      document.removeEventListener('webkitfullscreenchange', update);
    };
  }, [watchingFullscreen]);

  // Autoplay: start muted when enabled via prop or global setting.
  // Uses onLoadedData to ensure the element is ready before calling play().
  const autoplayAttempted = useRef(false);
  useEffect(() => {
    if (!shouldAutoPlay) return;
    autoplayAttempted.current = false;

    const video = videoRef.current;
    if (!video) return;

    const attemptPlay = () => {
      if (autoplayAttempted.current) return;
      autoplayAttempted.current = true;
      video.muted = true;
      video.play().catch(() => {
        // Autoplay blocked by browser — leave paused, user can click to play
      });
    };

    // If the element already has data, play immediately; otherwise wait.
    if (video.readyState >= HTMLMediaElement.HAVE_CURRENT_DATA) {
      attemptPlay();
    } else {
      video.addEventListener('loadeddata', attemptPlay, { once: true });
      return () => video.removeEventListener('loadeddata', attemptPlay);
    }
  }, [shouldAutoPlay]);

  // Media Session API — registers OS lock-screen / notification controls
  useEffect(() => {
    if (!('mediaSession' in navigator)) return;
    if (!hasStarted) return;
    const video = videoRef.current;
    if (!video) return;

    const artwork: MediaImage[] = (generatedPoster || poster)
      ? [{ src: (generatedPoster || poster)!, sizes: '512x512', type: 'image/jpeg' }]
      : [];
    navigator.mediaSession.metadata = new MediaMetadata({
      title: title || intl.formatMessage({ id: 'video.fallbackTitle', defaultMessage: 'Video' }),
      artist: artist || '',
      artwork,
    });

    navigator.mediaSession.setActionHandler('play', () => video.play().catch(() => {}));
    navigator.mediaSession.setActionHandler('pause', () => video.pause());
    navigator.mediaSession.setActionHandler('seekto', (details) => {
      if (details.seekTime != null) video.currentTime = details.seekTime;
    });
    navigator.mediaSession.setActionHandler('previoustrack', null);
    navigator.mediaSession.setActionHandler('nexttrack', null);

    return () => {
      if (!('mediaSession' in navigator)) return;
      navigator.mediaSession.metadata = null;
      navigator.mediaSession.setActionHandler('play', null);
      navigator.mediaSession.setActionHandler('pause', null);
      navigator.mediaSession.setActionHandler('seekto', null);
    };
  }, [hasStarted, title, artist, poster, generatedPoster, intl]);

  // Keep OS playback state in sync
  useEffect(() => {
    if (!('mediaSession' in navigator) || !hasStarted) return;
    navigator.mediaSession.playbackState = isPlaying ? 'playing' : 'paused';
  }, [isPlaying, hasStarted]);

  // Keep OS position/scrubber in sync
  useEffect(() => {
    if (!('mediaSession' in navigator) || !hasStarted || duration <= 0) return;
    try {
      navigator.mediaSession.setPositionState({
        duration,
        playbackRate: videoRef.current?.playbackRate ?? 1,
        position: Math.min(currentTime, duration),
      });
    } catch { /* setPositionState may throw on some browsers */ }
  }, [currentTime, duration, hasStarted]);

  const togglePlay = (e: React.MouseEvent) => {
    e.stopPropagation();
    const video = videoRef.current;
    if (!video) return;
    if (video.paused) {
      video.play();
    } else {
      video.pause();
    }
  };

  // Fullscreen the whole player so our controls come along — the bare <video>
  // would go fullscreen with its native controls hidden (see index.css) and
  // nothing to leave by. iPhone, which can only fullscreen a video, falls back
  // to the native player and its Done button.
  const handleFullscreen = (e: React.MouseEvent) => {
    e.stopPropagation();
    const container = containerRef.current;
    if (!container) return;
    if (fullscreenElement() === container) {
      exitFullscreen();
      return;
    }
    setWatchingFullscreen(true);
    requestPlayerFullscreen(container, videoRef.current, () => setWatchingFullscreen(false));
  };

  const handleSeek = (e: React.MouseEvent) => {
    e.stopPropagation();
    const video = videoRef.current;
    const bar = progressRef.current;
    if (!video || !bar || !duration) return;
    const rect = bar.getBoundingClientRect();
    const ratio = Math.max(0, Math.min(1, (e.clientX - rect.left) / rect.width));
    video.currentTime = ratio * duration;
  };

  const handleVideoClick = (e: React.MouseEvent) => {
    e.stopPropagation();
    // Native fullscreen controls act on the element themselves; don't double-toggle.
    if (videoRef.current && videoIsNativeFullscreen(videoRef.current)) return;
    if (!hasStarted) {
      start();
      return;
    }
    togglePlay(e);
    revealControls();
  };

  // The notice renders as an overlay rather than in place of the player: the
  // <video> and its container have to stay mounted, because usePlayerControls
  // binds its scroll-pause observer and volume sync to them once, on mount.
  return (
    <div
      ref={containerRef}
      className={cn(
        'relative mt-3 rounded-2xl overflow-hidden border border-border-subtle bg-black group',
        // An explicit width keeps max-height from transferring through the
        // aspect ratio into a narrower box.
        maxHeight && 'w-full',
        className,
        isFullscreen && 'm-0 w-full h-full max-w-none max-h-none rounded-none border-0',
      )}
      // The width stays full; max-height clamps the ratio-derived height, and
      // the video letterboxes inside (see object-contain below).
      style={isFullscreen ? undefined : { aspectRatio, maxHeight }}
      onMouseMove={revealControls}
      onMouseLeave={() => { if (isPlaying) scheduleHide(); }}
      onClick={(e) => e.stopPropagation()}
      // Keep swipes on a fullscreen player from reaching a lightbox underneath,
      // which would page or dismiss it out from under the video.
      onTouchStart={isFullscreen ? (e) => e.stopPropagation() : undefined}
      onTouchEnd={isFullscreen ? (e) => e.stopPropagation() : undefined}
    >
      {/* Blurhash placeholder — shown until a thumbnail or playback frame appears */}
      {isValidBlurhash(blurhash) && !hasStarted && !(generatedPoster && posterLoaded) && (
        <BlurhashPlaceholder hash={blurhash} className="absolute inset-0" />
      )}

      <video
        ref={videoRef}
        // An empty string would resolve against the document URL and make the
        // element try to load the page itself.
        src={isHls || !src ? undefined : src}
        aria-label={alt}
        loop={loop}
        data-no-native-poster=""
        poster={BLANK_POSTER}
        className={cn(
          'w-full cursor-pointer',
          // The container always carries an aspect ratio now (real dim, the
          // thumbnail's natural size, or a 16:9 default), so the video just
          // fills it.
          'absolute inset-0 h-full',
          // A fullscreen player has the screen's aspect ratio, not the video's,
          // so cover would crop it. A height-capped player isn't the video's
          // ratio either once the cap applies.
          isFullscreen || maxHeight ? 'object-contain' : 'object-cover',
          // Likewise when the bare video is fullscreen (the native fallback):
          // contain it, and reset the positioning/size constraints from normal
          // layout so the frame centers within the viewport.
          'fullscreen:object-contain fullscreen:static fullscreen:max-h-none fullscreen:h-full fullscreen:w-full',
          // The element shows a transparent poster until playback, so keep it
          // hidden while the thumbnail <img> overlay is covering it. Reveal it
          // once playback starts, or — when there's no thumbnail — as soon as it
          // has decoded a frame so the user sees something before pressing play.
          'transition-opacity duration-150',
          (hasStarted || (videoReady && !generatedPoster)) ? 'opacity-100' : 'opacity-0',
        )}
        playsInline
        preload="metadata"
        {...({ 'webkit-playsinline': 'true' } as React.HTMLAttributes<HTMLVideoElement>)}
        {...({ 'x-webkit-airplay': 'allow' } as React.HTMLAttributes<HTMLVideoElement>)}
        onClick={handleVideoClick}
        onPlay={() => { setIsPlaying(true); setHasStarted(true); }}
        onPause={() => setIsPlaying(false)}
        onTimeUpdate={() => setCurrentTime(videoRef.current?.currentTime ?? 0)}
        onLoadedMetadata={() => {
          const video = videoRef.current;
          if (!video) return;
          setDuration(video.duration ?? 0);
          // Use the video's real dimensions when the note carried no dim tag and
          // no thumbnail told us the aspect first.
          if (!dimensions && video.videoWidth > 0 && video.videoHeight > 0) {
            setDiscoveredAspect((prev) => prev ?? `${video.videoWidth} / ${video.videoHeight}`);
          }
        }}
        onDurationChange={() => setDuration(videoRef.current?.duration ?? 0)}
        onLoadedData={() => setVideoReady(true)}
        onError={onError}
      />

      {/* Poster/thumbnail overlay — rendered as a plain <img> so it never
          triggers WebView's native video placeholder. Stays visible until the
          user actually starts playback (the <video> shows a transparent poster
          until then, so we can't rely on it painting a frame on its own). */}
      {generatedPoster && !hasStarted && (
        <img
          src={generatedPoster}
          alt=""
          aria-hidden
          className={cn(
            'absolute inset-0 w-full h-full pointer-events-none transition-opacity duration-150',
            maxHeight ? 'object-contain' : 'object-cover',
            posterLoaded ? 'opacity-100' : 'opacity-0',
          )}
          onLoad={(e) => {
            setPosterLoaded(true);
            const img = e.currentTarget;
            if (!dimensions && img.naturalWidth > 0 && img.naturalHeight > 0) {
              setDiscoveredAspect((prev) => prev ?? `${img.naturalWidth} / ${img.naturalHeight}`);
            }
          }}
          decoding="async"
        />
      )}

      {/* Big centered play button before first play. Held back until there is
          something real to sit on top of (a loaded poster or a decoded video
          frame) so we never flash the button over WebView's gray placeholder. */}
      {!hasStarted && (videoReady || posterLoaded || deferred) && <PlayerStartButton onClick={handleVideoClick} deferred={deferred} />}

      {notice}

      {/* Bottom control bar */}
      {hasStarted && (
        <div
          className={cn(
            'absolute bottom-0 left-0 right-0 transition-opacity duration-200',
            'bg-gradient-to-t from-black/80 via-black/40 to-transparent pt-8',
            isFullscreen ? 'safe-area-player-controls' : 'pb-2 px-3',
            showControls ? 'opacity-100' : 'opacity-0 pointer-events-none',
          )}
        >
          {/* Progress bar */}
          <div
            ref={progressRef}
            className="w-full h-1 bg-white/30 rounded-full cursor-pointer mb-2 group/progress"
            onClick={handleSeek}
          >
            <div
              className="h-full bg-primary rounded-full relative"
              style={{ width: `${progress}%` }}
            >
              <div className="absolute right-0 top-1/2 -translate-y-1/2 size-3 bg-primary rounded-full opacity-0 group-hover/progress:opacity-100 transition-opacity" />
            </div>
          </div>

          {/* Controls row */}
          <div className="flex items-center gap-3">
            {/* Play/Pause */}
            <button
              onClick={togglePlay}
              className="text-white hover:text-white/80 transition-colors"
              aria-label={isPlaying
                ? intl.formatMessage({ id: 'video.pause', defaultMessage: 'Pause' })
                : intl.formatMessage({ id: 'video.play', defaultMessage: 'Play' })}
            >
              {isPlaying ? <Pause className="size-5" fill="white" /> : <Play className="size-5 ml-0.5" fill="white" />}
            </button>

            {/* Volume: icon toggles mute, slider sets level */}
            <div className="flex items-center gap-1.5 group/vol">
              <button
                onClick={toggleMute}
                className="text-white hover:text-white/80 transition-colors shrink-0"
                aria-label={isMuted
                  ? intl.formatMessage({ id: 'video.unmute', defaultMessage: 'Unmute' })
                  : intl.formatMessage({ id: 'video.mute', defaultMessage: 'Mute' })}
              >
                {isMuted || volume === 0
                  ? <VolumeX className="size-5" />
                  : volume < 0.5
                    ? <Volume1 className="size-5" />
                    : <Volume2 className="size-5" />}
              </button>
              <input
                type="range"
                min={0}
                max={1}
                step={0.02}
                value={isMuted ? 0 : volume}
                onChange={handleVolumeChange}
                onClick={(e) => e.stopPropagation()}
                aria-label={intl.formatMessage({ id: 'video.volume', defaultMessage: 'Volume' })}
                className={cn(
                  'w-0 opacity-0 group-hover/vol:w-16 group-hover/vol:opacity-100 group-focus-within/vol:w-16 group-focus-within/vol:opacity-100',
                  'transition-all duration-200 cursor-pointer accent-white h-1',
                )}
              />
            </div>

            {/* Time */}
            <span className="text-white text-xs tabular-nums min-w-0">
              {formatTime(currentTime)} / {formatTime(duration)}
            </span>

            <div className="flex-1" />

            {/* Fullscreen */}
            <button
              onClick={handleFullscreen}
              className="text-white hover:text-white/80 transition-colors"
              aria-label={isFullscreen
                ? intl.formatMessage({ id: 'video.exitFullscreen', defaultMessage: 'Exit fullscreen' })
                : intl.formatMessage({ id: 'video.fullscreen', defaultMessage: 'Fullscreen' })}
            >
              {isFullscreen ? <Shrink className="size-[18px]" /> : <Expand className="size-[18px]" />}
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
