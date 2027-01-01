import { useIntl } from 'react-intl';

import { ImageLightboxView } from '@/components/ImageLightboxView';
import { toast } from '@/hooks/useToast';
import { downloadBinaryFile, EXT_BY_MIME } from '@/lib/downloadFile';

import { engine } from '../engine';
import type { PictureBody } from '../lib/bodies';
import { useFullPicture } from './AnkhPicture';

interface AnkhPictureLightboxProps {
  picture: PictureBody;
  /** What to call the file when it's saved, without its extension. */
  filename: string;
  onClose: () => void;
}

/** An avatar or banner over the whole screen. */
export function AnkhPictureLightbox({ picture, filename, onClose }: AnkhPictureLightboxProps) {
  const intl = useIntl();
  const { url, isError } = useFullPicture(picture);

  const save = async () => {
    const { url, cid, size, type, secret } = picture.full ?? picture;
    try {
      const blob = await engine.file({ url, cid, size, type, ...(secret ? { secret } : {}) });
      const ext = EXT_BY_MIME[type];
      await downloadBinaryFile(ext ? `${filename}.${ext}` : filename, new Uint8Array(await blob.arrayBuffer()));
    } catch {
      toast({ title: intl.formatMessage({ id: 'ankh.media.failed', defaultMessage: 'This file could not be loaded.' }), variant: 'destructive' });
    }
  };

  return (
    <ImageLightboxView
      src={url}
      alt={picture.alt}
      failed={isError}
      onDownload={() => void save()}
      downloadLabel={intl.formatMessage({ id: 'fileMetadata.download', defaultMessage: 'Download' })}
      onClose={onClose}
    />
  );
}
