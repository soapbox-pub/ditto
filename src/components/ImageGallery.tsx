import { memo, useState, useCallback, useEffect, useLayoutEffect, useMemo, useRef } from 'react';
import { createPortal } from 'react-dom';
import { ChevronLeft, ChevronRight, X, Download, Loader2, Share2 } from 'lucide-react';
import { AvatarInitial } from '@/components/AvatarInitial';
import { profileName } from '@/lib/getDisplayName';
import { BlurhashPlaceholder } from '@/components/BlurhashPlaceholder';
import { useIntl } from 'react-intl';
import { Capacitor } from '@capacitor/core';
import { cn } from '@/lib/utils';
import { isValidBlurhash } from '@/lib/blurhash';
import { downloadUrl } from '@/lib/downloadFile';
import { canShare, shareImage } from '@/lib/share';
import { useToast } from '@/hooks/useToast';
import { Skeleton } from '@/components/ui/skeleton';
import { useBlossomFallback } from '@/hooks/useBlossomFallback';
import { useDecryptedFile } from '@/hooks/useDecryptedFile';
import { type FileEncryption } from '@/lib/encryptedFile';
import { downloadDecryptedUrl } from '@/lib/downloadFile';
import { EncryptedFileNotice } from '@/components/EncryptedFileNotice';
import { VideoPlayer } from '@/components/VideoPlayer';
import { FileAttachmentCard } from '@/components/FileAttachmentCard';
import type { ImetaEntry } from '@/lib/imeta';
import type { MediaType } from '@/lib/mediaUtils';
import { AudioVisualizer } from '@/components/AudioVisualizer';
import { useAuthor } from '@/hooks/useAuthor';
import { getAvatarShape } from '@/lib/avatarShape';
import { useBackDismiss } from '@/hooks/useBackDismiss';
import { useInView } from '@/hooks/useInView';
import { growFromOrigin, takeLightboxOrigin } from '@/lib/lightboxOrigin';
import { MediaGate } from '@/components/MediaGate';
import { prefersReducedMotion } from '@/lib/motion';

/** Minimal imeta fields needed for pre-load sizing and decryption. */
interface ImetaDimensions {
  mime?: string;
  dim?: string;
  blurhash?: string;
  /** Present when the URL serves ciphertext that must be decrypted to render. */
  encryption?: FileEncryption;
}

interface ImageGalleryProps {
  images: string[];
  className?: string;
  /** Max images to show in the grid (default 4). */
  maxVisible?: number;
  /** Max height for images in the grid. */
  maxGridHeight?: string;
  /** Max height for a lone image (default 85dvh). Taller images are cropped to fit. */
  maxSingleHeight?: string;
  /**
   * Optional map from image URL to imeta metadata (dim, blurhash).
   * Used to size skeleton placeholders correctly before the image loads.
   */
  imetaMap?: Map<string, ImetaDimensions>;
  /** Forwarded to Lightbox — custom content pinned to the bottom of the overlay. */
  lightboxBottomBar?: React.ReactNode;
  /** Forwarded to Lightbox — custom left top-bar content. */
  lightboxTopBarLeft?: React.ReactNode;
  /** Controlled lightbox index (optional). When provided the component is semi-controlled. */
  lightboxIndex?: number | null;
  /** Called when the lightbox wants to open at an index. */
  onLightboxOpen?: (index: number) => void;
  /** Called when the lightbox wants to close. */
  onLightboxClose?: () => void;
}

/**
 * Image grid + full-screen lightbox gallery.
 * Clicking an image opens a cinematic overlay with prev/next navigation,
 * keyboard support (arrow keys, Escape), and swipe gestures.
 *
 * Held behind the surrounding post's {@link MediaGate} ("hide media from
 * people I don't follow"): nothing is fetched until the viewer reveals it.
 */
export function ImageGallery(props: ImageGalleryProps) {
  return (
    <MediaGate>
      <ImageGalleryInner {...props} />
    </MediaGate>
  );
}

function ImageGalleryInner({
  images,
  className,
  maxVisible = 4,
  maxGridHeight = '400px',
  maxSingleHeight = '85dvh',
  imetaMap,
  lightboxBottomBar,
  lightboxTopBarLeft,
  lightboxIndex: controlledIndex,
  onLightboxOpen,
  onLightboxClose,
}: ImageGalleryProps) {
  const [internalIndex, setInternalIndex] = useState<number | null>(null);

  // Support both controlled and uncontrolled lightbox index
  const lightboxIndex = controlledIndex !== undefined ? controlledIndex : internalIndex;

  const visibleImages = images.slice(0, maxVisible);
  const overflow = images.length - maxVisible;

  // The lightbox shows every image, not just the visible tiles, so it needs the
  // per-slot metadata (chiefly the decryption key) in the same order.
  const lightboxMeta = useMemo(
    () => (imetaMap ? images.map((url) => imetaMap.get(url) ?? {}) : undefined),
    [images, imetaMap],
  );

  const openLightbox = useCallback((index: number, e: React.MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();
    if (onLightboxOpen) onLightboxOpen(index);
    else setInternalIndex(index);
  }, [onLightboxOpen]);

  const closeLightbox = useCallback((e?: React.MouseEvent) => {
    if (e) {
      e.stopPropagation();
      e.preventDefault();
    }
    if (onLightboxClose) onLightboxClose();
    else setInternalIndex(null);
  }, [onLightboxClose]);

  const goNext = useCallback(() => {
    if (onLightboxOpen && lightboxIndex !== null && lightboxIndex !== undefined) {
      onLightboxOpen(lightboxIndex + 1 < images.length ? lightboxIndex + 1 : lightboxIndex);
    } else {
      setInternalIndex((prev) => (prev !== null ? Math.min(prev + 1, images.length - 1) : null));
    }
  }, [images.length, lightboxIndex, onLightboxOpen]);

  const goPrev = useCallback(() => {
    if (onLightboxOpen && lightboxIndex !== null && lightboxIndex !== undefined) {
      onLightboxOpen(lightboxIndex - 1 >= 0 ? lightboxIndex - 1 : lightboxIndex);
    } else {
      setInternalIndex((prev) => (prev !== null ? Math.max(prev - 1, 0) : null));
    }
  }, [lightboxIndex, onLightboxOpen]);

  if (images.length === 0) return null;

  return (
    <>
      <GalleryGrid count={visibleImages.length} className={className}>
        {visibleImages.map((url, i) => (
          <GridImage
            key={i}
            url={url}
            index={i}
            visibleCount={visibleImages.length}
            maxGridHeight={maxGridHeight}
            maxSingleHeight={maxSingleHeight}
            overflow={i === visibleImages.length - 1 ? overflow : 0}
            onOpen={openLightbox}
            dim={imetaMap?.get(url)?.dim}
            blurhash={imetaMap?.get(url)?.blurhash}
            encryption={imetaMap?.get(url)?.encryption}
          />
        ))}
      </GalleryGrid>

      {/* Lightbox (portals to document.body internally to escape stacking contexts) */}
      {lightboxIndex !== null && lightboxIndex !== undefined && (
        <Lightbox
          images={images}
          currentIndex={lightboxIndex}
          onClose={closeLightbox}
          onNext={goNext}
          onPrev={goPrev}
          mediaMeta={lightboxMeta}
          topBarLeft={lightboxTopBarLeft}
          bottomBar={lightboxBottomBar}
        />
      )}
    </>
  );
}

