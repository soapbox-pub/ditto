// What a record has attached. Pictures load unasked, being small by
// definition; videos, sounds and files only when someone asks for them.

import { Download, FileText, Loader2, Music, Play, X } from 'lucide-react';
import { useState } from 'react';
import { FormattedMessage, useIntl } from 'react-intl';

import { Dialog, DialogContent, DialogTitle } from '@/components/ui/dialog';
import { downloadBinaryFile, inertFilename } from '@/lib/downloadFile';
import { cn } from '@/lib/utils';
import { toast } from '@/hooks/useToast';

import { engine } from '../engine';
import type { MediaBody, PictureBody } from '../lib/bodies';
import { AnkhPicture, useAnkhFile } from './AnkhPicture';

type Of<V extends MediaBody['variant']> = Extract<MediaBody, { variant: V }>;

const FRAME = 'rounded-2xl border border-border-subtle';

/** Larger ones are opened only as they are in the feed, to spare a phone's data. */
const MAX_FULL_BYTES = 20 * 1024 * 1024;

function FullPicture({ picture }: { picture: PictureBody }) {
  const full = picture.full && picture.full.size <= MAX_FULL_BYTES ? picture.full : undefined;
  const small = useAnkhFile(picture);
  const large = useAnkhFile(full);
  const url = large.url ?? small.url;
  return url ? <img src={url} alt={picture.alt ?? ''} className="max-h-[85dvh] max-w-full mx-auto object-contain" /> : <Loader2 className="size-6 animate-spin text-white mx-auto" />;
}

function Gallery({ pictures }: { pictures: PictureBody[] }) {
  const intl = useIntl();
  const [open, setOpen] = useState<number>();
  const shown = pictures.slice(0, 4);
  const label = (picture: PictureBody, i: number) => picture.alt || intl.formatMessage({ id: 'ankh.media.openPicture', defaultMessage: 'Open picture {number}' }, { number: i + 1 });
  const at = open ?? 0;

  return (
    <>
      <div className={cn(shown.length > 1 && 'grid grid-cols-2 gap-0.5 overflow-hidden', shown.length > 1 && FRAME)}>
        {shown.map((picture, i) => (
          <button
            key={picture.cid}
            type="button"
            aria-label={label(picture, i)}
            onClick={(e) => {
              e.stopPropagation();
              setOpen(i);
            }}
            className={cn('relative block w-full focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring', shown.length === 3 && i === 0 && 'row-span-2')}
          >
            {shown.length === 1
              ? <AnkhPicture picture={picture} maxHeight="70dvh" className={cn('w-full', FRAME)} />
              : <AnkhPicture picture={picture} className={cn('w-full', shown.length === 3 && i === 0 ? 'h-full' : 'aspect-square')} />}
            {i === shown.length - 1 && pictures.length > shown.length && (
              <span className="absolute inset-0 flex items-center justify-center bg-black/50 text-white text-xl font-bold">+{pictures.length - shown.length}</span>
            )}
          </button>
        ))}
      </div>
      <Dialog open={open !== undefined} onOpenChange={(next) => !next && setOpen(undefined)}>
        <DialogContent
          onClick={(e) => e.stopPropagation()}
          onKeyDown={(e) => {
            if (e.key === 'ArrowRight') setOpen((at + 1) % pictures.length);
            if (e.key === 'ArrowLeft') setOpen((at + pictures.length - 1) % pictures.length);
          }}
          className="max-w-5xl border-0 bg-black/90 p-2 text-white"
        >
          <DialogTitle className="sr-only"><FormattedMessage id="ankh.media.picture" defaultMessage="Picture" /></DialogTitle>
          {open !== undefined && pictures[at] && <FullPicture key={at} picture={pictures[at]} />}
          {pictures.length > 1 && (
            <div className="flex justify-center gap-2">
              {pictures.map((picture, i) => (
                <button key={picture.cid} type="button" aria-label={label(picture, i)} aria-current={i === at} onClick={() => setOpen(i)} className="p-1.5">
                  <span className={cn('block size-2 rounded-full', i === at ? 'bg-white' : 'bg-white/40')} />
                </button>
              ))}
            </div>
          )}
          {pictures[at]?.alt && <p className="px-2 text-center text-sm text-white/80">{pictures[at].alt}</p>}
        </DialogContent>
      </Dialog>
    </>
  );
}

const duration = (ms: number) => {
  const s = Math.round(ms / 1000);
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
};

