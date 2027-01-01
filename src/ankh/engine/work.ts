// Proof of work for relays, on as many threads as it's worth.

import { mine, type Bits, type Proof, type Proofs, withProof, workOf } from '@ankh-protocol/ankh/work';

/** Work of fewer bits takes less time than starting threads. */
const WORTH_THREADS: Bits = { hashwx: 18 };
const MOST_THREADS = 8;

/** The most work done for a relay without asking, in bits: some seconds of it. */
export const MAX_WORK: Bits = { hashwx: 20 };

export interface WorkShare {
  alg: string;
  id: string;
  bits: number;
  share: { of: number; among: number };
}

/** A record with at least this much work by each algorithm named. */
export async function withWork<T extends { id: string; work?: Proofs }>(record: T, bits: Bits): Promise<T> {
  for (const [alg, n] of Object.entries(bits)) {
    if (workOf(record, alg) < n) record = withProof(record, alg, await proofFor(alg, record.id, n));
  }
  return record;
}

async function proofFor(alg: string, id: string, bits: number): Promise<Proof> {
  const among = Math.min(navigator.hardwareConcurrency || 1, MOST_THREADS);
  if (bits < (WORTH_THREADS[alg] ?? Infinity) || among < 2) return mine(alg, id, bits).proof;
  const threads: Worker[] = [];
  try {
    return await new Promise<Proof>((resolve, reject) => {
      for (let of = 0; of < among; of++) {
        const thread = new Worker(new URL('./work.worker.ts', import.meta.url), { type: 'module' });
        threads.push(thread);
        thread.addEventListener('message', ({ data }: MessageEvent<Proof>) => resolve(data));
        thread.addEventListener('error', (e) => reject(new Error(e.message || 'A thread did not start')));
        thread.postMessage({ alg, id, bits, share: { of, among } } satisfies WorkShare);
      }
    });
  } catch {
    // Some WebViews give a worker no workers of its own.
    return mine(alg, id, bits).proof;
  } finally {
    for (const thread of threads) thread.terminate();
  }
}
