// What Ditto never shows, by the rules that it has for Nostr (see
// `@/lib/profileSafety` and `@/lib/blockedTerms`).

import type { AnkhRecord } from '@ankh-protocol/ankh/record';

import { containsBlockedTerm } from '@/lib/blockedTerms';
import { isBlockedProfile } from '@/lib/profileSafety';

import { asProfile, type ProfileBody } from './bodies';

interface ReadProfile {
  /** Empty if it's blocked, so that nothing of it gets anywhere. */
  profile: ProfileBody;
  /** Whether nothing by them is to be shown, and there's no way to reveal it. */
  blocked: boolean;
}

const NOTHING: ReadProfile = { profile: {}, blocked: false };
const BLOCKED: ReadProfile = { profile: {}, blocked: true };

/** Every card asks, of the same few people. */
const read = new WeakMap<AnkhRecord, ReadProfile>();

/** What someone's profile says, if it may be shown. */
export function readProfile(record: AnkhRecord | null | undefined): ReadProfile {
  if (!record) return NOTHING;
  let found = read.get(record);
  if (!found) {
    const profile = asProfile(record);
    if (!profile) found = NOTHING;
    else found = isBlockedProfile({ name: profile.name, about: profile.content }) ? BLOCKED : { profile, blocked: false };
    read.set(record, found);
  }
  return found;
}

/** Whether a record has a hashtag that's blocked. */
export function isBlockedRecord({ body: { topics } }: AnkhRecord): boolean {
  return Array.isArray(topics) && topics.some((topic) => typeof topic === 'string' && containsBlockedTerm(topic));
}