/**
 * Parses a NIP-94 `dim` string like "1280x720" into `{ width, height }`.
 * Returns undefined if the string is missing or malformed.
 */
function parseDim(dim: string | undefined): { width: number; height: number } | undefined {
  if (!dim) return undefined;
  const [w, h] = dim.split('x').map(Number);
  if (!w || !h || isNaN(w) || isNaN(h)) return undefined;
  return { width: w, height: h };
}

/** The frame around a post's pictures, of either protocol: one by itself, or up to four as tiles. */
export function GalleryGrid({ count, className, children }: { count: number; className?: string; children: React.ReactNode }) {
  return (
    <div className={cn('mt-3 rounded-2xl overflow-hidden', count > 1 && 'grid grid-cols-2 gap-0.5', className)}>
      {children}
    </div>
  );
}

/** The frame around a picture by itself in the text of a post, of either protocol, as a button that opens it. It's as tall as the picture is. */
export function InlinePicture({ index = 0, alt, onClick, children }: {
  /** Which of the post's pictures it is. */
  index?: number;
  /** What's in the picture, if its author said so. */
  alt?: string;
  onClick: (e: React.MouseEvent) => void;
  children: React.ReactNode;
}) {
  const intl = useIntl();
  return (
    <button
      type="button"
      aria-label={alt || intl.formatMessage({ id: 'gallery.open', defaultMessage: 'Open picture {number}' }, { number: index + 1 })}
      className="block my-2 rounded-lg overflow-hidden w-full cursor-pointer hover:opacity-90 transition-opacity focus:outline-none focus-visible:ring-2 focus-visible:ring-primary"
      onClick={onClick}
    >
      {children}
    </button>
  );
}

interface GalleryTileProps {
  index: number;
  visibleCount: number;
  /** How many pictures there are beyond the tiles, which the last one says. */
  overflow: number;
  /** The picture's proportions as CSS has them, once they're known. Only one by itself keeps them. */
  aspectRatio?: string;
  maxGridHeight?: string;
  maxSingleHeight?: string;
  /** What's in the picture, if its author said so. */
  alt?: string;
  onOpen: (index: number, e: React.MouseEvent) => void;
  buttonRef?: React.Ref<HTMLButtonElement>;
  /** The picture, positioned to fill the tile. */
  children: React.ReactNode;
}

/** One of a {@link GalleryGrid}'s pictures, as a button that opens it. */
export function GalleryTile({
  index,
  visibleCount,
  overflow,
  aspectRatio,
  maxGridHeight = '400px',
  maxSingleHeight = '85dvh',
  alt,
  onOpen,
  buttonRef,
  children,
}: GalleryTileProps) {
  const intl = useIntl();

  // The button owns all sizing so that both the placeholder and the picture
  // can be absolutely positioned to fill it cleanly.
  //
  // - Single image with a known ratio    → aspect-ratio drives the height naturally, capped at maxSingleHeight
  // - Single image without one (loading) → fallback min-height of 200px until it's known
  // - Grid tile                          → fixed height derived from maxGridHeight
  const style: React.CSSProperties = visibleCount === 1
    ? {
        aspectRatio,
        maxHeight: maxSingleHeight,
        minHeight: aspectRatio ? undefined : '200px',
      }
    : {
        height:
          visibleCount === 3 && index === 0
            ? maxGridHeight
            : `calc(${maxGridHeight} / 2)`,
      };

  return (
    <button
      ref={buttonRef}
      type="button"
      aria-label={alt || intl.formatMessage({ id: 'gallery.open', defaultMessage: 'Open picture {number}' }, { number: index + 1 })}
      className={cn(
        'relative block w-full overflow-hidden focus:outline-none focus-visible:ring-2 focus-visible:ring-primary',
        visibleCount === 3 && index === 0 && 'row-span-2',
      )}
      style={style}
      onClick={(e) => onOpen(index, e)}
    >
      {children}
      {/* "+N" overlay on last visible image */}
      {overflow > 0 && (
        <div className="absolute inset-0 bg-black/50 flex items-center justify-center backdrop-blur-[2px]">
          <span className="text-white text-2xl font-bold">+{overflow}</span>
        </div>
      )}
    </button>
  );
}

/** Single image tile with a blurhash/skeleton shown until the image loads. */
const GridImage = memo(function GridImage({
  url,
  index,
  visibleCount,
  maxGridHeight,
  maxSingleHeight,
  overflow,
  onOpen,
  dim,
  blurhash,
  encryption,
}: {
  url: string;
  index: number;
  visibleCount: number;
  maxGridHeight: string;
  maxSingleHeight: string;
  overflow: number;
  /** Called with this tile's `index`; stable across renders so the tile can memoize. */
  onOpen: (index: number, e: React.MouseEvent) => void;
  /** NIP-94 `dim` tag value, e.g. "1280x720". Used to size the placeholder before load. */
  dim?: string;
  /** NIP-94 `blurhash` tag value. Rendered as a canvas placeholder before the image loads. */
  blurhash?: string;
  /** Present when `url` serves ciphertext that must be decrypted before display. */
  encryption?: FileEncryption;
}) {
  const [loaded, setLoaded] = useState(false);
  const [probedAspectRatio, setProbedAspectRatio] = useState<string | undefined>(undefined);
  const imgRef = useRef<HTMLImageElement>(null);
  const fallback = useBlossomFallback(url);
  // Only decrypt tiles the user can actually see — scrolling a media feed would
  // otherwise pull every attachment into memory at once.
  const { ref: inViewRef, inView } = useInView({ rootMargin: '400px', skip: !encryption });
  const decrypted = useDecryptedFile(url, encryption, { enabled: inView });

  // Encrypted blobs are fetched and decrypted by `useDecryptedFile`, which does
  // its own cross-server fallback; the <img> only ever sees the object URL.
  const src = decrypted.encrypted ? decrypted.src : fallback.src;
  const onError = decrypted.encrypted ? undefined : fallback.onError;

  // If the image is already cached by the browser, onLoad may have
  // fired before the ref was attached. Check on mount.
  useEffect(() => {
    if (imgRef.current?.complete && imgRef.current.naturalWidth > 0) {
      setLoaded(true);
      if (!dim) {
        const { naturalWidth: w, naturalHeight: h } = imgRef.current;
        if (w && h) setProbedAspectRatio(`${w} / ${h}`);
      }
    }
  }, [dim]);

  // Derive intrinsic aspect ratio from the imeta `dim` tag, or from probed
  // naturalWidth/naturalHeight after the image loads (for images with no dim).
  const dimensions = parseDim(dim);
  const aspectRatio = dimensions ? `${dimensions.width} / ${dimensions.height}` : probedAspectRatio;

  return (
    <GalleryTile
      buttonRef={inViewRef}
      index={index}
      visibleCount={visibleCount}
      overflow={overflow}
      aspectRatio={aspectRatio}
      maxGridHeight={maxGridHeight}
      maxSingleHeight={maxSingleHeight}
      onOpen={onOpen}
    >
      {/* Placeholder shown while the image is loading */}
      {!loaded && !decrypted.error && !decrypted.tooLarge && (
        isValidBlurhash(blurhash) ? (
          <BlurhashPlaceholder hash={blurhash} className="absolute inset-0" />
        ) : (
          <Skeleton className="absolute inset-0 w-full h-full rounded-none" />
        )
      )}
      {decrypted.error || decrypted.tooLarge ? (
        <EncryptedFileNotice
          fill
          unsupported={decrypted.unsupported}
          tooLarge={decrypted.tooLarge}
          byteSize={decrypted.byteSize}
          onDecryptAnyway={decrypted.decryptAnyway}
        />
      ) : (
        <img
          ref={imgRef}
          src={src}
          alt=""
          width={dimensions?.width}
          height={dimensions?.height}
          className={cn(
            'absolute inset-0 w-full h-full object-cover transition-all duration-300 motion-safe:hover:scale-[1.02]',
            loaded ? 'opacity-100' : 'opacity-0',
          )}
          loading="lazy"
          onLoad={(e) => {
            setLoaded(true);
            if (!dim) {
              const img = e.currentTarget;
              if (img.naturalWidth && img.naturalHeight) {
                setProbedAspectRatio(`${img.naturalWidth} / ${img.naturalHeight}`);
              }
            }
          }}
          onError={onError}
          decoding="async"
        />
      )}
    </GalleryTile>
  );
});

