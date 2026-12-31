/**
 * MediaCollage — justified row-based collage for Nostr media events (Google Photos style).
 * Supports images, video, and audio. Images respect their aspect ratios from imeta `dim` tags.
 * All media across all events is flattened into one array so the Lightbox strip swipe
 * just advances through them in order.
 */

import { profileName } from '@/lib/getDisplayName';
import { useState, useMemo, useEffect, useRef, useCallback } from 'react';
import { File as FileIcon, Images, Play, Rotate3d, ShieldAlert } from 'lucide-react';
import { BlurhashPlaceholder } from '@/components/BlurhashPlaceholder';
import type { NostrEvent } from '@nostrify/nostrify';
import { isValidBlurhash } from '@/lib/blurhash';
import { BLANK_POSTER } from '@/lib/blankPoster';
import { Skeleton } from '@/components/ui/skeleton';
import { AvatarInitial } from '@/components/AvatarInitial';
import { Avatar, AvatarImage, AvatarFallback } from '@/components/ui/avatar';
import { getAvatarShape } from '@/lib/avatarShape';
import { Lightbox, LOADING_SENTINEL } from '@/components/ImageGallery';
import { PhotoBottomBar } from '@/components/PhotoBottomBar';
import { EncryptedFileNotice } from '@/components/EncryptedFileNotice';
import { DecryptedImage } from '@/components/DecryptedImage';
import { useAuthor } from '@/hooks/useAuthor';
import { useAppContext } from '@/hooks/useAppContext';
import { useBlossomFallback } from '@/hooks/useBlossomFallback';
import { useDecryptedFile } from '@/hooks/useDecryptedFile';
import { companionEncryption, type FileEncryption } from '@/lib/encryptedFile';
import type { ImetaEntry } from '@/lib/imeta';
import { modelFormat, urlExtension } from '@/lib/mediaUrls';
import { getEffectiveBlossomServers } from '@/lib/appBlossom';
import { cn } from '@/lib/utils';
import { useIsMobile } from '@/hooks/useIsMobile';
import { useInView } from '@/hooks/useInView';
import { useContentWarningOf, useContentWarningState } from '@/hooks/useFollowReports';
import { parseDimToAspectRatio, eventToMediaItem, type MediaType, type MediaItem } from '@/lib/mediaUtils';

/** A row of items in the justified layout. */
interface JustifiedRow<T> {
  items: T[];
  /** The height of this row as a fraction of containerWidth. */
  heightFraction: number;
}

interface JustifiedLayoutResult<T> {
  rows: JustifiedRow<T>[];
  /** True when the last row was not fully packed (trailing/orphan row). */
  lastRowIncomplete: boolean;
}

/**
 * Compute a justified (Google Photos–style) row layout.
 * Packs items into rows so each row fills the container width.
 * Each item's width in the row is proportional to its aspect ratio.
 *
 * @param items - Items with aspect ratios.
 * @param getAspectRatio - Function to extract aspect ratio from an item.
 * @param targetRowHeight - Ideal row height as a fraction of container width (e.g. 0.3 = 30% of width).
 * @param maxRowItems - Maximum items per row.
 */
function justifiedLayout<T>(
  items: T[],
  getAspectRatio: (item: T) => number,
  targetRowHeight: number = 0.3,
  maxRowItems: number = 5,
): JustifiedLayoutResult<T> {
  if (items.length === 0) return { rows: [], lastRowIncomplete: false };

  const rows: JustifiedRow<T>[] = [];
  let currentRow: T[] = [];
  let currentAspectSum = 0;

  for (const item of items) {
    const ar = getAspectRatio(item);
    currentRow.push(item);
    currentAspectSum += ar;

    // The row height (as fraction of container width) = 1 / sum(aspect ratios)
    const rowHeightFraction = 1 / currentAspectSum;

    // If row is full enough (height is at or below target) or max items reached, finalize it
    if (rowHeightFraction <= targetRowHeight || currentRow.length >= maxRowItems) {
      rows.push({ items: [...currentRow], heightFraction: rowHeightFraction });
      currentRow = [];
      currentAspectSum = 0;
    }
  }

  // Handle remaining items in the last incomplete row
  if (currentRow.length > 0) {
    const rowHeightFraction = 1 / currentAspectSum;
    // Cap the last row height to target so items don't get too large
    rows.push({
      items: currentRow,
      heightFraction: Math.min(rowHeightFraction, targetRowHeight),
    });
    return { rows, lastRowIncomplete: true };
  }

  return { rows, lastRowIncomplete: false };
}

