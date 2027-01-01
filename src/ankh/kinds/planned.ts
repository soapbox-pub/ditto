// Kinds for what Ditto writes on Nostr and can't on Ankh yet. Ditto doesn't read
// or write records of these: only the pages under /ankh/kinds load this file,
// so their definitions cost nothing elsewhere.
//
// What Ditto only shows on Nostr, such as geocaches and Magic decks, isn't here.
// The apps that write it define its kinds, and Ditto adds those once they exist.
//
// To put one to use, move its entry to `registry.ts`, its drawing to
// `KindPreview.tsx` from `PlannedDrawing.tsx`, and its definition, if it isn't upstream's, to `definitions.ts`.
// Until then nobody has records of one that's Ditto's, so it may still change.

import { ENCRYPTION_KEY_DEFINITION, kindOf, WRAP_DEFINITION, type Definition } from '@ankh-protocol/ankh/kinds';

import badgeAward from './definitions/badge-award.json';
import badge from './definitions/badge.json';
import blobbiCare from './definitions/blobbi-care.json';
import blobbiKeeper from './definitions/blobbi-keeper.json';
import blobbi from './definitions/blobbi.json';
import dittoSettings from './definitions/ditto-settings.json';
import draft from './definitions/draft.json';
import emojiPack from './definitions/emoji-pack.json';
import letter from './definitions/letter.json';
import loveList from './definitions/love-list.json';
import memoryCardBlock from './definitions/memory-card-block.json';
import mutedWords from './definitions/muted-words.json';
import ocarinaSong from './definitions/ocarina-song.json';
import paymentMethods from './definitions/payment-methods.json';
import peopleList from './definitions/people-list.json';
import postingStreak from './definitions/posting-streak.json';
import privateBookmark from './definitions/private-bookmark.json';
import profileBadges from './definitions/profile-badges.json';
import profilePins from './definitions/profile-pins.json';
import quickReactions from './definitions/quick-reactions.json';
import quizResult from './definitions/quiz-result.json';
import quiz from './definitions/quiz.json';
import review from './definitions/review.json';
import rsvp from './definitions/rsvp.json';
import tarotReading from './definitions/tarot-reading.json';
import theme from './definitions/theme.json';
import tip from './definitions/tip.json';
import top8 from './definitions/top-8.json';
import topicFollow from './definitions/topic-follow.json';
import webxdcApp from './definitions/webxdc-app.json';
import webxdcSignal from './definitions/webxdc-signal.json';
import webxdcUpdate from './definitions/webxdc-update.json';
import { ARTICLE_URI, COLORS, FILE, HEIDI, IVY, POST, POST_URI, type Entry } from './registry';

/** A definition that's a file here, which JSON imports lose the exact type of. */
const own = (definition: unknown) => definition as Definition;

const BLOBCAT = 'bafkreih4kq2mx7cdz3vtnw5rjy6pslgbeoauf2xqkm7hdztvcwn3rjy5pe';
const THUMBHASH = '3OcRJYB4d3h_iIeHeEh3eIhw-j3A';
const FILE_URL = `https://files.example.com/files/${FILE}`;
const picture = (width: number, height: number, alt: string, size = 120344) => ({ url: FILE_URL, type: 'image/webp', cid: FILE, size, width, height, thumbhash: THUMBHASH, alt });
const cat = { name: 'blobcat', url: 'https://emoji.example/blobcat.webp', type: 'image/webp', cid: BLOBCAT, size: 8412, width: 128, height: 128 };
const uri = (author: string, definition: unknown, slot: string) => `ankh:${author}/${kindOf(own(definition))}/${slot}`;

const BADGE_URI = uri(HEIDI, badge, 'first-light');
/** An award's slot is the hash of its badge and whom it's to. */
const AWARD_URI = uri(HEIDI, badgeAward, FILE);
/** Ivy's event is on Nostr, where Ditto has them from. */
const EVENT_URI = 'nostr:naddr1qqfhx6t8deshgatjv4ej6ctwvskhxmm4wqpzq2h0pn2s3w5c5qqwd9t03qjqxzmz9ps98l2xw0n88rccav3ekxe7qvzqqqrukv365eq8';
const IVY_ON_NOSTR = 'nostr:npub19thse4ggh2v2qq8xj4hcsfqrpd3zscznl4r88enn3uvwkgumrvlqwjx70u';
const QUIZ_URI = uri(IVY, quiz, 'which-element');
const BLOBBI_URI = uri(HEIDI, blobbi, 'pebble');
const BOOK = 'urn:isbn:9783161484100';