/**
 * How long (ms) after opening the lightbox's image may finish loading and
 * still grow out of the tapped thumbnail. Usually it's already cached from
 * the thumbnail itself.
 */
const HERO_LOAD_WINDOW_MS = 400;

/** Sentinel URL — pass as an image entry to render a loading spinner slot in the lightbox. */
export const LOADING_SENTINEL = '__lightbox_loading__';

export interface LightboxMediaMeta {
  mime?: string;
  dim?: string;
  blurhash?: string;
  avatarUrl?: string;
  avatarFallback?: string;
  /** Nostr pubkey — used by audio slot to resolve author avatar via useAuthor. */
  pubkey?: string;
  /** Present when the slot URL serves ciphertext that must be decrypted. */
  encryption?: FileEncryption;
  /** A video's poster frame (imeta `image`/`thumb`). */
  thumbnail?: string;
  /** The slot's full imeta, for file slots: name, size, preview. */
  imeta?: ImetaEntry;
}

/** Pictures that aren't at URLs for a browser to load, as Ankh's are checked first: how to draw, save and share each. */
export interface LightboxSource {
  render: (index: number, view: LightboxPictureProps) => React.ReactNode;
  download: (index: number) => Promise<'downloaded' | 'opened'>;
  share: (index: number) => Promise<'shared' | 'copied' | 'cancelled'>;
}

export interface LightboxProps {
  /** The pictures' URLs or, when they come from a `source`, a name for each. */
  images: string[];
  currentIndex: number;
  onClose: () => void;
  onNext: () => void;
  onPrev: () => void;
  /** Per-slot media types. Defaults to all 'image'. */
  mediaTypes?: MediaType[];
  /** Per-slot NIP-94 metadata (mime, dim, blurhash). */
  mediaMeta?: LightboxMediaMeta[];
  /** Where the pictures come from, if not from their URLs. */
  source?: LightboxSource;
  /** Custom content rendered on the left side of the top bar (replaces default counter). */
  topBarLeft?: React.ReactNode;
  /** Whether to show the download and share buttons (default true). */
  showDownload?: boolean;
  /** Max number of images before dot indicators are hidden on mobile (default 10). */
  maxDotIndicators?: number;
  /**
   * Custom content rendered in a bar pinned to the bottom of the lightbox.
   * Use this to add author info, reactions, captions, etc.
   */
  bottomBar?: React.ReactNode;
}