// ── Flat entry — one per media URL across all events ─────────────────────────

interface FlatEntry {
  url: string;
  type: MediaType;
  mime?: string;
  dim?: string;
  blurhash?: string;
  thumbnail?: string;
  /** Present when `url` serves ciphertext that must be decrypted before display. */
  encryption?: FileEncryption;
  imeta?: ImetaEntry;
  pubkey: string;
  event: NostrEvent;
  indexInEvent: number;
  countInEvent: number;
}

// ── Audio thumbnail — idle visualizer with author avatar ──────────────────────

function AudioThumb({ pubkey }: { pubkey: string }) {
  const author = useAuthor(pubkey);
  const metadata = author.data?.metadata;
  const avatarShape = getAvatarShape(metadata);
  const name = profileName(metadata) ?? 'Anonymous';

  return (
    <div className="absolute inset-0 flex items-center justify-center bg-gradient-to-br from-primary/20 via-background/40 to-primary/5">
      {/* Idle sine-wave rings */}
      <div className="absolute inset-0 flex items-center justify-center opacity-20">
        <div className="size-24 rounded-full border border-primary animate-ping" style={{ animationDuration: '3s' }} />
        <div className="absolute size-16 rounded-full border border-primary animate-ping" style={{ animationDuration: '2.3s', animationDelay: '0.5s' }} />
      </div>
      <Avatar shape={avatarShape} className="size-12 relative ring-2 ring-primary/40">
        <AvatarImage src={metadata?.picture} imeta={author.data?.imeta?.picture} alt={name} />
        <AvatarFallback className="text-base"><AvatarInitial name={name} id={pubkey} /></AvatarFallback>
      </Avatar>
    </div>
  );
}

// ── File thumbnail — for files with no preview image ─────────────────────────

function FileThumb({ item }: { item: MediaItem }) {
  const Icon = modelFormat(item.mime) ? Rotate3d : FileIcon;
  const name = item.alt?.trim() || urlExtension(item.url).toUpperCase();
  return (
    <div className="absolute inset-0 flex flex-col items-center justify-center gap-2 p-3 text-muted-foreground">
      <Icon className="size-8" />
      {name && <span className="max-w-full truncate text-xs font-medium">{name}</span>}
    </div>
  );
}

// ── Grid thumbnail ────────────────────────────────────────────────────────────

