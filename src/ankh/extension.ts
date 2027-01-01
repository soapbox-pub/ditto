// The signer that a browser extension, or the browser itself, gives pages at
// `window.ankh` (spec 14 §5.2), as `lib/nip07.ts` has Nostr's.

import type { SignerRequest } from '@ankh-protocol/ankh/signer';
import type { CallSigner } from '@ankh-protocol/ankh/transports';

import type { EngineFailure, ExtensionAnswer } from './engine/types';

/** How long an extension has to turn up in a page that just loaded. */
const WAIT_MS = 3_000;

/** The signer at `window.ankh`, if there is one. */
export function getAnkhSigner(): CallSigner | undefined {
  const signer = (globalThis as { ankh?: { signer?: unknown } }).ankh?.signer;
  return typeof signer === 'function' ? (signer as CallSigner) : undefined;
}

async function awaitAnkhSigner(): Promise<CallSigner | undefined> {
  const deadline = Date.now() + WAIT_MS;
  while (!getAnkhSigner() && Date.now() < deadline) await new Promise((done) => setTimeout(done, 100));
  return getAnkhSigner();
}

/** An extension's error (spec 14 §2.2), by a code that isn't mistaken for a relay's. */
function failureOf(error: unknown): EngineFailure {
  const { code, message } = (error ?? {}) as { code?: unknown; message?: unknown };
  const text = typeof message === 'string' ? message : 'The extension failed';
  switch (code) {
    case 'not-allowed':
    case 'invalid':
      return { code, message: text };
    case 'not-found':
      return { code: 'signer-gone', message: text };
    default:
      return { code: 'signer-unavailable', message: text };
  }
}

/** Asks the extension something. It may ask the user, so this can take as long as they do. */
export async function askExtension(request: SignerRequest): Promise<ExtensionAnswer> {
  // Not waited for if it's there: an extension may only ask right after a click.
  const signer = getAnkhSigner() ?? await awaitAnkhSigner();
  if (!signer) return { error: { code: 'signer-unavailable', message: 'There is no window.ankh' } };
  try {
    return { result: await signer(request) };
  } catch (e) {
    return { error: failureOf(e) };
  }
}
