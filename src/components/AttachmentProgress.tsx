import { useEffect, useState } from 'react';
import { FileIcon, Film, ImageIcon, Loader2 } from 'lucide-react';
import { FormattedMessage } from 'react-intl';

import { cn } from '@/lib/utils';

/** Where a picked file is on its way to being attached. */
export type AttachmentStage =
  /** A photo being converted or resized. */
  | { step: 'preparing' }
  /** A video being compressed; `progress` runs 0–1. */
  | { step: 'compressing'; progress: number }
  | { step: 'uploading' };

/** What's happening to a file, in words. */
export function AttachmentStageLabel({ stage }: { stage: AttachmentStage }) {
  switch (stage.step) {
    case 'preparing':
      return <FormattedMessage id="upload.preparingPhoto" defaultMessage="Preparing photo…" />;
    case 'compressing':
      return (
        <FormattedMessage
          id="compose.compressingVideo"
          defaultMessage="Compressing video… {progress, number, percent}"
          values={{ progress: stage.progress }}
        />
      );
    case 'uploading':
      return <FormattedMessage id="upload.uploading" defaultMessage="Uploading…" />;
  }
}

/** Spinner and label for uploaders that take one image at a time. */
export function UploadStatus({ preparing, className }: { preparing: boolean; className?: string }) {
  return (
    <div role="status" className={cn('flex items-center gap-2 text-xs text-muted-foreground', className)}>
      <Loader2 className="size-3.5 animate-spin" />
      <AttachmentStageLabel stage={{ step: preparing ? 'preparing' : 'uploading' }} />
    </div>
  );
}

/** A file on its way into a post: what it is and what's happening to it. */
export function AttachmentProgress({ file, stage }: { file: File; stage: AttachmentStage }) {
  return (
    <div className="inset-well flex items-center gap-3 rounded-xl p-2 pr-3 motion-safe:animate-in motion-safe:fade-in-0 motion-safe:duration-150">
      <Thumbnail file={file} />
      <div className="min-w-0 flex-1">
        <p className="truncate text-sm">{file.name}</p>
        <p role="status" className="text-xs tabular-nums text-muted-foreground">
          <AttachmentStageLabel stage={stage} />
        </p>
      </div>
      <Loader2 className="size-5 shrink-0 animate-spin text-primary" />
    </div>
  );
}

/** The picked image itself, or an icon when the browser can't draw the file (HEIC, documents). */
function Thumbnail({ file }: { file: File }) {
  const [url, setUrl] = useState<string>();

  useEffect(() => {
    if (!file.type.startsWith('image/')) return;
    const objectUrl = URL.createObjectURL(file);
    setUrl(objectUrl);
    return () => {
      URL.revokeObjectURL(objectUrl);
      setUrl(undefined);
    };
  }, [file]);

  if (url) {
    return <img src={url} alt="" onError={() => setUrl(undefined)} className="size-10 shrink-0 rounded-lg object-cover" />;
  }

  const Icon = file.type.startsWith('image/') ? ImageIcon : file.type.startsWith('video/') ? Film : FileIcon;
  return (
    <div className="flex size-10 shrink-0 items-center justify-center rounded-lg bg-primary/10 text-primary">
      <Icon className="size-5" />
    </div>
  );
}
