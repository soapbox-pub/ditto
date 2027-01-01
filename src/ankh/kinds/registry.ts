// Every kind of Ankh record that Ditto writes or shows, with its definition, an
// example and the queries that find it. The pages under /ankh/kinds are made of
// these and of those in `planned.ts`, which `all.ts` puts together. What people
// read about each is in `text/`, by language.
//
// To add one: define it in `definitions.ts` if it isn't upstream's, list it here, and
// describe it and any field that isn't among the shared ones in every `text/`.

import {
  AUTH_DEFINITION, COMMENT_DEFINITION, CONNECTION_MESSAGE_DEFINITION, CONNECTION_REQUEST_DEFINITION, DELETION_DEFINITION, ERASURE_DEFINITION,
  FOLLOW_DEFINITION, HOMES_DEFINITION, kindOf, MUTE_DEFINITION, POST_DEFINITION, PROFILE_DEFINITION, REACTION_DEFINITION, REPORT_DEFINITION,
  REPOST_DEFINITION, SIGNING_KEY_DEFINITION, type Definition,
} from '@ankh-protocol/ankh/kinds';

import {
  APP_DEFINITION, ARTICLE_DEFINITION, HIGHLIGHT_DEFINITION, NOSTR_LINK_DEFINITION, POLL_DEFINITION, POLL_VOTE_DEFINITION, PROFILE_TABS_DEFINITION,
  PROFILE_THEME_DEFINITION, USER_STATUS_DEFINITION,
} from './definitions';
import theme from './definitions/theme.json';

export type KindGroup = 'posts' | 'people' | 'places' | 'whimsy' | 'moderation' | 'private' | 'code' | 'core' | 'programs';

export interface Entry {
  definition: Definition;
  group: KindGroup;
  /** An example's body, and its slot if that isn't random or made from the body. */
  body: Record<string, unknown>;
  slot?: string;
  /** Heidi, if not said. */
  author?: string;
  expires?: string;
  /** By what each finds, which `text/` says in words. */
  queries: Record<string, Record<string, unknown>>;
}

// Two people, and things of theirs. All but what's cut short with an `…` is as
// real records have it.
export const HEIDI = 'did:key:uoCQQnGsZ-dIxVle5epMwCPflv5uCpUS1ZQzZALMZeg3qfg';
export const IVY = 'did:key:uoCQwx_sMg3lIEdWg4tJ21mndc2yLyRULKPPyTi7VJswV4A';
export const FILE = 'bafkreiaphusb7eqgk7cxq6b62cqetdlfb3372pwk2ta6rwblwikxz3shxy';
const HEIDI_ON_NOSTR = 'nostr:npub176avpwdssmwlmstpqfqpv8kyqvva058c6xg57slmdsxl4yne8c8qal6h54';
const LOCATOR = '53SizFze3LfV2QN8FBtb2LDSYvEUF2OiDqkUKSnDgaM';
export const POST = kindOf(POST_DEFINITION);
export const POST_URI = `ankh:${IVY}/${POST}/dl4h5ttapvxwb`;
export const ARTICLE_URI = `ankh:${IVY}/${kindOf(ARTICLE_DEFINITION)}/why-ankh`;
/** A theme on Ankh, which Ditto has yet to use. */
const THEME_URI = `ankh:${IVY}/${kindOf(theme as Definition)}/moss`;
export const COLORS = { background: '#14231b', text: '#e6f2ea', primary: '#5fc58a' };
/** A poll has no slot, so its URI ends in its id. */
const POLL_URI = `ankh:${IVY}/${FILE}`;

