/**
 * Shared notification kind utilities.
 *
 * `NOTIFICATION_TYPES` is the one list of what Ditto notifies about: each
 * preference key and the kinds it covers. The in-app notifications query, the
 * push filters (`src/lib/push/subscriptions.ts`) and the settings toggles all
 * read it, so a kind added here reaches every transport at once. Renderers —
 * `src/sw/render.ts` and the native pollers — still need a template for it.
 */

import type { EncryptedSettings } from '@/hooks/useEncryptedSettings';
import { LETTER_KIND } from '@/lib/letterTypes';

type NotificationPreferences = NonNullable<EncryptedSettings['notificationPreferences']>;

/** A preference key that switches one notification type on and off. */
export type NotificationTypeKey = Exclude<keyof NotificationPreferences, 'onlyFollowing'>;

export interface NotificationType {
  /** The preference that toggles this type. Absent in settings means on. */
  pref: NotificationTypeKey;
  /** Event kinds that belong to this type. */
  kinds: number[];
}

export const NOTIFICATION_TYPES: readonly NotificationType[] = [
  { pref: 'reactions', kinds: [7] },
  { pref: 'reposts', kinds: [6, 16] },
  { pref: 'zaps', kinds: [9735, 8333] },
  { pref: 'mentions', kinds: [1] },
  { pref: 'comments', kinds: [1111, 1222, 1244] },
  { pref: 'badges', kinds: [8] },
  { pref: 'letters', kinds: [LETTER_KIND] },
  { pref: 'highlights', kinds: [9802] },
  { pref: 'quizzes', kinds: [7849] },
];

/** How long notification reads wait for other relays after the first EOSE. */
export const NOTIFICATION_EOSE_GRACE_MS = 2_000;

/**
 * Notification kinds a flood rule is allowed to judge (`useNotificationFlood`),
 * shared by the notifications page and the unread dot so the dot never lights
 * for something the page folds away.
 *
 * Deliberately just mentions/replies (1) and comments (1111) — the shapes a
 * spam campaign actually takes in an inbox, and the only ones where both rules
 * read something real. Reactions and reposts carry no prose for the content
 * rule to match, and a kind 9735 zap receipt is signed by the LNURL provider
 * rather than the sender, so the density rule would read a whole relay's zaps
 * as one pubkey hammering.
 *
 * The gate matters just as much to the swarm rule: a post going viral produces
 * a burst of one-shot strangers reacting within seconds, which is the exact
 * arrival shape a swarm has and the exact moment the reader wants to see every
 * row. Judging only what someone wrote to them keeps that out of reach.
 */
export const NOTIFICATION_FLOOD_KINDS: ReadonlySet<number> = new Set([1, 1111]);

/** All kinds that can appear as notifications. */
export const ALL_NOTIFICATION_KINDS: readonly number[] = NOTIFICATION_TYPES.flatMap((type) => type.kinds);

/** The notification types switched on by these preferences. */
export function getEnabledNotificationTypes(
  prefs: NotificationPreferences | undefined | null,
): NotificationType[] {
  return NOTIFICATION_TYPES.filter((type) => prefs?.[type.pref] !== false);
}

/**
 * Derives the set of Nostr kinds to request based on per-type preferences.
 * Kinds default to enabled when the preference is absent.
 */
export function getEnabledNotificationKinds(
  prefs: NotificationPreferences | undefined | null,
): number[] {
  const kinds = getEnabledNotificationTypes(prefs).flatMap((type) => type.kinds);

  // Always fall back to all kinds so the query never sends an empty kinds array
  return kinds.length > 0 ? kinds : [...ALL_NOTIFICATION_KINDS];
}
