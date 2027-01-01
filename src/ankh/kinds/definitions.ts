// The kinds that Ditto uses beside those that it takes from upstream
// (`@ankh-protocol/ankh/kinds`), which has only what social apps need from the first day.
// A kind is the hash of its definition, so any app can make one, and relays
// take it at once.
//
// Most are Ditto's own. Others are from Ankh Kinds, a collection of what was
// once upstream's, and are the same there to the byte: `COLLECTED` in `all.ts` names them.
//
// A definition in `definitions/` never changes once it's out: any change makes
// another kind, and what people wrote stays in the old one. So each is written
// out whole, and takes nothing from upstream's, which may change. To change one,
// add another, and read both. What each is for is in `registry.ts` and `text/`.
//
// Only those that Ditto uses are here, as every page loads this file. The rest
// of `definitions/` is for `planned.ts`.

import { kindOf, standardKinds, type Definition, type KindLookup } from '@ankh-protocol/ankh/kinds';

import app from './definitions/app.json';
import article from './definitions/article.json';
import highlight from './definitions/highlight.json';
import nostrLink from './definitions/nostr-link.json';
import pollVote from './definitions/poll-vote.json';
import poll from './definitions/poll.json';
import profileTabs from './definitions/profile-tabs.json';
import profileTheme from './definitions/profile-theme.json';
import userStatus from './definitions/user-status.json';

export const ARTICLE_DEFINITION = article as Definition;
export const APP_DEFINITION = app as Definition;
export const NOSTR_LINK_DEFINITION = nostrLink as Definition;
export const POLL_DEFINITION = poll as Definition;
export const POLL_VOTE_DEFINITION = pollVote as Definition;
export const HIGHLIGHT_DEFINITION = highlight as Definition;
export const PROFILE_THEME_DEFINITION = profileTheme as Definition;
export const PROFILE_TABS_DEFINITION = profileTabs as Definition;
export const USER_STATUS_DEFINITION = userStatus as Definition;

export const ARTICLE_KIND = kindOf(ARTICLE_DEFINITION);
export const APP_KIND = kindOf(APP_DEFINITION);
export const NOSTR_LINK_KIND = kindOf(NOSTR_LINK_DEFINITION);
export const POLL_KIND = kindOf(POLL_DEFINITION);
export const POLL_VOTE_KIND = kindOf(POLL_VOTE_DEFINITION);
export const HIGHLIGHT_KIND = kindOf(HIGHLIGHT_DEFINITION);
export const PROFILE_THEME_KIND = kindOf(PROFILE_THEME_DEFINITION);
export const PROFILE_TABS_KIND = kindOf(PROFILE_TABS_DEFINITION);
export const USER_STATUS_KIND = kindOf(USER_STATUS_DEFINITION);

/** Those that upstream doesn't have, by id. */
const beside = new Map([
  [ARTICLE_KIND, ARTICLE_DEFINITION],
  [APP_KIND, APP_DEFINITION],
  [NOSTR_LINK_KIND, NOSTR_LINK_DEFINITION],
  [POLL_KIND, POLL_DEFINITION],
  [POLL_VOTE_KIND, POLL_VOTE_DEFINITION],
  [HIGHLIGHT_KIND, HIGHLIGHT_DEFINITION],
  [PROFILE_THEME_KIND, PROFILE_THEME_DEFINITION],
  [PROFILE_TABS_KIND, PROFILE_TABS_DEFINITION],
  [USER_STATUS_KIND, USER_STATUS_DEFINITION],
]);

/** The definition of any kind that Ditto knows. */
export const knownKinds: KindLookup = (kind) => beside.get(kind) ?? standardKinds(kind);