export const ENTRIES = {
  'post': {
    definition: POST_DEFINITION,
    group: 'posts',
    body: { content: 'Life, prosperity, health. #ankh', topics: ['ankh'], languages: ['en'] },
    queries: { theirs: { author: HEIDI }, topic: { 'body.topics': 'ankh' }, quoting: { 'body.quote': POST_URI }, words: { $text: 'prosperity health' } },
  },
  'article': {
    definition: ARTICLE_DEFINITION,
    group: 'posts',
    slot: 'why-ankh',
    body: { title: 'Why Ankh uses Falcon', summary: 'Signatures that last, and what they cost.', content: 'A signature has to outlive the machine that made it.\n\n## The sizes\n\nThey’re **larger** than before.', topics: ['cryptography'] },
    queries: { theirs: { author: HEIDI }, topic: { 'body.topics': 'cryptography' }, words: { $text: 'falcon signatures' } },
  },
  'comment': {
    definition: COMMENT_DEFINITION,
    group: 'posts',
    body: { content: 'Good read.', parent: ARTICLE_URI, ancestors: [ARTICLE_URI], depth: 1, mentions: [IVY] },
    queries: { thread: { 'body.ancestors': ARTICLE_URI }, replies: { 'body.parent': ARTICLE_URI } },
  },
  'reaction': {
    definition: REACTION_DEFINITION,
    group: 'posts',
    body: { subject: POST_URI, reactions: ['❤️'], mentions: [IVY] },
    queries: { subject: { 'body.subject': POST_URI }, one: { 'body.subject': POST_URI, 'body.reactions': '❤️' }, theirs: { author: HEIDI } },
  },
  'repost': {
    definition: REPOST_DEFINITION,
    group: 'posts',
    body: { subject: POST_URI, mentions: [IVY] },
    queries: { subject: { 'body.subject': POST_URI }, theirs: { author: HEIDI } },
  },
  'poll': {
    definition: POLL_DEFINITION,
    group: 'posts',
    body: { content: 'Which signature would you use for a chat app?', options: ['Falcon-512', 'ML-DSA-44', 'Whatever is smallest'], end: '2026-12-31T12:00:00.000Z', languages: ['en'] },
    queries: { theirs: { author: HEIDI }, open: { 'body.end': { $gt: '2026-12-28T12:00:00.000Z' } } },
  },
  'poll-vote': {
    definition: POLL_VOTE_DEFINITION,
    group: 'posts',
    body: { subject: POLL_URI, choices: [0] },
    queries: { subject: { 'body.subject': POLL_URI }, one: { 'body.subject': POLL_URI, 'body.choices': 0 }, theirs: { 'body.subject': POLL_URI, author: HEIDI } },
  },
  'highlight': {
    definition: HIGHLIGHT_DEFINITION,
    group: 'posts',
    body: { quote: ARTICLE_URI, passage: 'A signature has to outlive the machine that made it.', after: 'The sizes', content: 'The whole argument, in one line.', mentions: [IVY] },
    queries: { subject: { 'body.quote': ARTICLE_URI }, theirs: { author: HEIDI }, words: { $text: 'signature machine' } },
  },
  'profile': {
    definition: PROFILE_DEFINITION,
    group: 'people',
    slot: '',
    body: { name: 'Heidi', content: 'Reads on trains.', links: [{ url: 'https://heidi.example/', title: 'Notes' }] },
    queries: { theirs: { author: HEIDI, slot: '' }, words: { $text: 'heidi' } },
  },
  'profile-theme': {
    definition: PROFILE_THEME_DEFINITION,
    group: 'people',
    slot: '',
    body: { shape: '🌸', title: 'Moss', colors: COLORS, theme: THEME_URI, mentions: [IVY] },
    queries: { theirs: { author: HEIDI, slot: '' }, subject: { 'body.theme': THEME_URI } },
  },
  'profile-tabs': {
    definition: PROFILE_TABS_DEFINITION,
    group: 'people',
    slot: '',
    body: { tabs: [{ title: 'Trains', from: 'author', words: 'train' }, { title: 'Friends', from: 'follows', kinds: [POST] }] },
    queries: { theirs: { author: HEIDI, slot: '' } },
  },
  'user-status': {
    definition: USER_STATUS_DEFINITION,
    group: 'people',
    slot: 'general',
    expires: '2026-12-28T18:00:00.000Z',
    body: { content: 'On a train, with a book' },
    queries: { theirs: { author: HEIDI, slot: 'general' }, subject: { 'body.quote': POST_URI } },
  },
  'follow': {
    definition: FOLLOW_DEFINITION,
    group: 'people',
    body: { subject: IVY },
    queries: { theirs: { author: HEIDI }, followers: { 'body.subject': IVY } },
  },
  'nostr-link': {
    definition: NOSTR_LINK_DEFINITION,
    group: 'people',
    slot: '',
    body: {
      subject: HEIDI_ON_NOSTR,
      proof: '{"id":"5c83…","pubkey":"f6bac0b9…","created_at":1798459200,"kind":26540,"tags":[["i","did:key:uoCQ…"]],"content":"…","sig":"908a…"}',
    },
    queries: { theirs: { author: HEIDI, slot: '' }, subject: { 'body.subject': HEIDI_ON_NOSTR } },
  },
  'mute': {
    definition: MUTE_DEFINITION,
    group: 'moderation',
    body: { subject: IVY },
    queries: { theirs: { author: HEIDI } },
  },
  'report': {
    definition: REPORT_DEFINITION,
    group: 'moderation',
    body: { to: [HEIDI], subject: POST_URI, reason: 'spam', content: 'The same thing, forty times.' },
    queries: { received: { 'body.to': HEIDI }, theirs: { author: HEIDI } },
  },
  'app': {
    definition: APP_DEFINITION,
    group: 'code',
    slot: 'lantern',
    body: { name: 'Lantern', summary: 'Read and write posts, by a warm light.', url: 'https://lantern.example/', license: 'AGPL-3.0-or-later', builds: [{ type: 'text/html' }], opens: [{ kinds: [POST], url: 'https://lantern.example/open?uri=' }] },
    queries: { theirs: { author: HEIDI }, system: { 'body.builds.os': 'linux' }, opens: { 'body.opens.kinds': POST } },
  },
  'signing-key': {
    definition: SIGNING_KEY_DEFINITION,
    group: 'core',
    body: { publicKey: 'uoCR…' },
    queries: { theirs: { author: HEIDI } },
  },
  'homes': {
    definition: HOMES_DEFINITION,
    group: 'core',
    slot: '',
    body: { relays: ['https://relay.example.com/', 'https://ankh.example.org/'] },
    queries: { theirs: { author: HEIDI, slot: '' } },
  },
  'deletion': {
    definition: DELETION_DEFINITION,
    group: 'core',
    body: { addresses: [`ankh:${HEIDI}/${POST}/p6yqcueapkm3x`] },
    queries: { theirs: { author: HEIDI } },
  },
  'erasure': {
    definition: ERASURE_DEFINITION,
    group: 'core',
    body: { identity: HEIDI },
    queries: { theirs: { author: HEIDI } },
  },
  'auth': {
    definition: AUTH_DEFINITION,
    group: 'core',
    expires: '2026-12-28T12:05:00.000Z',
    body: { url: 'https://relay.example.com/' },
    queries: {},
  },
  'connection-request': {
    definition: CONNECTION_REQUEST_DEFINITION,
    group: 'programs',
    expires: '2026-12-28T12:10:00.000Z',
    body: { locator: LOCATOR, ciphertext: 'gMAC…' },
    queries: { locator: { author: HEIDI, 'body.locator': LOCATOR } },
  },
  'connection-message': {
    definition: CONNECTION_MESSAGE_DEFINITION,
    group: 'programs',
    expires: '2026-12-28T12:10:00.000Z',
    body: { to: IVY, ciphertext: 'gMAC…' },
    queries: { received: { 'body.to': IVY } },
  },
} satisfies Record<string, Entry>;

export type UsedName = keyof typeof ENTRIES;

const names = new Map(Object.entries(ENTRIES).map(([name, { definition }]) => [kindOf(definition), name]));

/** The page about a kind that Ditto uses, by its id. */
export function kindPath(kind: string): string | undefined {
  const name = names.get(kind);
  return name && `/ankh/kinds/${name}`;
}