export const PLANNED = {
  // -------------------------------------------------------------------------
  'quiz': {
    definition: own(quiz),
    group: 'posts',
    slot: 'which-element',
    body: {
      title: 'Which element are you?',
      dimensions: [{ id: 'fire', name: 'Fire' }, { id: 'water', name: 'Water' }],
      questions: [{ content: 'Pick a holiday', options: [{ content: 'Up a volcano', points: [{ dimension: 'fire', add: 2 }] }, { content: 'By a lake', points: [{ dimension: 'water', add: 2 }] }] }],
      scoring: 'highest',
      outcomes: [{ id: 'fire', title: 'Fire', content: 'You burn bright.' }, { id: 'water', title: 'Water', content: 'You go with the flow.' }],
    },
    queries: { theirs: { author: HEIDI }, words: { $text: 'element' } },
  },
  'quiz-result': {
    definition: own(quizResult),
    group: 'posts',
    body: { subject: QUIZ_URI, outcomes: [{ id: 'fire', title: 'Fire' }], scores: [{ dimension: 'fire', name: 'Fire', score: 6, max: 8 }, { dimension: 'water', name: 'Water', score: 2, max: 8 }], content: 'No notes. This is accurate.', mentions: [IVY] },
    queries: { subject: { 'body.subject': QUIZ_URI }, theirs: { author: HEIDI } },
  },
  'review': {
    definition: own(review),
    group: 'posts',
    body: { subject: BOOK, rating: 9, content: 'I packed it, and then I packed for half of the huts in it.', refs: [{ uri: BOOK, title: 'Huts of the high Alps' }] },
    queries: { subject: { 'body.subject': BOOK }, theirs: { author: HEIDI }, good: { 'body.subject': BOOK, 'body.rating': { $gte: 8 } } },
  },

  // -------------------------------------------------------------------------
  'profile-badges': {
    definition: own(profileBadges),
    group: 'people',
    slot: '',
    body: { awards: [AWARD_URI] },
    queries: { theirs: { author: HEIDI, slot: '' }, subject: { 'body.awards': AWARD_URI } },
  },
  'profile-pins': {
    definition: own(profilePins),
    group: 'people',
    slot: '',
    body: { pins: [`ankh:${HEIDI}/${POST}/p6yqcueapkm3x`] },
    queries: { theirs: { author: HEIDI, slot: '' } },
  },
  'topic-follow': {
    definition: own(topicFollow),
    group: 'people',
    body: { topic: 'mountains' },
    queries: { theirs: { author: HEIDI } },
  },
  'people-list': {
    definition: own(peopleList),
    group: 'people',
    slot: 'cryptographers',
    body: { name: 'Cryptographers', summary: 'Who to read on signatures.', people: [IVY, HEIDI], topics: ['cryptography'] },
    queries: { theirs: { author: HEIDI }, naming: { 'body.people': IVY }, topic: { 'body.topics': 'cryptography' } },
  },
  'top-8': {
    definition: own(top8),
    group: 'people',
    slot: '',
    body: { people: [IVY, HEIDI] },
    queries: { theirs: { author: HEIDI, slot: '' }, naming: { 'body.people': IVY } },
  },
  'love-list': {
    definition: own(loveList),
    group: 'people',
    slot: '',
    body: { people: [IVY] },
    queries: { theirs: { author: HEIDI, slot: '' }, naming: { 'body.people': IVY } },
  },
  'posting-streak': {
    definition: own(postingStreak),
    group: 'people',
    slot: '',
    body: { start: '2026-12-16T18:20:00.000Z', end: '2026-12-28T09:05:00.000Z' },
    queries: { theirs: { author: HEIDI, slot: '' } },
  },
  'badge': {
    definition: own(badge),
    group: 'people',
    slot: 'first-light',
    body: { name: 'First light', summary: 'Was there when Lantern was first lit.', icon: picture(256, 256, 'A lantern', 14208) },
    queries: { theirs: { author: HEIDI }, words: { $text: 'lantern' } },
  },
  'badge-award': {
    definition: own(badgeAward),
    group: 'people',
    body: { badge: BADGE_URI, recipient: IVY, content: 'For the matches.', mentions: [IVY] },
    queries: { received: { 'body.recipient': IVY }, subject: { 'body.badge': BADGE_URI } },
  },
  'letter': {
    definition: own(letter),
    group: 'people',
    body: {
      to: IVY,
      content: 'The snow came early. I kept you a seat by the stove.',
      closing: 'Warmly,',
      signature: 'Heidi',
      stickers: [{ variant: 'emoji', emoji: '🏔️', x: 820, y: 180, angle: 8 }],
      paper: { color: '#f5e6d3', emoji: '❄️', emojiMode: 'tile', frame: 'winter' },
      seal: { color: '#9b1b30', emblem: { variant: 'initials', text: 'H' } },
    },
    queries: {},
  },

  // -------------------------------------------------------------------------
  'rsvp': {
    definition: own(rsvp),
    group: 'places',
    body: { subject: EVENT_URI, status: 'accepted', content: 'I’ll bring bread.', mentions: [IVY_ON_NOSTR] },
    queries: { subject: { 'body.subject': EVENT_URI }, going: { 'body.subject': EVENT_URI, 'body.status': 'accepted' }, theirs: { author: HEIDI } },
  },
  'payment-methods': {
    definition: own(paymentMethods),
    group: 'places',
    slot: '',
    body: { methods: ['lightning:heidi@wallet.example', 'monero:4AdUndXHHZ6cfufTMvppY6JwXNouMBzSkbLYfpAXbz'] },
    queries: { theirs: { author: HEIDI, slot: '' } },
  },
  'tip': {
    definition: own(tip),
    group: 'places',
    body: { subject: ARTICLE_URI, recipient: IVY, paid: { amount: 21000000, currency: 'msat' }, method: 'lightning', content: 'I finally get lattices.', mentions: [IVY] },
    queries: { subject: { 'body.subject': ARTICLE_URI }, received: { 'body.recipient': IVY }, theirs: { author: HEIDI } },
  },

  // -------------------------------------------------------------------------
  'theme': {
    definition: own(theme),
    group: 'whimsy',
    slot: 'moss',
    body: { title: 'Moss', colors: COLORS, summary: 'The forest floor, after rain.', topics: ['green'] },
    queries: { theirs: { author: HEIDI }, topic: { 'body.topics': 'green' }, words: { $text: 'forest' } },
  },
  'emoji-pack': {
    definition: own(emojiPack),
    group: 'whimsy',
    slot: 'blobcats',
    body: { name: 'Blobcats', summary: 'Cats, but rounder.', emojis: [cat, { ...cat, name: 'blobcat-nap', url: 'https://emoji.example/blobcat-nap.webp', cid: FILE, size: 7930 }], license: 'Apache-2.0', topics: ['cats'] },
    queries: { theirs: { author: HEIDI }, naming: { 'body.emojis.cid': BLOBCAT }, words: { $text: 'cats' } },
  },
  'ocarina-song': {
    definition: own(ocarinaSong),
    group: 'whimsy',
    body: { title: 'Song of lanterns', notes: [{ midi: 74, halfBeats: 4 }, { midi: 81, halfBeats: 2 }, { midi: 86, halfBeats: 6 }], bpm: 100, quote: POST_URI, mentions: [IVY] },
    queries: { theirs: { author: HEIDI }, subject: { 'body.quote': POST_URI } },
  },
  'tarot-reading': {
    definition: own(tarotReading),
    group: 'whimsy',
    body: { cards: [{ card: 'the-hermit' }, { card: 'the-star' }, { card: 'two-of-cups', reversed: true }], spread: 'past-present-future', cadence: 'daily' },
    queries: { theirs: { author: HEIDI }, daily: { author: HEIDI, 'body.cadence': 'daily' } },
  },
  'blobbi': {
    definition: own(blobbi),
    group: 'whimsy',
    slot: 'pebble',
    body: {
      name: 'Pebble',
      seed: '9f2c4e81b7d05a36c1e8f42d7b90a5633e18cd74f06b2a95d8317ec4502fb6a9',
      stage: 'baby',
      state: 'active',
      stats: { hunger: 84, happiness: 97, health: 100, hygiene: 62, energy: 71 },
      looks: { color: '#7db8e8', secondColor: '#cfe6f7', eyeColor: '#26415c', pattern: 'spotted', size: 'small' },
      tended: '2026-12-28T11:40:00.000Z',
      careStreak: 5,
    },
    queries: { theirs: { author: HEIDI }, stage: { 'body.stage': 'egg' } },
  },
  'blobbi-keeper': {
    definition: own(blobbiKeeper),
    group: 'whimsy',
    slot: '',
    body: {
      name: 'Heidi',
      companion: BLOBBI_URI,
      blobbis: [BLOBBI_URI],
      level: 4,
      experience: 1280,
      achievements: ['first-hatch'],
      rooms: [{ name: 'home', wall: { style: 'stripes', colors: ['#2a1f4e', '#3d2d6b'] }, furniture: [{ item: 'official:plant-small', at: 'floor', x: 150, y: 300 }] }],
    },
    queries: { theirs: { author: HEIDI, slot: '' } },
  },
  'blobbi-care': {
    definition: own(blobbiCare),
    group: 'whimsy',
    body: { blobbi: BLOBBI_URI, action: 'feed', item: 'apple', mentions: [HEIDI] },
    queries: { subject: { 'body.blobbi': BLOBBI_URI }, theirs: { author: HEIDI } },
  },
  'memory-card-block': {
    definition: own(memoryCardBlock),
    group: 'whimsy',
    body: { card: 'main', block: 1, state: 'first', data: 'U0MR…', name: 'The good card', title: 'CASTLE 41%', region: 'NTSC-U' },
    queries: { whole: { author: HEIDI, 'body.card': 'main' }, theirs: { author: HEIDI } },
  },
  'webxdc-app': {
    definition: own(webxdcApp),
    group: 'whimsy',
    slot: 'checkers',
    body: { name: 'Checkers', summary: 'For two, and a long evening.', file: { url: FILE_URL, type: 'application/webxdc+zip', cid: FILE, size: 48210 }, topics: ['games'] },
    queries: { theirs: { author: HEIDI }, topic: { 'body.topics': 'games' } },
  },
  'webxdc-update': {
    definition: own(webxdcUpdate),
    group: 'whimsy',
    body: { subject: POST_URI, payload: '{"from":"c3","to":"d4"}', info: 'Heidi moved', summary: 'Ivy’s turn' },
    queries: { subject: { 'body.subject': POST_URI } },
  },
  'webxdc-signal': {
    definition: own(webxdcSignal),
    group: 'whimsy',
    expires: '2026-12-28T12:00:30.000Z',
    body: { subject: POST_URI, data: 'eyJ4IjoxMjB9' },
    queries: { subject: { 'body.subject': POST_URI } },
  },

  // -------------------------------------------------------------------------
  'muted-words': {
    definition: own(mutedWords),
    group: 'moderation',
    slot: '',
    body: { key: FILE, muted: 'gMAC…' },
    queries: { theirs: { author: HEIDI, slot: '' } },
  },

  // -------------------------------------------------------------------------
  'private-bookmark': {
    definition: own(privateBookmark),
    group: 'private',
    body: { key: FILE, bookmark: 'gMAC…' },
    queries: { theirs: { author: HEIDI } },
  },
  'draft': {
    definition: own(draft),
    group: 'private',
    body: { key: FILE, draft: 'gMAC…' },
    queries: { theirs: { author: HEIDI } },
  },
  'quick-reactions': {
    definition: own(quickReactions),
    group: 'private',
    slot: '',
    body: { key: FILE, quick: 'gMAC…' },
    queries: { theirs: { author: HEIDI, slot: '' } },
  },
  'ditto-settings': {
    definition: own(dittoSettings),
    group: 'private',
    slot: '',
    body: { key: FILE, settings: 'gMAC…' },
    queries: { theirs: { author: HEIDI, slot: '' } },
  },

  // -------------------------------------------------------------------------
  'encryption-key': {
    definition: ENCRYPTION_KEY_DEFINITION,
    group: 'core',
    body: { publicKey: 'ujSQ…' },
    queries: { theirs: { author: HEIDI } },
  },
  'wrap': {
    definition: WRAP_DEFINITION,
    group: 'core',
    author: 'did:null:null',
    body: { to: IVY, kind: kindOf(own(letter)), key: FILE, ciphertext: 'gMAC…' },
    queries: { received: { 'body.to': IVY } },
  },
} satisfies Record<string, Entry>;

export type PlannedName = keyof typeof PLANNED;
