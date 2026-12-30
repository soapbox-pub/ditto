import type { NostrEvent } from '@nostrify/nostrify';
import { useNostr } from '@nostrify/react';
import { useQuery } from '@tanstack/react-query';
import { ChevronLeft, ChevronRight, ExternalLink, GitFork, Globe, Package, Shield, X } from 'lucide-react';
import * as nip19 from '@/lib/nip19';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { FormattedMessage, useIntl } from 'react-intl';
import { Link } from 'react-router-dom';

import { ReleaseNotesPreview } from '@/components/ReleaseNotesPreview';
import { openUrl } from '@/lib/downloadFile';
import { sanitizeUrl } from '@/lib/sanitizeUrl';
import { Badge } from '@/components/ui/badge';
import { badgeVariants } from '@/components/ui/badge-variants';
import { cn } from '@/lib/utils';
import { Button } from '@/components/ui/button';
import { Dialog, DialogOverlay, DialogPortal } from '@/components/ui/dialog';
import * as DialogPrimitive from '@radix-ui/react-dialog';
import { Skeleton } from '@/components/ui/skeleton';
import { GatedImg } from '@/components/MediaGate';

/** Get a tag value by name. */
function getTag(tags: string[][], name: string): string | undefined {
  return tags.find(([n]) => n === name)?.[1];
}

/** Get all values for a tag name. */
function getAllTags(tags: string[][], name: string): string[] {
  return tags.filter(([n]) => n === name).map(([, v]) => v);
}

/** Map platform identifiers to readable labels. */
function formatPlatform(platform: string): string {
  const map: Record<string, string> = {
    'android-arm64-v8a': 'Android',
    'android-armeabi-v7a': 'Android',
    'android-x86': 'Android',
    'android-x86_64': 'Android',
    'darwin-arm64': 'macOS',
    'darwin-x86_64': 'macOS',
    'linux-aarch64': 'Linux',
    'linux-x86_64': 'Linux',
    'linux-armv7l': 'Linux',
    'linux-riscv64': 'Linux',
    'windows-aarch64': 'Windows',
    'windows-x86_64': 'Windows',
    'ios-arm64': 'iOS',
    'web': 'Web',
  };
  return map[platform] || platform;
}

/** Deduplicate platform labels. */
function getUniquePlatforms(platforms: string[]): string[] {
  return [...new Set(platforms.map(formatPlatform))];
}

/** Hook to fetch the latest release for an app from the zapstore relay. */
function useLatestRelease(appIdentifier: string | undefined, appPubkey: string | undefined) {
  const { nostr } = useNostr();

  return useQuery<NostrEvent | null>({
    queryKey: ['zapstore-release', appIdentifier, appPubkey],
    queryFn: async ({ signal }) => {
      if (!appIdentifier || !appPubkey) return null;

      try {
        const querySignal = AbortSignal.any([signal, AbortSignal.timeout(5000)]);
        const events = await nostr.query(
          [{ kinds: [30063], authors: [appPubkey], '#i': [appIdentifier], limit: 5 }],
          { signal: querySignal },
        );

        if (events.length === 0) return null;
        events.sort((a, b) => b.created_at - a.created_at);

        // Find the latest "main" channel release, or just the latest
        const mainRelease = events.find((e) => {
          const channel = getTag(e.tags, 'c');
          return !channel || channel === 'main';
        });

        return mainRelease || events[0];
      } catch {
        return null;
      }
    },
    enabled: !!appIdentifier && !!appPubkey,
    staleTime: 5 * 60 * 1000,
  });
}