function MediaThumb({ item, onClick }: { item: MediaItem; onClick: () => void }) {
  const [loaded, setLoaded] = useState(false);
  const [videoReady, setVideoReady] = useState(false);
  const { config } = useAppContext();
  // A poster stands in for a video unless it's meant to play in place, and is
  // all a file tile shows: the file itself can run to tens of megabytes.
  const poster = item.type === 'video' || item.type === 'file' ? item.thumbnail : undefined;
  const posterEncryption = item.encryption ? companionEncryption(item.encryption) : undefined;
  const showVideo = item.type === 'video' && (!poster || config.autoplayVideos);
  const needsFile = item.type === 'image' || item.type === 'audio' || showVideo;
  // Content-addressed Blossom URLs get automatic fallback across servers.
  const fallback = useBlossomFallback(item.url);
  // Encrypted blobs are fetched and decrypted to an object URL instead, since
  // pointing an <img>/<video> at the ciphertext would only render garbage.
  // Only decrypt tiles the user can see — a collage would otherwise pull every
  // attachment on screen into memory at once.
  const { ref: inViewRef, inView } = useInView({ rootMargin: '400px', skip: !item.encryption });
  const decrypted = useDecryptedFile(item.url, item.encryption, { enabled: inView && needsFile });
  const src = decrypted.encrypted ? decrypted.src : fallback.src;
  const onError = decrypted.encrypted ? undefined : fallback.onError;
  // The author's content warning, or (opt-in) a report by someone you follow.
  const contentWarning = useContentWarningState(item.event);
  const [cwRevealed, setCwRevealed] = useState(false);
  const showBlur = contentWarning !== undefined && contentWarning.policy !== 'show' && !cwRevealed;

  return (
    <button
      ref={inViewRef}
      className="relative overflow-hidden rounded-lg bg-muted group focus:outline-none focus-visible:ring-2 focus-visible:ring-primary w-full h-full"
      onClick={showBlur ? (e) => { e.stopPropagation(); setCwRevealed(true); } : onClick}
      aria-label={showBlur ? 'Reveal sensitive content' : 'View media'}
    >
      {isValidBlurhash(item.blurhash) && (
        <BlurhashPlaceholder hash={item.blurhash} className={cn('absolute inset-0 transition-opacity duration-300', loaded && !showBlur ? 'opacity-0' : 'opacity-100')} />
      )}
      {!isValidBlurhash(item.blurhash) && !loaded && item.type !== 'audio' && (item.type !== 'file' || poster) && (
        <Skeleton className="absolute inset-0 w-full h-full rounded-none" />
      )}

      {poster && !showBlur && (
        <DecryptedImage
          url={poster}
          encryption={posterEncryption}
          enabled={inView}
          noticeFill
          alt={item.alt ?? ''}
          className={cn(
            'absolute inset-0 w-full h-full transition-all duration-300 group-hover:scale-[1.04]',
            // Model renders and font specimens are drawn whole, often on transparency.
            item.type === 'file' ? 'object-contain p-3' : 'object-cover',
            loaded ? 'opacity-100' : 'opacity-0',
          )}
          loading="lazy"
          decoding="async"
          onLoad={() => setLoaded(true)}
        />
      )}
      {item.type === 'file' && !poster && !showBlur && (
        <FileThumb item={item} />
      )}

      {showVideo && !showBlur && (
        <video
          src={src}
          data-no-native-poster=""
          poster={BLANK_POSTER}
          className={cn('absolute inset-0 w-full h-full object-cover transition-opacity duration-300 group-hover:scale-[1.04]', videoReady ? 'opacity-100' : 'opacity-0')}
          muted
          autoPlay={config.autoplayVideos}
          loop
          playsInline
          preload="metadata"
          onLoadedData={() => { setLoaded(true); setVideoReady(true); }}
          onError={onError}
        />
      )}
      {item.type === 'image' && !showBlur && (
        <img
          src={src}
          alt={item.alt ?? ''}
          className={cn('absolute inset-0 w-full h-full object-cover transition-all duration-300 group-hover:scale-[1.04]', loaded ? 'opacity-100' : 'opacity-0')}
          loading="lazy"
          onLoad={() => setLoaded(true)}
          onError={onError}
          decoding="async"
        />
      )}
      {item.type === 'audio' && !showBlur && (
        <AudioThumb pubkey={item.event.pubkey} />
      )}

      {decrypted.encrypted && needsFile && !decrypted.src && !showBlur && (
        <EncryptedFileNotice
          fill
          loading={decrypted.loading}
          unsupported={decrypted.unsupported}
          tooLarge={decrypted.tooLarge}
          byteSize={decrypted.byteSize}
          onDecryptAnyway={decrypted.decryptAnyway}
        />
      )}

      {/* Content warning overlay — matches sidebar presentation */}
      {showBlur && (
        <>
          <div className="absolute inset-0 bg-muted/60 blur-lg" />
          <div className="absolute inset-0 flex items-center justify-center z-10">
            <ShieldAlert className="size-5 text-muted-foreground" />
          </div>
        </>
      )}

      {/* Play badge for video */}
      {item.type === 'video' && !showBlur && (
        <div className="absolute inset-0 flex items-center justify-center opacity-0 group-hover:opacity-100 transition-opacity">
          <div className="bg-black/50 rounded-full p-2">
            <Play className="size-5 text-white fill-white" />
          </div>
        </div>
      )}

      {item.type === 'file' && poster && !showBlur && (
        <div className="absolute top-1.5 left-1.5 bg-black/60 text-white rounded p-0.5">
          {modelFormat(item.mime) ? <Rotate3d className="size-3.5" /> : <FileIcon className="size-3.5" />}
        </div>
      )}
      {item.hasMultiple && item.type === 'image' && !showBlur && (
        <div className="absolute top-1.5 right-1.5 bg-black/60 text-white rounded p-0.5">
          <Images className="size-3.5" />
        </div>
      )}
      {!showBlur && (
        <div className="absolute inset-0 bg-black/0 group-hover:bg-black/15 transition-colors duration-200" />
      )}
    </button>
  );
}

