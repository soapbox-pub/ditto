import type { NostrEvent } from '@nostrify/nostrify';

import { KIND_LABELS } from '@/lib/kindLabels';

/**
 * Ocarina songs (kind 1853, see NIP.md): a short melody for a five-hole
 * ocarina, stored as `note` tags. The format, and the way any event is read
 * into a song, follow oota (https://oota.app), so a post makes the same song
 * there and here.
 */

/** Numbered for 1853, the year Giuseppe Donati made the first modern ocarina. */
export const OCARINA_SONG_KIND = 1853;

/**
 * The five holes, lowest to highest: the games' A button, then C-down,
 * C-right, C-left and C-up. Also their staff lines, bottom to top.
 */
export type Step = 0 | 1 | 2 | 3 | 4;
export const STEPS: readonly Step[] = [0, 1, 2, 3, 4];

/** A bend in semitones, up to three either way: B4 under the low hole, F6 over the high one. */
export type Bend = -3 | -2 | -1 | 0 | 1 | 2 | 3;
const MAX_BEND = 3;

export interface SongNote {
  step: Step;
  /** Length in beats: one of BEAT_VALUES. */
  beats: number;
  bend: Bend;
}

/** The event a song was made of, and whose it was. */
export interface SongLink {
  id: string;
  relay?: string;
  pubkey?: string;
  kind?: number;
  /** `<kind>:<pubkey>:<d>`, when it's addressable. */
  address?: string;
}

export interface Song {
  notes: SongNote[];
  bpm: number;
  title?: string;
  link?: SongLink;
}

export interface SongPost extends Song {
  event: NostrEvent;
}

export const BEAT_VALUES = [0.5, 1, 1.5, 2, 3, 4] as const;
const MIN_NOTES = 3;
const MAX_NOTES = 16;
const MIN_BPM = 40;
const MAX_BPM = 220;
const DEFAULT_BPM = 100;
const TITLE_MAX = 40;

/**
 * Text as it's safe to name a song by: no controls, no invisible or
 * direction-flipping marks (which could make a title read as something it
 * isn't), no private-use characters or halves of a surrogate pair, and runs of
 * space as one. The joiner that holds an emoji sequence together stays.
 */
export function cleanText(text: unknown): string {
  if (typeof text !== 'string') return '';
  return text.replace(/(?!‍)[\p{Cc}\p{Cf}\p{Co}\p{Cs}\p{Zl}\p{Zp}]/gu, ' ').replace(/\s+/g, ' ').trim();
}

/** Text as the characters a reader sees: emoji sequences and accented letters whole. */
export function graphemes(text: string): string[] {
  if (typeof Intl.Segmenter === 'function') {
    return Array.from(new Intl.Segmenter(undefined, { granularity: 'grapheme' }).segment(text), ({ segment }) => segment);
  }
  return Array.from(text);
}

/** At most `max` UTF-16 units of text, cut between characters, never through one. */
function clip(text: string, max: number): string {
  if (text.length <= max) return text;
  let kept = '';
  for (const character of graphemes(text)) {
    if (kept.length + character.length > max) break;
    kept += character;
  }
  return kept;
}

/**
 * An event's tags with any that aren't all strings left out. Events come from
 * anyone, and one malformed tag shouldn't break a feed or a song.
 */
function stringTags(event: NostrEvent): string[][] {
  if (!Array.isArray(event.tags)) return [];
  return event.tags.filter((tag): tag is string[] => Array.isArray(tag) && tag.every((value) => typeof value === 'string'));
}

/** The five holes as MIDI notes: D5 F5 A5 B5 D6. */
const HOLES = [74, 77, 81, 83, 86] as const;

export function noteMidi(note: Pick<SongNote, 'step' | 'bend'>): number {
  return HOLES[note.step] + note.bend;
}

/** A bend as it's written: a sharp or a flat for each semitone. */
export function bendMark(bend: Bend): string {
  return (bend > 0 ? '♯' : '♭').repeat(Math.abs(bend));
}

/**
 * A pitch as the five holes write it: the hole that needs the least bending,
 * and of two that need the same, the lower one bent up. Null outside B4 to F6.
 */
