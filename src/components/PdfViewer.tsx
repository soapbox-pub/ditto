/**
 * PDF reader launched from a "Read" button. Clicking opens a full-screen dialog
 * containing the reader: a toolbar (open externally, download) above the
 * embedded PDF.
 *
 * The file is fetched, checked for a PDF signature, and shown from a local
 * `blob:` URL in the browser's built-in viewer (see `PdfFrame`).
 *
 * The `url` passed here MUST already be sanitized (https-only) by the caller —
 * see `parsePublication()` / `sanitizeUrl()`.
 */

import { useEffect, useState, type ReactNode } from 'react';
import { FormattedMessage, useIntl } from 'react-intl';
import { ExternalLink, Download, FileText, BookOpen } from 'lucide-react';
import { Capacitor } from '@capacitor/core';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogTitle, DialogTrigger } from '@/components/ui/dialog';
import { Skeleton } from '@/components/ui/skeleton';
import { openUrl } from '@/lib/downloadFile';
import { readCapped } from '@/lib/encryptedFile';
import { cn } from '@/lib/utils';

interface PdfViewerProps {
  /** Sanitized https PDF URL. */
  url: string;
  /** Accessible title / filename base for the document. */
  title: string;
  /** Text for the launch button (e.g. "Read eBook", "Read Issue"). */
  label?: string;
  className?: string;
}

/** Largest PDF to hold in memory. Anything bigger is opened externally. */
const MAX_PDF_BYTES = 200 * 1024 * 1024;

/** Whether the bytes carry a PDF signature. Readers accept it anywhere in the first 1024 bytes. */
function isPdf(bytes: ArrayBuffer): boolean {
  const head = new Uint8Array(bytes, 0, Math.min(bytes.byteLength, 1024));
  return new TextDecoder('latin1').decode(head).includes('%PDF-');
}

/** Fetch a PDF into a blob URL typed `application/pdf`. Throws if it isn't one. */
async function loadPdf(url: string, signal: AbortSignal): Promise<string> {
  const res = await fetch(url, { signal, referrerPolicy: 'no-referrer' });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  const bytes = await readCapped(res, MAX_PDF_BYTES);
  if (!isPdf(bytes)) throw new Error('Not a PDF');
  signal.throwIfAborted();
  return URL.createObjectURL(new Blob([bytes], { type: 'application/pdf' }));
}

/** The actual embedded PDF frame. Kept as a component so it can be reused in the dialog. */
function PdfFrame({ url, title, className }: { url: string; title: string; className?: string }) {
  const intl = useIntl();
  // Keyed by source so a changed `url` never shows the previous document.
  const [result, setResult] = useState<{ source: string; blobUrl?: string }>();

  useEffect(() => {
    const controller = new AbortController();
    let blobUrl: string | undefined;

    loadPdf(url, controller.signal).then(
      (loaded) => {
        if (controller.signal.aborted) {
          URL.revokeObjectURL(loaded);
          return;
        }
        blobUrl = loaded;
        setResult({ source: url, blobUrl });
      },
      () => {
        // Not a PDF, too large, or a host that doesn't allow cross-origin reads.
        if (!controller.signal.aborted) setResult({ source: url });
      },
    );

    return () => {
      controller.abort();
      if (blobUrl) URL.revokeObjectURL(blobUrl);
    };
  }, [url]);

  if (result?.source !== url) {
    return (
      <div className={cn('w-full p-4', className)} aria-busy="true">
        <Skeleton className="size-full" />
      </div>
    );
  }

  const fallback = (
    <div className="flex h-full flex-col items-center justify-center gap-4 bg-muted/30 p-6 text-center">
      <FileText className="size-10 text-muted-foreground" aria-hidden="true" />
      <p className="max-w-xs text-sm text-muted-foreground">
        <FormattedMessage id="pdfViewer.cannotDisplay" defaultMessage="This PDF can't be displayed inline." />
      </p>
      <Button variant="outline" onClick={() => void openUrl(url)}>
        <ExternalLink className="mr-2 size-4" />
        {intl.formatMessage({ id: 'pdfViewer.openInNewTab', defaultMessage: 'Open PDF in new tab' })}
      </Button>
    </div>
  );

  if (!result.blobUrl) return <div className={cn('w-full', className)}>{fallback}</div>;

  // Never point this at the remote URL. Despite `type="application/pdf"`,
  // browsers run an HTML response as a document, so a publisher could show a
  // fake login inside the reader. A blob's type is fixed by us, and the app CSP
  // only allows `object-src blob:` (Chromium checks `frame-src` too; see index.html).
  return (
    <object
      data={result.blobUrl}
      type="application/pdf"
      title={title}
      aria-label={title}
      className={cn('w-full border-0 bg-muted', className)}
    >
      {fallback}
    </object>
  );
}

interface PdfReaderDialogProps {
  /** Sanitized https PDF URL. */
  url: string;
  title: string;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  /** Optional trigger element (rendered via DialogTrigger asChild). */
  trigger?: ReactNode;
}

/** Full-screen reader dialog: a toolbar (open externally, download) above the embedded PDF. */
export function PdfReaderDialog({ url, title, open, onOpenChange, trigger }: PdfReaderDialogProps) {
  const intl = useIntl();
  const filename = /\.pdf($|\?)/i.test(url) ? undefined : `${title}.pdf`;

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      {trigger && <DialogTrigger asChild>{trigger}</DialogTrigger>}

      <DialogContent
        className="flex h-[95dvh] w-screen max-w-none flex-col gap-0 rounded-none border-0 p-0 sm:h-[95vh] sm:w-[95vw] sm:max-w-[95vw] sm:rounded-xl"
        onOpenAutoFocus={(e) => e.preventDefault()}
      >
        <div className="flex items-center gap-2 border-b bg-background px-4 py-3 pr-14">
          <FileText className="size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
          <DialogTitle className="truncate text-base">{title}</DialogTitle>
          <div className="ml-auto flex items-center gap-1">
            <Button
              variant="ghost"
              size="icon"
              onClick={() => void openUrl(url)}
              aria-label={intl.formatMessage({ id: 'pdfViewer.openInNewTab', defaultMessage: 'Open PDF in new tab' })}
            >
              <ExternalLink className="size-4" />
            </Button>
            <Button asChild variant="ghost" size="icon" aria-label={intl.formatMessage({ id: 'pdfViewer.download', defaultMessage: 'Download PDF' })}>
              <a href={url} download={filename} target="_blank" rel="noopener noreferrer">
                <Download className="size-4" />
              </a>
            </Button>
          </div>
        </div>
        <PdfFrame url={url} title={title} className="min-h-0 flex-1" />
      </DialogContent>
    </Dialog>
  );
}

export function PdfViewer({ url, title, label: labelProp, className }: PdfViewerProps) {
  const intl = useIntl();
  const label = labelProp ?? intl.formatMessage({ id: 'pdfViewer.read', defaultMessage: 'Read' });
  const [open, setOpen] = useState(false);

  // On native the inline WebView PDF experience is inconsistent; the "Read"
  // button opens the PDF in the device's viewer directly.
  if (Capacitor.isNativePlatform()) {
    return (
      <Button className={className} onClick={() => void openUrl(url)}>
        <BookOpen className="mr-2 size-4" />
        {label}
      </Button>
    );
  }

  return (
    <PdfReaderDialog
      url={url}
      title={title}
      open={open}
      onOpenChange={setOpen}
      trigger={
        <Button className={className}>
          <BookOpen className="mr-2 size-4" />
          {label}
        </Button>
      }
    />
  );
}
