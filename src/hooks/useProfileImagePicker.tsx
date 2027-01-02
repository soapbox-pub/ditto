import { lazy, type ReactNode, Suspense, useRef, useState } from 'react';
import { useIntl } from 'react-intl';

import { toast } from '@/hooks/useToast';
import { toViewableImage } from '@/lib/heic';
import { isAnimatedImage, METADATA_SCAN_BYTES } from '@/lib/imageMetadata';
import { isGifBytes } from '@/lib/runGifCrop';
import { describeUploadError, UPLOAD_ERROR_TOAST_MS } from '@/lib/uploadError';

// Signup is part of the app shell, which shouldn't pay for the cropper on every start.
const ImageCropDialog = lazy(() => import('@/components/ImageCropDialog').then((m) => ({ default: m.ImageCropDialog })));

/** Which of a profile's two pictures, as a kind 0 names them. */
export type ProfileImageField = 'picture' | 'banner';

export interface ProfileImagePicker {
  /** Lets the user choose a picture, and then crop it. */
  pick: (field: ProfileImageField) => void;
  /** What they choose and crop it with, to be rendered anywhere. */
  picker: ReactNode;
  /** The photo is being made into one that browsers can show. */
  isPreparing: boolean;
}

/**
 * Choosing and cropping the picture or banner of a profile, on either network.
 * What becomes of it is up to the caller: `useUploadProfileImage` uploads it for
 * a Nostr profile, and an Ankh one keeps it until it's saved.
 */
export function useProfileImagePicker(onPicked: (file: File, field: ProfileImageField) => void | Promise<void>): ProfileImagePicker {
  const intl = useIntl();
  const input = useRef<HTMLInputElement>(null);
  const field = useRef<ProfileImageField>('picture');
  const [cropping, setCropping] = useState<{ src: string; field: ProfileImageField }>();
  const [isPreparing, setIsPreparing] = useState(false);

  /** The picked photo, which is a JPEG if it was a HEIC one. Says why if it can't be read. */
  const prepare = async (picked: File): Promise<File | undefined> => {
    setIsPreparing(true);
    try {
      return await toViewableImage(picked);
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
  };

  const choose = async (picked: File) => {
    const chosenFor = field.current;
    const file = await prepare(picked);
    if (!file) return;

    // GIFs are cropped frame by frame. Other animated images (APNG, animated
    // WebP) would be flattened by the crop canvas, so they're taken as they are.
    const head = new Uint8Array(await file.slice(0, METADATA_SCAN_BYTES).arrayBuffer());
    if (!isGifBytes(head) && isAnimatedImage(file.type, head)) return onPicked(file, chosenFor);

    setCropping({ src: URL.createObjectURL(file), field: chosenFor });
  };

  const endCrop = () => {
    if (cropping) URL.revokeObjectURL(cropping.src);
    setCropping(undefined);
  };

  const picker = (
    <>
      <input
        ref={input}
        type="file"
        accept="image/*"
        className="hidden"
        onChange={(e) => {
          const picked = e.target.files?.[0];
          e.target.value = '';
          if (picked) void choose(picked);
        }}
      />
      {cropping && (
        <Suspense fallback={null}>
          <ImageCropDialog
            open
            imageSrc={cropping.src}
            aspect={cropping.field === 'picture' ? 1 : 3}
            title={cropping.field === 'picture'
              ? intl.formatMessage({ id: 'settings.profile.cropPictureTitle', defaultMessage: 'Crop Profile Picture' })
              : intl.formatMessage({ id: 'settings.profile.cropBannerTitle', defaultMessage: 'Crop Banner' })}
            onCancel={endCrop}
            onCrop={(blob) => {
              endCrop();
              const extension = blob.type.replace('image/', '').replace('jpeg', 'jpg');
              void onPicked(new File([blob], `${cropping.field}.${extension}`, { type: blob.type }), cropping.field);
            }}
          />
        </Suspense>
      )}
    </>
  );

  return {
    pick: (wanted) => {
      field.current = wanted;
      input.current?.click();
    },
    picker,
    isPreparing,
  };
}
