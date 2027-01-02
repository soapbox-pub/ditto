import type { IntlShape } from 'react-intl';

import { SignerRejectedError } from '@/lib/signerAccount';

import { AnkhEngineError } from '../engine';

/** A Nostr account didn't sign that it's the same person's as an Ankh one. */
export class NostrSigningError extends Error {
  constructor(cause: unknown) {
    super('The Nostr account did not sign', { cause });
    this.name = 'NostrSigningError';
  }
}

/** Why two accounts couldn't be linked, if it was the Nostr one. Nothing needs explaining to someone who said no. */
export const describeNostrSigning = (intl: IntlShape, { cause }: NostrSigningError): { title: string; description?: string } => ({
  title: intl.formatMessage({ id: 'ankh.nostr.failed', defaultMessage: "That Nostr account didn't sign" }),
  description: cause instanceof SignerRejectedError
    ? undefined
    : intl.formatMessage({ id: 'ankh.nostr.failedDescription', defaultMessage: "Check that its signer is open, then try again. If it's a remote signer, it may need your OK." }),
});

/** Why something on Ankh didn't work, in words for whoever tried. */
export function describeAnkhError(intl: IntlShape, error: unknown): string {
  const code = error instanceof AnkhEngineError ? error.code : undefined;
  switch (code) {
    case 'unavailable':
    case 'failed':
      return intl.formatMessage({ id: 'ankh.error.unavailable', defaultMessage: "The relay isn't answering. Check your connection and try again." });
    case 'rate-limited':
      return intl.formatMessage({ id: 'ankh.error.rateLimited', defaultMessage: 'The relay asks you to slow down. Try again in a while.' });
    case 'conflict':
      return intl.formatMessage({ id: 'ankh.error.conflict', defaultMessage: 'This was changed on another device. Have a look and try again.' });
    case 'challenge-required':
      return intl.formatMessage({ id: 'ankh.error.work', defaultMessage: 'The relay asks for more work than this device should do.' });
    case 'blocked':
    case 'restricted':
    case 'refused':
    case 'not-allowed':
      return intl.formatMessage({ id: 'ankh.error.refused', defaultMessage: 'That was refused.' });
    case 'no-servers':
    case 'unsupported-type':
      return intl.formatMessage({ id: 'ankh.error.noFiles', defaultMessage: "Your relays don't take files like that." });
    case 'too-large':
      return intl.formatMessage({ id: 'ankh.error.tooLarge', defaultMessage: "That's too large for the relay." });
    case 'no-relays':
      return intl.formatMessage({ id: 'ankh.error.noRelays', defaultMessage: 'You have no Ankh relays. Add one in settings.' });
    case 'key-revoked':
    case 'key-expired':
      return intl.formatMessage({ id: 'ankh.error.key', defaultMessage: "This device's key no longer works. Log out, and log in again." });
    case 'future':
      return intl.formatMessage({ id: 'ankh.error.clock', defaultMessage: "This device's clock is wrong. Set it and try again." });
    case 'bad-secret':
      return intl.formatMessage({ id: 'ankh.error.badSecret', defaultMessage: "That isn't an Ankh secret code. Check it for missing characters." });
    case 'bad-key':
      return intl.formatMessage({ id: 'ankh.error.badKey', defaultMessage: "That isn't a whole ankh-key:. Copy it again, from start to end." });
    case 'key-unknown':
      return intl.formatMessage({ id: 'ankh.error.keyUnknown', defaultMessage: "Your relays don't know this key, so nobody can tell whose it is. Check that the app that made it has published it." });
    case 'key-over':
      return intl.formatMessage({ id: 'ankh.error.keyOver', defaultMessage: 'This key was revoked or has run out. Make a new one and log in with that.' });
    case 'key-limited':
      return intl.formatMessage({ id: 'ankh.error.keyLimited', defaultMessage: "The key you logged in with isn't allowed to do that." });
    case 'signer-unavailable':
      return intl.formatMessage({ id: 'ankh.error.signerUnavailable', defaultMessage: "Your extension isn't answering. Check that it's on and unlocked, then try again." });
    case 'signer-gone':
      return intl.formatMessage({ id: 'ankh.error.signerGone', defaultMessage: 'Your extension no longer shares this account. Log in with it again.' });
    case 'outdated':
      return intl.formatMessage({ id: 'ankh.error.outdated', defaultMessage: 'Ankh has moved on without this version of the app. Update it to catch up.' });
    case 'unsupported':
    case 'crashed':
      return intl.formatMessage({ id: 'ankh.error.browser', defaultMessage: "Ankh doesn't run in this browser. Try a newer one." });
    default:
      // One that nobody expected: the words don't say what it was.
      console.error('Ankh:', error);
      return intl.formatMessage({ id: 'ankh.error.other', defaultMessage: 'Something went wrong. Please try again.' });
  }
}