function spell(midi: number): Pick<SongNote, 'step' | 'bend'> | null {
  for (let by = 0; by <= MAX_BEND; by++) {
    for (const bend of [by, -by] as Bend[]) {
      const step = STEPS.find((hole) => noteMidi({ step: hole, bend }) === midi);
      if (step !== undefined) return { step, bend };
    }
  }
  return null;
}

const PITCH_NAMES = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'] as const;

/** A MIDI note by name, middle C being C4: 74 is "D5". */
function pitchName(midi: number): string {
  return `${PITCH_NAMES[midi % 12]}${Math.floor(midi / 12) - 1}`;
}

/** Build the unsigned event for a song. */
export function songToEvent(song: Song): { kind: number; content: string; tags: string[][]; created_at: number } {
  const tags: string[][] = song.notes.map((n) => ['note', String(noteMidi(n)), String(n.beats)]);
  tags.push(['bpm', String(Math.round(song.bpm))]);
  const title = clip(cleanText(song.title), TITLE_MAX);
  if (title) tags.push(['title', title]);
  if (song.link) {
    const { id, relay = '', pubkey, kind, address } = song.link;
    tags.push(pubkey ? ['e', id, relay, pubkey] : relay ? ['e', id, relay] : ['e', id]);
    if (address) tags.push(relay ? ['a', address, relay] : ['a', address]);
    // Credit whoever wrote what the song was made of.
    if (pubkey) tags.push(['p', pubkey]);
    if (kind !== undefined) tags.push(['k', String(kind)]);
  }
  const pitches = song.notes.map((n) => pitchName(noteMidi(n))).join(' ');
  tags.push(['alt', `Ocarina song${title ? ` "${title}"` : ''}: ${pitches}`]);

  return { kind: OCARINA_SONG_KIND, content: '', tags, created_at: Math.floor(Date.now() / 1000) };
}

/** Parse and validate a song event. Returns null for anything malformed. */
export function parseSong(event: NostrEvent): SongPost | null {
  if (event.kind !== OCARINA_SONG_KIND) return null;
  const tags = stringTags(event);

  const notes: SongNote[] = [];
  for (const [name, midi, beats] of tags) {
    if (name !== 'note') continue;
    const fingered = String(Number(midi)) === midi ? spell(Number(midi)) : null;
    const length = BEAT_VALUES.find((value) => String(value) === beats);
    if (!fingered || length === undefined) return null;
    notes.push({ ...fingered, beats: length });
  }
  if (notes.length < MIN_NOTES || notes.length > MAX_NOTES) return null;

  const bpmTag = Number(tags.find(([name]) => name === 'bpm')?.[1]);
  const bpm = Number.isFinite(bpmTag) ? Math.min(MAX_BPM, Math.max(MIN_BPM, bpmTag)) : DEFAULT_BPM;

  const title = clip(cleanText(tags.find(([name]) => name === 'title')?.[1]), TITLE_MAX) || undefined;

  const [, id, relay, pubkey] = tags.find(([name, id]) => name === 'e' && /^[0-9a-f]{64}$/.test(id ?? '')) ?? [];
  const kindTag = tags.find(([name]) => name === 'k')?.[1] ?? '';
  const kind = /^\d{1,5}$/.test(kindTag) ? Number(kindTag) : undefined;
  const address = tags.find(([name, value]) => name === 'a' && /^\d{1,5}:[0-9a-f]{64}:/.test(value ?? ''))?.[1];
  const link = id
    ? { id, relay: relay?.startsWith('wss://') ? relay : undefined, pubkey: /^[0-9a-f]{64}$/.test(pubkey ?? '') ? pubkey : undefined, kind, address }
    : undefined;

  return { event, notes, bpm, title, link };
}

/** How long a song lasts, in seconds. */
export function songSeconds(song: Pick<Song, 'notes' | 'bpm'>): number {
  return song.notes.reduce((sum, note) => sum + note.beats, 0) * (60 / song.bpm);
}