// ── Skeleton ──────────────────────────────────────────────────────────────────

/** Pre-defined aspect ratios for skeleton rows to approximate a collage. */
const SKELETON_ROWS_DESKTOP = [
  [1.5, 0.8, 1.2],
  [1, 1.3, 0.9],
  [0.75, 1.5, 1],
  [1.2, 1, 1.3],
  [1, 0.8, 1.5],
];

const SKELETON_ROWS_MOBILE = [
  [1.4, 0.9],
  [0.8, 1.3],
  [1.2, 1],
  [1, 1.5],
  [1.3, 0.7],
  [0.9, 1.1],
  [1.5, 0.8],
];

export function MediaCollageSkeleton({ count = 15 }: { count?: number }) {
  const isMobile = useIsMobile();
  const skeletonRows = isMobile ? SKELETON_ROWS_MOBILE : SKELETON_ROWS_DESKTOP;
  const perRow = isMobile ? 2 : 3;
  const rowCount = Math.ceil(count / perRow);
  return (
    <div className="flex flex-col gap-1.5 p-1.5">
      {Array.from({ length: rowCount }).map((_, rowIdx) => {
        const ratios = skeletonRows[rowIdx % skeletonRows.length];
        const rowAR = ratios.reduce((s, r) => s + r, 0);
        return (
          <div key={rowIdx} className="flex gap-1.5" style={{ aspectRatio: `${rowAR}` }}>
            {ratios.map((ar, colIdx) => {
              const itemIdx = rowIdx * perRow + colIdx;
              if (itemIdx >= count) return null;
              return (
                <Skeleton
                  key={colIdx}
                  className="rounded-lg h-full"
                  style={{
                    flexGrow: ar,
                    flexBasis: 0,
                  }}
                />
              );
            })}
          </div>
        );
      })}
    </div>
  );
}

// ── MediaCollage ─────────────────────────────────────────────────────────────────

interface MediaCollageProps {
  events: NostrEvent[];
  className?: string;
  /** If set, the lightbox opens at this URL on mount (used by sidebar click). */
  initialOpenUrl?: string;
  onInitialOpenConsumed?: () => void;
  /** Called when the lightbox reaches the last item — use to trigger pagination. */
  onNearEnd?: () => void;
  /** Whether there are more pages to load — keeps the lightbox swipeable past the last item. */
  hasNextPage?: boolean;
  /** Whether a next page is currently being fetched — shown as a spinner slot. */
  isFetchingNextPage?: boolean;
}

