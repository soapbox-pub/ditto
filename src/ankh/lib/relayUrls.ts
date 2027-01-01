// Relays' URLs (spec 07 §1.1): an origin and `/`, with nothing after it.

import { isRelayUrl } from '@ankh-protocol/ankh/address';

/** The relays that Ditto reads Ankh from unless it's set to use others. */
export const DITTO_ANKH_RELAYS = ['https://relay.ditto.pub/'];

/** Is this the URL of a relay that anyone can use? One on this machine or at a `.onion` address may be `http`, which a web app can't use. */
export const isRelayForAll = (x: unknown): x is string => isRelayUrl(x) && x.startsWith('https:');

/** A relay's URL from before Ankh had them end with `/`, as it's written now. Anything else stays as it is. */
export const relayUrlNow = (url: string): string => (isRelayForAll(`${url}/`) ? `${url}/` : url);
