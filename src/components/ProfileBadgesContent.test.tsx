import { describe, it, expect, vi } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';
import type { NostrEvent, NostrFilter } from '@nostrify/nostrify';

import { TestApp } from '@/test/TestApp';
import { ProfileBadgesContent } from './ProfileBadgesContent';

const OWNER = 'a'.repeat(64);
const ISSUER = 'b'.repeat(64);
const ATTACKER = 'c'.repeat(64);
const GENUINE_AWARD = '1'.repeat(64);
const FORGED_AWARD = '2'.repeat(64);

const genuineA = `30009:${ISSUER}:gold-star`;
const forgedA = `30009:${ISSUER}:core-dev`;

function ev(partial: Partial<NostrEvent>): NostrEvent {
  return { id: '0'.repeat(64), pubkey: ISSUER, kind: 1, created_at: 1, content: '', tags: [], sig: 'f'.repeat(128), ...partial };
}

const definitions = [
  ev({ id: '5'.repeat(64), kind: 30009, tags: [['d', 'gold-star'], ['name', 'Gold Star']] }),
  ev({ id: '6'.repeat(64), kind: 30009, tags: [['d', 'core-dev'], ['name', 'Core Developer']] }),
];
const awards = [
  ev({ id: GENUINE_AWARD, kind: 8, tags: [['a', genuineA], ['p', OWNER]] }),
  // Signed by someone other than the badge's issuer.
  ev({ id: FORGED_AWARD, pubkey: ATTACKER, kind: 8, tags: [['a', forgedA], ['p', OWNER]] }),
];

const query = vi.fn(async (filters: NostrFilter[]): Promise<NostrEvent[]> => {
  const kinds = filters.flatMap((f) => f.kinds ?? []);
  if (kinds.includes(8)) return awards;
  if (kinds.includes(30009)) return definitions;
  return [];
});

vi.mock('@nostrify/react', async (importOriginal) => ({
  ...await importOriginal<typeof import('@nostrify/react')>(),
  useNostr: () => ({ nostr: { query, group: () => ({ query: async () => [] }), relay: () => ({ query: async () => [] }) } }),
}));

describe('ProfileBadgesContent', () => {
  it('shows badges awarded by their issuer and hides forged ones', async () => {
    const list = ev({
      pubkey: OWNER,
      kind: 10008,
      tags: [['a', genuineA], ['e', GENUINE_AWARD], ['a', forgedA], ['e', FORGED_AWARD]],
    });
    render(<TestApp><ProfileBadgesContent event={list} /></TestApp>);

    expect(await screen.findByText('Gold Star')).toBeInTheDocument();
    await waitFor(() => expect(screen.queryByText('Core Developer')).toBeNull());
    expect(screen.queryByText('core-dev')).toBeNull();
  });
});
