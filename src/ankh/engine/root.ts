// What only an account's root signs: key records and erasures. A signature takes
// seconds, or a minute on a slow phone, so it's made on a thread of its own.

import { signer } from '@ankh/ref/algs';
import { keySeeds } from '@ankh/ref/derive';
import { ERASURE_KIND } from '@ankh/ref/kinds';
import type { Filter } from '@ankh/ref/query';
import { createKeyRecord, createRecord, type AnkhRecord } from '@ankh/ref/record';
import { parseSecret } from '@ankh/ref/seed';

export type RootTask =
  /** A version of the record of a signing key. */
  | { make: 'key'; key: string; updated: string; published?: string; until?: string; revoked?: 'compromised'; since?: string; allow?: Filter }
  /** Deletes all that the account published until then (spec 04 §5.1). */
  | { make: 'erasure'; published: string };

export interface RootWork {
  secret: string;
  task: RootTask;
}

export function makeAsRoot({ secret, task }: RootWork): AnkhRecord {
  const root = signer('slh128s', keySeeds.root(parseSecret(secret)));
  if (task.make === 'erasure') {
    return createRecord({ author: root.identity, signer: root, kind: ERASURE_KIND, published: task.published, body: { identity: root.identity } });
  }
  const { make: _, ...key } = task;
  return createKeyRecord({ root, ...key });
}

export async function signAsRoot(work: RootWork): Promise<AnkhRecord> {
  let thread: Worker | undefined;
  try {
    thread = new Worker(new URL('./root.worker.ts', import.meta.url), { type: 'module' });
    const started = thread;
    return await new Promise<AnkhRecord>((resolve, reject) => {
      started.addEventListener('message', ({ data }: MessageEvent<AnkhRecord>) => resolve(data));
      started.addEventListener('error', (e) => reject(new Error(e.message || 'A thread did not start')));
      started.postMessage(work);
    });
  } catch {
    // Some WebViews give a worker no workers of its own.
    return makeAsRoot(work);
  } finally {
    thread?.terminate();
  }
}
