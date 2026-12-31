import { useQuery } from '@tanstack/react-query';
import { useMemo } from 'react';

import { findBundledFont } from '@/lib/fonts';
import type { ThemeConfig, ThemeFont } from '@/themes';

import { DRAWN, useAnkhFile } from '../components/AnkhPicture';
import { engine } from '../engine';
import type { ThemeFontBody } from '../lib/bodies';
import { themeConfigOf } from '../lib/theme';
import { useAnkhProfileTheme } from './useAnkhRecords';

/** The theme of someone's profile, as Ditto's own are. Its fonts and background are where the record says, unchecked. */
export function useAnkhTheme(identity: string | undefined): { theme: ThemeConfig | undefined; isFetched: boolean } {
  const { theme: body, isFetched } = useAnkhProfileTheme(identity);
  return { theme: useMemo(() => themeConfigOf(body), [body]), isFetched };
}

/** A font to draw with, from bytes that were checked. Its URL lasts as long as the page, as a font face can't be taken back. */
function useFont(font: ThemeFontBody | undefined): ThemeFont | undefined {
  const bundled = !!font && !!findBundledFont(font.family);
  const { data: url } = useQuery({
    queryKey: ['ankh', 'font', font?.cid ?? ''],
    queryFn: async () => URL.createObjectURL(await engine.file({ url: font!.url, cid: font!.cid, size: font!.size, type: font!.type })),
    enabled: !!font && !bundled,
    staleTime: Infinity,
    gcTime: Infinity,
    retry: 1,
  });
  return useMemo(() => (!font ? undefined : bundled ? { family: font.family } : url ? { family: font.family, url } : undefined), [font, bundled, url]);
}

/** Someone's theme with the files that it needs, each once it's here and is the one that they named. */
export function useThemeFiles(theme: ThemeConfig | undefined, identity: string | undefined): ThemeConfig | undefined {
  const { theme: body } = useAnkhProfileTheme(identity);
  const font = useFont(body?.fonts?.body);
  const titleFont = useFont(body?.fonts?.title);
  const picture = body?.background;
  const { url } = useAnkhFile(picture, !!picture && DRAWN.test(picture.type));
  const background = useMemo(() => (theme?.background && url ? { ...theme.background, url } : undefined), [theme, url]);
  return useMemo(() => theme && { colors: theme.colors, font, titleFont, background }, [theme, font, titleFont, background]);
}