function Failed() {
  return <p className="flex items-center justify-center gap-2 p-4 text-sm text-muted-foreground"><X className="size-4" /><FormattedMessage id="ankh.media.failed" defaultMessage="This file could not be loaded." /></p>;
}

function Video({ video }: { video: Of<'video'> }) {
  const intl = useIntl();
  const [asked, setAsked] = useState(false);
  const { url, isError } = useAnkhFile(video, asked);
  if (isError) return <Failed />;
  if (url) return <video src={url} controls autoPlay playsInline loop={video.loop} aria-label={video.alt} onClick={(e) => e.stopPropagation()} className={cn('w-full max-h-[70dvh] bg-black', FRAME)} />;
  return (
    <button
      type="button"
      aria-label={intl.formatMessage({ id: 'ankh.media.playVideo', defaultMessage: 'Play video' })}
      onClick={(e) => {
        e.stopPropagation();
        setAsked(true);
      }}
      className="relative block w-full focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring rounded-2xl"
    >
      <AnkhPicture picture={video.poster} maxHeight="70dvh" className={cn('w-full', FRAME)} />
      <span className="absolute inset-0 flex items-center justify-center">
        <span className="flex size-14 items-center justify-center rounded-full bg-black/60 text-white">
          {asked ? <Loader2 className="size-6 animate-spin" /> : <Play className="size-6 translate-x-0.5 fill-current" />}
        </span>
      </span>
      <span className="absolute bottom-2 right-2 rounded bg-black/80 px-1.5 py-0.5 text-[10px] font-medium text-white">{duration(video.durationMs)}</span>
    </button>
  );
}

function Sound({ sound }: { sound: Of<'audio'> }) {
  const [asked, setAsked] = useState(false);
  const { url, isError } = useAnkhFile(sound, asked);
  if (isError) return <Failed />;
  if (url) return <audio src={url} controls autoPlay aria-label={sound.alt} onClick={(e) => e.stopPropagation()} className="w-full" />;
  return (
    <button
      type="button"
      onClick={(e) => {
        e.stopPropagation();
        setAsked(true);
      }}
      className="object-card flex w-full items-center gap-3 p-3 text-left text-sm hover:bg-secondary/70"
    >
      {asked ? <Loader2 className="size-5 animate-spin" /> : <Music className="size-5 text-primary" />}
      <span className="min-w-0 flex-1 truncate">{sound.alt || <FormattedMessage id="ankh.media.sound" defaultMessage="Sound" />}</span>
      <span className="text-xs text-muted-foreground">{duration(sound.durationMs)}</span>
    </button>
  );
}

function Attachment({ file }: { file: Of<'file'> }) {
  const intl = useIntl();
  const [busy, setBusy] = useState(false);
  const save = async () => {
    setBusy(true);
    try {
      const { variant: _variant, name, alt: _alt, ...ref } = file;
      const blob = await engine.file(ref);
      await downloadBinaryFile(inertFilename(name), new Uint8Array(await blob.arrayBuffer()));
    } catch {
      toast({ title: intl.formatMessage({ id: 'ankh.media.failed', defaultMessage: 'This file could not be loaded.' }), variant: 'destructive' });
    } finally {
      setBusy(false);
    }
  };
  return (
    <button
      type="button"
      disabled={busy}
      onClick={(e) => {
        e.stopPropagation();
        void save();
      }}
      className="object-card flex w-full items-center gap-3 p-3 text-left text-sm hover:bg-secondary/70"
    >
      <FileText className="size-5 text-primary" />
      <span className="min-w-0 flex-1 truncate">{file.name}</span>
      <span className="text-xs text-muted-foreground">
        {intl.formatNumber(Math.max(1, Math.round(file.size / 1024)), { style: 'unit', unit: 'kilobyte', unitDisplay: 'short' })}
      </span>
      {busy ? <Loader2 className="size-4 animate-spin" /> : <Download className="size-4 text-muted-foreground" />}
    </button>
  );
}

export function AnkhMedia({ media }: { media: MediaBody[] }) {
  const pictures = media.filter((m): m is Of<'image'> => m.variant === 'image');
  return (
    <div className="mt-2 space-y-2">
      {pictures.length > 0 && <Gallery pictures={pictures} />}
      {media.map((m) => {
        switch (m.variant) {
          case 'video': return <Video key={m.cid} video={m} />;
          case 'audio': return <Sound key={m.cid} sound={m} />;
          case 'file': return <Attachment key={m.cid} file={m} />;
          default: return null;
        }
      })}
    </div>
  );
}