/** Lightbox modal for viewing screenshots at full size with navigation. */
function ScreenshotLightbox({
  images,
  initialIndex,
  open,
  onOpenChange,
}: {
  images: string[];
  initialIndex: number;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const intl = useIntl();
  const [index, setIndex] = useState(initialIndex);

  // Reset index when lightbox opens with a new image.
  useEffect(() => {
    if (open) setIndex(initialIndex);
  }, [open, initialIndex]);

  const prev = useCallback(() => setIndex((i) => (i > 0 ? i - 1 : images.length - 1)), [images.length]);
  const next = useCallback(() => setIndex((i) => (i < images.length - 1 ? i + 1 : 0)), [images.length]);

  // Keyboard navigation.
  useEffect(() => {
    if (!open) return;
    const handler = (e: KeyboardEvent) => {
      if (e.key === 'ArrowLeft') prev();
      else if (e.key === 'ArrowRight') next();
    };
    window.addEventListener('keydown', handler);
    return () => window.removeEventListener('keydown', handler);
  }, [open, prev, next]);

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogPortal>
        <DialogOverlay className="bg-black/80" />
        <DialogPrimitive.Content
          className="fixed inset-0 z-[250] flex items-center justify-center focus:outline-none"
          onClick={() => onOpenChange(false)}
          aria-label={intl.formatMessage({ id: 'softwareApp.screenshotViewer', defaultMessage: 'Screenshot viewer' })}
        >
          {/* Close button */}
          <button
            onClick={(e) => { e.stopPropagation(); onOpenChange(false); }}
            className="absolute top-4 right-4 z-10 rounded-full bg-black/50 p-2 text-white/80 hover:text-white transition-colors hover:bg-black/70"
            aria-label={intl.formatMessage({ id: 'softwareApp.close', defaultMessage: 'Close' })}
          >
            <X className="size-5" />
          </button>

          {/* Previous button */}
          {images.length > 1 && (
            <button
              onClick={(e) => { e.stopPropagation(); prev(); }}
              className="absolute left-4 z-10 rounded-full bg-black/50 p-2 text-white/80 hover:text-white transition-colors hover:bg-black/70"
              aria-label={intl.formatMessage({ id: 'softwareApp.previousScreenshot', defaultMessage: 'Previous screenshot' })}
            >
              <ChevronLeft className="size-6" />
            </button>
          )}

          {/* Image */}
          <GatedImg
            src={images[index]}
            alt={intl.formatMessage({ id: 'softwareApp.screenshotAlt', defaultMessage: 'Screenshot {index} of {total}' }, { index: index + 1, total: images.length })}
            className="max-h-[90vh] max-w-[90vw] rounded-lg object-contain shadow-2xl select-none"
            onClick={(e) => e.stopPropagation()}
            draggable={false}
            decoding="async"
          />

          {/* Next button */}
          {images.length > 1 && (
            <button
              onClick={(e) => { e.stopPropagation(); next(); }}
              className="absolute right-4 z-10 rounded-full bg-black/50 p-2 text-white/80 hover:text-white transition-colors hover:bg-black/70"
              aria-label={intl.formatMessage({ id: 'softwareApp.nextScreenshot', defaultMessage: 'Next screenshot' })}
            >
              <ChevronRight className="size-6" />
            </button>
          )}

          {/* Dot indicators */}
          {images.length > 1 && (
            <div className="absolute bottom-6 flex gap-1.5" onClick={(e) => e.stopPropagation()}>
              {images.map((_, i) => (
                <button
                  key={i}
                  onClick={() => setIndex(i)}
                  className={`size-2 rounded-full transition-colors ${
                    i === index ? 'bg-white' : 'bg-white/40 hover:bg-white/60'
                  }`}
                  aria-label={intl.formatMessage({ id: 'softwareApp.goToScreenshot', defaultMessage: 'Go to screenshot {index}' }, { index: i + 1 })}
                />
              ))}
            </div>
          )}
        </DialogPrimitive.Content>
      </DialogPortal>
    </Dialog>
  );
}

/** Horizontally scrollable screenshot strip with click-to-open lightbox. */
function ScreenshotStrip({ images, maxHeight, maxCount }: { images: string[]; maxHeight: string; maxCount?: number }) {
  const intl = useIntl();
  const [lightboxOpen, setLightboxOpen] = useState(false);
  const [lightboxIndex, setLightboxIndex] = useState(0);
  const displayImages = maxCount ? images.slice(0, maxCount) : images;

  return (
    <>
      <div className="flex gap-2.5 overflow-x-auto pb-1.5 -mx-1 px-1 scrollbar-none">
        {displayImages.map((url, i) => (
          <button
            key={url}
            type="button"
            className="shrink-0 cursor-pointer rounded-xl overflow-hidden focus:outline-none focus-visible:ring-2 focus-visible:ring-primary transition-transform hover:scale-[1.02] active:scale-[0.98]"
            onClick={(e) => {
              e.stopPropagation();
              setLightboxIndex(i);
              setLightboxOpen(true);
            }}
            aria-label={intl.formatMessage({ id: 'softwareApp.viewScreenshot', defaultMessage: 'View screenshot {index}' }, { index: i + 1 })}
          >
            <GatedImg
              src={url}
              alt=""
              className={`${maxHeight} rounded-xl object-cover shadow-sm`}
              loading="lazy"
              onError={(e) => {
                (e.currentTarget.parentElement as HTMLElement).style.display = 'none';
              }}
              decoding="async"
            />
          </button>
        ))}
      </div>

      <ScreenshotLightbox
        images={images}
        initialIndex={lightboxIndex}
        open={lightboxOpen}
        onOpenChange={setLightboxOpen}
      />
    </>
  );
}

