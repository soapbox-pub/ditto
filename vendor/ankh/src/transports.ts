// 14 §5: what carries requests to a signer. Each gives a client the same thing,
// a function that takes a method and its params, so a client is written once.

import { randomBytes } from '@noble/hashes/utils.js';
import { b64u, H, hex, isObject, utf8 } from './codec.ts';
import { MAX_MESSAGE_BYTES, type AnkhSigner, type SignerAnswer, type SignerClient, type SignerFailure, type SignerRequest } from './signer.ts';

/** Asks a signer something: `window.ankh.signer`, or the same over another transport. Rejects with a `SignerError`. */
export type CallSigner = (request: SignerRequest) => Promise<unknown>;

/** 14 §5.2: an error with the members of a response's. */
export class SignerError extends Error {
  readonly code: string;
  readonly key?: string;
  constructor({ code, message, key }: SignerFailure) {
    super(message ?? code);
    this.code = code;
    if (key !== undefined) this.key = key;
  }
}

function resultOf(answer: SignerAnswer): unknown {
  if ('error' in answer) throw new SignerError(answer.error);
  return answer.result;
}

/** 14 §5.2: what a page of `origin` has as `window.ankh`. */
export function browserProvider(signer: AnkhSigner, origin: string): { readonly signer: CallSigner } {
  return {
    signer: async (request) => {
      // What crosses to the signer and back is JSON, whatever a page gives.
      let text: string | undefined;
      try {
        text = JSON.stringify(request);
      } catch {
        // A cycle, or a BigInt.
      }
      if (text === undefined || utf8(text).length > MAX_MESSAGE_BYTES) throw new SignerError({ code: 'invalid', message: `a request is JSON of up to ${MAX_MESSAGE_BYTES} bytes` });
      const answer = await signer.answer({ name: origin, namespace: origin }, JSON.parse(text));
      return resultOf(JSON.parse(JSON.stringify(answer)) as SignerAnswer);
    },
  };
}

/** Splits what comes over a stream into lines of up to `MAX_MESSAGE_BYTES`, and calls `tooLong` for a longer one. */
function lines(take: (line: string) => void, tooLong: () => void): (chunk: Uint8Array) => void {
  let parts: Uint8Array[] = [];
  let length = 0;
  let over = false;
  return (chunk) => {
    while (!over) {
      const end = chunk.indexOf(0x0a);
      const part = end < 0 ? chunk : chunk.subarray(0, end);
      length += part.length;
      if (length > MAX_MESSAGE_BYTES) {
        over = true;
        return tooLong();
      }
      parts.push(part);
      if (end < 0) return;
      const line = new Uint8Array(length);
      let at = 0;
      for (const p of parts) {
        line.set(p, at);
        at += p.length;
      }
      parts = [];
      length = 0;
      take(new TextDecoder().decode(line));
      chunk = chunk.subarray(end + 1);
    }
  };
}

const parse = (line: string): unknown => {
  try {
    return JSON.parse(line);
  } catch {
    return undefined;
  }
};

/** 14 §5.3: a signer on a Unix socket. */
export class SocketSigner {
  private readonly signer: AnkhSigner;
  private readonly name: string;
  /** The OS user of each client, by its secret's digest. */
  private readonly users = new Map<string, string>();

  constructor(signer: AnkhSigner, name: string) {
    this.signer = signer;
    this.name = name;
  }

  /** Greets a connection by `user`, whom the caller has from the socket's peer credentials. Gives what takes its bytes. */
  accept(user: string, write: (line: string) => void, close: () => void): (chunk: Uint8Array) => void {
    const send = (message: unknown) => write(JSON.stringify(message) + '\n');
    const digest = (secret: string) => hex(H(utf8(secret)));
    /** The client, once it has shown its secret or been given one. */
    let client: SignerClient | undefined;
    let first = true;
    send({ signer: this.name });

    const answer = async (m: Record<string, unknown> & { id: string }) => {
      // One without a secret holds nothing, and is given one as it connects.
      const secret = client ? undefined : b64u.encode(randomBytes(32));
      const from = client ?? { name: digest(secret!) };
      const answered = await this.signer.answer(from, m);
      const connected = secret !== undefined && m.method === 'connect' && 'result' in answered;
      if (connected) {
        this.users.set(from.name, user);
        client = from;
      }
      send({ id: m.id, ...answered, ...(connected ? { secret } : {}) });
    };
    // One at a time, so that a client is given one secret however many requests it starts with.
    let before = Promise.resolve();

    return lines((line) => {
      const m = parse(line);
      const hello = first && isObject(m) && typeof m.secret === 'string' && !('method' in m);
      first = false;
      if (hello) {
        const name = digest(m.secret as string);
        if (this.users.get(name) === user) client = { name };
        return;
      }
      if (!isObject(m) || typeof m.id !== 'string' || typeof m.method !== 'string')
        return send({ id: isObject(m) && typeof m.id === 'string' ? m.id : null, error: { code: 'invalid', message: 'a request has an id and a method, both strings' } });
      const request = m as Record<string, unknown> & { id: string };
      if (client) void answer(request);
      else before = before.then(() => answer(request));
    }, close);
  }
}

/** 14 §5.3: a client's side of a Unix socket. `data` takes what comes from it, and `closed` is for when it ends. */
export function socketClient(write: (line: string) => void, secret?: string): { signer: CallSigner; data: (chunk: Uint8Array) => void; closed: () => void; readonly secret: string | undefined } {
  const waiting = new Map<string, { resolve: (x: unknown) => void; reject: (e: Error) => void }>();
  let next = 0;
  if (secret !== undefined) write(JSON.stringify({ secret }) + '\n');
  const closed = () => {
    for (const { reject } of waiting.values()) reject(new SignerError({ code: 'unavailable', message: 'the connection closed' }));
    waiting.clear();
  };
  return {
    signer: ({ method, params }) =>
      new Promise((resolve, reject) => {
        const id = String(++next);
        waiting.set(id, { resolve, reject });
        write(JSON.stringify({ id, method, params }) + '\n');
      }),
    data: lines((line) => {
      const m = parse(line);
      if (!isObject(m) || typeof m.id !== 'string') return;
      if (typeof m.secret === 'string') secret = m.secret;
      const asked = waiting.get(m.id);
      waiting.delete(m.id);
      try {
        asked?.resolve(resultOf(m as unknown as SignerAnswer));
      } catch (e) {
        asked?.reject(e as Error);
      }
    }, closed),
    closed,
    get secret() {
      return secret;
    },
  };
}
