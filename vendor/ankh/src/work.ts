// 02 §7: proof of work. A record's `work` has a proof for each algorithm that
// work was done by, under its name, and anyone may add one, which its id and
// signature leave out. This version has one algorithm, `hashwx`: its proof is
// a nonce, and its work the number of leading zero bits of a HashWX hash of
// the record's id and that.

import { sha256 } from '@noble/hashes/sha2.js';
import { cidBytes, concat, fail, isObject } from './codec.ts';
import { checkHashWX, compileHashWX, interpretHashWX, makeHashWX, type RunningHashWX } from './hashwx.ts';
import { FIELD_NAME } from './kinds.ts';

/** What proves work by an algorithm, in the form that it has them (02 §2.11). */
export type Proof = number | string;
/** Proofs of work by algorithm: a record's `work` (02 §2.11). */
export type Proofs = Readonly<Record<string, Proof>>;
/** Bits of work by algorithm. Those of one say nothing of another's (02 §7). */
export type Bits = Readonly<Record<string, number>>;

/** A record as far as its work goes. */
interface Worked {
  id: string;
  work?: Proofs;
}

/** 02 §2.11: the most proofs a record has, and the most characters of one that is a string. */
export const MAX_PROOFS = 8;
export const MAX_PROOF_LENGTH = 1_024;

/** How to look for a proof: from which nonce, in how many tries, and which part of all, when threads share them out. */
export interface Mining {
  start?: number;
  limit?: number;
  share?: { of: number; among: number };
}

/** A way to prove work (02 §7). Its name stands for all of it: one that differs in anything has another. */
export interface WorkAlgorithm {
  /** Why this isn't a proof of its form, or undefined if it is. */
  problem(proof: Proof): string | undefined;
  /** The bits of work that a proof gives the record with this id. */
  bits(id: string, proof: Proof): number;
  /** The most bits a proof can give. */
  most: number;
  mine(id: string, bits: number, o: Mining): { proof: Proof; tries: number };
}

/** The largest nonce: numbers are integers from 0 to 2^53 - 1 (05 §1). */
export const MAX_NONCE = Number.MAX_SAFE_INTEGER;

/** How many nonces in a row are tried with one hash function (02 §7.1). */
export const NONCES_PER_FUNCTION = 65_536;

/** The most work there is: a hash has 64 bits. */
export const MOST_WORK = 64;

/** Is this a proof by HashWX, a nonce (02 §7.1)? */
function isNonce(x: unknown): x is number {
  return typeof x === 'number' && Number.isSafeInteger(x) && x >= 0;
}

/** The seed of the hash function that a nonce is tried with: `id` is the bytes of the record's, `of` the function's number. */
function seedOf(id: Uint8Array, of: number): Uint8Array {
  const number = new Uint8Array(8);
  new DataView(number.buffer).setBigUint64(0, BigInt(of), true);
  return sha256(concat(id, number));
}

const zeroBits = (hash: bigint) => (hash === 0n ? MOST_WORK : MOST_WORK - hash.toString(2).length);

/** The hash function of a seed, compiled where it can be: a web page's policy may allow no WebAssembly. */
function running(seed: Uint8Array): RunningHashWX {
  const f = makeHashWX(seed);
  try {
    return compileHashWX(f);
  } catch {
    const hash = (nonce: bigint) => interpretHashWX(f, nonce);
    return {
      hash,
      find(nonce, end, bits) {
        while (nonce < end && zeroBits(hash(nonce)) < bits) nonce++;
        return nonce;
      },
    };
  }
}

/** 02 §7.1: HashWX. A nonce is tried with the function of its number, from the id. */
const hashwx: WorkAlgorithm = {
  problem: (nonce) => (isNonce(nonce) ? undefined : 'a proof by hashwx is an integer from 0 to 2^53 - 1'),
  bits(id, proof) {
    const nonce = proof as number;
    return zeroBits(checkHashWX(seedOf(cidBytes(id), Math.floor(nonce / NONCES_PER_FUNCTION)), BigInt(nonce)));
  },
  most: MOST_WORK,
  /**
   * Tries `start`, `start + 1` and so on, up to `limit` tries. With `share`,
   * it tries only the nonces of every `among`th hash function, from the
   * `of`th, so that many threads can look at once, each for its own.
   */
  mine(id, bits, o) {
    const { of: own, among } = o.share ?? { of: 0, among: 1 };
    let tries = 0;
    const bytes = cidBytes(id);
    for (let from = o.start ?? 0; from <= MAX_NONCE && tries < (o.limit ?? Infinity); ) {
      const of = Math.floor(from / NONCES_PER_FUNCTION);
      const next = (of + 1) * NONCES_PER_FUNCTION;
      if (of % among === own) {
        const end = Math.min(next, from + (o.limit ?? Infinity) - tries);
        const nonce = Number(running(seedOf(bytes, of)).find(BigInt(from), BigInt(end), bits));
        if (nonce < end) return { proof: nonce, tries: tries + nonce - from + 1 };
        tries += end - from;
      }
      from = next;
    }
    fail('unsupported', `no nonce gives ${bits} bits of work within the tries allowed`);
  },
};

