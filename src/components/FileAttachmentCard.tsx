import { lazy, Suspense, useState, type ReactNode } from 'react';
import {
  Box, Download, File, FileArchive, FileAudio, FileCode, FileImage, FileSpreadsheet,
  FileText, FileType, FileVideo, Loader2, Presentation, Puzzle, Rotate3d,
} from 'lucide-react';
import { FormattedMessage, useIntl } from 'react-intl';

import { DecryptedImage } from '@/components/DecryptedImage';
import { useToast } from '@/hooks/useToast';
import { downloadDecryptedUrl, downloadUrl } from '@/lib/downloadFile';
import { companionEncryption } from '@/lib/encryptedFile';
import { formatBytes } from '@/lib/formatBytes';
import type { ImetaEntry } from '@/lib/imeta';
import { fileCategory, mimeFromExt, modelFormat, urlExtension, type FileCategory } from '@/lib/mediaUrls';
import { sanitizeUrl } from '@/lib/sanitizeUrl';
import { cn } from '@/lib/utils';

const ModelViewer = lazy(() => import('@/components/ModelViewer'));

const CATEGORY_ICONS: Record<FileCategory, typeof File> = {
  image: FileImage,
  video: FileVideo,
  audio: FileAudio,
  model: Box,
  pdf: FileText,
  text: FileCode,
  archive: FileArchive,
  document: FileText,
  spreadsheet: FileSpreadsheet,
  presentation: Presentation,
  font: FileType,
  webxdc: Puzzle,
  file: File,
};

interface FileAttachmentCardProps {
  url: string;
  imeta?: ImetaEntry;
  className?: string;
}

/** The last path segment of a URL, decoded, or `undefined`. */
function urlFilename(url: string): string | undefined {
  try {
    const segment = new URL(url).pathname.split('/').filter(Boolean).pop();
    return segment ? decodeURIComponent(segment) : undefined;
  } catch {
    return undefined;
  }
}

/** A short type label: the extension, else the MIME subtype. */
function typeLabel(ext: string | undefined, mime: string | undefined): string | undefined {
  if (ext) return ext.toUpperCase();
  const subtype = mime?.split('/')[1]?.split(/[;+]/)[0];
  return subtype?.replace(/^(x-|vnd\.)/, '').toUpperCase() || undefined;
}

/**
 * An attachment Ditto has no player for — or one, like a 3D model, that's
 * worth seeing before downloading. Shows the file's name, type, size and
 * summary from its imeta, its preview image when it has one, and saves it on
 * request. 3D models in a format three.js reads open in an interactive viewer,
 * but only on a tap: models run to tens of megabytes, too much to fetch for
 * everyone who scrolls past.
 */
export function FileAttachmentCard({ url, imeta, className }: FileAttachmentCardProps) {
  const intl = useIntl();
  const [viewing3d, setViewing3d] = useState(false);

  const safe = sanitizeUrl(url);
  if (!safe) return null;

  const ext = urlExtension(safe);
  const mime = imeta?.mime || (ext ? mimeFromExt(ext) : undefined);
  const format = modelFormat(mime);
  const encryption = imeta?.encryption;

  // A Blossom URL is a hash; the uploader's filename travels as `alt`.
  const name = imeta?.alt?.trim() || urlFilename(safe) || intl.formatMessage({ id: 'fileCard.untitled', defaultMessage: 'Attachment' });
  const declaredSize = imeta?.size ? Number(imeta.size) : undefined;
  const size = declaredSize && Number.isFinite(declaredSize) && declaredSize > 0 ? declaredSize : undefined;
  const preview = imeta?.thumbnail ? sanitizeUrl(imeta.thumbnail) : undefined;

  const download = async () => {
    const filename = name.includes('.') ? name : undefined;
    if (encryption) await downloadDecryptedUrl(safe, encryption, filename);
    else await downloadUrl(safe, filename);
  };

  return (
    <FileCardFrame className={className}>
      {viewing3d && format ? (
        <div className="relative" data-lightbox-no-swipe="">
          <Suspense
            fallback={
              <div className="flex aspect-[4/3] items-center justify-center bg-muted">
                <Loader2 className="size-6 animate-spin text-muted-foreground" />
              </div>
            }
          >
            <ModelViewer url={safe} format={format} encryption={encryption} />
          </Suspense>
          <DownloadButton
            name={name}
            onDownload={download}
            className="absolute right-3 top-3 z-10 bg-background/90 text-foreground shadow-sm backdrop-blur hover:bg-background"
          />
        </div>
      ) : (preview || format) ? (
        <div className="relative bg-muted">
          {preview ? (
            <DecryptedImage
              url={preview}
              encryption={encryption ? companionEncryption(encryption) : undefined}
              alt=""
              loading="lazy"
              decoding="async"
              className="block max-h-80 w-full object-contain"
            />
          ) : (
            <div className="flex aspect-[4/3] items-center justify-center">
              <Box className="size-16 text-muted-foreground/50" />
            </div>
          )}
          {format && (
            <button
              type="button"
              onClick={(e) => { e.stopPropagation(); setViewing3d(true); }}
              className="absolute inset-0 flex items-end justify-center p-4 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring"
              aria-label={intl.formatMessage({ id: 'fileCard.view3d', defaultMessage: 'View in 3D' })}
            >
              <span className="inline-flex items-center gap-2 rounded-full bg-background/90 px-4 py-2 text-sm font-medium shadow-sm backdrop-blur transition-colors hover:bg-background">
                <Rotate3d className="size-4" />
                <FormattedMessage id="fileCard.view3d" defaultMessage="View in 3D" />
                {size && <span className="text-muted-foreground tabular-nums">· {formatBytes(size)}</span>}
              </span>
            </button>
          )}
        </div>
      ) : null}

      {/* A viewable model is its own card; its download lives in the viewer. */}
      {!format && <FileRow name={name} ext={ext} mime={mime} size={size} summary={imeta?.summary} onDownload={download} />}
    </FileCardFrame>
  );
}

