// The registry's definitions as files, which `vite.config.ts` puts on the site
// as `/files/<kind>.json`. Relays have them too, without the `.json` (spec 07
// §4.1), which a host of static files needs to say what they are. A file is the
// exact bytes that its name is the hash of, so whoever gets one can check it.

import { definitionBytes } from '@ankh-protocol/ankh/kinds';

import { REGISTRY } from './all';

/** By their paths on the site, without the first slash. */
export const kindFiles = (): Map<string, Uint8Array> => new Map(REGISTRY.map(({ kind, definition }) => [`files/${kind}.json`, definitionBytes(definition)]));