interface SoftwareAppContentProps {
  event: NostrEvent;
  /** If true, show compact preview (used in NoteCard feed). */
  compact?: boolean;
}

/** Renders a kind 32267 software app event, published by Zapstore, ngit, and others. */
export function SoftwareAppContent({ event, compact }: SoftwareAppContentProps) {
  const intl = useIntl();
  const name = getTag(event.tags, 'name') || getTag(event.tags, 'd') || intl.formatMessage({ id: 'softwareApp.unknownApp', defaultMessage: 'Unknown App' });
  const summary = getTag(event.tags, 'summary');
  const icon = sanitizeUrl(getTag(event.tags, 'icon'));
  const images = getAllTags(event.tags, 'image').map(sanitizeUrl).filter((url): url is string => !!url);
  const platforms = getAllTags(event.tags, 'f');
  const uniquePlatforms = useMemo(() => getUniquePlatforms(platforms), [platforms]);
  const hashtags = getAllTags(event.tags, 't');
  const websiteUrl = sanitizeUrl(getTag(event.tags, 'url'));
  const repoUrl = sanitizeUrl(getTag(event.tags, 'repository'));
  const license = getTag(event.tags, 'license');
  const appId = getTag(event.tags, 'd');

  const { data: latestRelease } = useLatestRelease(appId, event.pubkey);
  const latestVersion = latestRelease ? getTag(latestRelease.tags, 'version') : undefined;
  const latestReleasePath = latestRelease
    ? `/${nip19.naddrEncode({ kind: latestRelease.kind, pubkey: latestRelease.pubkey, identifier: getTag(latestRelease.tags, 'd') ?? '' })}`
    : undefined;

  // Zapstore only distributes Android apps.
  const isOnZapstore = platforms.some((f) => f.startsWith('android-'));

  const description = event.content;

  if (compact) {
    return (
      <div className="space-y-2.5">
        {/* Header: icon + name + summary */}
        <div className="flex items-start gap-3">
          {icon ? (
            <GatedImg
              src={icon}
              alt={name}
              className="size-12 rounded-xl object-cover shrink-0 shadow-sm"
              loading="lazy"
              onError={(e) => {
                (e.currentTarget as HTMLElement).style.display = 'none';
              }}
              decoding="async"
            />
          ) : (
            <div className="size-12 rounded-xl bg-primary/10 flex items-center justify-center shrink-0">
              <Package className="size-6 text-primary/50" />
            </div>
          )}

          <div className="flex-1 min-w-0">
            <h3 className="font-semibold text-[15px] leading-snug">{name}</h3>
            {summary && (
              <p className="text-sm text-muted-foreground line-clamp-2 mt-0.5">{summary}</p>
            )}
          </div>
        </div>

        {/* Meta row: platforms + version + license */}
        <div className="flex items-center gap-2 flex-wrap">
          {uniquePlatforms.map((p) => (
            <Badge key={p} variant="secondary" className="text-xs px-2 py-0">
              {p}
            </Badge>
          ))}
          {latestVersion && (
            <span className="text-xs text-muted-foreground">v{latestVersion}</span>
          )}
          {license && (
            <span className="flex items-center gap-1 text-xs text-muted-foreground">
              <Shield className="size-3" />
              {license}
            </span>
          )}
        </div>

        {/* Screenshot strip */}
        {images.length > 0 && (
          <ScreenshotStrip images={images} maxHeight="h-36" maxCount={3} />
        )}

        {/* Tags */}
        {hashtags.length > 0 && (
          <div className="flex flex-wrap gap-1.5">
            {hashtags.slice(0, 6).map((tag) => (
              <Link
                key={tag}
                to={`/t/${encodeURIComponent(tag)}`}
                className="text-xs text-primary hover:underline"
                onClick={(e) => e.stopPropagation()}
              >
                #{tag}
              </Link>
            ))}
          </div>
        )}
      </div>
    );
  }

  // Full detail view
  return (
    <div className="space-y-4">
      {/* Header: icon + name + summary */}
      <div className="flex items-start gap-4">
        {icon ? (
          <GatedImg
            src={icon}
            alt={name}
            className="size-16 rounded-2xl object-cover shrink-0 shadow-md"
            loading="lazy"
            onError={(e) => {
              (e.currentTarget as HTMLElement).style.display = 'none';
            }}
            decoding="async"
          />
        ) : (
          <div className="size-16 rounded-2xl bg-primary/10 flex items-center justify-center shrink-0">
            <Package className="size-8 text-primary/50" />
          </div>
        )}

        <div className="flex-1 min-w-0">
          <h2 className="text-xl font-bold leading-snug">{name}</h2>
          {summary && (
            <p className="text-sm text-muted-foreground mt-0.5">{summary}</p>
          )}

          {/* Meta row */}
          <div className="flex items-center gap-2 flex-wrap mt-2">
            {uniquePlatforms.map((p) => (
              <Badge key={p} variant="secondary" className="text-xs px-2 py-0">
                {p}
              </Badge>
            ))}
            {latestVersion && latestReleasePath && (
              <Link
                to={latestReleasePath}
                onClick={(e) => e.stopPropagation()}
                className={cn(badgeVariants({ variant: 'outline' }), 'text-xs px-2 py-0 hover:bg-secondary')}
              >
                v{latestVersion}
              </Link>
            )}
            {license && (
              <span className="flex items-center gap-1 text-xs text-muted-foreground">
                <Shield className="size-3" />
                {license}
              </span>
            )}
          </div>
        </div>
      </div>

      {/* Action buttons */}
      <div className="flex items-center gap-2">
        {websiteUrl && (
          <Button
            size="sm"
            variant="outline"
            className="gap-1.5"
            onClick={(e) => { e.stopPropagation(); void openUrl(websiteUrl); }}
          >
            <Globe className="size-3.5" />
            <FormattedMessage id="softwareApp.website" defaultMessage="Website" />
          </Button>
        )}
        {repoUrl && (
          <Button
            size="sm"
            variant="outline"
            className="gap-1.5"
            onClick={(e) => { e.stopPropagation(); void openUrl(repoUrl); }}
          >
            <GitFork className="size-3.5" />
            <FormattedMessage id="softwareApp.source" defaultMessage="Source" />
          </Button>
        )}
        {appId && isOnZapstore && (
          <Button
            size="sm"
            variant="outline"
            className="gap-1.5"
            onClick={(e) => {
              e.stopPropagation();
              void openUrl(`https://zapstore.dev/apps/${encodeURIComponent(appId)}`);
            }}
          >
            <ExternalLink className="size-3.5" />
            Zapstore
          </Button>
        )}
      </div>

      {/* Description */}
      {description && (
        <p className="text-[15px] leading-relaxed whitespace-pre-wrap break-words">
          {description}
        </p>
      )}

      {/* Screenshot gallery */}
      {images.length > 0 && (
        <ScreenshotStrip images={images} maxHeight="h-52" />
      )}

      {/* Release notes */}
      {latestRelease && latestRelease.content && latestReleasePath && (
        <Link
          to={latestReleasePath}
          onClick={(e) => e.stopPropagation()}
          className="block inset-well p-3 space-y-1.5 hover:bg-secondary/70 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          <div className="flex items-center gap-2 text-sm font-medium">
            <Package className="size-4 text-primary" />
            <span><FormattedMessage id="softwareApp.release" defaultMessage="Release {version}" values={{ version: latestVersion }} /></span>
          </div>
          <ReleaseNotesPreview notes={latestRelease.content} className="line-clamp-6" />
        </Link>
      )}

      {/* Tags */}
      {hashtags.length > 0 && (
        <div className="flex flex-wrap gap-1.5">
          {hashtags.map((tag) => (
            <Link
              key={tag}
              to={`/t/${encodeURIComponent(tag)}`}
              className="text-xs text-primary hover:underline"
              onClick={(e) => e.stopPropagation()}
            >
              #{tag}
            </Link>
          ))}
        </div>
      )}
    </div>
  );
}

/** Skeleton loading state for SoftwareAppContent. */
export function SoftwareAppSkeleton() {
  return (
    <div className="mt-3 space-y-4">
      <div className="flex items-start gap-4">
        <Skeleton className="size-16 rounded-2xl shrink-0" />
        <div className="flex-1 space-y-2">
          <Skeleton className="h-5 w-32" />
          <Skeleton className="h-4 w-48" />
          <div className="flex gap-2">
            <Skeleton className="h-5 w-16 rounded-full" />
            <Skeleton className="h-5 w-14 rounded-full" />
          </div>
        </div>
      </div>
      <div className="flex gap-2">
        <Skeleton className="h-8 w-24 rounded-md" />
        <Skeleton className="h-8 w-20 rounded-md" />
      </div>
      <div className="space-y-1.5">
        <Skeleton className="h-4 w-full" />
        <Skeleton className="h-4 w-4/5" />
        <Skeleton className="h-4 w-3/5" />
      </div>
    </div>
  );
}
