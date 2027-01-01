// The page's side of the Ankh worker: starts it when it's first needed, and
// turns messages into promises.

import type { ConnectionState } from '@ankh-protocol/ankh/connections';
import type { AnkhRecord } from '@ankh-protocol/ankh/record';

import { askExtension } from '../extension';
import type { AnkhEngine, EngineFailure, FromWorker, ToWorker } from './types';

/** What a relay, a signer or the engine refused something with. */
export class AnkhEngineError extends Error {
  readonly code: string;
  readonly page?: string;
  constructor({ code, message, page }: EngineFailure) {
    super(message);
    this.name = 'AnkhEngineError';
    this.code = code;
    if (page !== undefined) this.page = page;
  }
}

let worker: Worker | undefined;
let last = 0;
const waiting = new Map<number, { resolve: (result: unknown) => void; reject: (error: Error) => void }>();
const followers = new Map<number, (record: AnkhRecord) => void>();
const connections = new Set<(identity: string, connection: ConnectionState) => void>();
const keyRecords = new Set<(identity: string, keyRecord: AnkhRecord) => void>();

function start(): Worker {
  if (worker) return worker;
  if (typeof Worker === 'undefined') throw new AnkhEngineError({ code: 'unsupported', message: 'There are no workers here' });
  worker = new Worker(new URL('./worker.ts', import.meta.url), { type: 'module' });
  worker.addEventListener('message', ({ data }: MessageEvent<FromWorker>) => {
    if ('connection' in data) {
      for (const take of connections) take(data.identity, data.connection);
      return;
    }
    if ('keyRecord' in data) {
      for (const take of keyRecords) take(data.identity, data.keyRecord);
      return;
    }
    if ('ask' in data) {
      void askExtension(data.request).then((answer) => send({ answered: data.ask, answer }));
      return;
    }
    if ('record' in data) {
      followers.get(data.id)?.(data.record);
      return;
    }
    const ask = waiting.get(data.id);
    waiting.delete(data.id);
    if ('error' in data) ask?.reject(new AnkhEngineError(data.error));
    else ask?.resolve(data.result);
  });
  worker.addEventListener('error', (e) => {
    for (const { reject } of waiting.values()) reject(new AnkhEngineError({ code: 'crashed', message: e.message || 'The Ankh worker did not start' }));
    waiting.clear();
  });
  return worker;
}

const send = (message: ToWorker) => start().postMessage(message);

const calls = new Proxy({}, {
  get: (_, op: string) => (...args: unknown[]) => new Promise((resolve, reject) => {
    const id = ++last;
    waiting.set(id, { resolve, reject });
    try {
      send({ id, op, args } as ToWorker);
    } catch (e) {
      waiting.delete(id);
      reject(e as Error);
    }
  }),
}) as AnkhEngine;

export const engine: AnkhEngine = new Proxy(calls, {
  get(target, name: keyof AnkhEngine) {
    if (name === 'follow') return follow;
    if (name === 'onConnection') return onConnection;
    if (name === 'onKeyRecord') return onKeyRecord;
    return target[name];
  },
});

const follow: AnkhEngine['follow'] = (where, relays, take, as) => {
  const id = ++last;
  try {
    send({ id, follow: { where, relays, ...(as === undefined ? {} : { as }) } });
  } catch {
    return () => {};
  }
  followers.set(id, take);
  return () => {
    followers.delete(id);
    worker?.postMessage({ unfollow: id } satisfies ToWorker);
  };
};

const onConnection: AnkhEngine['onConnection'] = (take) => {
  connections.add(take);
  return () => connections.delete(take);
};

const onKeyRecord: AnkhEngine['onKeyRecord'] = (take) => {
  keyRecords.add(take);
  return () => keyRecords.delete(take);
};
