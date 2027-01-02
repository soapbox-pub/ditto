/** What a promise gives, or undefined if it fails or takes longer than `ms`. */
export const within = <T,>(ms: number, promise: Promise<T>): Promise<T | undefined> =>
  Promise.race([promise.catch(() => undefined), new Promise<undefined>((done) => setTimeout(done, ms))]);
