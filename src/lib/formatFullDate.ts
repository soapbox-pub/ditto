import type { IntlShape } from 'react-intl';

/** Formats a timestamp into a full date string like "Feb 16, 2026, 2:53 PM". */
export function formatFullDate(timestamp: number, intl: IntlShape): string {
  return intl.formatDate(timestamp * 1000, {
    month: "short",
    day: "numeric",
    year: "numeric",
    hour: "numeric",
    minute: "2-digit",
  });
}
