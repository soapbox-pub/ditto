// All the kinds that the pages under /ankh/kinds are about: those Ditto uses, and
// those it's to use for what it does on Nostr. Only those pages load this.

import { kindOf, standardKinds } from '@ankh-protocol/ankh/kinds';

import { PLANNED, type PlannedName } from './planned';
import { ENTRIES, type Entry, type KindGroup, type UsedName } from './registry';

export type KindName = UsedName | PlannedName;

export interface RegisteredKind extends Entry {
  name: KindName;
  /** Its id: the hash of its definition. */
  kind: string;
  /** Who defined it: Ankh itself, Ditto, or Ankh Kinds, a collection of what was once Ankh's. */
  by: 'ankh' | 'ditto' | 'ankh-kinds';
  /** Whether Ditto has yet to use it. */
  planned: boolean;
}

/** In the order that the page has them. */
export const GROUPS: readonly KindGroup[] = ['posts', 'people', 'places', 'whimsy', 'moderation', 'private', 'code', 'core', 'programs'];

/** The names of those from Ankh Kinds. */
const COLLECTED: ReadonlySet<string> = new Set<KindName>([
  'article', 'app', 'draft', 'emoji-pack', 'muted-words', 'payment-methods', 'private-bookmark', 'tip', 'topic-follow',
]);

const listed = (entries: Record<string, Entry>, planned: boolean): RegisteredKind[] =>
  Object.entries(entries).map(([name, entry]) => {
    const kind = kindOf(entry.definition);
    return { ...entry, name: name as KindName, kind, by: standardKinds(kind) ? 'ankh' : COLLECTED.has(name) ? 'ankh-kinds' : 'ditto', planned };
  });

export const REGISTRY: readonly RegisteredKind[] = [...listed(ENTRIES, false), ...listed(PLANNED, true)];

const byName = new Map<string, RegisteredKind>(REGISTRY.map((k) => [k.name, k]));

export const registeredKind = (name: string): RegisteredKind | undefined => byName.get(name);