export function Lightbox({ images, currentIndex, onClose, onNext, onPrev, mediaTypes, mediaMeta, source, topBarLeft, showDownload = true, maxDotIndicators = 10, bottomBar }: LightboxProps) {
  // Track loaded state per URL so navigating to an already-loaded neighbour
  // doesn't show the spinner again.
  const [loadedUrls, setLoadedUrls] = useState<Set<string>>(new Set());
  const markLoaded = useCallback((url: string) => {
    setLoadedUrls((prev) => { const next = new Set(prev); next.add(url); return next; });
  }, []);

  const { toast } = useToast();
  const intl = useIntl();
  const [downloading, setDownloading] = useState(false);
  const [sharing, setSharing] = useState(false);

  const currentUrl = images[currentIndex];
  const isLoaded = loadedUrls.has(currentUrl);
  const canShareCurrent = showDownload
    && (mediaTypes?.[currentIndex] ?? 'image') === 'image'
    && currentUrl !== LOADING_SENTINEL
    && canShare();
  const hasMultiple = images.length > 1;
  const canGoNext = currentIndex < images.length - 1;
  const canGoPrev = currentIndex > 0;

  // Lock body scroll
  useEffect(() => {
    const original = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => { document.body.style.overflow = original; };
  }, []);

  // Back gesture (iOS edge-swipe / Android) closes the lightbox instead of
  // navigating the page away.
  useBackDismiss(onClose);

  // Keyboard navigation
  useEffect(() => {
    const handler = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
      if (e.key === 'ArrowRight' && canGoNext) onNext();
      if (e.key === 'ArrowLeft' && canGoPrev) onPrev();
    };
    document.addEventListener('keydown', handler);
    return () => document.removeEventListener('keydown', handler);
  }, [onClose, onNext, onPrev, canGoNext, canGoPrev]);

  // ── Per-image absolute positioning ────────────────────────────────────────────
  // Each image is rendered at a stable key (its URL) and positioned absolutely
  // at translateX((index - currentIndex) * 100vw + dragOffsetPx).
  // Because each slot keeps its key across navigation, the <img> element is
  // never destroyed — the browser's decoded image stays in memory, eliminating
  // the reload-on-swipe problem.
  //
  // Only images within 1 step of currentIndex are rendered to cap DOM size.

  const containerRef = useRef<HTMLDivElement>(null);
  // dragOffsetPx is mutated directly on the DOM (no React state) for 60fps feel
  const dragOffsetRef = useRef(0);

  const dragX = useRef<number | null>(null);
  const dragY = useRef<number | null>(null);
  const axis = useRef<'h' | 'v' | null>(null);
  const animating = useRef(false);
  const EASING = 'cubic-bezier(0.25, 0.46, 0.45, 0.94)';
  const DURATION = 280;

  // ── Vertical swipe-to-dismiss state ───────────────────────────────────────
  const verticalOffsetRef = useRef(0);
  /** Whether a child LightboxImage is currently zoomed (scale > 1). */
  const childZoomedRef = useRef(false);

  // Refs to each rendered slot keyed by image index
  const slotRefs = useRef<Map<number, HTMLDivElement>>(new Map());

  // Grow the picture out of the thumbnail that was tapped (see lightboxOrigin),
  // as long as it loads quickly enough that the grow still answers the tap.
  // Otherwise the lightbox fades in as usual.
  const [heroOrigin] = useState(() =>
    prefersReducedMotion() ? undefined : takeLightboxOrigin(),
  );
  const heroPendingRef = useRef(!!heroOrigin);
  const openedAtRef = useRef(performance.now());
  useLayoutEffect(() => {
    if (!heroPendingRef.current || !heroOrigin) return;
    if (performance.now() - openedAtRef.current > HERO_LOAD_WINDOW_MS) {
      heroPendingRef.current = false;
      return;
    }
    if (!isLoaded) return;
    heroPendingRef.current = false;
    const img = slotRefs.current.get(currentIndex)?.querySelector('img');
    if (img) growFromOrigin(img, heroOrigin);
  }, [isLoaded, heroOrigin, currentIndex]);

  const setSlotTransform = useCallback((idx: number, offsetPx: number, transition: string) => {
    const el = slotRefs.current.get(idx);
    if (!el) return;
    const base = (idx - currentIndex) * window.innerWidth;
    el.style.transition = transition;
    el.style.transform = `translateX(${base + offsetPx}px)`;
  }, [currentIndex]);

  // Apply current positions to all rendered slots without animation
  const snapAll = useCallback((offsetPx = 0) => {
    slotRefs.current.forEach((_, idx) => setSlotTransform(idx, offsetPx, 'none'));
  }, [setSlotTransform]);

  /** Apply vertical drag offset + opacity to the lightbox for swipe-to-dismiss.
   *  Backdrop fades in-place; all visible content (top bar, nav, images, dots,
   *  bottom bar) translates together via [data-lightbox-content]. */
  const applyVerticalDismiss = useCallback((offsetY: number, transition: string) => {
    const el = containerRef.current;
    if (!el) return;
    const progress = Math.min(Math.abs(offsetY) / (window.innerHeight * 0.4), 1);
    el.style.transition = transition ? `opacity ${transition.split(' ').slice(1).join(' ')}` : 'none';
    el.style.opacity = String(1 - progress * 0.6);
    const content = el.querySelector<HTMLDivElement>('[data-lightbox-content]');
    if (content) {
      content.style.transition = transition;
      content.style.transform = `translateY(${offsetY}px)`;
    }
  }, []);

  // When currentIndex changes (keyboard/button nav), snap all slots into position instantly
  useEffect(() => {
    dragOffsetRef.current = 0;
    snapAll(0);
  }, [currentIndex, snapAll]);

  // Safety: clear animating lock on unmount so stale refs can't block controls
  useEffect(() => () => { animating.current = false; }, []);

  const onTouchStart = (e: React.TouchEvent) => {
    if (animating.current) return;
    // Pinch gesture — don't start a swipe
    if (e.touches.length >= 2) { dragX.current = null; dragY.current = null; return; }
    // Content with its own drag gestures, like a 3D model viewer.
    if ((e.target as HTMLElement).closest('[data-lightbox-no-swipe]')) { dragX.current = null; dragY.current = null; return; }
    dragX.current = e.touches[0].clientX;
    dragY.current = e.touches[0].clientY;
    axis.current = null;
    // Kill any in-flight transition
    slotRefs.current.forEach((_, idx) => setSlotTransform(idx, dragOffsetRef.current, 'none'));
    // Reset vertical dismiss offset
    applyVerticalDismiss(0, 'none');
    verticalOffsetRef.current = 0;
  };

  // Registered via addEventListener with { passive: false } to allow preventDefault
  const onTouchMoveRef = useRef((_e: TouchEvent) => {});
  onTouchMoveRef.current = (e: TouchEvent) => {
    if (dragX.current === null || dragY.current === null || animating.current) return;
    const dx = e.touches[0].clientX - dragX.current;
    const dy = e.touches[0].clientY - dragY.current;
    if (!axis.current) {
      if (Math.abs(dx) < 4 && Math.abs(dy) < 4) return;
      axis.current = Math.abs(dx) >= Math.abs(dy) ? 'h' : 'v';
    }
    if (axis.current === 'v') {
      // Vertical swipe-to-dismiss — only when not zoomed
      if (childZoomedRef.current) return;
      e.preventDefault();
      verticalOffsetRef.current = dy;
      applyVerticalDismiss(dy, 'none');
      return;
    }
    if (axis.current !== 'h') return;
    e.preventDefault();
    const atEdge = (dx > 0 && !canGoPrev) || (dx < 0 && !canGoNext);
    dragOffsetRef.current = atEdge ? dx * 0.2 : dx;
    slotRefs.current.forEach((_, idx) => setSlotTransform(idx, dragOffsetRef.current, 'none'));
  };

  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    const handler = (e: TouchEvent) => onTouchMoveRef.current(e);
    el.addEventListener('touchmove', handler, { passive: false });
    return () => el.removeEventListener('touchmove', handler);
  }, []);

  const onTouchEnd = (e: React.TouchEvent) => {
    // Handle vertical swipe-to-dismiss
    if (axis.current === 'v' && dragY.current !== null && !childZoomedRef.current) {
      const dy = e.changedTouches[0].clientY - dragY.current;
      dragX.current = null; dragY.current = null; axis.current = null;
      const committed = Math.abs(dy) > window.innerHeight * 0.15;
      if (committed) {
        // Animate out in the swipe direction and dismiss
        animating.current = true;
        const targetY = dy > 0 ? window.innerHeight : -window.innerHeight;
        applyVerticalDismiss(targetY, `transform ${DURATION}ms ${EASING}`);
        setTimeout(() => {
          verticalOffsetRef.current = 0;
          onClose();
          animating.current = false;
        }, DURATION);
      } else {
        // Spring back
        applyVerticalDismiss(0, `transform ${DURATION}ms ${EASING}`);
        verticalOffsetRef.current = 0;
      }
      return;
    }

    if (dragX.current === null || axis.current !== 'h') {
      dragX.current = null; dragY.current = null; axis.current = null;
      // Spring back
      slotRefs.current.forEach((_, idx) =>
        setSlotTransform(idx, 0, `transform ${DURATION}ms ${EASING}`)
      );
      dragOffsetRef.current = 0;
      return;
    }
    const dx = e.changedTouches[0].clientX - dragX.current;
    dragX.current = null; dragY.current = null; axis.current = null;

    const committed = Math.abs(dx) > window.innerWidth * 0.2;
    const goingNext = dx < 0 && canGoNext && committed;
    const goingPrev = dx > 0 && canGoPrev && committed;

    if (goingNext || goingPrev) {
      animating.current = true;
      const targetOffset = goingNext ? -window.innerWidth : window.innerWidth;
      const transition = `transform ${DURATION}ms ${EASING}`;
      slotRefs.current.forEach((_, idx) => setSlotTransform(idx, targetOffset, transition));
      setTimeout(() => {
        animating.current = false;
        dragOffsetRef.current = 0;
        if (goingNext) onNext();
        else onPrev();
      }, DURATION);
    } else {
      // Not committed — spring back
      slotRefs.current.forEach((_, idx) =>
        setSlotTransform(idx, 0, `transform ${DURATION}ms ${EASING}`)
      );
      dragOffsetRef.current = 0;
    }
  };

  const handleBackdropClick = (e: React.MouseEvent) => {
    // Portalled, but React still bubbles clicks to the NoteCard that rendered it.
    e.stopPropagation();
    const target = e.target as HTMLElement;
    if (target.tagName === 'IMG' || target.closest('button') || target.closest('[data-gallery-topbar]')) return;
    if (childZoomedRef.current) return;
    e.preventDefault();
    onClose();
  };

  const handleDownload = async (e: React.MouseEvent) => {
    e.stopPropagation(); e.preventDefault();
    if (downloading) return;
    setDownloading(true);
    try {
      // Encrypted files must be decrypted first — `downloadUrl` would otherwise
      // save the ciphertext blob, which is useless to the user.
      const encryption = mediaMeta?.[currentIndex]?.encryption;
      const result = source
        ? await source.download(currentIndex)
        : encryption
          ? await downloadDecryptedUrl(currentUrl, encryption)
          : await downloadUrl(currentUrl);
      if (result === 'downloaded') {
        const platform = Capacitor.getPlatform();
        toast(
          platform === 'android'
            ? {
                title: intl.formatMessage({ id: 'gallery.savedAndroid', defaultMessage: 'Downloading' }),
                description: intl.formatMessage({ id: 'gallery.savedAndroidDescription', defaultMessage: 'Saving to your Downloads folder.' }),
              }
            : platform === 'ios'
              ? {
                  title: intl.formatMessage({ id: 'gallery.savedNative', defaultMessage: 'Saved to your device' }),
                  description: intl.formatMessage({ id: 'gallery.savedNativeDescription', defaultMessage: "You'll find it in the Ditto folder in Files." }),
                }
              : {
                  title: intl.formatMessage({ id: 'gallery.savedWeb', defaultMessage: 'Saved' }),
                  description: intl.formatMessage({ id: 'gallery.savedWebDescription', defaultMessage: 'Check your downloads folder.' }),
                },
        );
      } else {
        // Couldn't download directly (e.g. CORS) — we opened it instead.
        toast({
          title: intl.formatMessage({ id: 'gallery.downloadOpened', defaultMessage: 'Opened in a new tab' }),
          description: intl.formatMessage({ id: 'gallery.downloadOpenedDescription', defaultMessage: "This file couldn't be downloaded directly, so it opened in a new tab. Save it from there." }),
        });
      }
    } catch {
      toast({
        title: intl.formatMessage({ id: 'gallery.downloadFailed', defaultMessage: 'Download failed' }),
        description: intl.formatMessage({ id: 'gallery.downloadFailedDescription', defaultMessage: 'Could not download this file. Please try again.' }),
        variant: 'destructive',
      });
    } finally {
      setDownloading(false);
    }
  };

  const handleShare = async (e: React.MouseEvent) => {
    e.stopPropagation(); e.preventDefault();
    if (sharing) return;
    setSharing(true);
    try {
      const meta = mediaMeta?.[currentIndex];
      // Share from wherever the picture actually loaded, which may be a
      // fallback Blossom server. Encrypted ones display a blob: URL instead.
      const displayed = slotRefs.current.get(currentIndex)?.querySelector('img')?.currentSrc;
      const url = (!meta?.encryption && displayed) || currentUrl;
      const result = source
        ? await source.share(currentIndex)
        : await shareImage(url, { mime: meta?.mime, encryption: meta?.encryption });
      if (result === 'copied') {
        toast({
          title: intl.formatMessage({ id: 'gallery.shareLinkCopied', defaultMessage: 'Link copied' }),
          description: intl.formatMessage({ id: 'gallery.shareLinkCopiedDescription', defaultMessage: "This picture couldn't be shared directly, so its link was copied instead." }),
        });
      }
    } catch {
      toast({
        title: intl.formatMessage({ id: 'gallery.shareFailed', defaultMessage: 'Sharing failed' }),
        description: intl.formatMessage({ id: 'gallery.shareFailedDescription', defaultMessage: 'Could not share this picture. Please try again.' }),
        variant: 'destructive',
      });
    } finally {
      setSharing(false);
    }
  };

  // Clear the status and nav bars: a tall video's controls sit at the slot's bottom edge.
  const slotPadding = cn(
    'px-4 sm:px-12 pt-[calc(3.5rem+var(--safe-area-inset-top,env(safe-area-inset-top,0px)))]',
    bottomBar
      ? 'pb-[calc(6rem+var(--safe-area-inset-bottom,env(safe-area-inset-bottom,0px)))]'
      : 'pb-[calc(1.5rem+var(--safe-area-inset-bottom,env(safe-area-inset-bottom,0px)))]',
  );

  // Only render the current image and its immediate neighbours
  const visibleIndices = [currentIndex - 1, currentIndex, currentIndex + 1].filter(
    (i) => i >= 0 && i < images.length,
  );

  // Preload a few images either side of the current one so swipes land on an
  // already-fetched picture instead of a cold load. Kept small — image URLs are
  // arbitrary Blossom hosts, so we can't assume a fast origin. Retained Image
  // refs keep their in-flight requests from being GC'd; we cap how many we hold
  // (see MAX_RETAINED_PRELOADS) so opening the lightbox over a long paginated
  // media feed can't accumulate hundreds of decoded bitmaps on the device — the
  // retention only needs to outlive the in-flight fetch, after which the HTTP
  // cache serves the swipe.
  const preloadedUrlsRef = useRef<Set<string>>(new Set());
  const preloadImagesRef = useRef<HTMLImageElement[]>([]);
  useEffect(() => {
    if (source) return;
    const PRELOAD_RADIUS = 3;
    const MAX_RETAINED_PRELOADS = 12;
    for (let offset = -PRELOAD_RADIUS; offset <= PRELOAD_RADIUS; offset++) {
      if (Math.abs(offset) <= 1) continue; // already covered by mounted slots
      const i = currentIndex + offset;
      if (i < 0 || i >= images.length) continue;
      if ((mediaTypes?.[i] ?? 'image') !== 'image') continue;
      // Encrypted slots decrypt on mount; an <img> pointed at the ciphertext
      // would only warm the HTTP cache and never fire onload.
      if (mediaMeta?.[i]?.encryption) continue;
      const url = images[i];
      if (!url || url === LOADING_SENTINEL || preloadedUrlsRef.current.has(url)) continue;
      preloadedUrlsRef.current.add(url);
      const img = new Image();
      // Background fetches must not starve the image the user is looking at,
      // especially on the slow-host case this preloading exists to smooth over.
      img.fetchPriority = 'low';
      // Arriving at a prefetched slot mounts with isLoaded=false and flashes the
      // spinner until the mounted <img> fires onLoad from cache. Marking it loaded
      // as the preload resolves makes the swipe land instantly instead.
      img.onload = () => markLoaded(url);
      img.src = url;
      preloadImagesRef.current.push(img);
      while (preloadImagesRef.current.length > MAX_RETAINED_PRELOADS) {
        preloadImagesRef.current.shift();
      }
    }
  }, [currentIndex, images, mediaTypes, mediaMeta, source, markLoaded]);

  // Release retained preload references when the lightbox closes.
  useEffect(() => {
    const urls = preloadedUrlsRef.current;
    const imgs = preloadImagesRef.current;
    return () => {
      urls.clear();
      imgs.length = 0;
    };
  }, []);

  return createPortal(
    <div
      ref={containerRef}
      className={cn('fixed inset-0 z-[100]', !heroOrigin && 'animate-in fade-in duration-200')}
      role="dialog"
      aria-modal="true"
      onClick={handleBackdropClick}
      onContextMenu={(e) => e.stopPropagation()}
      onTouchStart={onTouchStart}
      onTouchEnd={onTouchEnd}
    >
      {/* Backdrop — fades in-place, never translates */}
      <div className={cn('absolute inset-0 bg-black/90 backdrop-blur-md', heroOrigin && 'animate-in fade-in duration-200')} />

      {/* All interactive content — translated together during swipe-to-dismiss */}
      <div data-lightbox-content className="absolute inset-0">
        {/* Top bar */}
        <div data-gallery-topbar className={cn('absolute left-0 right-0 z-10 flex items-center justify-between px-4 py-3 safe-area-inset-top', heroOrigin && 'animate-in fade-in duration-200')}>
          {topBarLeft !== undefined ? topBarLeft : (
            <>
              {hasMultiple && <span className="text-white/80 text-sm font-medium tabular-nums">{currentIndex + 1} / {images.length}</span>}
              {!hasMultiple && <span />}
            </>
          )}
          <div className="flex items-center gap-1">
            {canShareCurrent && (
              <button onClick={handleShare} disabled={sharing} className="p-2.5 rounded-full text-white/70 hover:text-white hover:bg-white/10 transition-colors disabled:opacity-60 disabled:cursor-wait" title={intl.formatMessage({ id: 'gallery.share', defaultMessage: 'Share' })} aria-label={intl.formatMessage({ id: 'gallery.share', defaultMessage: 'Share' })}>
                {sharing ? <Loader2 className="size-5 animate-spin" /> : <Share2 className="size-5" />}
              </button>
            )}
            {showDownload && (
              <button onClick={handleDownload} disabled={downloading} className="p-2.5 rounded-full text-white/70 hover:text-white hover:bg-white/10 transition-colors disabled:opacity-60 disabled:cursor-wait" title={intl.formatMessage({ id: 'fileMetadata.download', defaultMessage: 'Download' })}>
                {downloading ? <Loader2 className="size-5 animate-spin" /> : <Download className="size-5" />}
              </button>
            )}
            <button onClick={(e) => { e.stopPropagation(); e.preventDefault(); onClose(); }} className="p-2.5 rounded-full text-white/70 hover:text-white hover:bg-white/10 transition-colors" title={intl.formatMessage({ id: 'gallery.close', defaultMessage: 'Close (Esc)' })}>
              <X className="size-5" />
            </button>
          </div>
        </div>

        {/* Prev/next buttons (desktop) */}
        {canGoPrev && (
          <button onClick={(e) => { e.stopPropagation(); onPrev(); }} className="absolute left-3 top-1/2 -translate-y-1/2 z-10 p-2 rounded-full bg-black/40 text-white/80 hover:text-white hover:bg-black/60 backdrop-blur-sm transition-all hidden sm:flex" title={intl.formatMessage({ id: 'gallery.previous', defaultMessage: 'Previous' })}>
            <ChevronLeft className="size-6" />
          </button>
        )}
        {canGoNext && (
          <button onClick={(e) => { e.stopPropagation(); onNext(); }} className="absolute right-3 top-1/2 -translate-y-1/2 z-10 p-2 rounded-full bg-black/40 text-white/80 hover:text-white hover:bg-black/60 backdrop-blur-sm transition-all hidden sm:flex" title={intl.formatMessage({ id: 'gallery.next', defaultMessage: 'Next' })}>
            <ChevronRight className="size-6" />
          </button>
        )}

        {/* Per-image slots — each absolutely positioned by index offset */}
        <div data-lightbox-strip className="absolute inset-0 overflow-hidden">
          {visibleIndices.map((i) => {
            const url = images[i];
            const isCurrent = i === currentIndex;
            const isImage = (mediaTypes?.[i] ?? 'image') === 'image' && url !== LOADING_SENTINEL;
            const initialX = (i - currentIndex) * window.innerWidth;
            return (
              <div
                key={url}
                ref={(el) => {
                  if (el) slotRefs.current.set(i, el);
                  else slotRefs.current.delete(i);
                }}
                className={cn(
                  'absolute inset-0 flex items-center justify-center will-change-transform',
                  !isImage && slotPadding,
                )}
                style={{ transform: `translateX(${initialX}px)` }}
              >
                {isCurrent && !isLoaded && (mediaTypes?.[i] ?? 'image') === 'image' && (
                  <div className="absolute inset-0 flex items-center justify-center pointer-events-none">
                    <div className="size-8 border-2 border-white/20 border-t-white/80 rounded-full animate-spin" />
                  </div>
                )}
                <LightboxSlot
                  url={url}
                  type={mediaTypes?.[i] ?? 'image'}
                  meta={mediaMeta?.[i]}
                  render={source && ((view) => source.render(i, view))}
                  isActive={isCurrent}
                  isLoaded={isCurrent ? isLoaded : true}
                  onLoad={markLoaded}
                  onSwipeBlocked={() => { dragX.current = null; axis.current = null; }}
                  onZoomChange={(zoomed) => { childZoomedRef.current = zoomed; }}
                  fitClassName={slotPadding}
                />
              </div>
            );
          })}
        </div>

        {/* Dot indicators */}
        {hasMultiple && images.length <= maxDotIndicators && (
          <div className={cn('absolute left-1/2 -translate-x-1/2 z-10 flex items-center gap-1.5 sm:hidden', bottomBar
            ? 'bottom-[calc(5rem+var(--safe-area-inset-bottom,env(safe-area-inset-bottom,0px)))]'
            : 'bottom-[calc(0.5rem+var(--safe-area-inset-bottom,env(safe-area-inset-bottom,0px)))]')}>
            {images.map((_, i) => (
              <div key={i} className={cn('rounded-full transition-all duration-200', i === currentIndex ? 'size-2 bg-white' : 'size-1.5 bg-white/40')} />
            ))}
          </div>
        )}

        {/* Bottom bar — author info, reactions, captions, etc. */}
        {bottomBar && (
          <div className="absolute inset-x-0 bottom-0 z-10" onClick={(e) => e.stopPropagation()}>
            {bottomBar}
          </div>
        )}
      </div>
    </div>,
    document.body,
  );
}

