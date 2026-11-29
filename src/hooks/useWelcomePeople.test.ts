import { describe, expect, it } from 'vitest';
import type { NostrEvent } from '@nostrify/nostrify';

import { ARCHETYPES, buildSections, MIN_PEOPLE, type Archetype } from '@/hooks/useWelcomePeople';

/**
 * Onboarding only suggests people from the Discover network. Discovery for
 * most sections runs relay-wide, so the network check in buildSections is the
 * only thing keeping strangers' work (and the pictures it's showcased by) out.
 * These tests build valid work for every section from people inside and
 * outside the network, and check only the insiders are ever suggested.
 */

let seq = 0;
const hex = (n: number) => n.toString(16).padStart(64, '0');
const now = Math.floor(Date.now() / 1000);

function event(pubkey: string, kind: number, tags: string[][], content = ''): NostrEvent {
  seq += 1;
  return { id: hex(1_000_000 + seq), pubkey, kind, tags, content, created_at: now - seq, sig: '0'.repeat(128) };
}

/** A piece of work the archetype's preview can show. */
function workFor(a: Archetype, pubkey: string): NostrEvent {
  const img = `https://img.example/${pubkey.slice(-8)}-${a.id}.jpg`;
  switch (a.preview) {
    case 'photos':
      return event(pubkey, 20, [['t', a.tags![0]], ['imeta', `url ${img}`, 'm image/jpeg']]);
    case 'themes':
      return event(pubkey, a.kinds[0], [
        ['d', `theme-${pubkey.slice(-8)}`],
        ['title', 'Evening garden'],
        ['c', '#101820', 'background'],
        ['c', '#f2f2f2', 'text'],
        ['c', '#ff7a59', 'primary'],
        ['bg', `url ${img}`],
      ]);
    case 'track':
      return event(pubkey, a.kinds[0], [['title', 'Morning light'], ['url', 'https://audio.example/a.mp3'], ['image', img]]);
    case 'game':
      return event(pubkey, a.kinds[0], [
        ['m', 'application/x-webxdc'],
        ['alt', 'Webxdc app: Puzzle Garden'],
        ['url', 'https://files.example/puzzle.xdc'],
        ['image', img],
      ]);
    case 'cover':
      return event(pubkey, a.kinds[0], [['d', 'piece'], ['title', 'Notes from the orchard'], ['image', img]]);
    case 'talk':
      return event(pubkey, 1, [], 'Spent the weekend restoring an old wooden boat with my kids, slowly.');
    case 'ditto':
      return event(pubkey, 2256, []);
  }
}

/** Five people in the network and five outside it, outsiders ranked first. */
function scenario(id: string, work: (pubkey: string) => NostrEvent[], base: number) {
  const insiders = Array.from({ length: MIN_PEOPLE + 1 }, (_, i) => hex(base + i));
  const outsiders = Array.from({ length: MIN_PEOPLE + 1 }, (_, i) => hex(base + 500 + i));
  return {
    insiders,
    outsiders,
    events: [...outsiders, ...insiders].flatMap(work),
    candidates: { [id]: [...outsiders, ...insiders] },
  };
}

describe('buildSections', () => {
  it.each(ARCHETYPES.map((a, i) => [a.id, a, i] as const))('only suggests people from the Discover network in %s', (_id, a, i) => {
    const { insiders, outsiders, events, candidates } = scenario(a.id, (pk) => [workFor(a, pk)], (i + 1) * 10_000);

    const section = buildSections(events, candidates, new Set(insiders)).find((s) => s.id === a.id);

    // The section has to actually render, or the check below proves nothing.
    expect(section, `${a.id} should show its in-network people`).toBeDefined();
    const shown = section!.people.map((p) => p.pubkey);
    expect(shown.length).toBeGreaterThanOrEqual(MIN_PEOPLE);
    for (const pubkey of outsiders) expect(shown).not.toContain(pubkey);
  });

  it('only suggests people from the Discover network as Ditto regulars', () => {
    const regular = (pk: string) => [event(pk, 2256, []), event(pk, 3367, [['c', '#ff7a59']])];
    const { insiders, outsiders, events, candidates } = scenario('regulars', regular, 900_000);

    const section = buildSections(events, candidates, new Set(insiders)).find((s) => s.id === 'regulars');

    expect(section).toBeDefined();
    const shown = section!.people.map((p) => p.pubkey);
    for (const pubkey of outsiders) expect(shown).not.toContain(pubkey);
  });

  it('shows no section made only of people outside the network', () => {
    const events: NostrEvent[] = [];
    const candidates: Record<string, string[]> = {};
    ARCHETYPES.forEach((a, i) => {
      const outsiders = Array.from({ length: MIN_PEOPLE + 1 }, (_, j) => hex(2_000_000 + i * 100 + j));
      events.push(...outsiders.map((pk) => workFor(a, pk)));
      candidates[a.id] = outsiders;
    });

    expect(buildSections(events, candidates, new Set())).toEqual([]);
  });
});