/** The algorithms this version has, by name. To add one is to add it here. */
export const WORK_ALGORITHMS: Readonly<Record<string, WorkAlgorithm>> = { hashwx };

/** Does this version have an algorithm of this name? */
export const knowsWork = (alg: string) => Object.hasOwn(WORK_ALGORITHMS, alg);

function algorithm(alg: string): WorkAlgorithm {
  if (!knowsWork(alg)) fail('unsupported', `this version has no proof of work by ${alg}`);
  return WORK_ALGORITHMS[alg]!;
}

/** Is this a name that an algorithm may have (02 §2.11)? */
export const isWorkName = (x: string) => FIELD_NAME.test(x);

/** 02 §2.11: check a record's `work`. Of a proof by an algorithm it doesn't have, it checks only what holds for all. */
export function checkProofs(x: unknown): Proofs {
  if (!isObject(x)) fail('invalid', 'work is an object of proofs, by algorithm');
  const all = Object.entries(x);
  if (all.length === 0 || all.length > MAX_PROOFS) fail('invalid', `work has from 1 to ${MAX_PROOFS} proofs`);
  for (const [alg, proof] of all) {
    if (!isWorkName(alg)) fail('invalid', `work: not the name of an algorithm: ${alg}`);
    if (typeof proof === 'string' ? [...proof].length > MAX_PROOF_LENGTH : !isNonce(proof)) {
      fail('invalid', `work: a proof is an integer from 0 to 2^53 - 1, or a string of at most ${MAX_PROOF_LENGTH} characters`);
    }
    const problem = knowsWork(alg) ? WORK_ALGORITHMS[alg]!.problem(proof as Proof) : undefined;
    if (problem) fail('invalid', `work: ${problem}`);
  }
  return x as Proofs;
}

/** 02 §7: a record without the proofs that this version can't check, which a relay doesn't keep. The same one, if it has none. */
export function withKnownWork<T extends Worked>(record: T): T {
  const all = Object.entries(record.work ?? {});
  const known = all.filter(([alg]) => knowsWork(alg));
  if (known.length === all.length) return record;
  const { work: _, ...rest } = record;
  return (known.length === 0 ? rest : { ...rest, work: Object.fromEntries(known) }) as T;
}

// Queries ask the work of a record again and again.
const counted = new WeakMap<Proofs, Map<string, number>>();

/** 02 §7: a record's work by an algorithm, in bits. One without a proof by it has none. */
export function workOf(record: Worked, alg: string): number {
  const { bits, problem } = algorithm(alg);
  const { id, work } = record;
  if (work === undefined || !Object.hasOwn(work, alg)) return 0;
  const proof = work[alg]!;
  const why = problem(proof);
  if (why) fail('invalid', why);
  let known = counted.get(work);
  if (!known) counted.set(work, (known = new Map()));
  const key = `${alg} ${id}`;
  let n = known.get(key);
  if (n === undefined) known.set(key, (n = bits(id, proof)));
  return n;
}

/** Find a proof by an algorithm that gives the record with this id at least `bits` of work (02 §7). */
export function mine(alg: string, id: string, bits: number, o: Mining = {}): { proof: Proof; tries: number } {
  const a = algorithm(alg);
  if (!Number.isInteger(bits) || bits < 0 || bits > a.most) fail('invalid', `work by ${alg} is from 0 to ${a.most} bits`);
  return a.mine(id, bits, o);
}

/** A record with a proof by an algorithm, in place of any it had. */
export function withProof<T extends Worked>(record: T, alg: string, proof: Proof): T {
  return { ...record, work: { ...record.work, [alg]: proof } };
}

/** A record with at least this much work by each algorithm named (02 §7): the same one, with other proofs where it has less. Whoever has it can do this. */
export function withWork<T extends Worked>(record: T, bits: Bits): T {
  for (const [alg, n] of Object.entries(bits)) if (workOf(record, alg) < n) record = withProof(record, alg, mine(alg, record.id, n).proof);
  return record;
}

/** The most that any of these has by each algorithm, so that work as much as that does for all of them. */
export function mostWork(all: readonly (Bits | undefined)[]): Bits {
  const out: Record<string, number> = {};
  for (const bits of all) for (const [alg, n] of Object.entries(bits ?? {})) out[alg] = Math.max(out[alg] ?? 0, n);
  return out;
}

/**
 * The work to do where any one algorithm's is enough (10 §1.1): by the one
 * that asks the least of what's the `most` a client does by it. Undefined if
 * this version has none of them, or each asks for more than that.
 */
export function leastWork(asked: Bits, most: Bits): Bits | undefined {
  const share = ([alg, n]: [string, number]) => n / most[alg]!;
  const can = Object.entries(asked).filter(([alg, n]) => knowsWork(alg) && n <= (most[alg] ?? 0));
  const [least] = can.sort((a, b) => share(a) - share(b));
  return least && { [least[0]]: least[1] };
}