const MIN_SCALE = 1;
const MAX_SCALE = 8;

/** What the lightbox tells whatever draws a picture in it, which passes it on to {@link LightboxPicture}. */
export interface LightboxPictureProps {
  /** Which of the lightbox's `images` it is. */
  id: string;
  /** Padding the unzoomed image fits inside. */
  fitClassName?: string;
  isLoaded: boolean;
  onLoad: (id: string) => void;
  /** Called when a horizontal swipe is intercepted by pan (image is zoomed). */
  onSwipeBlocked?: () => void;
  /** Called when the image zoom state changes (zoomed in or back to 1x). */
  onZoomChange?: (zoomed: boolean) => void;
}

/** A picture at a URL. */
function LightboxImage({ url, encryption, ...view }: LightboxPictureProps & {
  url: string;
  /** Present when `url` serves ciphertext that must be decrypted before display. */
  encryption?: FileEncryption;
}) {
  const fallback = useBlossomFallback(url);
  const decrypted = useDecryptedFile(url, encryption);
  return (
    <LightboxPicture
      {...view}
      src={decrypted.encrypted ? decrypted.src : fallback.src}
      onError={decrypted.encrypted ? undefined : fallback.onError}
      notice={(decrypted.error || decrypted.tooLarge) && (
        <EncryptedFileNotice
          unsupported={decrypted.unsupported}
          tooLarge={decrypted.tooLarge}
          byteSize={decrypted.byteSize}
          onDecryptAnyway={decrypted.decryptAnyway}
          className="max-w-sm bg-white/10 text-white/80"
        />
      )}
    />
  );
}

