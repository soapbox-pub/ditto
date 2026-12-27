import { useCallback, useState } from 'react';
import { useIntl } from 'react-intl';

import { toast } from '@/hooks/useToast';
import { useUploadFile } from '@/hooks/useUploadFile';
import { readFileMeta } from '@/lib/fileMetadata';
import { toViewableImage } from '@/lib/heic';
import { imetaTagFromUpload } from '@/lib/profileImeta';
import { describeUploadError, UPLOAD_ERROR_TOAST_MS } from '@/lib/uploadError';

/**
 * Upload a profile picture or banner and describe it for the kind 0's `imeta`
 * tags (see `profileImetaTags`): what the Blossom server reported, plus the
 * `dim` and `blurhash` probed from the file while it uploads.
 */
export function useUploadProfileImage() {
  const intl = useIntl();
  const { mutateAsync: uploadFile, isPending: isUploading } = useUploadFile();
  const [isPreparing, setIsPreparing] = useState(false);

  /**
   * Make a picked file something the crop dialog can show (a HEIC photo becomes
   * a JPEG). Says why and returns undefined if it can't be read.
   */
  const prepare = useCallback(async (file: File): Promise<File | undefined> => {
    setIsPreparing(true);
    try {
      return await toViewableImage(file);
    } catch (error) {
      console.error('Failed to read image:', error);
      toast({
        title: intl.formatMessage({ id: 'settings.profile.uploadFailed', defaultMessage: 'Upload failed' }),
        description: describeUploadError(intl, error),
        duration: UPLOAD_ERROR_TOAST_MS,
        variant: 'destructive',
      });
      return undefined;
    } finally {
      setIsPreparing(false);
    }
  }, [intl]);

  const upload = useCallback(async (file: File): Promise<{ url: string; imeta: string[] }> => {
    const [tags, meta] = await Promise.all([uploadFile(file), readFileMeta(file, file.type)]);

    // Anything the server already said about the blob wins.
    for (const [name, value] of meta.fields) {
      if (!tags.some(([n]) => n === name)) tags.push([name, value]);
    }

    return { url: tags[0][1], imeta: imetaTagFromUpload(tags) };
  }, [uploadFile]);

  return { prepare, upload, isPreparing, isPending: isUploading || isPreparing };
}
