import { useRef } from 'react';
import { useIntl } from 'react-intl';

import { type ProfileImageField, useProfileImagePicker } from '@/hooks/useProfileImagePicker';
import { toast } from '@/hooks/useToast';
import { useUploadFile } from '@/hooks/useUploadFile';
import { readFileMeta } from '@/lib/fileMetadata';
import { imetaTagFromUpload } from '@/lib/profileImeta';
import { describeUploadError, UPLOAD_ERROR_TOAST_MS } from '@/lib/uploadError';

/**
 * Choosing, cropping and uploading the picture or banner of a Nostr profile.
 * Each one is described for the kind 0's `imeta` tags (see `profileImetaTags`):
 * what the Blossom server reported, plus the `dim` and `blurhash` probed from
 * the file while it uploads.
 */
export function useUploadProfileImage(onUploaded: (url: string, field: ProfileImageField) => void) {
  const intl = useIntl();
  const { mutateAsync: uploadFile, isPending: isUploading } = useUploadFile();
  // Newest first, and all of them, to be offered to the kind 0 when it's published.
  const uploadedImeta = useRef<string[][]>([]);

  const { pick, picker, isPreparing } = useProfileImagePicker(async (file, field) => {
    try {
      const [tags, meta] = await Promise.all([uploadFile(file), readFileMeta(file, file.type)]);

      // Anything the server already said about the blob wins.
      for (const [name, value] of meta.fields) {
        if (!tags.some(([n]) => n === name)) tags.push([name, value]);
      }

      uploadedImeta.current.unshift(imetaTagFromUpload(tags));
      onUploaded(tags[0][1], field);
    } catch (error) {
      console.error('Failed to upload file:', error);
      toast({
        title: intl.formatMessage({ id: 'settings.profile.uploadFailed', defaultMessage: 'Upload failed' }),
        description: describeUploadError(intl, error) ?? intl.formatMessage({ id: 'settings.profile.uploadFailedDescription', defaultMessage: 'Please try again.' }),
        duration: UPLOAD_ERROR_TOAST_MS,
        variant: 'destructive',
      });
    }
  });

  return { pick, picker, uploadedImeta, isPreparing, isPending: isUploading || isPreparing };
}
