import { N64 } from '@nostrify/nostrify/utils';

import type { NostrEvent, NostrSigner } from '@nostrify/nostrify';

/**
 * How long an upload token stays valid: enough to try every server and then
 * mirror. It only ever allows storing the one blob its `x` tag names.
 */
export const UPLOAD_TOKEN_TTL_MS = 5 * 60_000;

/** A token this close to expiring is signed again rather than reused. */
const EXPIRY_MARGIN_S = 15;

/** The characters whose bytes can come out of base64 as `+` or `/`. */
const UNSAFE_CHARS = /[>?~\u007f-\uffff]/g;

/**
 * Encode a Blossom token so that base64 and base64url read the same: no
 * padding, and none of the characters the two alphabets disagree on.
 *
 * BUD-11 asks for unpadded base64url, but blossom.primal.net only takes
 * standard base64, and refused most tokens. JSON allows both changes made here
 * (escaped characters, trailing spaces), and the event it decodes to is the same.
 */
export function encodeBlossomToken(event: NostrEvent): string {
  const json = JSON.stringify(event).replace(
    UNSAFE_CHARS,
    (char) => `\\u${char.charCodeAt(0).toString(16).padStart(4, '0')}`,
  );
  // All ASCII by now, so characters are bytes; three bytes make four base64 characters.
  return btoa(json.padEnd(Math.ceil(json.length / 3) * 3, ' '));
}

/** Headers with their Blossom token re-encoded by {@link encodeBlossomToken}. */
export function withPortableToken(init: HeadersInit | undefined): Headers {
  const headers = new Headers(init);
  const token = /^Nostr (.+)$/.exec(headers.get('authorization') ?? '')?.[1];
  if (token) headers.set('authorization', `Nostr ${encodeBlossomToken(N64.decodeEvent(token))}`);
  return headers;
}

/**
 * A signer that signs one token per blob and reuses it for every server.
 *
 * Uploading and mirroring take the same token (verb `upload`, the blob's hash,
 * no server named), so signing per request only asked people using a signer
 * app to approve the same photo again for each server. Make one per upload.
 */
export function oneTokenPerBlob(signer: NostrSigner): NostrSigner {
  const tokens = new Map<string, Promise<NostrEvent>>();

  return {
    getPublicKey: () => signer.getPublicKey(),
    signEvent: async (template) => {
      const tag = (name: string) => template.tags.find(([n]) => n === name)?.[1];
      const key = `${template.kind}:${tag('t')}:${tag('x')}`;

      // Read before any await, so requests made together share one signature.
      const existing = tokens.get(key);
      if (existing) {
        const signed = await existing;
        const expiration = Number(signed.tags.find(([n]) => n === 'expiration')?.[1]);
        if (expiration - EXPIRY_MARGIN_S > Date.now() / 1000) return signed;
      }

      const pending = signer.signEvent(template);
      tokens.set(key, pending);
      // A refusal isn't an answer to keep.
      pending.catch(() => tokens.delete(key));
      return pending;
    },
  };
}
