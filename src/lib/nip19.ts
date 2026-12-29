import { hexToBytes } from '@noble/hashes/utils';
// The subpath rather than the root, which drags every NIP into the service
// worker's bundle.
import {
  decode,
  encodeBytes,
  type AddressPointer,
  type EventPointer,
  type NAddr,
  type NEvent,
  type NProfile,
  type ProfilePointer,
} from 'nostr-tools/nip19';

/**
 * NIP-19 as Ditto writes it: `nostr-tools`' own, except that `nprofile`,
 * `nevent` and `naddr` have one spelling for the same data
 * (https://github.com/nostr-protocol/nips/pull/2590). `nostr-tools` writes
 * their TLVs backwards, which other libraries don't.
 *
 * It matters wherever identifiers are compared as strings, above all in Ankh
 * records, which are found by the `nostr:` URI they're about. So always import
 * from here; ESLint rejects the originals.
 */
export * from 'nostr-tools/nip19';

const RELAY = 1;
const AUTHOR = 2;
const KIND = 3;

type TLV = [type: number, value: Uint8Array];

const utf8 = new TextEncoder();

function uint32(value: number): Uint8Array {
  const bytes = new Uint8Array(4);
  new DataView(bytes.buffer).setUint32(0, value, false);
  return bytes;
}

/** In the order given; one without a value is left out. */
const relayTLVs = (relays: string[] | undefined): TLV[] =>
  (relays ?? []).filter(Boolean).map((url) => [RELAY, utf8.encode(url)]);

/** Joins TLVs that are already in ascending order of type. */
function joinTLVs(special: Uint8Array, ...rest: TLV[]): Uint8Array {
  const tlvs: TLV[] = [[0, special], ...rest];
  const bytes = new Uint8Array(tlvs.reduce((size, [, value]) => size + 2 + value.length, 0));
  let at = 0;
  for (const [type, value] of tlvs) {
    bytes.set([type, value.length], at);
    bytes.set(value, at + 2);
    at += 2 + value.length;
  }
  return bytes;
}

export function nprofileEncode({ pubkey, relays }: ProfilePointer): NProfile {
  return encodeBytes('nprofile', joinTLVs(hexToBytes(pubkey), ...relayTLVs(relays)));
}

export function neventEncode({ id, relays, author, kind }: EventPointer): NEvent {
  return encodeBytes('nevent', joinTLVs(
    hexToBytes(id),
    ...relayTLVs(relays),
    ...(author ? [[AUTHOR, hexToBytes(author)] satisfies TLV] : []),
    ...(kind !== undefined ? [[KIND, uint32(kind)] satisfies TLV] : []),
  ));
}

export function naddrEncode({ identifier, relays, pubkey, kind }: AddressPointer): NAddr {
  return encodeBytes('naddr', joinTLVs(
    utf8.encode(identifier),
    ...relayTLVs(relays),
    [AUTHOR, hexToBytes(pubkey)],
    [KIND, uint32(kind)],
  ));
}

/**
 * An identifier from elsewhere, or saved by an older Ditto, as this one writes
 * it, for comparing with others. Anything else is returned as it is.
 */
export function canonicalNip19(value: string): string {
  try {
    const decoded = decode(value);
    switch (decoded.type) {
      case 'nprofile': return nprofileEncode(decoded.data);
      case 'nevent': return neventEncode(decoded.data);
      case 'naddr': return naddrEncode(decoded.data);
      default: return value;
    }
  } catch {
    return value;
  }
}
