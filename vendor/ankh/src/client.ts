// A client's side of 07 §2, 08 and 09 §7: publishing to a relay, asking it,
// and following a query, with `fetch` alone, so it runs in browsers and Node.

import { atRelay } from './address.ts';
import { cidOf, fail, isObject } from './codec.ts';
import type { Challenge } from './challenge.ts';
import { queryTarget, type Failure, type PublishBody } from './http.ts';
import { INFO_PATH, readInfo, ruleFor, type FullInfo } from './info.ts';
import { definitionFromBytes, type Definition, type KindLookup } from './kinds.ts';
import { publishRequest } from './publish.ts';
import type { AnkhRecord } from './record.ts';
import type { Scope, SplitCount } from './sync.ts';
import { leastWork, mostWork, type Bits } from './work.ts';

/** What a relay refused a request with (07 §1.6), or `unavailable` if it gave no answer. */
export class RelayError extends Error {
  readonly relay: string;
  readonly code: string;
  readonly challenges: Challenge[];
  /** With `conflict`: the version that is current (07 §2.1). */
  readonly current?: string;
  /** In how many seconds to ask again, if it said so. */
  retryAfter?: number;
  constructor(relay: string, error: Omit<Failure, 'code'> & { code: string }) {
    super(error.message ?? error.code);
    this.relay = relay;
    this.code = error.code;
    this.challenges = error.challenges ?? [];
    if (error.current !== undefined) this.current = error.current;
  }

  /** From the body a relay refused a request with, or `otherwise` in words if that isn't an error (07 §1.6). */
  static from(relay: string, body: unknown, otherwise: string): RelayError {
    const error = isObject(body) ? body.error : undefined;
    return new RelayError(relay, isObject(error) && typeof error.code === 'string' ? (error as unknown as Failure) : { code: 'failed', message: otherwise });
  }

  /** The work that would do instead of anything else, if it asks for some that this version can do, of no more than `most` (10 §2). */
  work(most: Bits = MAX_WORK): Bits | undefined {
    const asked = this.challenges.flatMap((c) => (c.type === 'work' ? [[c.alg, c.bits] as const] : []));
    return leastWork(Object.fromEntries(asked), most);
  }

  /** The page that would (10 §2), if it asks for that. */
  get page(): string | undefined {
    return this.challenges.flatMap((c) => (c.type === 'url' ? [c.url] : []))[0];
  }
}

export interface RelayRequest {
  /** The Authorization header, if the request is authenticated (09 §7). */
  auth?: string;
  signal?: AbortSignal;
}

/** The most work a client does for a relay on its own, in bits by algorithm (10 §2): a minute or so of it. */
export const MAX_WORK: Bits = { hashwx: 24 };

/** The longest request target with a query in it (08 §1). */
const MAX_TARGET = 8_000;
/** The longest message of a stream that a client waits for the end of. */
const MAX_MESSAGE = 16_777_216;

/** A relay, by its URL (07 §1.1). What it says of itself is fetched before all else, as only that says where its endpoints are (07 §1.2). */
export class RelayClient {
  readonly url: string;
  /** Its base URL, being found or found, for all the requests that need it at once. */
  private found: Promise<string> | undefined;
  private readonly fetch: typeof fetch;

  constructor(url: string, f: typeof fetch = (...a) => globalThis.fetch(...a)) {
    this.url = url;
    this.fetch = f;
  }

  private async request(target: string, init: RequestInit & { headers?: Record<string, string> }, o: RelayRequest): Promise<Response> {
    return this.ask((await this.base(o)) + target, init, o);
  }

  private async ask(url: string, init: RequestInit & { headers?: Record<string, string> }, { auth, signal }: RelayRequest): Promise<Response> {
    let res: Response;
    try {
      res = await this.fetch(url, { ...init, signal, headers: { ...init.headers, ...(auth === undefined ? {} : { Authorization: auth }) } });
    } catch (e) {
      if (signal?.aborted) throw e;
      throw new RelayError(this.url, { code: 'unavailable', message: `${this.url} doesn't answer` });
    }
    if (res.ok) return res;
    const body: unknown = await res.json().catch(() => undefined);
    // Not an answer of the relay's, so its endpoints may have moved.
    if (res.status === 404 && !(isObject(body) && isObject(body.error))) this.found = undefined;
    const error = RelayError.from(this.url, body, `${this.url} answered ${res.status}`);
    const wait = Number(res.headers.get('Retry-After') ?? NaN);
    if (wait >= 0) error.retryAfter = wait;
    throw error;
  }

  /** What it says of itself (10 §1). */
  async info(o: RelayRequest = {}): Promise<FullInfo> {
    // Another host can't speak for this one, so no redirect is followed.
    const info = readInfo(await (await this.ask(atRelay(this.url, INFO_PATH), { headers: { Accept: 'application/json' }, redirect: 'error' }, o)).json());
    this.found = Promise.resolve(atRelay(this.url, info.path));
    return info;
  }

  /** Its base URL, which the paths of its endpoints come after (07 §1.2). */
  async base({ signal }: RelayRequest = {}): Promise<string> {
    signal?.throwIfAborted();
    const found = (this.found ??= this.info().then(
      ({ path }) => atRelay(this.url, path),
      (e) => {
        this.found = undefined;
        throw e;
      },
    ));
    if (!signal) return found;
    // Whoever stops waiting doesn't stop it for the others.
    let stop = () => {};
    const stopped = new Promise<never>((_, no) => signal.addEventListener('abort', (stop = () => no(signal.reason)), { once: true }));
    return Promise.race([found, stopped]).finally(() => signal.removeEventListener('abort', stop));
  }

