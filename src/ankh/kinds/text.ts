// What people read about each kind, by language. Loaded only by the pages that show it.

import type { KindName } from './all';

export interface KindText {
  title: string;
  /** What a record of it is, in a line. */
  is: string;
  /** What else there is to know, a paragraph each. */
  about?: string[];
  /** What its fields mean, where that isn't what `KindTexts.fields` says of them. */
  fields?: Record<string, string>;
}

export interface KindTexts {
  kinds: Record<KindName, KindText>;
  /** Fields that mean the same in every kind. */
  fields: Record<string, string>;
  /** What queries find, by their names in the registry, or by kind and name (`follow.theirs`). */
  queries: Record<string, string>;
}

const SOURCES: Record<string, () => Promise<{ default: KindTexts }>> = {
  en: () => import('./text/en.json'),
  de: () => import('./text/de.json'),
  ja: () => import('./text/ja.json'),
};

export const loadKindTexts = async (locale: string): Promise<KindTexts> => (await (SOURCES[locale] ?? SOURCES.en)()).default;
