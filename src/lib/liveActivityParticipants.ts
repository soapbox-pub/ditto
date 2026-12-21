import type { NostrEvent } from '@nostrify/nostrify';
import { schnorr } from '@noble/curves/secp256k1';
import { sha256 } from '@noble/hashes/sha256';
import { bytesToHex } from '@noble/hashes/utils';

import { isNostrId } from '@/lib/nostrId';

/** A `p` tag on a NIP-53 live activity (kind 30311 and friends). */
export interface LiveParticipant {
  pubkey: string;
  relay?: string;
  role?: string;
  /**
   * Whether the participant signed the activity's `a` coordinate (NIP-53's
   * proof of agreement). Without it, a `p` tag is only the publisher's claim:
   * anyone can list anyone as their stream's host.
   */
  proven: boolean;
}

const HEX_SIG = /^[0-9a-f]{128}$/i;

/** Verified proofs, keyed by coordinate, pubkey and proof. Schnorr checks aren't free and feeds re-render often. */
const proofCache = new Map<string, boolean>();
const PROOF_CACHE_MAX = 2000;

/** The activity's `a` coordinate, `kind:pubkey:d`. */
export function liveActivityCoordinate(event: NostrEvent): string {
  const d = event.tags.find(([n]) => n === 'd')?.[1] ?? '';
  return `${event.kind}:${event.pubkey}:${d}`;
}

/**
 * Whether `proof` is `pubkey`'s Schnorr signature over SHA-256 of the
 * activity's `a` coordinate, as NIP-53 defines the fifth element of a `p` tag.
 */
export function verifyParticipantProof(event: NostrEvent, pubkey: string, proof: string | undefined): boolean {
  if (!proof || !HEX_SIG.test(proof) || !isNostrId(pubkey)) return false;
  const coordinate = liveActivityCoordinate(event);
  const key = `${coordinate}\n${pubkey}\n${proof}`;
  const cached = proofCache.get(key);
  if (cached !== undefined) return cached;

  let ok = false;
  try {
    const digest = sha256(new TextEncoder().encode(coordinate));
    ok = schnorr.verify(proof.toLowerCase(), bytesToHex(digest), pubkey);
  } catch {
    ok = false;
  }
  if (proofCache.size >= PROOF_CACHE_MAX) proofCache.clear();
  proofCache.set(key, ok);
  return ok;
}

/** Every well-formed `p` tag on the activity, each marked with whether its proof checks out. */
export function parseLiveParticipants(event: NostrEvent): LiveParticipant[] {
  const seen = new Set<string>();
  const out: LiveParticipant[] = [];
  for (const [name, pubkey, relay, role, proof] of event.tags) {
    if (name !== 'p' || !isNostrId(pubkey) || seen.has(pubkey)) continue;
    seen.add(pubkey);
    out.push({ pubkey, relay, role, proven: verifyParticipantProof(event, pubkey, proof) });
  }
  return out;
}

/** Participants who proved they agreed to be listed. The publisher is always the activity's own identity, so isn't repeated here. */
export function getProvenParticipants(event: NostrEvent): LiveParticipant[] {
  return parseLiveParticipants(event).filter((p) => p.proven && p.pubkey !== event.pubkey);
}

/** The first proven participant with the `host` role, other than the publisher. */
export function getProvenHost(event: NostrEvent): LiveParticipant | undefined {
  return getProvenParticipants(event).find((p) => p.role?.toLowerCase() === 'host');
}
