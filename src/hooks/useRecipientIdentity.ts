import * as nip19 from '@/lib/nip19';

import { useNip05Verify } from '@/hooks/useNip05Verify';
import { formatNip05Display } from '@/lib/nip05';
import { isNostrId } from '@/lib/nostrId';

/** `npub1abcdefgh…uvwxyz`: short enough for a row, long enough to tell keys apart. */
export function shortNpub(pubkey: string): string {
  const npub = nip19.npubEncode(pubkey);
  return `${npub.slice(0, 12)}…${npub.slice(-6)}`;
}

/**
 * The line that tells a payee apart from look-alikes: their NIP-05 address
 * only once it verifies against their pubkey, otherwise their shortened
 * npub. A profile's `nip05` field is self-asserted, so showing it raw lets
 * any account pose as `someone@their-domain` wherever money is sent.
 */
export function useRecipientIdentity(nip05: string | undefined, pubkey: string | undefined): {
  text: string;
  verified: boolean;
} {
  const valid = !!pubkey && isNostrId(pubkey);
  const { data: verified } = useNip05Verify(valid ? nip05 : undefined, valid ? pubkey : undefined);
  if (!valid) return { text: '', verified: false };
  if (nip05 && verified) return { text: formatNip05Display(nip05), verified: true };
  return { text: shortNpub(pubkey), verified: false };
}
