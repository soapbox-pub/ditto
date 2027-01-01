import { AUTH_DEFINITION, AUTH_KIND, POST_DEFINITION, POST_KIND } from '@ankh-protocol/ankh/kinds';

/**
 * What Ditto would like of a signer without the user being asked each time, as
 * it's done on every page: reading as them from `relays`, and posting. Signing
 * in is only for a service that's named, or signers drop it (spec 14 §4).
 */
export const wanted = (relays: readonly string[]) => ({
  permissions: [
    ...relays.map((url) => ({ method: 'sign', kind: AUTH_KIND, body: { url } })),
    { method: 'sign', kind: POST_KIND },
  ],
  // Those of the kinds above and no others, or the request is invalid (spec 14 §2.3).
  definitions: [...(relays.length > 0 ? [AUTH_DEFINITION] : []), POST_DEFINITION],
});
