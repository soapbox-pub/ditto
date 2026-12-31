import { useMutation } from '@tanstack/react-query';

import { useUploadFile } from '@/hooks/useUploadFile';

/** Uploads a theme's font or picture and gives its URL: by `upload`, or else to the Blossom servers of the Nostr account. */
export function useThemeUpload(upload?: (file: File) => Promise<string>) {
  const { mutateAsync: toBlossom } = useUploadFile();
  return useMutation({ mutationFn: async (file: File) => (upload ? upload(file) : (await toBlossom(file))[0][1]) });
}