/** The frame around an attachment of either protocol. */
export function FileCardFrame({ className, children }: { className?: string; children: ReactNode }) {
  return (
    <div
      className={cn('my-2.5 w-full overflow-hidden rounded-xl border border-border-subtle bg-card whitespace-normal', className)}
      onClick={(e) => e.stopPropagation()}
    >
      {children}
    </div>
  );
}

interface FileRowProps {
  name: string;
  /** The extension that says what type it is, if it has one. */
  ext?: string;
  mime?: string;
  /** In bytes. */
  size?: number;
  summary?: string;
  /** Saves it, or throws. */
  onDownload: () => Promise<unknown>;
}

/** What an attachment is called and is, with a button that saves it. */
export function FileRow({ name, ext, mime, size, summary, onDownload }: FileRowProps) {
  const Icon = mime?.startsWith('image/') ? FileImage : CATEGORY_ICONS[fileCategory(mime)];
  const details = [typeLabel(ext, mime), size ? formatBytes(size) : undefined].filter(Boolean).join(' · ');
  return (
    <div className="flex items-center gap-3 px-4 py-3">
      <div className="flex size-10 shrink-0 items-center justify-center rounded-lg bg-secondary text-muted-foreground">
        <Icon className="size-5" />
      </div>
      <div className="min-w-0 flex-1">
        <p className="truncate text-sm font-medium" title={name}>{name}</p>
        {details && <p className="truncate text-xs text-muted-foreground tabular-nums">{details}</p>}
        {summary && (
          <p className="mt-1 line-clamp-2 break-words text-xs text-muted-foreground">{summary}</p>
        )}
      </div>
      <DownloadButton name={name} onDownload={onDownload} className="text-muted-foreground hover:bg-secondary hover:text-foreground" />
    </div>
  );
}

function DownloadButton({ name, onDownload, className }: Pick<FileRowProps, 'name' | 'onDownload'> & { className?: string }) {
  const intl = useIntl();
  const { toast } = useToast();
  const [downloading, setDownloading] = useState(false);

  const handleDownload = async (e: React.MouseEvent) => {
    e.stopPropagation();
    if (downloading) return;
    setDownloading(true);
    try {
      await onDownload();
    } catch {
      toast({
        title: intl.formatMessage({ id: 'fileCard.downloadFailed', defaultMessage: 'Download failed' }),
        variant: 'destructive',
      });
    } finally {
      setDownloading(false);
    }
  };

  return (
    <button
      type="button"
      onClick={handleDownload}
      disabled={downloading}
      aria-label={intl.formatMessage({ id: 'fileCard.download', defaultMessage: 'Download {name}' }, { name })}
      className={cn(
        'flex size-10 shrink-0 items-center justify-center rounded-full transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:opacity-50',
        className,
      )}
    >
      {downloading ? <Loader2 className="size-5 animate-spin" /> : <Download className="size-5" />}
    </button>
  );
}