// ─── Making songs of things ───────────────────────────────────────────────────
//
// Each is read the same way every time, so the same event always gives the
// same song: a colour moment by its colours, a Grimoire spell by its spell,
// anything else by its words.

/** Espy's colour moments: three to six colours, an emoji, maybe a name. */
const COLOR_MOMENT_KIND = 3367;

interface ColorMoment {
  colors: string[];
  emoji?: string;
  name?: string;
}

function parseColorMoment(event: NostrEvent): ColorMoment | null {
  if (event.kind !== COLOR_MOMENT_KIND) return null;
  const colors = event.tags.filter(([name, value]) => name === 'c' && /^#[0-9a-f]{6}$/i.test(value ?? '')).map(([, value]) => value);
  if (colors.length < 3) return null;
  return {
    colors: colors.slice(0, 8),
    emoji: event.content.trim() || undefined,
    name: event.tags.find(([name]) => name === 'name')?.[1]?.trim() || undefined,
  };
}

/** Hue in degrees, saturation and lightness from 0 to 1. */
function hsl(hex: string): { h: number; s: number; l: number } {
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255);
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const l = (max + min) / 2;
  const d = max - min;
  if (!d) return { h: 0, s: 0, l };
  const s = d / (1 - Math.abs(2 * l - 1));
  const h = max === r ? ((g - b) / d) % 6 : max === g ? (b - r) / d + 2 : (r - g) / d + 4;
  return { h: (h * 60 + 360) % 360, s, l };
}

/**
 * A colour as a note: round the wheel from red, low, to violet, high, lifted
 * or lowered by how much paler or deeper it is than its palette. A grey is
 * only as high as it is light. Vivid colours are short, dull ones linger.
 */
function colorNote(hex: string, light: number): SongNote {
  const { h, s, l } = hsl(hex);
  const grey = s < 0.15 || l < 0.06 || l > 0.96;
  const lift = Math.sign(l - light) * (Math.abs(l - light) > 0.25 ? 2 : Math.abs(l - light) > 0.06 ? 1 : 0);
  const hole = grey ? Math.round(l * 4) : Math.floor(((h + 36) % 360) / 72) + lift;
  return { step: Math.max(0, Math.min(4, hole)) as Step, bend: 0, beats: s >= 0.6 && !grey ? 1 : s >= 0.3 && !grey ? 1.5 : 2 };
}

/** A palette played out and back, ending on its first colour, held. Brighter moments are quicker. */
function colorSong(moment: ColorMoment, link: SongLink): Song {
  const light = moment.colors.reduce((sum, c) => sum + hsl(c).l, 0) / moment.colors.length;
  const there = moment.colors.slice(0, Math.ceil(MAX_NOTES / 2)).map((c) => colorNote(c, light));
  const notes = [...there, ...there.slice(0, -1).reverse()];
  notes[notes.length - 1] = { ...notes[notes.length - 1], beats: 3 };
  const title = moment.name ?? `colours of ${moment.emoji ?? 'a moment'}`;
  return { notes, bpm: Math.round(60 + light * 70), title: clip(cleanText(title), TITLE_MAX), link };
}

/**
 * Song shapes, from the songs Link learns: a phrase played twice, a call and
 * answer, a run out and home. Each letter is a hole, and the same letter is
 * the same hole. Each shape has the rhythms, in beats, that suit it.
 */