  /** Publishes a record with its kind's definition (07 §2), in place of the version it `replaces`, if that's given (07 §2.1). */
  async publish(record: AnkhRecord, lookup: KindLookup, { replaces, ...o }: RelayRequest & { replaces?: string | null } = {}): Promise<PublishBody> {
    const res = await this.request('/records', { method: 'POST', body: JSON.stringify(publishRequest(record, lookup, replaces)), headers: { 'Content-Type': 'application/json' } }, o);
    return (await res.json()) as PublishBody;
  }

  /** Asks for a query's answer, or a stream of it, with it in the URL if it fits there (08 §1). */
  private async send(path: string, query: unknown, accept: string, o: RelayRequest): Promise<Response> {
    const target = queryTarget(path, query);
    const headers = { Accept: accept };
    if (target.length <= MAX_TARGET) return this.request(target, { headers, cache: 'no-store' }, o);
    return this.request(path, { method: 'POST', body: JSON.stringify(query), headers: { ...headers, 'Content-Type': 'application/json' }, cache: 'no-store' }, o);
  }

  /** The first page of what a query finds (08). Whoever uses the records validates them (02 §8). */
  async query(query: unknown, o: RelayRequest = {}): Promise<AnkhRecord[]> {
    return (await this.page(query, o)).records;
  }

  /** The same, with what its `include` finds (08 §9). */
  async page(query: unknown, o: RelayRequest & { after?: string } = {}): Promise<{ records: AnkhRecord[]; included: AnkhRecord[]; next?: string }> {
    const path = '/query';
    const res = await (o.after === undefined
      ? this.send(path, query, 'application/json', o)
      : this.request(`${path}?after=${o.after}`, { method: 'POST', body: JSON.stringify(query), headers: { Accept: 'application/json', 'Content-Type': 'application/json' }, cache: 'no-store' }, o));
    const body: unknown = await res.json();
    if (!isObject(body) || !Array.isArray(body.records)) return fail('failed', `${this.url} answered with no records`);
    return { records: body.records as AnkhRecord[], included: Array.isArray(body.included) ? (body.included as AnkhRecord[]) : [], ...(typeof body.next === 'string' ? { next: body.next } : {}) };
  }

  /** What a query matches in ranges of time, each with a fingerprint (08 §11.1): with `page`, what `findMissing` asks. */
  async split(query: Scope & { split: number }, o: RelayRequest = {}): Promise<SplitCount> {
    const body: unknown = await (await this.send('/count', query, 'application/json', o)).json();
    if (!isObject(body) || !Array.isArray(body.ranges)) return fail('failed', `${this.url} answered with no ranges`);
    return body as unknown as SplitCount;
  }

  /** The definition of a kind (07 §4.1), checked against the kind. */
  async definition(kind: string, o: RelayRequest = {}): Promise<Definition> {
    const res = await this.request(`/files/${kind}`, { headers: { Accept: 'application/json' } }, o);
    return definitionFromBytes(kind, new Uint8Array(await res.arrayBuffer()));
  }

  /**
   * Follows a query (08 §10): `take` gets each record, stored and new, and the
   * next once it's done with that, so a relay sends no faster than it can. It
   * resolves when the stream ends, which is no reason not to open it again,
   * and throws what the relay ended it with.
   */
  async follow(query: unknown, take: (record: AnkhRecord) => void | Promise<void>, o: RelayRequest & { live?: () => void } = {}): Promise<void> {
    const res = await this.send('/query', query, 'text/event-stream', o);
    const reader = res.body!.pipeThrough(new TextDecoderStream() as unknown as ReadableWritablePair<string, Uint8Array>).getReader();
    let text = '';
    for (;;) {
      let chunk: ReadableStreamReadResult<string>;
      try {
        chunk = await reader.read();
      } catch (e) {
        if (o.signal?.aborted) throw e;
        return; // The connection broke.
      }
      if (chunk.done) return;
      // A line may end with a carriage return and a line feed, in two chunks.
      text = (text + chunk.value).replace(/\r\n/g, '\n');
      for (let end = text.indexOf('\n\n'); end >= 0; end = text.indexOf('\n\n')) {
        const lines = text.slice(0, end).split('\n');
        text = text.slice(end + 2);
        const field = (name: string) => lines.filter((l) => l.startsWith(`${name}:`)).map((l) => l.slice(name.length + 1).replace(/^ /, '')).join('\n');
        const event = field('event');
        if (event === 'record') await take(JSON.parse(field('data')) as AnkhRecord);
        else if (event === 'live') o.live?.();
        else if (event === 'closed') throw RelayError.from(this.url, JSON.parse(field('data')), `${this.url} ended the subscription`);
      }
      if (text.length > MAX_MESSAGE) {
        await reader.cancel();
        fail('failed', `${this.url} sent a message without an end`);
      }
    }
  }
}

/**
 * The work to do on a record so that all of these relays take it: the most that any says it asks (10 §1.1), but for what's
 * more than `most`, or by algorithms this version doesn't have. A relay that doesn't answer in `patience` milliseconds is
 * passed over: one that asks for more than it says does so when it refuses (10 §4).
 */
export async function workFor(record: AnkhRecord, relays: readonly RelayClient[], lookup: KindLookup, { most = MAX_WORK, patience = 3_000 } = {}): Promise<Bits> {
  const d = lookup(record.kind);
  if (!d) return {};
  const asked = await Promise.all(relays.map((r) => r.info({ signal: AbortSignal.timeout(patience) }).then((info) => ruleFor(info.publish, record, d)?.work).catch(() => undefined)));
  return mostWork(asked.map((bits) => bits && leastWork(bits, most)));
}
