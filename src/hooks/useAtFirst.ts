import { useEntryState } from '@/hooks/useEntryState';

/**
 * What `value` was for `owner` when the page was opened, or as soon as it was
 * known, however it changes afterwards. Going back to the page finds it as it
 * was. It's null until it's known. `name` tells apart the values of one page.
 */
export function useAtFirst<T>(name: string, owner: string | undefined, value: T | null): T | null {
  const [first, setFirst] = useEntryState<{ owner?: string; value: T } | null>(name, null);
  if (first && first.owner === owner) return first.value;
  if (value !== null) setFirst({ owner, value });
  return value;
}
