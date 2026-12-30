import type { NostrEvent, NostrSigner } from '@nostrify/nostrify';
import { createIntl, defineMessage, type IntlShape } from '@formatjs/intl';
import { verifyEvent } from 'nostr-tools';
import * as nip19 from '@/lib/nip19';

import { isNostrId } from '@/lib/nostrId';

const MISMATCH = defineMessage({
  id: 'signer.accountMismatch',
  defaultMessage: 'Your signer signed as a different account ({npub}). Switch to {name} in your signer and try again.',
});

const APP_MISSING = defineMessage({
  id: 'signer.appMissing',
  defaultMessage: "Ditto can't find the signer app you log in with. Reinstall or re-enable it, or log in another way.",
});

let intl: IntlShape = createIntl({ locale: 'en', defaultLocale: 'en' });

/** Called by the i18n provider, so signer errors thrown outside React read in the user's language. */
export function setSignerErrorLocale(locale: string, messages: Record<string, string> | undefined): void {
  intl = createIntl({ locale, defaultLocale: 'en', messages, onError: () => {} });
}

function shortNpub(pubkey: string): string {
  if (!isNostrId(pubkey)) return pubkey.slice(0, 16);
  const npub = nip19.npubEncode(pubkey);
  return `${npub.slice(0, 12)}…${npub.slice(-6)}`;
}

/**
 * A signer answered as an account other than the logged-in one: an extension
 * or signer app switched to another key, or a signer that ignores which
 * account it was asked for. Nothing it signed may be published, paid or sent.
 */
export class SignerAccountMismatchError extends Error {
  readonly signedPubkey: string;
  readonly expectedPubkey: string;

  constructor(signedPubkey: string, expectedPubkey: string, accountName?: string) {
    const name = accountName || shortNpub(expectedPubkey);
    super(intl.formatMessage(MISMATCH, { npub: shortNpub(signedPubkey), name }));
    this.name = 'SignerAccountMismatchError';
    this.signedPubkey = signedPubkey;
    this.expectedPubkey = expectedPubkey;
  }
}

/** The Android signer app this login uses was uninstalled or disabled. */
export class SignerAppMissingError extends Error {
  constructor() {
    super(intl.formatMessage(APP_MISSING));
    this.name = 'SignerAppMissingError';
  }
}

/** The signer refused to sign. */
export class SignerRejectedError extends Error {
  /** The signer refused by a saved rule, without asking the user. */
  readonly remembered: boolean;

  constructor(remembered: boolean) {
    super('Rejected by signer');
    this.name = 'SignerRejectedError';
    this.remembered = remembered;
  }
}

/**
 * Throw unless `signed` is a validly signed event by `expectedPubkey`.
 * Rebuilt from the NIP-01 fields so a cached verification mark from
 * nostr-tools can't stand in for checking the signature.
 */
export function assertSignedBy(signed: NostrEvent, expectedPubkey: string, accountName?: string): NostrEvent {
  if (signed.pubkey !== expectedPubkey) {
    throw new SignerAccountMismatchError(signed.pubkey, expectedPubkey, accountName);
  }
  const normalized: NostrEvent = {
    id: signed.id,
    pubkey: signed.pubkey,
    kind: signed.kind,
    content: signed.content,
    tags: signed.tags,
    created_at: signed.created_at,
    sig: signed.sig,
  };
  let valid = false;
  try {
    valid = verifyEvent(normalized);
  } catch {
    valid = false;
  }
  if (!valid) throw new Error('The signer returned an event with an invalid signature');
  return normalized;
}

/**
 * Wrap a login's signer so everything it signs is checked against the
 * login's own pubkey before anyone uses it: publishing, zaps, relay AUTH,
 * nsite requests, wallet events. A mismatch throws
 * {@link SignerAccountMismatchError} naming the account to switch back to.
 * Everything else passes through to the signer itself.
 */
export function signerBoundToAccount<S extends NostrSigner>(
  signer: S,
  pubkey: string,
  getAccountName?: () => string | undefined,
): S {
  return new Proxy(signer, {
    get(target, prop) {
      if (prop === 'signEvent') {
        return async (event: Parameters<NostrSigner['signEvent']>[0]) => {
          try {
            return assertSignedBy(await target.signEvent(event), pubkey, getAccountName?.());
          } catch (error) {
            // An inner signer may have caught the mismatch without the account's name.
            if (error instanceof SignerAccountMismatchError) {
              throw new SignerAccountMismatchError(error.signedPubkey, pubkey, getAccountName?.());
            }
            throw error;
          }
        };
      }
      // Bound to the signer itself: class signers keep their keys in #private fields.
      const value = Reflect.get(target, prop, target);
      return typeof value === 'function' ? value.bind(target) : value;
    },
  });
}