/** Lightbox image with pinch/wheel zoom and pan support. */
export function LightboxPicture({ id, src, alt = '', onError, notice, isLoaded, onLoad, onSwipeBlocked, onZoomChange, fitClassName }: LightboxPictureProps & {
  /** Where to show it from, once that's known. Another one later, such as the full size, takes its place without resetting the zoom. */
  src: string | undefined;
  alt?: string;
  onError?: () => void;
  /** Stands in for a picture that can't be shown. */
  notice?: React.ReactNode;
}) {
  const imgRef = useRef<HTMLImageElement>(null);
  const wrapRef = useRef<HTMLDivElement>(null);

  // Zoom/pan state — mutated directly on DOM for 60fps
  const scale = useRef(1);
  const panX = useRef(0);
  const panY = useRef(0);

  // Pinch tracking
  const pinchStart = useRef<{ dist: number; midX: number; midY: number; scale: number; panX: number; panY: number } | null>(null);
  // Pan tracking (single finger when zoomed)
  const panStart = useRef<{ x: number; y: number; panX: number; panY: number } | null>(null);
  // Double-tap: the in-progress touch (null once it moves, multi-touches, or
  // runs long) and the last completed tap.
  const tapStart = useRef<{ x: number; y: number; t: number } | null>(null);
  const lastTap = useRef<{ x: number; y: number; t: number } | null>(null); // t = lift time
  const lastTouchEnd = useRef(0);
  // Mouse drag when zoomed
  const mouseDrag = useRef<{ x: number; y: number; panX: number; panY: number } | null>(null);

  const handleLoaded = useCallback(() => onLoad(id), [onLoad, id]);

  // If the image is already cached, onLoad may not fire — check on mount.
  useEffect(() => {
    if (imgRef.current?.complete && imgRef.current.naturalWidth > 0) handleLoaded();
  }, [src, handleLoaded]);

  // A slot that has nothing to show (it failed to decrypt, say) will never
  // fire onLoad. Mark it resolved so the overlay spinner gives way to the
  // notice instead of spinning forever.
  const isUnavailable = !!notice;
  useEffect(() => {
    if (isUnavailable) handleLoaded();
  }, [isUnavailable, handleLoaded]);

  // A ref, so an inline callback doesn't reset the zoom on every render.
  const onZoomChangeRef = useRef(onZoomChange);
  onZoomChangeRef.current = onZoomChange;

  /** Notify parent when zoom state changes. */
  const notifyZoom = useCallback(() => {
    onZoomChangeRef.current?.(scale.current > 1);
  }, []);

  // Reset zoom when the slot gets another picture
  useEffect(() => {
    scale.current = 1;
    panX.current = 0;
    panY.current = 0;
    applyTransform();
    notifyZoom();
  }, [id, notifyZoom]);

  function applyTransform(animated = false) {
    const el = wrapRef.current;
    if (!el) return;
    el.style.transition = animated ? 'transform 0.25s ease' : 'none';
    el.style.transform = `translate(${panX.current}px, ${panY.current}px) scale(${scale.current})`;
  }

  function clampPan(s = scale.current) {
    const el = imgRef.current;
    const wrap = wrapRef.current;
    if (!el || !wrap) return;
    const iw = el.offsetWidth * s;
    const ih = el.offsetHeight * s;
    const cw = wrap.offsetWidth;
    const ch = wrap.offsetHeight;
    // Image centre's offset from the transform origin, after scaling.
    const ox = (el.offsetLeft + el.offsetWidth / 2 - cw / 2) * s;
    const oy = (el.offsetTop + el.offsetHeight / 2 - ch / 2) * s;
    const clamp = (pan: number, size: number, box: number, off: number) => {
      if (size <= box) return off / (s * s) - off;
      const max = (size - box) / 2;
      return Math.max(-max - off, Math.min(max - off, pan));
    };
    panX.current = clamp(panX.current, iw, cw, ox);
    panY.current = clamp(panY.current, ih, ch, oy);
  }

  function dist(t: React.TouchList | TouchList) {
    const dx = t[1].clientX - t[0].clientX;
    const dy = t[1].clientY - t[0].clientY;
    return Math.sqrt(dx * dx + dy * dy);
  }

  const handleTouchStart = (e: React.TouchEvent) => {
    if (e.touches.length === 2) {
      // Pinch start
      pinchStart.current = {
        dist: dist(e.touches),
        midX: (e.touches[0].clientX + e.touches[1].clientX) / 2,
        midY: (e.touches[0].clientY + e.touches[1].clientY) / 2,
        scale: scale.current,
        panX: panX.current,
        panY: panY.current,
      };
      panStart.current = null;
      tapStart.current = null;
    } else if (e.touches.length === 1) {
      if (scale.current > 1) {
        // Single finger pan when zoomed
        panStart.current = { x: e.touches[0].clientX, y: e.touches[0].clientY, panX: panX.current, panY: panY.current };
      }
      tapStart.current = { x: e.touches[0].clientX, y: e.touches[0].clientY, t: Date.now() };
    }
  };

  /** Toggle between fit and zoomed-in, keeping the point under (clientX, clientY) fixed. */
  function toggleZoomAt(clientX: number, clientY: number) {
    if (scale.current > 1) {
      scale.current = 1; panX.current = 0; panY.current = 0;
    } else {
      const img = imgRef.current;
      const container = containerRef.current;
      if (!img || !container) return;
      // Zoom enough to fill the screen, like native photo viewers, but always
      // at least 2x so already-filling images still visibly zoom.
      const fill = Math.max(
        container.offsetWidth / img.offsetWidth,
        container.offsetHeight / img.offsetHeight,
      );
      const s = Math.min(MAX_SCALE, Math.max(2, fill));
      // With transform `translate(pan) scale(s)` around the centre, a point at
      // offset c from the centre lands at c*s + pan; pan = -c*(s-1) pins it.
      const rect = container.getBoundingClientRect();
      const cx = clientX - rect.left - rect.width / 2;
      const cy = clientY - rect.top - rect.height / 2;
      scale.current = s;
      panX.current = -cx * (s - 1);
      panY.current = -cy * (s - 1);
      clampPan();
    }
    applyTransform(true);
    notifyZoom();
  }

  const handleTouchMove = (e: TouchEvent) => {
    const tap = tapStart.current;
    if (tap && Math.hypot(e.touches[0].clientX - tap.x, e.touches[0].clientY - tap.y) > 10) {
      tapStart.current = null;
    }
    if (e.touches.length === 2 && pinchStart.current) {
      e.preventDefault();
      const p = pinchStart.current;
      const newScale = Math.max(MIN_SCALE, Math.min(MAX_SCALE, p.scale * dist(e.touches) / p.dist));
      const midX = (e.touches[0].clientX + e.touches[1].clientX) / 2;
      const midY = (e.touches[0].clientY + e.touches[1].clientY) / 2;
      scale.current = newScale;
      panX.current = p.panX + (midX - p.midX);
      panY.current = p.panY + (midY - p.midY);
      clampPan(newScale);
      applyTransform();
      notifyZoom();
    } else if (e.touches.length === 1 && panStart.current && scale.current > 1) {
      e.preventDefault();
      const p = panStart.current;
      panX.current = p.panX + (e.touches[0].clientX - p.x);
      panY.current = p.panY + (e.touches[0].clientY - p.y);
      clampPan();
      applyTransform();
      onSwipeBlocked?.();
    }
  };

  const handleTouchEnd = (e: React.TouchEvent) => {
    if (e.touches.length < 2) pinchStart.current = null;
    if (e.touches.length === 0) {
      panStart.current = null;
      lastTouchEnd.current = Date.now();

      // Double-tap to zoom: two quick, stationary taps close together
      const tap = tapStart.current;
      tapStart.current = null;
      if (tap && Date.now() - tap.t < 300) {
        const prev = lastTap.current;
        if (prev && tap.t - prev.t < 300 && Math.hypot(tap.x - prev.x, tap.y - prev.y) < 40) {
          // Suppress the emulated click/dblclick so the backdrop doesn't react
          e.preventDefault();
          lastTap.current = null;
          toggleZoomAt(tap.x, tap.y);
          return;
        }
        lastTap.current = { x: tap.x, y: tap.y, t: Date.now() };
      } else {
        lastTap.current = null;
      }

      // Snap back to min scale if under-pinched
      if (scale.current < MIN_SCALE) {
        scale.current = MIN_SCALE; panX.current = 0; panY.current = 0;
        applyTransform(true);
        notifyZoom();
      } else {
        clampPan();
        applyTransform(true);
      }
    }
  };

  // Wheel: ctrl+wheel = zoom, plain wheel = pan when zoomed
  const handleWheel = (e: WheelEvent) => {
    if (e.ctrlKey || e.metaKey) {
      e.preventDefault();
      const factor = e.deltaY < 0 ? 1.1 : 0.9;
      scale.current = Math.max(MIN_SCALE, Math.min(MAX_SCALE, scale.current * factor));
      if (scale.current === MIN_SCALE) { panX.current = 0; panY.current = 0; }
      else clampPan();
      applyTransform();
      notifyZoom();
    } else if (scale.current > 1) {
      e.preventDefault();
      panX.current -= e.deltaX;
      panY.current -= e.deltaY;
      clampPan();
      applyTransform();
    }
  };

  // Mouse drag when zoomed
  const handleMouseDown = (e: React.MouseEvent) => {
    if (scale.current <= 1) return;
    e.preventDefault();
    mouseDrag.current = { x: e.clientX, y: e.clientY, panX: panX.current, panY: panY.current };
  };
  const handleMouseMove = (e: React.MouseEvent) => {
    if (!mouseDrag.current) return;
    panX.current = mouseDrag.current.panX + (e.clientX - mouseDrag.current.x);
    panY.current = mouseDrag.current.panY + (e.clientY - mouseDrag.current.y);
    clampPan();
    applyTransform();
  };
  const handleMouseUp = () => {
    if (!mouseDrag.current) return;
    mouseDrag.current = null;
    clampPan();
    applyTransform(true);
  };
  const handleDoubleClick = (e: React.MouseEvent) => {
    // Touch double-taps are handled in handleTouchEnd; skip emulated dblclicks.
    if (Date.now() - lastTouchEnd.current < 800) return;
    if (!(e.target instanceof HTMLImageElement)) return;
    e.stopPropagation();
    toggleZoomAt(e.clientX, e.clientY);
  };

  // Register non-passive touch/wheel listeners
  const containerRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    const tm = (e: TouchEvent) => handleTouchMove(e);
    const wh = (e: WheelEvent) => handleWheel(e);
    el.addEventListener('touchmove', tm, { passive: false });
    el.addEventListener('wheel', wh, { passive: false });
    return () => { el.removeEventListener('touchmove', tm); el.removeEventListener('wheel', wh); };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <div
      ref={containerRef}
      className="absolute inset-0 overflow-hidden"
      onTouchStart={handleTouchStart}
      onTouchEnd={handleTouchEnd}
      onMouseDown={handleMouseDown}
      onMouseMove={handleMouseMove}
      onMouseUp={handleMouseUp}
      onMouseLeave={handleMouseUp}
      onDoubleClick={handleDoubleClick}
      style={{ cursor: scale.current > 1 ? 'grab' : 'default' }}
    >
      <div
        ref={wrapRef}
        className={cn('relative size-full flex items-center justify-center', fitClassName)}
        style={{ transformOrigin: 'center center', willChange: 'transform' }}
      >
        {notice || (
          <img
            ref={imgRef}
            src={src}
            alt={alt}
            className={cn(
              'block max-w-full max-h-full object-contain select-none transition-opacity duration-300',
              isLoaded ? 'opacity-100' : 'opacity-0',
            )}
            onLoad={handleLoaded}
            onError={onError}
            draggable={false}
            decoding="async"
          />
        )}
      </div>
    </div>
  );
}

