import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { act, renderHook } from '@testing-library/react';
import { IntlProvider } from 'react-intl';
import { beforeEach, describe, expect, it, vi } from 'vitest';

import { useAddEmojiPack } from '@/hooks/useEmojiPacks';
import { optimisticPatchEventTags, toggleTag } from '@/lib/optimisticEvent';

import type { NostrEvent } from '@nostrify/nostrify';
import type { ReactNode } from 'react';

const SELF = 'a'.repeat(64);
const AUTHOR = 'b'.repeat(64);
const COORD = `30030:${AUTHOR}:cats`;
const LIST_KEY = ['emoji-list', SELF];

const h = vi.hoisted(() => ({
  fresh: vi.fn<() => Promise<NostrEvent | null>>(),
  publish: vi.fn<(t: Record<string, unknown>) => Promise<unknown>>(),
}));

vi.mock('@nostrify/react', () => ({ useNostr: () => ({ nostr: {} }) }));
vi.mock('@/hooks/useCurrentUser', () => ({ useCurrentUser: () => ({ user: { pubkey: SELF } }) }));
vi.mock('@/hooks/useNostrStorage', () => ({ useNostrStorage: () => ({ store: {} }) }));
vi.mock('@/hooks/useNostrPublish', () => ({ useNostrPublish: () => ({ mutateAsync: h.publish }) }));
vi.mock('@/lib/fetchFreshEvent', () => ({ fetchFreshEvent: () => h.fresh() }));

/** Render the hook over a cached list, patched the way the pack's Add button does before publishing. */
function renderPatched(cached: NostrEvent | null) {
  const client = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
  client.setQueryData(LIST_KEY, cached);
  optimisticPatchEventTags(client, LIST_KEY, {
    kind: 10030,
    pubkey: SELF,
    transform: (tags) => toggleTag(tags, 'a', COORD),
  });

  const wrapper = ({ children }: { children: ReactNode }) => (
    <IntlProvider locale="en">
      <QueryClientProvider client={client}>{children}</QueryClientProvider>
    </IntlProvider>
  );
  return renderHook(() => useAddEmojiPack(), { wrapper });
}

beforeEach(() => {
  localStorage.clear();
  h.fresh.mockReset().mockResolvedValue(null);
  h.publish.mockReset().mockResolvedValue({});
});

describe('useAddEmojiPack', () => {
  it('creates the first list despite the optimistic placeholder in the cache', async () => {
    const { result } = renderPatched(null);

    await act(() => result.current.mutateAsync({ pubkey: AUTHOR, identifier: 'cats' }));

    expect(h.publish).toHaveBeenCalledWith(expect.objectContaining({ kind: 10030, tags: [['a', COORD]] }));
  });

  it('refuses to overwrite a list it has seen but could not re-read', async () => {
    const { result } = renderPatched({
      id: 'c'.repeat(64), pubkey: SELF, created_at: 1000, kind: 10030,
      tags: [['a', `30030:${AUTHOR}:dogs`]], content: '', sig: 'f'.repeat(128),
    });

    await act(async () => {
      await expect(result.current.mutateAsync({ pubkey: AUTHOR, identifier: 'cats' })).rejects.toThrow();
    });
    expect(h.publish).not.toHaveBeenCalled();
  });
});
