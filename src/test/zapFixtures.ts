import type { NostrEvent } from '@nostrify/nostrify';
import { finalizeEvent, generateSecretKey, getPublicKey } from 'nostr-tools';

/** 2500u = 250,000 sats (from src/lib/bolt11.test.ts). */
export const TEST_INVOICE =
  'lnbc2500u1pvjluezpp5qqqsyqcyq5rqwzqfqqqsyqcyq5rqwzqfqqqsyqcyq5rqwzqfqypq' +
  'dq5xysxxatsyp3k7enxv4jsxqzpuaztrnwngzn3kdzw5hydlzf03qdgm2hdq27cqv3agm2aw' +
  'hz5se903vruatfhq77w3ls4evs3ch9zw97j25emudupq63nyw24cg27h2rspfj9srp';

const senderSk = generateSecretKey();
export const TEST_ZAP_SENDER = getPublicKey(senderSk);

let counter = 0;

/**
 * A kind 9735 receipt that passes `isValidZapReceipt`: it embeds a validly
 * signed kind 9734 request from {@link TEST_ZAP_SENDER} to `recipient`. The
 * receipt itself is signed by nobody in particular (`signer` is only its
 * pubkey field); tests decide whether that signer is the recipient's zapper.
 */
export function testZapReceipt(opts: {
  signer: string;
  recipient: string;
  eventId?: string;
  message?: string;
  createdAt?: number;
}): NostrEvent {
  const request = finalizeEvent({
    kind: 9734,
    created_at: 1000,
    content: opts.message ?? '',
    tags: [['p', opts.recipient], ...(opts.eventId ? [['e', opts.eventId]] : []), ['relays', 'wss://relay.example']],
  }, senderSk);
  counter += 1;
  return {
    id: counter.toString(16).padStart(64, '0'),
    pubkey: opts.signer,
    kind: 9735,
    created_at: opts.createdAt ?? 2000,
    content: '',
    tags: [
      ['p', opts.recipient],
      ...(opts.eventId ? [['e', opts.eventId]] : []),
      ['P', TEST_ZAP_SENDER],
      ['bolt11', TEST_INVOICE],
      ['description', JSON.stringify(request)],
    ],
    sig: 'f'.repeat(128),
  };
}