/** Renders the correct player for a given media type inside a strip slot. */
function LightboxSlot({
  url,
  type,
  meta,
  isLoaded,
  onLoad,
  onSwipeBlocked,
  onZoomChange,
  fitClassName,
  render,
}: {
  url: string;
  fitClassName?: string;
  type: MediaType;
  meta?: LightboxMediaMeta;
  /** Draws a picture that isn't at its URL. */
  render?: (view: LightboxPictureProps) => React.ReactNode;
  isActive: boolean;
  isLoaded: boolean;
  onLoad: (url: string) => void;
  onSwipeBlocked?: () => void;
  onZoomChange?: (zoomed: boolean) => void;
}) {
  const author = useAuthor(type === 'audio' ? meta?.pubkey : undefined);
  const authorMeta = author.data?.metadata;

  if (url === LOADING_SENTINEL) {
    return <div className="size-10 border-2 border-white/20 border-t-white/80 rounded-full animate-spin" />;
  }

  // Video and audio decrypt inside their own players; images decrypt inside
  // LightboxImage, which also owns the zoom/pan state.
  if (type === 'video') {
    return (
      <div className="w-full flex items-center justify-center px-4" onClick={(e) => e.stopPropagation()}>
        <VideoPlayer
          src={url}
          poster={meta?.thumbnail}
          encryption={meta?.encryption}
          dim={meta?.dim}
          blurhash={meta?.blurhash}
          className="w-full max-w-lg"
        />
      </div>
    );
  }
  if (type === 'file') {
    return (
      <div className="w-full flex items-center justify-center px-4" onClick={(e) => e.stopPropagation()}>
        <FileAttachmentCard url={url} imeta={meta?.imeta} className="my-0 max-w-lg" />
      </div>
    );
  }
  if (type === 'audio') {
    return (
      <div className="w-full flex items-center justify-center px-4" onClick={(e) => e.stopPropagation()}>
        <AudioVisualizer
          src={url}
          mime={meta?.mime}
          encryption={meta?.encryption}
          avatarUrl={authorMeta?.picture}
          avatarImeta={author.data?.imeta?.picture}
          avatarFallback={<AvatarInitial name={profileName(authorMeta)} id={meta?.pubkey} />}
          avatarShape={getAvatarShape(authorMeta)}
          className="w-full max-w-lg"
        />
      </div>
    );
  }
  const view: LightboxPictureProps = { id: url, isLoaded, onLoad, onSwipeBlocked, onZoomChange, fitClassName };
  return render ? render(view) : <LightboxImage url={url} encryption={meta?.encryption} {...view} />;
}
