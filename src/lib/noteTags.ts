/** Tags that any note may have, whatever its kind. */

import type { NostrEvent } from '@nostrify/nostrify';

import { DITTO_RELAY } from '@/lib/appRelays';
import { isAddressableKind } from '@/lib/eventKinds';
import * as nip19 from '@/lib/nip19';

/** NIP-18: how a note quotes an event, with a `q` tag and its URI in the content. By its address if it has one, which stays the same when it's edited. */
export function quoteOf(event: Pick<NostrEvent, 'id' | 'kind' | 'pubkey' | 'tags'>): { uri: string; tag: string[] } {
  const relays = [DITTO_RELAY];
  if (isAddressableKind(event.kind)) {
    const { kind, pubkey } = event;
    const identifier = event.tags.find(([name]) => name === 'd')?.[1] ?? '';
    return {
      uri: `nostr:${nip19.naddrEncode({ kind, pubkey, identifier, relays })}`,
      tag: ['q', `${kind}:${pubkey}:${identifier}`, DITTO_RELAY],
    };
  }
  return {
    uri: `nostr:${nip19.neventEncode({ id: event.id, author: event.pubkey, relays })}`,
    tag: ['q', event.id, DITTO_RELAY, event.pubkey],
  };
}

/** NIP-36: hides a note until it's asked for, and says why if there's a reason. */
export function contentWarningTags(reason = ''): string[][] {
  return [
    ['content-warning', reason],
    ['L', 'content-warning'],
    ...(reason ? [['l', reason, 'content-warning']] : []),
  ];
}

/** NIP-30: an `emoji` tag for each custom emoji that `content` names as `:shortcode:`. */
export function emojiTags(content: string, emojis: readonly { shortcode: string; url: string }[]): string[][] {
  if (emojis.length === 0) return [];
  const urls = new Map(emojis.map((e) => [e.shortcode, e.url]));
  const used = new Set([...content.matchAll(/:([a-zA-Z0-9_-]+):/g)].map((m) => m[1]).filter((name) => urls.has(name)));
  return [...used].map((name) => ['emoji', name, urls.get(name)!]);
}
