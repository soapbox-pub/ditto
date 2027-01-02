// What a record has attached, in the gallery, players and cards that Nostr's
// posts have. Pictures load unasked, being small by definition; videos, sounds
// and files only when someone asks for them, as none of a file is shown before
// all of it was checked.

import { FileX } from 'lucide-react';
import { useMemo, useState } from 'react';
import { FormattedMessage } from 'react-intl';

import { AudioVisualizerView } from '@/components/AudioVisualizer';
import { FileCardFrame, FileRow } from '@/components/FileAttachmentCard';
import { FileNotice } from '@/components/FileNotice';
import { GalleryGrid, GalleryTile, InlinePicture, Lightbox, LightboxPicture, type LightboxPictureProps, type LightboxSource } from '@/components/ImageGallery';
import { MediaGate } from '@/components/MediaGate';
import { VideoPlayerView } from '@/components/VideoPlayer';
import { useAppContext } from '@/hooks/useAppContext';
import { useInView } from '@/hooks/useInView';
import { cn } from '@/lib/utils';

import type { MediaBody, PictureBody } from '../lib/bodies';
import { saveFile, savePicture, sharePicture } from '../lib/files';
import { AnkhAvatar, useAnkhName } from './AnkhPerson';
import { AnkhPicture, useAnkhFile, useFullPicture, usePictureUrl } from './AnkhPicture';

type Of<V extends MediaBody['variant']> = Extract<MediaBody, { variant: V }>;

/** The most pictures that a post shows before it's asked for the rest. */
const MOST_TILES = 4;
/** How tall anything in a quote may be. */
const QUOTED_HEIGHT = '320px';

function Failed({ className, fill }: { className: string; fill?: boolean }) {
  return <FileNotice icon={FileX} fill={fill} className={className} text={<FormattedMessage id="ankh.media.failed" defaultMessage="This file could not be loaded." />} />;
}

function FullPicture({ picture, ...view }: LightboxPictureProps & { picture: PictureBody }) {
  const { url, isError } = useFullPicture(picture);
  return <LightboxPicture {...view} src={url} alt={picture.alt} notice={isError && <Failed className="max-w-sm bg-white/10 text-white/80" />} />;
}

function Gallery({ pictures, quoted }: { pictures: PictureBody[]; quoted?: boolean }) {
  const [open, setOpen] = useState<number | null>(null);
  const shown = pictures.slice(0, MOST_TILES);
  // The same picture can be there twice.
  const names = useMemo(() => pictures.map((picture, i) => `${i}:${picture.cid}`), [pictures]);
  const source = useMemo<LightboxSource>(() => ({
    render: (i, view) => <FullPicture picture={pictures[i]} {...view} />,
    download: async (i) => {
      await savePicture(pictures[i]);
      return 'downloaded';
    },
    share: (i) => sharePicture(pictures[i]),
  }), [pictures]);
  const alt = open === null ? undefined : pictures[open].alt;
  const openAt = (i: number, e: React.MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();
    setOpen(i);
  };

  return (
    <>
      {pictures.length === 1 && !quoted ? (
        <InlinePicture alt={pictures[0].alt} onClick={(e) => openAt(0, e)}>
          <AnkhPicture picture={pictures[0]} maxHeight="none" className="w-full" />
        </InlinePicture>
      ) : (
        <GalleryGrid count={shown.length} className={cn(quoted && 'mt-1.5')}>
          {shown.map((picture, i) => (
            <GalleryTile
              key={names[i]}
              index={i}
              visibleCount={shown.length}
              overflow={i === shown.length - 1 ? pictures.length - shown.length : 0}
              aspectRatio={`${picture.width} / ${picture.height}`}
              maxGridHeight={quoted ? QUOTED_HEIGHT : '480px'}
              maxSingleHeight={quoted ? QUOTED_HEIGHT : undefined}
              alt={picture.alt}
              onOpen={openAt}
            >
              <AnkhPicture picture={picture} className="absolute inset-0 transition-transform duration-300 motion-safe:hover:scale-[1.02]" />
            </GalleryTile>
          ))}
        </GalleryGrid>
      )}
      {open !== null && (
        <Lightbox
          images={names}
          currentIndex={open}
          onClose={() => setOpen(null)}
          onNext={() => setOpen((i) => i && Math.min(i + 1, pictures.length - 1))}
          onPrev={() => setOpen((i) => i && Math.max(i - 1, 0))}
          source={source}
          bottomBar={alt && (
            <div className="safe-area-bottom bg-gradient-to-t from-black/80 to-transparent">
              <p dir="auto" className="mx-auto line-clamp-3 max-w-2xl px-6 pt-8 pb-5 text-center text-sm text-white/90">{alt}</p>
            </div>
          )}
        />
      )}
    </>
  );
}

