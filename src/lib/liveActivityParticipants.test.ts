import { describe, it, expect } from 'vitest';
import type { NostrEvent } from '@nostrify/nostrify';
import { schnorr } from '@noble/curves/secp256k1';
import { sha256 } from '@noble/hashes/sha256';
import { bytesToHex } from '@noble/hashes/utils';
import { generateSecretKey, getPublicKey } from 'nostr-tools';

import { getProvenHost, getProvenParticipants, parseLiveParticipants, verifyParticipantProof } from './liveActivityParticipants';

const publisherSk = generateSecretKey();
const hostSk = generateSecretKey();
const otherSk = generateSecretKey();
const PUBLISHER = getPublicKey(publisherSk);
const HOST = getPublicKey(hostSk);
const OTHER = getPublicKey(otherSk);

function proof(sk: Uint8Array, coordinate: string): string {
  return bytesToHex(schnorr.sign(sha256(new TextEncoder().encode(coordinate)), sk));
}

function stream(tags: string[][]): NostrEvent {
  return { id: '0'.repeat(64), pubkey: PUBLISHER, kind: 30311, created_at: 1, content: '', tags: [['d', 'show'], ...tags], sig: 'f'.repeat(128) };
}

const coordinate = `30311:${PUBLISHER}:show`;

describe('liveActivityParticipants', () => {
  it('accepts a host who signed the stream coordinate', () => {
    const event = stream([['p', HOST, '', 'Host', proof(hostSk, coordinate)]]);
    expect(verifyParticipantProof(event, HOST, event.tags[1][4])).toBe(true);
    expect(getProvenHost(event)?.pubkey).toBe(HOST);
  });

  it('rejects a p tag with no proof', () => {
    const event = stream([['p', HOST, '', 'host']]);
    expect(parseLiveParticipants(event)).toEqual([{ pubkey: HOST, relay: '', role: 'host', proven: false }]);
    expect(getProvenHost(event)).toBeUndefined();
    expect(getProvenParticipants(event)).toEqual([]);
  });

  it('rejects a proof signed by someone else', () => {
    const event = stream([['p', HOST, '', 'host', proof(otherSk, coordinate)]]);
    expect(getProvenHost(event)).toBeUndefined();
  });

  it('rejects a proof for another stream', () => {
    const event = stream([['p', HOST, '', 'host', proof(hostSk, `30311:${PUBLISHER}:other-show`)]]);
    expect(getProvenHost(event)).toBeUndefined();
  });

  it('rejects a proof copied onto a different publisher', () => {
    const forged = { ...stream([['p', HOST, '', 'host', proof(hostSk, coordinate)]]), pubkey: OTHER };
    expect(getProvenHost(forged)).toBeUndefined();
  });

  it('ignores garbage proofs and malformed pubkeys without throwing', () => {
    const event = stream([['p', HOST, '', 'host', 'zz'], ['p', 'nope', '', 'host', 'a'.repeat(128)]]);
    expect(parseLiveParticipants(event).map((p) => p.pubkey)).toEqual([HOST]);
    expect(getProvenHost(event)).toBeUndefined();
  });
});