export function MediaCollage({ events, className, initialOpenUrl, onInitialOpenConsumed, onNearEnd, hasNextPage }: MediaCollageProps) {
  const isMobile = useIsMobile();
  const { config } = useAppContext();
  const contentWarningOf = useContentWarningOf();

  // Effective Blossom servers — needed to resolve BUD-10 blossom: URIs into
  // fetchable HTTPS URLs when the URI carries no `xs` server hint.
  const blossomServers = useMemo(
    () => getEffectiveBlossomServers(config.blossomServerMetadata, config.useAppBlossomServers),
    [config.blossomServerMetadata, config.useAppBlossomServers],
  );

  const items = useMemo(
    () => events
      .map((event) => eventToMediaItem(event, blossomServers))
      .filter((x): x is MediaItem => x !== null)
      // Filter out content-warned (or follow-reported) items when policy is 'hide'
      .filter((x) => contentWarningOf(x.event)?.policy !== 'hide'),
    [events, blossomServers, contentWarningOf],
  );

  const flat = useMemo<FlatEntry[]>(
    () => items.flatMap((item) =>
      item.allUrls.map((url, indexInEvent) => ({
        url,
        type: item.allTypes[indexInEvent] ?? item.type,
        mime: item.allImeta[indexInEvent]?.mime ?? item.mime,
        dim: item.allDims[indexInEvent] ?? item.dim,
        blurhash: item.allImeta[indexInEvent]?.blurhash ?? item.blurhash,
        thumbnail: item.allImeta[indexInEvent]?.thumbnail,
        encryption: item.allEncryption[indexInEvent] ?? item.encryption,
        imeta: item.allImeta[indexInEvent],
        pubkey: item.event.pubkey,
        event: item.event,
        indexInEvent,
        countInEvent: item.allUrls.length,
      })),
    ),
    [items],
  );

  const itemStartIndex = useMemo(() => {
    const starts: number[] = [];
    let cursor = 0;
    for (const item of items) {
      starts.push(cursor);
      cursor += item.allUrls.length;
    }
    return starts;
  }, [items]);

  // Compute justified row layout — fewer items per row on mobile for larger thumbnails
  const { rows, lastRowIncomplete } = useMemo(
    () => justifiedLayout(
      items.map((item, i) => ({ item, index: i })),
      ({ item }) => parseDimToAspectRatio(item.dim),
      isMobile ? 0.45 : 0.3,
      isMobile ? 2 : 5,
    ),
    [items, isMobile],
  );

  // When more pages are coming, hide the trailing incomplete row to avoid
  // oversized orphan thumbnails. Show a skeleton placeholder instead.
  const visibleRows = hasNextPage && lastRowIncomplete ? rows.slice(0, -1) : rows;

  // Open at initialOpenUrl if provided
  const initialIndex = useMemo(() => {
    if (!initialOpenUrl) return null;
    const idx = flat.findIndex((e) => e.url === initialOpenUrl);
    return idx >= 0 ? idx : null;
  }, [flat, initialOpenUrl]);

  const [flatIndex, setFlatIndex] = useState<number | null>(initialIndex);

  // Sync flatIndex when initialOpenUrl changes while the component is already mounted
  // (e.g., sidebar click while media tab is already the active tab).
  useEffect(() => {
    if (initialIndex !== null) {
      setFlatIndex(initialIndex);
    }
  }, [initialIndex]);

  const activeEntry = flatIndex !== null ? flat[flatIndex] : null;

  // Append a loading sentinel when there are more pages so the lightbox
  // stays swipeable past the last real item.
  const images = useMemo(() => {
    const urls = flat.map((e) => e.url);
    if (hasNextPage) urls.push(LOADING_SENTINEL);
    return urls;
  }, [flat, hasNextPage]);

  const mediaTypes = useMemo(() => flat.map((e) => e.type), [flat]);
  const mediaMeta = useMemo(
    () => flat.map((e) => ({ mime: e.mime, dim: e.dim, blurhash: e.blurhash, thumbnail: e.thumbnail, pubkey: e.pubkey, encryption: e.encryption, imeta: e.imeta })),
    [flat],
  );

  // When flat grows (new page loaded) while parked on the sentinel, auto-advance.
  const waitingForMore = useRef(false);
  const prevFlatLength = useRef(flat.length);
  useEffect(() => {
    const prev = prevFlatLength.current;
    prevFlatLength.current = flat.length;
    if (waitingForMore.current && flat.length > prev && flatIndex !== null) {
      waitingForMore.current = false;
      setFlatIndex(flatIndex + 1);
    }
  }, [flat.length]); // eslint-disable-line react-hooks/exhaustive-deps

  const handleNext = useCallback(() => {
    setFlatIndex((i) => {
      if (i === null) return null;
      if (i >= flat.length - 1) {
        // At or past the last real item — trigger fetch and park on sentinel
        waitingForMore.current = true;
        onNearEnd?.();
        return i; // stay; sentinel is already in images array
      }
      const next = i + 1;
      if (next >= flat.length - 1) onNearEnd?.();
      return next;
    });
  }, [flat.length, onNearEnd]);

  if (items.length === 0) return null;

  return (
    <>
      <div className={cn('flex flex-col gap-1.5 p-1.5', className)}>
        {visibleRows.map((row, rowIdx) => {
          // The row's aspect ratio is the sum of all item aspect ratios
          // (at equal height, total width = sum of ARs * height)
          const rowAR = row.items.reduce((s, { item }) => s + parseDimToAspectRatio(item.dim), 0);
          return (
            <div
              key={rowIdx}
              className="flex gap-1.5"
              style={{ aspectRatio: `${rowAR}` }}
            >
              {row.items.map(({ item, index }) => {
                const ar = parseDimToAspectRatio(item.dim);
                return (
                  <div
                    key={item.event.id}
                    className="relative h-full"
                    style={{
                      flexGrow: ar,
                      flexBasis: 0,
                    }}
                  >
                    <MediaThumb
                      item={item}
                      onClick={() => setFlatIndex(itemStartIndex[index])}
                    />
                  </div>
                );
              })}
            </div>
          );
        })}

        {/* Skeleton placeholder while next page loads */}
        {hasNextPage && (
          <>
            {(isMobile ? SKELETON_ROWS_MOBILE : SKELETON_ROWS_DESKTOP).slice(0, 2).map((ratios, i) => {
              const rowAR = ratios.reduce((s, r) => s + r, 0);
              return (
                <div key={`skel-${i}`} className="flex gap-1.5" style={{ aspectRatio: `${rowAR}` }}>
                  {ratios.map((ar, j) => (
                    <Skeleton
                      key={j}
                      className="rounded-lg h-full animate-pulse"
                      style={{ flexGrow: ar, flexBasis: 0 }}
                    />
                  ))}
                </div>
              );
            })}
          </>
        )}
      </div>

      {flatIndex !== null && (
        <Lightbox
          images={images}
          mediaTypes={mediaTypes}
          mediaMeta={mediaMeta}
          currentIndex={flatIndex}
          onClose={() => { setFlatIndex(null); onInitialOpenConsumed?.(); waitingForMore.current = false; }}
          onNext={handleNext}
          onPrev={() => setFlatIndex((i) => (i !== null ? Math.max(i - 1, 0) : null))}
          topBarLeft={
            activeEntry && activeEntry.countInEvent > 1 ? (
              <span className="text-white/80 text-sm font-medium tabular-nums">
                {activeEntry.indexInEvent + 1} / {activeEntry.countInEvent}
              </span>
            ) : <span />
          }
          bottomBar={activeEntry ? <PhotoBottomBar event={activeEntry.event} /> : undefined}
        />
      )}
    </>
  );
}
