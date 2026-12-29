// 07 §5.2: relays that are on Nostr too, at the same host, and how each side's
// document says so: `nostr` in Ankh's, and `ankh` in NIP-11's.

import { isRelayUrl } from './address.ts';
import { isObject } from './codec.ts';

/** The Nostr URL of the relay at a URL, if its information document says that it's on Nostr. */
export function nostrRelayOf(relay: string, info: unknown): string | undefined {
  return isRelayUrl(relay) && isObject(info) && isObject(info.nostr) ? relay.replace(/^http/, 'ws') : undefined;
}

/**
 * The URL of the Ankh relay at a Nostr relay's, if its NIP-11 document says
 * that there's one. It's only a hint: Ankh's own document there is what counts.
 */
export function ankhRelayOf(url: string, nip11: unknown): string | undefined {
  if (!isObject(nip11) || !isObject(nip11.ankh) || !/^wss?:\/\//i.test(url) || !URL.canParse(url)) return undefined;
  // People and apps write Nostr URLs in many forms, and a relay's here has one.
  const relay = new URL(url.replace(/^ws/i, 'http')).href;
  return isRelayUrl(relay) ? relay : undefined;
}
