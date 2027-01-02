// What goes with the text of a post on Ankh, whichever composer it was typed in.

import type { Body } from '@ankh-protocol/ankh/record';
import { useMemo } from 'react';

import type { VoiceRecording } from '@/components/ComposeView';
import { useAppContext } from '@/hooks/useAppContext';
import { useCustomEmojis } from '@/hooks/useCustomEmojis';
import { fetchLinkPreview } from '@/hooks/useLinkPreview';

import type { EmojiBody, RefBody } from '../lib/bodies';
import { firstLink } from '../lib/compose';
import { useAnkhActions } from './useAnkhActions';

/** How long a post waits for the preview of a page it links. */
const PREVIEW_MS = 4000;
const MAX_TITLE = 256;
const MAX_SUMMARY = 1000;

export function useAnkhWriting() {
  const { linkPreviewUrl } = useAppContext().config;
  const { emojis: customEmojis } = useCustomEmojis();
  const { attach, attachCopy, customEmoji } = useAnkhActions();

  return useMemo(() => ({
    /** The page that the text links, as its site describes it, if that's quick to find out. */
    previewOf: async (text: string): Promise<RefBody | undefined> => {
      const uri = firstLink(text);
      if (!uri) return undefined;
      const page = await fetchLinkPreview(uri, linkPreviewUrl, AbortSignal.timeout(PREVIEW_MS)).catch(() => null);
      const title = page?.title?.trim();
      if (!title) return undefined;
      const picture = page?.thumbnail_url
        ? await Promise.race([attachCopy(page.thumbnail_url), new Promise<undefined>((done) => setTimeout(done, PREVIEW_MS))]).catch(() => undefined)
        : undefined;
      const { variant: _variant, ...image } = picture?.variant === 'image' ? picture : { variant: undefined };
      const summary = page?.author_name?.trim();
      return {
        uri,
        title: [...title].slice(0, MAX_TITLE).join(''),
        ...(summary ? { summary: [...summary].slice(0, MAX_SUMMARY).join('') } : {}),
        ...('cid' in image ? { image } : {}),
      };
    },

    /** Custom emoji that the text names, uploaded. One that can't be stays as its name. */
    emojisIn: async (text: string): Promise<EmojiBody[]> => {
      const used = customEmojis.filter((e) => text.includes(`:${e.shortcode}:`));
      const found = await Promise.allSettled(used.map((e) => customEmoji(e.shortcode, e.url)));
      return found.flatMap((f) => (f.status === 'fulfilled' ? [f.value] : []));
    },

    /** Something spoken, uploaded. */
    voiceOf: async ({ blob, mimeType, duration }: VoiceRecording): Promise<Body> => {
      const sound = await attach(new File([blob], 'voice', { type: mimeType.split(';')[0] }));
      // A recording's own header often doesn't say how long it is, but the recorder knows.
      const durationMs = Math.max(1, Math.round(duration * 1000));
      if (sound.variant !== 'file') return { ...sound, durationMs } as unknown as Body;
      const { name: _name, ...file } = sound;
      return { ...file, variant: 'audio', durationMs } as unknown as Body;
    },
  }), [linkPreviewUrl, customEmojis, attach, attachCopy, customEmoji]);
}