const SHAPES: ReadonlyArray<{ shape: string; rhythms: number[][] }> = [
  // A phrase played twice.
  { shape: 'abcabc', rhythms: [[2, 1, 3, 2, 1, 3], [1, 1, 2, 1, 1, 3], [1.5, 0.5, 2, 1.5, 0.5, 3]] },
  // Twice, with a new last note.
  { shape: 'abcabd', rhythms: [[2, 1, 3, 2, 1, 3], [1, 1, 2, 1, 1, 3]] },
  // Out and back.
  { shape: 'abacba', rhythms: [[1, 1, 1, 1, 1, 3], [1.5, 0.5, 1, 1.5, 0.5, 3]] },
  { shape: 'ababca', rhythms: [[1, 1, 1, 1, 2, 3], [0.5, 0.5, 0.5, 0.5, 1, 3]] },
  { shape: 'abcbad', rhythms: [[1, 1, 2, 1, 1, 3]] },
  // Rocking pairs, like a bolero.
  { shape: 'ababcbcb', rhythms: [[1, 0.5, 1, 0.5, 1, 0.5, 1, 3], [0.5, 0.5, 0.5, 0.5, 0.5, 0.5, 0.5, 3]] },
  // A slow serenade with a held repeat.
  { shape: 'abccd', rhythms: [[1, 1, 1.5, 0.5, 4], [2, 1, 1, 2, 4]] },
  { shape: 'abbcabd', rhythms: [[1, 0.5, 0.5, 2, 1, 1, 3]] },
  { shape: 'abcabcba', rhythms: [[1, 1, 1, 1, 1, 1, 1, 3], [1, 0.5, 0.5, 1, 0.5, 0.5, 1, 3]] },
  { shape: 'ababcdc', rhythms: [[0.5, 0.5, 0.5, 0.5, 1, 1, 3]] },
  { shape: 'abacade', rhythms: [[1, 1, 1, 1, 1, 1, 3]] },
];

/** FNV-1a, for turning words into a seed. */
function hashString(text: string): number {
  let hash = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) {
    hash ^= text.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  return hash >>> 0;
}

