import { useEffect, useState } from 'react';

/** How long a list that's opened waits for the network in front, when it has what's on the other. */
const HEAD_START_MS = 4_000;

/**
 * Whether `list` still waits for the network in front, whose first page is on
 * its way. Otherwise what comes second would push down what's already there. It
 * waits once, when it's opened.
 */
export function useHeadStart(isPending: boolean, list: string): boolean {
  const [started, setStarted] = useState<string>();
  useEffect(() => {
    const timer = setTimeout(() => setStarted(list), isPending ? HEAD_START_MS : 0);
    return () => clearTimeout(timer);
  }, [isPending, list]);
  return isPending && started !== list;
}
