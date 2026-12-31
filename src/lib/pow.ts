/**
 * Optional NIP-13 proof of work on the events Ditto publishes, never a seal or
 * auth token. The difficulty is `AppConfig.powDifficulty` and which kinds get
 * mined is `AppConfig.powCategories`, both pushed here by `AppProvider`; an
 * unset difficulty is off.
 */
import { sha256 } from '@noble/hashes/sha256';
import type { NostrEvent, NostrSigner } from '@nostrify/types';

export const MAX_POW_DIFFICULTY = 32;

/** Groups of kinds the user can choose to mine or not, in settings order. */
export const POW_CATEGORIES = [
  'notes',
  'comments',
  'voice',
  'longform',
  'reports',
  'reposts',
  'reactions',
  'other',
] as const;

export type PowCategory = typeof POW_CATEGORIES[number];

/**
 * Mined unless the user says otherwise: the public kinds relays most want
 * spam-proofed. Reactions and reposts are the highest-volume kinds, and
 * everything else (profile, follows, lists, settings, live chat, signer
 * requests) wants to land fast.
 */
export const DEFAULT_POW_CATEGORIES: readonly PowCategory[] = ['notes', 'comments', 'voice', 'longform', 'reports'];

/** Only kinds Ditto publishes; anything unlisted is 'other'. */
const CATEGORY_KINDS: Record<Exclude<PowCategory, 'other'>, readonly number[]> = {
  // Text notes, pictures, videos, short videos, polls, torrents.
  notes: [1, 20, 21, 22, 34236, 1068, 2003],
  comments: [1111],
  voice: [1222, 1244],
  // Articles and highlights.
  longform: [30023, 9802],
  reports: [1984],
  reposts: [6, 16],
  reactions: [7, 17],
};

const KIND_CATEGORY = new Map<number, PowCategory>(
  Object.entries(CATEGORY_KINDS).flatMap(([category, kinds]) => kinds.map((kind) => [kind, category as PowCategory])),
);

/** The settings category `kind` is mined under. */
export function powCategory(kind: number): PowCategory {
  return KIND_CATEGORY.get(kind) ?? 'other';
}

/** Mining runs on the UI thread, so it yields this often. */
const SLICE_MS = 5;

/**
 * Kinds the user's signer signs that never reach a relay as an EVENT: seals
 * (NIP-59) ride inside a wrap, AUTH and HTTP/Blossom tokens are credentials,
 * and a zap request goes to the LNURL server. An Ankh account's link is
 * proven by the signature of a 26540 without tags, so mining would break it.
 */
const POW_EXEMPT_KINDS = new Set([13, 9734, 22242, 24242, 26540, 27235]);

type EventTemplate = Omit<NostrEvent, 'id' | 'pubkey' | 'sig'>;

let chosenDifficulty = 0;
let chosenCategories = new Set<PowCategory>(DEFAULT_POW_CATEGORIES);

export function setPowDifficulty(bits: number | undefined): void {
  chosenDifficulty = bits === undefined || !Number.isInteger(bits) || bits < 0
    ? 0
    : Math.min(bits, MAX_POW_DIFFICULTY);
}

export function powDifficulty(): number {
  return chosenDifficulty;
}

/** Which categories get mined; unset restores the defaults. */
export function setPowCategories(categories: readonly PowCategory[] | undefined): void {
  chosenCategories = new Set(categories ?? DEFAULT_POW_CATEGORIES);
}

/** NIP-13 difficulty: the number of leading zero bits of an id. */
export function leadingZeroBits(hash: Uint8Array): number {
  let bits = 0;
  for (const byte of hash) {
    if (byte === 0) {
      bits += 8;
      continue;
    }
    return bits + Math.clz32(byte) - 24;
  }
  return bits;
}

/**
 * `template` with a `nonce` tag that gives `pubkey`'s event at least
 * `difficulty` leading zero bits. `created_at` is left alone. Any `nonce` tag
 * already present is replaced.
 */
export async function minePow<T extends EventTemplate>(
  template: T,
  pubkey: string,
  difficulty: number = powDifficulty(),
): Promise<T> {
  const tags = template.tags.filter(([name]) => name !== 'nonce');
  if (difficulty <= 0) return tags.length === template.tags.length ? template : { ...template, tags };

  // The NIP-01 serialization, split around the nonce value so only the nonce and
  // what follows it are hashed per attempt.
  const target = String(difficulty);
  const tagsJson = JSON.stringify([...tags, ['nonce', '', target]]);
  const tail = `",${JSON.stringify(target)}]]`;
  const prefix = `[0,${JSON.stringify(pubkey)},${template.created_at},${template.kind},${tagsJson.slice(0, -tail.length)}`;
  const encoder = new TextEncoder();
  const base = sha256.create().update(encoder.encode(prefix));
  const suffix = encoder.encode(`${tail},${JSON.stringify(template.content)}]`);

  let sliceStart = performance.now();
  for (let n = 0; ; n++) {
    const nonce = n.toString();
    const hash = base.clone().update(encoder.encode(nonce)).update(suffix).digest();
    if (leadingZeroBits(hash) >= difficulty) {
      return { ...template, tags: [...tags, ['nonce', nonce, target]] };
    }
    // Checked every attempt: one hashes the whole content, so on a slow phone a
    // few dozen already overrun the slice.
    if (performance.now() - sliceStart >= SLICE_MS) {
      await yieldToEventLoop();
      sliceStart = performance.now();
    }
  }
}

/** A macrotask turn without `setTimeout`'s nested 4ms clamp, which would idle a long mine ~half the time. */
function yieldToEventLoop(): Promise<void> {
  if (typeof MessageChannel === 'undefined') return new Promise((resolve) => setTimeout(resolve, 0));
  return new Promise((resolve) => {
    const { port1, port2 } = new MessageChannel();
    port1.onmessage = () => {
      port1.close();
      resolve();
    };
    port2.postMessage(null);
  });
}

/**
 * Mines `template` for `pubkey` when its kind's category is chosen, unless the
 * kind is never published as an event. Unmined, any stale `nonce` tag is still
 * dropped, since it would claim work the id doesn't have.
 */
export function minePowFor<T extends EventTemplate>(template: T, pubkey: string): Promise<T> {
  if (POW_EXEMPT_KINDS.has(template.kind)) return Promise.resolve(template);
  const difficulty = chosenCategories.has(powCategory(template.kind)) ? powDifficulty() : 0;
  return minePow(template, pubkey, difficulty);
}

/**
 * `signer` with proof of work mined into every event before it is signed, so a
 * bunker or extension is asked to sign the final event.
 */
export function signerWithPow<S extends NostrSigner>(signer: S, pubkey: string): S {
  return new Proxy(signer, {
    get(target, prop) {
      if (prop === 'signEvent') {
        return async (event: EventTemplate) => target.signEvent(await minePowFor(event, pubkey));
      }
      // Bound to the signer itself: class signers keep their keys in #private fields.
      const value = Reflect.get(target, prop, target);
      return typeof value === 'function' ? value.bind(target) : value;
    },
  });
}