function Video({ video, by, quoted }: { video: Of<'video'>; by?: string; quoted?: boolean }) {
  const { config } = useAppContext();
  const { ref, inView } = useInView({ rootMargin: '600px' });
  const [asked, setAsked] = useState(false);
  const { url, isError } = useAnkhFile(video, asked || (config.autoplayVideos && inView));
  const poster = usePictureUrl(video.poster, inView);
  const artist = useAnkhName(by);
  return (
    <div ref={ref}>
      <VideoPlayerView
        src={url ?? ''}
        poster={poster}
        dim={`${video.width}x${video.height}`}
        artist={artist}
        alt={video.alt}
        loop={video.loop}
        maxHeight={quoted ? QUOTED_HEIGHT : undefined}
        className={cn(quoted && 'mt-1.5')}
        deferred={{ load: () => setAsked(true), isLoading: asked && !url, duration: video.durationMs / 1000 }}
        notice={isError && <Failed fill className="bg-background" />}
      />
    </div>
  );
}

function Sound({ sound, by, quoted }: { sound: Of<'audio'>; by?: string; quoted?: boolean }) {
  const [asked, setAsked] = useState(false);
  const { url, isError } = useAnkhFile(sound, asked);
  return (
    <AudioVisualizerView
      file={sound.cid}
      src={url ?? ''}
      mime={sound.type}
      title={sound.alt}
      avatar={by && <AnkhAvatar identity={by} className="size-20 border-2 border-white/20 text-2xl font-semibold" />}
      className={cn(quoted && 'mt-1.5')}
      deferred={{ load: () => setAsked(true), isLoading: asked && !url, duration: sound.durationMs / 1000 }}
      notice={isError && <Failed fill className="bg-background" />}
    />
  );
}

function Attachment({ file }: { file: Of<'file'> }) {
  const ext = /\.([a-z0-9]{1,10})$/i.exec(file.name)?.[1];
  return <FileCardFrame><FileRow name={file.name} ext={ext} mime={file.type} size={file.size} summary={file.alt} onDownload={() => saveFile(file, file.name)} /></FileCardFrame>;
}

interface AnkhMediaProps {
  media: MediaBody[];
  /** Whose it is. */
  by?: string;
  /** In a quote, where there's only room for the pictures, or else for the first of the rest. */
  quoted?: boolean;
}

export function AnkhMedia({ media: all, by, quoted }: AnkhMediaProps) {
  const pictures = useMemo(() => all.filter((m): m is Of<'image'> => m.variant === 'image'), [all]);
  const media = !quoted ? all : pictures.length > 0 ? pictures : all.slice(0, 1);
  return (
    <>
      {media.some((m) => m.variant !== 'file') && (
        <MediaGate>
          {pictures.length > 0 && <Gallery pictures={pictures} quoted={quoted} />}
          {media.map((m, i) => m.variant === 'video' ? <Video key={i} video={m} by={by} quoted={quoted} /> : m.variant === 'audio' && <Sound key={i} sound={m} by={by} quoted={quoted} />)}
        </MediaGate>
      )}
      {/* Nothing of these is fetched or shown before someone saves them. */}
      {media.map((m, i) => m.variant === 'file' && <Attachment key={i} file={m} />)}
    </>
  );
}
