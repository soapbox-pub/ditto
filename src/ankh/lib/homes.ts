import { engine } from '../engine';

/** How long to wait to hear where someone's homes are, before going on without. */
const PATIENCE_MS = 3_000;

/** The relays that have all that someone publishes, and all that's meant for them (spec 13), or none if they aren't known soon. */
export async function homesNow(identity: string, relays: readonly string[]): Promise<string[]> {
  const homes = await Promise.race([
    engine.homes(identity, [...relays]).catch(() => undefined),
    new Promise<undefined>((done) => setTimeout(done, PATIENCE_MS)),
  ]);
  return homes?.relays ?? [];
}

/** Ditto's relays, and then someone's homes. */
export async function withHomes(identity: string, relays: readonly string[]): Promise<string[]> {
  return [...new Set([...relays, ...(await homesNow(identity, relays))])];
}