/** mulberry32: a small seeded random number generator. */
function seededRandom(seed: number): () => number {
  let state = seed;
  return () => {
    state = (state + 0x6d2b79f5) | 0;
    let t = Math.imul(state ^ (state >>> 15), 1 | state);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function pick<T>(random: () => number, items: readonly T[]): T {
  return items[Math.floor(random() * items.length)];
}

/**
 * Words that only hold others together: who, what, which, that, this, with.
 * A song is named after one only when its words have nothing else. In the
 * languages Ditto and oota speak; four letters and up, as a name has to be.
 */
const PLAIN_WORDS = new Set([
  // English
  'what', 'whats', 'when', 'where', 'which', 'while', 'whom', 'whose', 'that', 'thats', 'this', 'these', 'those',
  'them', 'they', 'their', 'theirs', 'there', 'then', 'than', 'with', 'without', 'have', 'having', 'been', 'being',
  'were', 'will', 'would', 'could', 'should', 'shall', 'might', 'must', 'just', 'your', 'yours', 'youre', 'from',
  'into', 'onto', 'about', 'also', 'some', 'such', 'very', 'only', 'even', 'more', 'most', 'much', 'many', 'here',
  'does', 'doing', 'done', 'dont', 'didnt', 'doesnt', 'cant', 'wont', 'isnt', 'arent', 'because', 'before', 'after',
  'again', 'over', 'under', 'still', 'each', 'every', 'other', 'others', 'both', 'ours', 'mine', 'maybe', 'really',
  'like', 'make', 'made', 'know', 'think', 'thing', 'things', 'something', 'anything', 'nothing', 'everything',
  'someone', 'anyone', 'everyone', 'well', 'yeah', 'okay', 'through', 'though', 'although', 'until', 'upon',
  'whether', 'ever', 'never', 'always', 'already', 'another', 'same', 'myself', 'yourself', 'itself',
  // What's left of a contraction once its apostrophe parts it: shouldn't, couldn't, haven't.
  'shouldn', 'couldn', 'wouldn', 'didn', 'doesn', 'aren', 'wasn', 'weren', 'haven', 'hasn', 'hadn', 'mustn',
  // German
  'aber', 'auch', 'dass', 'denn', 'dein', 'deine', 'diese', 'dieser', 'dieses', 'doch', 'eine', 'einer', 'eines',
  'einem', 'einen', 'haben', 'hast', 'habe', 'hier', 'ihre', 'immer', 'jetzt', 'kann', 'mein', 'meine', 'mich',
  'mehr', 'nach', 'nicht', 'noch', 'oder', 'schon', 'sein', 'seine', 'sich', 'sind', 'über', 'unter', 'viel',
  'wenn', 'werden', 'wird', 'wieder', 'wurde', 'warum', 'welche', 'weil', 'wäre', 'zwischen',
  // Spanish, Portuguese, French
  'para', 'pero', 'como', 'cuando', 'donde', 'porque', 'esta', 'este', 'esto', 'estos', 'estas', 'esse', 'essa',
  'isso', 'isto', 'mais', 'muito', 'todo', 'todos', 'tudo', 'pelo', 'pela', 'sobre', 'entre', 'tiene',
  'tengo', 'ainda', 'quando', 'onde', 'você', 'voce', 'dans', 'avec', 'pour', 'sans', 'quoi', 'quand',
  'cette', 'sont', 'nous', 'vous', 'elle', 'elles', 'leur', 'leurs', 'tout', 'tous', 'très', 'aussi', 'comme',
]);

/**
 * A word to name the song after: letters only, no links, mentions, ids or
 * hashes, and one that says something rather than one that only holds
 * words together. From the first of the texts that has one.
 */
function pickWord(texts: readonly string[], random: () => number): string | undefined {
  for (const text of texts) {
    const found = text
      .replace(/(?:https?:\/\/|nostr:)\S+/g, ' ')
      .replace(/\b(?:npub|nprofile|note|nevent|naddr)1[02-9ac-hj-np-z]+/g, ' ')
      .replace(/\b[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{0,12}/gi, ' ')
      .replace(/\b[0-9a-f]{8,}\b/gi, ' ')
      .replace(/\b[a-z2-7]{16,}\.onion\b/gi, ' ')
      .match(/\p{L}{4,}/gu);
    if (!found) continue;
    const words = found.map((word) => word.toLocaleLowerCase());
    // Cast as it always was, so a song keeps the name it had; cast again
    // only when that falls on a word that says nothing, and there's better.
    const word = pick(random, words);
    const telling = PLAIN_WORDS.has(word) ? words.filter((other) => !PLAIN_WORDS.has(other)) : [];
    return (telling.length ? pick(random, telling) : word).slice(0, 12);
  }
  return undefined;
}

/**
 * Words as a song, on one of the shapes above, named by `name` from the same
 * seeded dice the song was cast with, or by a word of the words themselves.
 */
function wordSong(text: string, link: SongLink, name: (random: () => number) => string | undefined = (random) => pickWord([text], random)): Song {
  const words = text.trim();
  const random = seededRandom(hashString(words));
  const { shape, rhythms } = pick(random, SHAPES);
  const rhythm = pick(random, rhythms);

  // Deal the holes out to the shape's letters.
  const deck = [...STEPS];
  for (let i = deck.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [deck[i], deck[j]] = [deck[j], deck[i]];
  }

  const notes = [...shape].map((letter, i) => ({ step: deck[letter.charCodeAt(0) - 97], bend: 0 as const, beats: rhythm[i] }));
  const bpm = 96 + Math.floor(random() * 40);
  const called = name(random);
  return { notes, bpm, title: called ? clip(`song of ${called}`, TITLE_MAX) : 'the nameless song', link };
}

/** A Grimoire spell: a relay query saved as kind 777. */
const RUNE_KIND = 777;

/** A Grimoire spell read as words: its name, what it's for, and the query written out as it's typed. */
function runeWords(event: NostrEvent): { name: string; words: string } | null {
  if (event.kind !== RUNE_KIND) return null;
  const all = (name: string) => event.tags.filter(([tag]) => tag === name);
  const cmd = all('cmd')[0]?.[1];
  if (!cmd || all('client')[0]?.[1] !== 'grimoire') return null;

  const words = [cmd.toLowerCase()];
  const flag = (mark: string, values: (string | undefined)[]) => {
    const given = values.filter((value): value is string => !!value);
    if (given.length) words.push(mark, given.join(','));
  };
  flag('-k', all('k').map(([, kind]) => kind));
  flag('-a', all('authors').flatMap(([, ...who]) => who).map((who) => (who.length === 64 ? `${who.slice(0, 8)}…` : who)));
  for (const [, letter, ...values] of all('tag')) flag(`-${letter}`, values);
  flag('--search', [all('search')[0]?.[1]]);
  flag('--since', [all('since')[0]?.[1]]);
  flag('--until', [all('until')[0]?.[1]]);
  flag('-l', [all('limit')[0]?.[1]]);

  const about = event.content.trim() || undefined;
  const name = all('name')[0]?.[1]?.trim() || about?.slice(0, TITLE_MAX) || 'a spell with no name';
  return { name, words: [name, about, words.join(' ')].filter(Boolean).join('\n') };
}

/** A song's link to the event it was made of: which it is, what kind, where it lives if it's addressable, and whose. */
function linkTo(event: NostrEvent, relay?: string): SongLink {
  const d = event.kind >= 30000 && event.kind < 40000 ? event.tags.find(([name]) => name === 'd')?.[1] : undefined;
  return { id: event.id, relay, pubkey: event.pubkey, kind: event.kind, address: d !== undefined ? `${event.kind}:${event.pubkey}:${d}` : undefined };
}

/** What an event is read by: a profile by its name and what it says of itself, anything else by what it says, or its id when it says nothing. */
function eventWords(event: NostrEvent): string {
  if (event.kind === 0) {
    try {
      const { display_name, name, about } = JSON.parse(event.content) as Record<string, unknown>;
      const words = [display_name || name, about].filter((part): part is string => typeof part === 'string' && !!part.trim());
      if (words.length) return words.join('\n');
    } catch {
      // Not a profile after all.
    }
  }
  return event.content.trim() ? event.content : event.id;
}

/**
 * The fields of JSON content that are words someone wrote, as a profile's
 * are. `content` is an event's own: a repost's note, a zap request's comment.
 */
const JSON_WORD_FIELDS = ['display_name', 'name', 'title', 'subject', 'summary', 'about', 'description', 'content'] as const;

/** Tags that say what an event is, best first. `alt` is written for clients that can't show it, so it's last. */
const WORD_TAGS = ['title', 'name', 'subject', 'summary', 'description'] as const;

/**
 * Text as words to read, or nothing: JSON gives only its written fields, and
 * one long run with no spaces is a cipher, a key or a hash, not a word.
 */
function readable(text: string | undefined): string | undefined {
  const trimmed = text?.trim();
  if (!trimmed) return undefined;
  if (/^[[{]/.test(trimmed)) {
    try {
      const data: unknown = JSON.parse(trimmed);
      if (!data || typeof data !== 'object' || Array.isArray(data)) return undefined;
      const fields = data as Record<string, unknown>;
      const words = JSON_WORD_FIELDS.map((key) => (typeof fields[key] === 'string' ? readable(fields[key]) : undefined)).filter((value): value is string => !!value);
      return words.length ? words.join('\n') : undefined;
    } catch {
      // Words that happen to start with a bracket.
    }
  }
  if (!/\s/.test(trimmed) && trimmed.length > 32) return undefined;
  return trimmed;
}

/** Parts of a relay's or server's host that say nothing about which one it is. */
const PLAIN_HOST_PARTS = new Set(['relay', 'relays', 'nostr', 'www', 'blossom', 'cdn', 'media', 'api']);

/** A host's own name: `wss://relay.damus.io` is "damus", `nostr.wine` is "wine". */
function hostWords(url: string | undefined): string | undefined {
  const host = url?.match(/^[a-z]+:\/\/([^/:?#]+)/i)?.[1];
  return host?.split('.').slice(0, -1).filter((part) => !PLAIN_HOST_PARTS.has(part.toLowerCase())).join(' ');
}

/**
 * The words a list or a reaction keeps in its tags: what it's tagged with,
 * what it's called by its `d`, the emoji it holds, its group, the relays it
 * names, the things it points at by their names, and the petnames it gives.
 */
function tagWords(event: NostrEvent): string {
  const words = event.tags.map(([name, value, , petname]) => {
    switch (name) {
      case 't': case 'd': case 'emoji': case 'h': case 'l': case 'word': case 'area':
        return readable(value);
      case 'r': case 'relay': case 'server': case 'mint': case 'u':
        return hostWords(value);
      case 'a':
        return readable(value?.split(':').slice(2).join(':'));
      case 'i':
        return /^[a-z]+:\/\//i.test(value ?? '') ? undefined : readable(value?.split(':').pop());
      case 'p':
        return readable(petname);
    }
  });
  return words.filter((word): word is string => !!word).join('\n');
}

/**
 * The emoji an event says, for when it says no words: a reaction's, as
 * Ditto shows it, or the first in what it says.
 */
function eventEmoji(event: NostrEvent): string | undefined {
  const content = event.content.trim();
  if (event.kind === 7 || event.kind === 17) {
    if (content === '+' || content === '') return '👍';
    if (content === '-') return '👎';
  }
  return content.match(/\p{Extended_Pictographic}(?:️|‍\p{Extended_Pictographic}|\p{Emoji_Modifier})*/u)?.[0];
}

/** A run of base64 long enough to be a cipher: both cases, as hex never is. */
function cipherRun(text: string): boolean {
  return /^[A-Za-z0-9+/=_-]{24,}$/.test(text) && /[a-z]/.test(text) && /[A-Z]/.test(text);
}

/**
 * Whether what an event says is sealed: ciphertext (NIP-04's `?iv=`, NIP-44,
 * MLS, versioned or prefixed with a scheme), or JSON whose only words are.
 */
function sealed(content: string): boolean {
  const trimmed = content.trim();
  if (/^[[{]/.test(trimmed)) {
    try {
      const data: unknown = JSON.parse(trimmed);
      return !!data && typeof data === 'object' && !readable(trimmed) && Object.values(data).some((value) => typeof value === 'string' && sealed(value));
    } catch {
      return false;
    }
  }
  // An OpenTimestamps proof (NIP-03) is base64 too, but anyone can read it.
  if (trimmed.startsWith('AE9wZW5UaW1lc3RhbXBz')) return false;
  return !/\s/.test(trimmed) && trimmed.length > 32 && trimmed.split(/[:?]/).some(cipherRun);
}

/**
 * The core kinds, by what they are to whoever made them: "song of alice's
 * follows". Only for events that say no words of their own.
 */
const CORE_NOUNS: Record<number, string> = {
  1: 'note', 3: 'follows', 5: 'deletion', 6: 'repost', 7: 'reaction', 8: 'badge award', 11: 'thread', 16: 'repost',
  20: 'photo', 21: 'video', 22: 'video', 40: 'channel', 41: 'channel', 42: 'channel message', 62: 'farewell',
  1018: 'vote', 1063: 'file', 1068: 'poll', 1111: 'comment', 1222: 'voice message', 1244: 'voice reply',
  1311: 'live chat message', 1984: 'report', 1985: 'label', 9321: 'nutzap', 9734: 'zap', 9735: 'zap', 9802: 'highlight',
  10000: 'mutes', 10001: 'pins', 10002: 'relays', 10003: 'bookmarks', 10004: 'communities', 10005: 'chats',
  10006: 'blocked relays', 10007: 'search relays', 10009: 'groups', 10012: 'favorite relays', 10015: 'interests',
  10019: 'nutzap info', 10020: 'media follows', 10030: 'emojis', 10050: 'inbox relays', 10063: 'media servers',
  30000: 'follow set', 30001: 'list', 30002: 'relay set', 30003: 'bookmark set', 30004: 'curation set',
  30005: 'video set', 30008: 'badges', 30009: 'badge', 30023: 'article', 31234: 'draft', 31989: 'app picks',
  // Labels too long to fit a title with a name in it.
  12: 'group reply', 30: 'reference', 4550: 'approval', 7374: 'cashu tokens', 8000: 'invite', 8001: 'removal',
  9000: 'group control', 10096: 'file servers', 10166: 'relay monitor', 11111: 'transport', 24242: 'blob',
  30383: 'trusted assertion', 30384: 'trusted assertion', 31925: 'RSVP', 34235: 'video', 34236: 'short video',
  38383: 'p2p order',
};

/** How long a song's title can be: `songToEvent` and `parseSong` cut it there. */
const TITLE_ROOM = TITLE_MAX - 'song of '.length;

/**
 * What an event is, as a song's name says it: the core kinds by the words
 * above, any other kind Ditto knows by its label, lowercased where that
 * doesn't break a name ("Nostr Connect" is "nostr connect", "OpenTimestamps"
 * stays). Titles are published, so they're in English, as oota's are.
 */
function kindNoun(kind: number): string | undefined {
  if (!Number.isInteger(kind)) return undefined;
  const label = Object.hasOwn(CORE_NOUNS, kind) ? CORE_NOUNS[kind] : Object.hasOwn(KIND_LABELS, kind) ? KIND_LABELS[kind].defaultMessage : undefined;
  if (typeof label !== 'string') return undefined;
  return label.split(' ').map((word) => (/^[A-Z][a-z-]*$/.test(word) ? word.toLowerCase() : word)).join(' ');
}

/**
 * "alice's follows", with as much of the name as the title has room for
 * (counted as the title is, in UTF-16 units, and cut between characters), or
 * just what it is when there's no room for a name.
 */
function ownedNoun(owner: string, noun: string): string {
  const room = Math.min(16, TITLE_ROOM - "'s ".length - noun.length);
  if (room < 4) return noun;
  const name = owner.length > room ? clip(owner, room - 1).trimEnd() : owner;
  if (!name) return noun;
  return `${name}${name === owner ? '' : '…'}'s ${noun}`;
}

/** Whose name a song of an event goes by: its author's, or for a zap receipt, the zapper's. */
export function songOwner(event: NostrEvent): string {
  if (event.kind === 9735) {
    const tags = stringTags(event);
    const zapper = tags.find(([name]) => name === 'P')?.[1];
    if (zapper && /^[0-9a-f]{64}$/.test(zapper)) return zapper;
    try {
      const request: unknown = JSON.parse(tags.find(([name]) => name === 'description')?.[1] ?? '');
      const pubkey = request && typeof request === 'object' ? (request as { pubkey?: unknown }).pubkey : undefined;
      if (typeof pubkey === 'string' && /^[0-9a-f]{64}$/.test(pubkey)) return pubkey;
    } catch {
      // A receipt with no zap request in it.
    }
  }
  return event.pubkey;
}

/**
 * What an event's song is named by, best first: the words it says or the
 * tags that call it something; "secrets", when what it says is sealed; the
 * words its other tags keep, with its `alt`; the emoji it says; and for a
 * kind Ditto knows, whose it is and what. Never its id.
 */
function songName(event: NostrEvent, owner: string | undefined): (random: () => number) => string | undefined {
  const tagged = (names: readonly string[]) =>
    names.flatMap((name) => event.tags.filter(([tag]) => tag === name).map(([, value]) => readable(value))).filter((value): value is string => !!value).join('\n');
  const noun = kindNoun(event.kind);
  return (random) =>
    pickWord([readable(event.content) ?? '', tagged(WORD_TAGS)], random)
    ?? (sealed(event.content) ? 'secrets' : undefined)
    ?? pickWord([[tagWords(event), tagged(['alt'])].join('\n')], random)
    ?? eventEmoji(event)
    ?? (noun && owner ? ownedNoun(owner, noun) : undefined);
}

/**
 * Any event as a song, linked back to it and crediting its author. `owner`
 * is the name of whoever `songOwner` says it's theirs, for a song of a core
 * kind that says no words.
 */
export function eventSong(given: NostrEvent, relay?: string, owner?: string): Song {
  // Read only what's well formed: a well-formed event reads just as it is, and
  // a malformed one plays a song instead of throwing.
  const event: NostrEvent = { ...given, content: typeof given.content === 'string' ? given.content : '', tags: stringTags(given) };
  const link = linkTo(event, relay);
  const moment = parseColorMoment(event);
  if (moment) return colorSong(moment, link);
  const rune = runeWords(event);
  if (rune) return { ...wordSong(rune.words, link), title: clip(cleanText(rune.name), TITLE_MAX) };
  // Played from the same words oota plays, so it's the same song there; named by the words a person would read.
  return wordSong(eventWords(event), link, songName(event, cleanText(owner) || undefined));
}
