// Files that records name. The engine fetches each and checks that it's the
// one its author named before anything here shows it.

import { b64u } from '@ankh-protocol/ankh/codec';
import { useQuery } from '@tanstack/react-query';
import { ImageOff } from 'lucide-react';
import { useEffect, useMemo, useState, type CSSProperties } from 'react';
import { thumbHashToDataURL } from 'thumbhash';

import { HeldImage, useMediaGate } from '@/components/MediaGate';
import { useInView } from '@/hooks/useInView';
import { cn } from '@/lib/utils';

import type { FileRef } from '../engine/types';
import type { PictureBody } from '../lib/bodies';
import { loadFile } from '../lib/files';

/** The types of picture that a browser only ever draws: an SVG could hold more than that. */
export const DRAWN = /^image\/(?:webp|png|jpeg|gif|avif|bmp)$/;

/** A file's checked bytes, as a URL to show them from. */
export function useAnkhFile(file: FileRef | undefined, enabled = true) {
  const { data, isError, isFetching } = useQuery({
    queryKey: ['ankh', 'file', file?.cid ?? '', file?.secret ?? ''],
    queryFn: () => loadFile(file!),
    enabled: enabled && !!file,
    staleTime: Infinity,
    retry: 1,
  });
  const [url, setUrl] = useState<string>();
  useEffect(() => {
    if (!data) return;
    const made = URL.createObjectURL(data);
    setUrl(made);
    return () => {
      URL.revokeObjectURL(made);
      setUrl(undefined);
    };
  }, [data]);
  return { url, blob: data, isError, isFetching };
}

/** Larger ones are opened only as they are in the feed, to spare a phone's data. */
const MAX_FULL_BYTES = 20 * 1024 * 1024;

/** A picture to see by itself: at its full size once that's there, and as it is in the feed until then. */
export function useFullPicture(picture: PictureBody) {
  const full = picture.full && picture.full.size <= MAX_FULL_BYTES && DRAWN.test(picture.full.type) ? picture.full : undefined;
  const isDrawn = DRAWN.test(picture.type);
  const small = useAnkhFile(picture, isDrawn);
  const large = useAnkhFile(full);
  return { url: large.url ?? small.url, isError: (!isDrawn || small.isError) && (!full || large.isError) };
}

/** The blur that stands for a picture until it's there. */
export function useThumbhash(hash: string | undefined): string | undefined {
  return useMemo(() => {
    if (!hash) return undefined;
    try {
      return thumbHashToDataURL(b64u.decode(hash));
    } catch {
      return undefined;
    }
  }, [hash]);
}

/** A picture's checked bytes as a URL, or its blur until they're there, for what both networks draw the same way. */
export function usePictureUrl(picture: PictureBody | undefined, enabled = true): string | undefined {
  const { url } = useAnkhFile(picture && DRAWN.test(picture.type) ? picture : undefined, enabled);
  const blur = useThumbhash(picture?.thumbhash);
  return url ?? blur;
}

interface AnkhPictureProps {
  picture: PictureBody;
  className?: string;
  /** Keeps the picture's own proportions, up to this height. Otherwise it fills its box. */
  maxHeight?: string;
  /** Held back with the other media of the post that it's in, if that's a stranger's. Not for what only happens to be in one, such as an avatar. */
  gated?: boolean;
}

export function AnkhPicture({ picture, className, maxHeight, gated }: AnkhPictureProps) {
  const held = useMediaGate().active && gated;
  const { ref, inView } = useInView({ rootMargin: '600px' });
  const drawable = DRAWN.test(picture.type);
  const { url, isError } = useAnkhFile(picture, inView && drawable && !held);
  const blur = useThumbhash(picture.thumbhash);
  const size: CSSProperties = maxHeight ? { aspectRatio: `${picture.width} / ${picture.height}`, maxHeight } : {};
  if (held) return <HeldImage className={className} style={size} />;
  const style: CSSProperties = {
    ...(blur ? { backgroundImage: `url("${blur}")`, backgroundSize: 'cover' } : {}),
    ...size,
  };
  return (
    <div ref={ref} className={cn('relative overflow-hidden bg-muted', className)} style={style}>
      {url && <img src={url} alt={picture.alt ?? ''} decoding="async" className="absolute inset-0 size-full object-cover motion-safe:animate-in motion-safe:fade-in motion-safe:duration-200" />}
      {(isError || !drawable) && (
        <span className="absolute inset-0 flex items-center justify-center text-muted-foreground">
          <ImageOff className="size-5" aria-hidden />
        </span>
      )}
    </div>
  );
}
