// How a Nostr account says that it's an Ankh identity's: it signs an event that
// names the identity, and the identity publishes that whole in a
// `nostr-link` record (`kinds/definitions/nostr-link.json`).

import type { NostrEvent } from '@nostrify/nostrify';
import { verifyEvent } from 'nostr-tools/pure';

import * as nip19 from '@/lib/nip19';

/** Relays don't store events of the kinds from 20000 to 29999, and this one isn't sent to any. */
const LINK_KIND = 26540;

/** What a Nostr account is to sign to be linked to an identity. */
export const linkTemplate = (identity: string): Pick<NostrEvent, 'kind' | 'content' | 'tags' | 'created_at'> => ({
  kind: LINK_KIND,
  content: 'This Nostr account is linked to an Ankh identity.',
  tags: [['i', identity]],
  created_at: Math.floor(Date.now() / 1000),
});

/** A Nostr account by its URI, in the one form it has. */
export const nostrPerson = (pubkey: string): string => `nostr:${nip19.npubEncode(pubkey)}`;

/** The signed event as a record has it, without anything that a signer added. */
export const proofOf = ({ id, pubkey, created_at, kind, tags, content, sig }: NostrEvent): string =>
  JSON.stringify({ id, pubkey, created_at, kind, tags, content, sig });

/** The pubkey of the Nostr account that `subject` names, if `proof` shows that it's `identity`'s. */
export function linkedPubkey(identity: string, subject: string, proof: string): string | undefined {
  try {
    const event = JSON.parse(proof) as NostrEvent;
    const says = event.kind === LINK_KIND && event.tags.some(([name, value]) => name === 'i' && value === identity);
    return says && nostrPerson(event.pubkey) === subject && verifyEvent(event) ? event.pubkey : undefined;
  } catch {
    // It isn't an event.
    return undefined;
  }
}
