/** How long to gather keys for: a frame, in which a feed's cards all ask. */
const WAIT_MS = 16;
/** The most keys in one request. */
const MOST = 50;

/**
 * Turns requests for one thing each into one request for many: a page of
 * cards asks for each of its authors, and the relay is asked once.
 */
export class Batch<T> {
  private readonly load: (keys: string[]) => Promise<ReadonlyMap<string, T>>;
  private waiting = new Map<string, { promise: Promise<T | undefined>; resolve: (value: T | undefined) => void; reject: (error: unknown) => void }>();
  private timer: ReturnType<typeof setTimeout> | undefined;

  constructor(load: (keys: string[]) => Promise<ReadonlyMap<string, T>>) {
    this.load = load;
  }

  get(key: string): Promise<T | undefined> {
    const before = this.waiting.get(key);
    if (before) return before.promise;
    let resolve!: (value: T | undefined) => void;
    let reject!: (error: unknown) => void;
    const promise = new Promise<T | undefined>((yes, no) => {
      resolve = yes;
      reject = no;
    });
    this.waiting.set(key, { promise, resolve, reject });
    if (this.waiting.size >= MOST) this.send();
    else this.timer ??= setTimeout(() => this.send(), WAIT_MS);
    return promise;
  }

  private send(): void {
    clearTimeout(this.timer);
    this.timer = undefined;
    const asked = this.waiting;
    this.waiting = new Map();
    this.load([...asked.keys()]).then(
      (found) => asked.forEach(({ resolve }, key) => resolve(found.get(key))),
      (error: unknown) => asked.forEach(({ reject }) => reject(error)),
    );
  }
}

/** One batch for each combination of `args`, such as the relays asked. */
export function batches<T, A extends unknown[]>(load: (keys: string[], ...args: A) => Promise<ReadonlyMap<string, T>>): (...args: A) => Batch<T> {
  const all = new Map<string, Batch<T>>();
  return (...args) => {
    const id = JSON.stringify(args);
    let batch = all.get(id);
    if (!batch) all.set(id, (batch = new Batch((keys) => load(keys, ...args))));
    return batch;
  };
}
