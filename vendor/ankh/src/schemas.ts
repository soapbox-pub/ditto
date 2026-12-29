// JSON Schemas (2020-12) of the protocol's own JSON: records, definitions,
// queries, and what relays and signers are sent and answer. A body's fields
// aren't here: its kind's definition is their schema (03).
//
// The specification is the authority. These say as much of it as JSON Schema
// can, each part with a sentence for people and the section that defines it,
// which the site shows on the examples in the text. scripts/build-schemas.ts
// writes them to schemas/, with the OpenAPI document in openapi.ts.

import { ERROR_STATUS } from './http.ts';
import { LIMIT_FLOORS, MAX_RECORD_BYTES } from './info.ts';
import { DEFINITION_SCHEMA, FIELD_NAME, type Type } from './kinds.ts';
import { MAX_SPLIT } from './sync.ts';
import { MAX_KEEP, MIN_FILE_LIMIT } from './uploads.ts';
import { MAX_URI_LENGTH } from './record.ts';
import { MAX_PROOF_LENGTH, MAX_PROOFS } from './work.ts';

export type Schema = {
  $ref?: string;
  title?: string;
  description?: string;
  /** The section that defines it, as `02 §2.1` or `kinds/media.md#custom-emoji`. */
  at?: string;
  type?: string | string[];
  const?: string | number | boolean;
  enum?: (string | number)[];
  properties?: Record<string, Schema>;
  patternProperties?: Record<string, Schema>;
  additionalProperties?: Schema | boolean;
  items?: Schema;
  oneOf?: Schema[];
  anyOf?: Schema[];
  required?: string[];
  [keyword: string]: unknown;
};

const ref = (name: string): Schema => ({ $ref: `#/$defs/${name}` });

/** A schema with what it's for, and where that's defined. */
const say = (schema: Schema, description: string, at?: string): Schema => ({ ...schema, description, ...(at ? { at } : {}) });

const str: Schema = { type: 'string' };
const int: Schema = { type: 'integer', minimum: 0, maximum: Number.MAX_SAFE_INTEGER };
const bool: Schema = { type: 'boolean' };
const list = (items: Schema, more: Schema = {}): Schema => ({ type: 'array', items, ...more });
const map = (values: Schema, more: Schema = {}): Schema => ({ type: 'object', additionalProperties: values, ...more });

/** An object with these members, those with a `?` optional, and no others unless `open`. */
function obj(members: Record<string, Schema>, o: { open?: boolean } & Schema = {}): Schema {
  const { open, ...more } = o;
  const names = Object.keys(members);
  const required = names.filter((n) => !n.endsWith('?'));
  return {
    type: 'object',
    properties: Object.fromEntries(names.map((n) => [n.replace(/\?$/, ''), members[n]!])),
    ...(required.length ? { required } : {}),
    ...(open ? {} : { additionalProperties: false }),
    ...more,
  };
}

/** One of these strings, each with what it means. */
const oneOf = (values: Record<string, string>): Schema => ({ type: 'string', oneOf: Object.entries(values).map(([v, d]) => ({ const: v, description: d })) });

// ---------------------------------------------------------------------------
// Values

const VALUES: Record<string, Schema> = {
  identity: {
    title: 'identity',
    type: 'string',
    maxLength: 256,
    pattern: '^did:[a-z0-9]+:(?:[A-Za-z0-9._-]|%[0-9A-Fa-f]{2})*(?::(?:[A-Za-z0-9._-]|%[0-9A-Fa-f]{2})*)*$',
    description: 'A DID: `did:key:` and a root key, or `did:null:null`, which is nobody.',
    at: '01 §1',
  },
  cid: {
    title: 'CID',
    type: 'string',
    pattern: '^b[a-z2-7]+$',
    description: 'The hash of some bytes, and how it was made: a CIDv1 in base32. One of SHA-256 starts `bafkrei` and has 59 characters.',
    at: '05 §2',
  },
  kind: {
    title: 'kind',
    type: 'string',
    pattern: '^b[a-z2-7]+$',
    description: 'A kind’s id: the CID of its definition. `<post>` stands for that of the kind named `post`.',
    at: '03 §2',
  },
  key: {
    title: 'key',
    type: 'string',
    pattern: '^[uz][A-Za-z0-9_-]+$',
    description: 'A key, with its type inside it, in base64url after a `u`.',
    at: '05 §5',
  },
  address: {
    title: 'address',
    type: 'string',
    pattern: '^ankh:did:[^/?#]+/b[a-z2-7]+/[^/?#]*(?:/did:[^/?#]+/b[a-z2-7]+/[^/?#]*)?$',
    description: 'The `ankh:` URI of an addressable record: `ankh:<identity>/<kind>/<slot>`.',
    at: '02 §5.1',
  },
  uri: {
    title: 'record URI',
    type: 'string',
    pattern: '^ankh:did:[^?#]+$',
    description: 'A record’s one URI: its address if it’s addressable, otherwise `ankh:<identity>/<id>`.',
    at: '02 §5.1',
  },
  timestamp: {
    title: 'timestamp',
    type: 'string',
    pattern: '^\\d{4}-\\d{2}-\\d{2}T\\d{2}:\\d{2}:\\d{2}\\.\\d{3}Z$',
    description: 'A time in UTC, always `YYYY-MM-DDTHH:MM:SS.sssZ`, so that string order is time order.',
    at: '05 §7',
  },
  base64url: {
    title: 'base64url',
    type: 'string',
    pattern: '^[A-Za-z0-9_-]*$',
    description: 'Bytes in base64url, without padding.',
    at: '05 §3',
  },
  'relay-url': {
    title: 'relay URL',
    type: 'string',
    pattern: '^https?://[^/?#@]+/$',
    description: 'A relay’s URL: an origin and `/`, with nothing after it. It’s `https`, but for `http` on loopback and at `.onion` addresses.',
    at: '07 §1.1',
  },
  path: {
    title: 'path',
    type: 'string',
    description: 'A path from the top of a record: `author`, `slot`, `body.<field>`.',
    at: '03 §4',
  },
};

// ---------------------------------------------------------------------------
// Records

const RECORD = {
  id: say(ref('cid'), 'Its hash: the CID of everything in it but `id`, `work` and `sig`.', '02 §2.1'),
  author: say(ref('identity'), 'Whose record it is.', '02 §2.2'),
  key: say({ anyOf: [ref('cid'), { type: 'null' }] }, 'The name of the key that signed it. `null` only in a record by nobody.', '02 §2.3'),
  kind: say(ref('kind'), 'What kind of record it is: the hash of its definition.', '02 §2.4'),
  'slot?': say({ type: 'string', maxLength: 512 }, 'Which of its author’s records of the kind it is, in at most 512 bytes of UTF-8. Only addressable records have one.', '02 §2.5'),
  published: say(ref('timestamp'), 'When it was first published. Every version of an address has the same.', '02 §2.6'),
  'updated?': say(ref('timestamp'), 'When this version was made. Only addressable records have it.', '02 §2.7'),
  'expires?': say(ref('timestamp'), 'When it ends.', '02 §2.8'),
  'client?': say({ type: 'string', format: 'uri', maxLength: MAX_URI_LENGTH }, 'The app that made it, by a URI: that of a record about it, or its website. It’s the app’s own claim.', '02 §2.9'),
  'source?': say({ type: 'string', format: 'uri', maxLength: MAX_URI_LENGTH }, 'What it’s a copy of, by its URI: a post on another network, say. It’s the author’s own claim.', '02 §2.10'),
  'work?': say(
    map(
      { ...say({ anyOf: [int, { type: 'string', maxLength: MAX_PROOF_LENGTH }] }, 'A proof by another algorithm, which whoever doesn’t have it ignores.', '02 §2.11') },
      { properties: { hashwx: say(int, 'The nonce that proves work by HashWX.', '02 §7.1') }, propertyNames: { pattern: FIELD_NAME.source }, minProperties: 1, maxProperties: MAX_PROOFS },
    ),
    'Proofs of work done on it, by algorithm. Nothing else depends on them: the `id` and `sig` leave them out.',
    '02 §2.11',
  ),
  body: say({ type: 'object' }, 'What it says. Its kind’s definition is its schema.', '02 §3'),
  sig: say({ anyOf: [ref('base64url'), { type: 'null' }] }, 'The signature of its `id`, by `key`. `null` only in a record by nobody.', '02 §2.12'),
};

const optional = (members: Record<string, Schema>) => Object.fromEntries(Object.entries(members).map(([n, s]) => [n.endsWith('?') ? n : `${n}?`, s]));

const RECORDS: Record<string, Schema> = {
  record: {
    title: 'Record',
    ...obj(RECORD, { dependentRequired: { slot: ['updated'], updated: ['slot'] } }),
    description: 'What everything on Ankh is: a post, a profile, a follow. It’s JSON signed by its author, so anyone can check whose it is, wherever they got it. Its `kind` says what sort of record it is.',
    at: '02 §1',
  },
  result: {
    title: 'Record, as a relay sends it',
    ...obj({ ...optional(RECORD), id: RECORD.id, 'meta?': ref('meta') }),
    description: 'A record, or only the parts of it that the query’s `fields` asked for, with `meta` if it did.',
    at: '08 §6',
  },
  meta: {
    title: 'Meta',
    ...obj(
      {
        'uri?': say(ref('uri'), 'The record’s one URI, by which others refer to it.', '02 §4.1'),
        'seq?': say(int, 'Its place in the order this relay stored records.', '02 §4.2'),
        'received?': say(ref('timestamp'), 'When this relay stored it.', '02 §4.3'),
        'bytes?': say(int, 'Its size, in canonical form without `work`.', '02 §4.4'),
        'work?': say(map({ ...int, description: 'Its work by this algorithm, in bits.', at: '02 §7' }, { properties: { hashwx: say(int, 'Its work by HashWX, in bits.', '02 §7.1') } }), 'Its proof of work, in bits, by algorithm, from the proofs this relay has.', '02 §4.5'),
        'deletes?': say(list(str), 'What it deletes: ids, addresses and identities.', '02 §4.6'),
        'score?': say(int, 'How well it matches a text search, on this relay.', '02 §4.7'),
      },
      { additionalProperties: { type: ['string', 'integer', 'boolean', 'array'], description: 'A field of the relay’s own, which its information document describes.', at: '10 §1' } },
    ),
    description: 'What this relay knows about the record. Nobody signed it.',
    at: '02 §4',
  },
  template: {
    title: 'Record to sign',
    ...obj({ ...optional(RECORD), kind: RECORD.kind, published: RECORD.published, body: RECORD.body }),
    description: 'A record without `work`, and without `id` and `sig`, which the signer adds, with `author` and `key` if they’re absent.',
    at: '14 §3.3',
  },
};
for (const absent of ['id', 'work', 'sig']) delete RECORDS.template!.properties![absent];

// ---------------------------------------------------------------------------
// Definitions: the schema of 03 §8.2, with what each part says

const VALUE_WORDS: Record<string, Record<string, string>> = {
  expires: { forbidden: 'Its records never expire.', optional: 'Its records may have `expires`. The default.', required: 'Its records always have `expires`.' },
  publish: { store: 'Relays keep them. The default.', pass: 'Relays send them to live subscribers, and don’t keep them.', refuse: 'Relays refuse them: they’re only for use elsewhere.' },
  key: { root: 'The author’s root signs them.', null: 'Nobody signs them: they’re by `did:null:null`.' },
  role: { root: 'For signing records of kinds with `key` `root`.', signing: 'For signing everything else.', encryption: 'For encrypting to an identity.', file: 'For opening an encrypted file.' },
};

/** What each type holds, and the section that defines it. */
export const TYPE_WORDS: Record<string, [string, string]> = {
  string: ['Text.', '03 §5.1'],
  integer: ['A whole number.', '03 §5.2'],
  boolean: ['`true` or `false`.', '03 §5.3'],
  timestamp: ['A time in UTC, always `YYYY-MM-DDTHH:MM:SS.sssZ`.', '03 §5.4'],
  identity: ['An identity, by its DID.', '03 §5.5'],
  id: ['A record’s id.', '03 §5.6'],
  address: ['The `ankh:` URI of an addressable record.', '03 §5.7'],
  cid: ['Any CID: the hash of some bytes.', '03 §5.8'],
  key: ['A key, with its type inside it.', '03 §5.9'],
  url: ['An absolute URL or URI.', '03 §5.10'],
  base64url: ['Bytes, in base64url.', '03 §5.11'],
  array: ['A list, its elements all of one type.', '03 §5.12'],
  object: ['An object with the members it names.', '03 §5.13'],
  map: ['An object with any members, all of one type.', '03 §5.14'],
  ref: ['Whatever the type of that name in `types` holds.', '03 §5.15'],
  union: ['One of several types.', '03 §5.16'],
  filter: ['Conditions on a record.', '03 §5.17'],
  ciphertext: ['Something encrypted, with the type of its cipher inside it.', '03 §5.18'],
  encrypted: ['A value that only the record’s author can open.', '03 §5.19'],
  sealed: ['A signed record that only one identity can open.', '03 §5.20'],
};
VALUE_WORDS.type = Object.fromEntries(Object.entries(TYPE_WORDS).map(([n, [d]]) => [n, d]));

const INDEX_WORDS = {
  exact: 'Finds records by the whole value.',
  text: 'Finds them by the words in it, with `$text`.',
  autocomplete: 'Finds them by how its words start, with `$autocomplete`.',
  sort: 'Puts them in order by it.',
};

/** What each member of a definition says. */
const DEFINITION_WORDS: Record<string, [string, string]> = {
  name: ['The kind’s name, for people. Two kinds may share one: the id tells them apart.', '03 §3.1'],
  slot: ['The type of its records’ `slot`: what an author can have only one of. With one, they can be edited. Without, they never change.', '03 §3.2'],
  body: ['The type of its records’ `body`, always an object. Its members are the kind’s fields.', '03 §3.3'],
  types: ['Types used more than once, by name.', '03 §3.4'],
  expires: ['Whether its records expire.', '03 §3.5'],
  maxLifetime: ['How long its records last at most, in seconds.', '03 §3.5'],
  deleters: ['Who may delete its records, by where a record names them. Absent: the author. `[]`: no one.', '03 §3.6'],
  readers: ['The only ones relays serve its records to, by where a record names them. Absent: anyone.', '03 §3.7'],
  unlisted: ['Where the value is that one must know to find its records.', '03 §3.8'],
  key: ['Which key signs its records. Absent: one of the author’s signing keys.', '03 §3.11'],
  publish: ['What relays do with a record of it.', '03 §3.9'],
  scope: ['The values that signers ask about, and permissions narrow to.', '03 §3.10'],
};

/** What each member of a type says. */
const MEMBER_WORDS: Record<string, [string, string]> = {
  type: ['What it holds.', '03 §5'],
  min: ['The least it may be, or the shortest.', '03 §5'],
  max: ['The most it may be, or the longest.', '03 §5'],
  values: ['The only values it may have.', '03 §5.1'],
  of: ['The type of what’s in it.', '03 §5.12'],
  fields: ['The object’s members, each with its type.', '03 §5.13'],
  required: ['The members it must have.', '03 §5.13'],
  requiredAny: ['Groups of members, of each of which it must have one.', '03 §5.13'],
  unique: ['No two elements are the same.', '03 §5.12'],
  to: ['For a `ref`, the name of the type. For a `sealed` field, the path to whom it’s sealed to.', '03 §5.15'],
  key: ['The path to the name of the encryption key that opens it.', '03 §5.19'],
  kind: ['The path to the kind of the record sealed in it.', '03 §5.20'],
  pattern: ['A regular expression (I-Regexp) that the whole string must match.', '03 §5.1'],
  variants: ['The objects it may be, by the name each has in `variant`.', '03 §5.16'],
  from: ['What the slot is made from: it’s the hash of these parts of the record.', '03 §3.2'],
  role: ['What the key must be for.', '03 §5.9'],
  ratchet: ['Versions only move forward through `values`: the one furthest along is current.', '03 §6.1'],
  deletes: ['Publishing the record deletes what this names.', '03 §6.2'],
  index: ['How relays index it, so that queries can use it.', '03 §7'],
};

const PATH_MEMBERS = new Set(['deleters', 'readers', 'unlisted', 'scope', 'from', 'key', 'kind']);

/** One of the types the schema of definitions uses (03 §8.2), as JSON Schema. */
function fromType(t: Type, name: string): Schema {
  const words = VALUE_WORDS[name];
  switch (t.type) {
    case 'string': {
      if (t.values) return words ? { type: 'string', oneOf: t.values.map((v) => ({ const: v, description: words[v]!, ...(name === 'type' ? { at: TYPE_WORDS[v]![1] } : {}) })) } : { type: 'string', enum: [...t.values] };
      const limits = { ...(t.min === undefined ? {} : { minLength: t.min }), ...(t.max === undefined ? {} : { maxLength: t.max }) };
      return PATH_MEMBERS.has(name) ? { ...VALUES.path!, ...limits } : { type: 'string', ...limits };
    }
    case 'integer':
      return { ...int, ...(t.min === undefined ? {} : { minimum: t.min }) };
    case 'boolean':
      return bool;
    case 'array':
      return list(name === 'index' ? { type: 'string', minLength: 1, maxLength: 32, anyOf: [oneOf(INDEX_WORDS), { type: 'string' }] } : fromType(t.of!, name), {
        ...(t.min === undefined ? {} : { minItems: t.min }),
        ...(t.max === undefined ? {} : { maxItems: t.max }),
        ...(t.unique ? { uniqueItems: true } : {}),
      });
    case 'map':
      return map(fromType(t.of!, ''), { maxProperties: t.max });
    case 'ref':
      return ref('type');
    case 'object': {
      const members = Object.entries(t.fields!).map(([m, x]) => [t.required?.includes(m) ? m : `${m}?`, fromType(x, `${name}.${m}`)] as const);
      return obj(Object.fromEntries(members));
    }
    default:
      throw new Error(`no JSON Schema for a ${t.type}`);
  }
}

function described(t: Type, words: Record<string, [string, string]>): Record<string, Schema> {
  return Object.fromEntries(Object.entries(t.fields!).map(([m, x]) => [t.required?.includes(m) ? m : `${m}?`, say(fromType(x, m), ...words[m]!)]));
}

const DEFINITIONS: Record<string, Schema> = {
  definition: {
    title: 'Kind definition',
    ...obj(described(DEFINITION_SCHEMA.body as Type, DEFINITION_WORDS)),
    description: 'The rules for one kind of record, such as posts: which fields it has, what they hold, and how relays keep and index it. Anyone can write one. Its hash is the kind’s id, which each record of that kind has as its `kind`.',
    at: '03 §3',
  },
  type: {
    title: 'Type',
    ...obj(described(DEFINITION_SCHEMA.types.type!, MEMBER_WORDS)),
    description: 'What a field may hold.',
    at: '03 §5',
  },
};

// ---------------------------------------------------------------------------
// Queries

const scalar: Schema = { type: ['string', 'integer', 'boolean'] };
const VERSIONS = say(oneOf({ current: 'Only the current version of each address. The default.', all: 'Every version, old ones too.' }), 'Which versions to send.', '08 §4');
const FIELDS = say(map({ type: 'integer', oneOf: [{ const: 1, description: 'Send only this.' }, { const: 0, description: 'Send everything but this.' }] }), 'Which parts of each record to send, by path, and which `meta`.', '08 §6');
const strings = (more: Schema = {}) => list(str, more);

const set = (what: string, at = '08 §2') => say({ anyOf: [list(scalar), ref('subquery'), ref('page-values')] }, what, at);
/** The operators that a query's filters and a field of type `filter` both have, but for `$in` and `$nin`, which take a subquery only in a query. */
const COMPARISONS = (at: string): Record<string, Schema> => ({
  '$eq?': say(scalar, 'Equals this.', at),
  '$ne?': say(scalar, 'Doesn’t equal this, or is absent.', at),
  '$all?': say(list(scalar), 'Is an array with every one of these.', at),
  '$only?': say(list(scalar), 'Has values, all of them among these.', at),
  '$gt?': say({ type: ['string', 'integer'] }, 'Is greater than this.', at),
  '$gte?': say({ type: ['string', 'integer'] }, 'Is this or greater.', at),
  '$lt?': say({ type: ['string', 'integer'] }, 'Is less than this.', at),
  '$lte?': say({ type: ['string', 'integer'] }, 'Is this or less.', at),
  '$exists?': say(bool, 'Is there (`true`), or isn’t (`false`).', at),
});
/** Operators of a field of type `filter` that a later version may define (03 §5.17). */
const LATER = '^\\$(?!(?:eq|ne|in|nin|all|only|gt|gte|lt|lte|exists|and|or)$)[a-z][a-zA-Z0-9]{0,63}$';
const QUERIES: Record<string, Schema> = {
  query: {
    title: 'Query',
    ...obj({
      where: say(ref('filter'), 'The filter: which records to send. `{}` matches all.', '08 §2'),
      'sort?': say(
        map({ type: 'integer', oneOf: [{ const: 1, description: 'Least first: oldest, or lowest.' }, { const: -1, description: 'Greatest first: newest, or highest.' }] }, { minProperties: 1, maxProperties: 1 }),
        'In what order: one path. By default the newest `published` first.',
        '08 §1',
      ),
      'limit?': say(int, 'How many records to send at most: 1 or more, but for a subscription, where 0 skips what is stored.', '08 §1'),
      'versions?': VERSIONS,
      'distinct?': say({ const: 'author' }, 'Only the first match of each author, in the query’s order.', '08 §5.1'),
      'fields?': FIELDS,
      'accept?': ref('accept'),
      'include?': say(list(ref('include')), 'Records to send with the page’s own, which those lead to.', '08 §9'),
    }),
    description: 'What’s asked of a relay: which records to send, in what order, and how many. It can be answered once, or as a stream.',
    at: '08 §1',
  },
  'count-query': {
    title: 'Count query',
    ...obj({
      where: say(ref('filter'), 'The filter: which records to count. `{}` matches all.', '08 §2'),
      'versions?': VERSIONS,
      'distinct?': say({ const: 'author' }, 'Count who wrote what matches, each once, not the records.', '08 §11'),
      'accept?': ref('accept'),
      'by?': say(str, 'A path that `where` has `$in` several values at its top level, to count what has each.', '08 §11.2'),
      'split?': say({ type: 'integer', minimum: 2, maximum: MAX_SPLIT }, 'Into how many ranges of time to split the count, each with a fingerprint.', '08 §11.1'),
    }),
    description: 'What’s asked of `/count`: how many records match, or how many people wrote them.',
    at: '08 §11',
  },
  filter: {
    title: 'Filter',
    type: 'object',
    properties: {
      $and: say(list(ref('filter')), 'Matches every one of these filters.', '08 §2'),
      $or: say(list(ref('filter')), 'Matches at least one of these filters.', '08 §2'),
      $text: say(str, 'Full text search of everything indexed `text`.', '08 §3'),
    },
    patternProperties: { '^[^$]': ref('condition') },
    additionalProperties: false,
    description: 'Conditions on a record, by path. It matches if all of them do.',
    at: '08 §2',
  },
  condition: {
    title: 'Condition',
    anyOf: [
      { ...scalar, description: 'The value it must equal.', at: '08 §2' },
      ref('operators'),
    ],
    description: 'What must be there: a value, or operators.',
    at: '08 §2',
  },
  operators: {
    title: 'Operators',
    ...obj({
      ...COMPARISONS('08 §2'),
      '$in?': set('Equals one of these.'),
      '$nin?': set('Equals none of these, or is absent.'),
      '$elemMatch?': say({ anyOf: [ref('operators'), ref('filter')] }, 'Is an array with one element that matches this.', '08 §2'),
      '$not?': say(ref('operators'), 'Doesn’t match these operators.', '08 §2'),
      '$autocomplete?': say(str, 'Has a word that starts with this.', '08 §2'),
    }),
    description: 'What a value must be. All of them apply.',
    at: '08 §2',
  },
  'record-filter': {
    title: 'Filter on a record',
    type: 'object',
    properties: {
      $and: say(list(ref('record-filter'), { minItems: 1 }), 'Matches every one of these filters.', '03 §5.17'),
      $or: say(list(ref('record-filter'), { minItems: 1 }), 'Matches at least one of these filters.', '03 §5.17'),
    },
    patternProperties: { '^[^$]': ref('record-condition'), [LATER]: { description: 'Something that a later version defines.', at: '03 §5.17' } },
    additionalProperties: false,
    description: 'Conditions on one record, by path, decided from it alone. It matches if all of them do.',
    at: '03 §5.17',
  },
  'record-condition': {
    title: 'Condition on a record',
    anyOf: [
      { ...scalar, description: 'The value it must equal.', at: '03 §5.17' },
      ref('record-operators'),
    ],
    description: 'What must be there: a value, or operators.',
    at: '03 §5.17',
  },
  'record-operators': {
    title: 'Operators on a record',
    ...obj(
      {
        ...COMPARISONS('03 §5.17'),
        '$in?': say(list(scalar), 'Equals one of these.', '03 §5.17'),
        '$nin?': say(list(scalar), 'Equals none of these, or is absent.', '03 §5.17'),
      },
      { minProperties: 1, patternProperties: { [LATER]: { description: 'An operator that a later version defines.', at: '03 §5.17' } } },
    ),
    description: 'What a value must be. All of them apply.',
    at: '03 §5.17',
  },
  subquery: {
    title: 'Subquery',
    ...obj({
      $from: say(ref('filter'), 'Which records to take the values from.', '08 §8'),
      $select: say({ ...VALUES.path! }, 'Where in them the values are.', '08 §8'),
    }),
    description: 'The values other records hold.',
    at: '08 §8',
  },
  'page-values': {
    title: 'The page’s values',
    ...obj({ $select: say({ ...VALUES.path! }, 'Where in the page’s own records the values are.', '08 §9') }),
    description: 'The values the page’s own records hold.',
    at: '08 §9',
  },
  include: {
    title: 'Include',
    ...obj({ where: say(ref('filter'), 'What to send, by one `$select` of the page’s values.', '08 §9'), 'versions?': VERSIONS, 'fields?': FIELDS }),
    description: 'Records that a page’s records lead to.',
    at: '08 §9',
  },
  accept: {
    title: 'Accept',
    ...obj(
      {
        'did?': say(strings(), 'DID methods. By default `key`.', '08 §7'),
        'root?': say(strings(), 'Types of root key.', '08 §7'),
        'signing?': say(strings(), 'Types of signing key.', '08 §7'),
        'encryption?': say(strings(), 'Types of encryption key.', '08 §7'),
        'cid?': say(strings(), 'Types of CID.', '08 §7'),
      },
      { open: true },
    ),
    description: 'The forms the client can use. Records in others aren’t sent.',
    at: '08 §7',
  },
  page: {
    title: 'Page',
    ...obj({
      records: say(list(ref('result')), 'The records that match, in order.', '08 §1'),
      'included?': say(list(ref('result')), 'What the query’s `include` found.', '08 §9'),
      'next?': say(str, 'A cursor to the next page, for `after`. Absent: this was the last.', '08 §5'),
      'incomplete?': say({ const: true }, 'More was included than the relay’s limits let it send.', '08 §9'),
    }),
    description: 'The answer to a query.',
    at: '08 §1',
  },
  count: {
    title: 'Count',
    ...obj({
      count: say(int, 'How many records match.', '08 §11'),
      'by?': say(list(int), 'With `by`: how many match with each of the values, in the order of `$in`.', '08 §11.2'),
      'approximate?': say({ const: true }, 'The count is an estimate.', '08 §11'),
      'ranges?': say(list(ref('count-range')), 'The count in ranges of time, oldest first, if the query has `split`.', '08 §11.1'),
    }),
    description: 'The answer to `/count`.',
    at: '08 §11',
  },
  'count-range': {
    title: 'Range of a count',
    ...obj({
      from: say(ref('timestamp'), 'The `updated` of its first record. It goes up to the next range’s `from`.', '08 §11.1'),
      count: say(int, 'How many records are in it.', '08 §11.1'),
      fingerprint: say(ref('cid'), 'A hash of the ids of its records: the same as yours if you have the same ones.', '08 §11.1'),
    }),
    description: 'Some of what a split count counted, by time.',
    at: '08 §11.1',
  },
};

// ---------------------------------------------------------------------------
// Relays

const ERROR_WORDS: Record<keyof typeof ERROR_STATUS, [string, string]> = {
  invalid: ['Malformed, or against a rule.', '02 §8'],
  'auth-required': ['Say who you are, or the auth was refused.', '09 §7'],
  blocked: ['The author or client is blocked.', '07 §1.6'],
  restricted: ['The identity isn’t allowed, or its token is for other operations.', '10 §1'],
  'key-revoked': ['The key may have leaked, so nothing more is taken from it.', '01 §8'],
  'key-expired': ['It was made after the key’s `until`.', '01 §8'],
  future: ['Its time is over 10 minutes ahead of the relay’s clock, or too far ahead to schedule.', '07 §2'],
  'challenge-required': ['Meet one of `challenges` first.', '10 §2'],
  refused: ['None of the relay’s rules takes it.', '10 §1.1'],
  'key-missing': ['The relay lacks the key record: publish that first.', '07 §3'],
  conflict: ['The version it replaces isn’t the current one.', '07 §2.1'],
  'not-found': ['The relay has no such definition, scheduled record, registration or file.', '07 §4.1'],
  deleted: ['It was deleted.', '04 §5'],
  expired: ['It has ended.', '04 §4'],
  'too-large': ['It’s over a limit.', '10 §1.2'],
  unsupported: ['It has a form, or asks for something, that the relay can’t do.', '08 §13'],
  'rate-limited': ['Too many requests. See `Retry-After`.', '07 §1.6'],
  failed: ['The relay failed.', '07 §1.6'],
};

const LIMIT_WORDS: Record<keyof typeof LIMIT_FLOORS, [string, string]> = {
  maxDefinitionBytes: ['Bytes of a request’s definition.', '07 §2'],
  maxLimit: ['Records sent, whatever `limit`.', '08 §1'],
  maxSubscriptions: ['Open subscriptions of one client.', '08 §10'],
  maxQueryBytes: ['Bytes of a query’s body.', '10 §1.2'],
  maxConditions: ['Conditions in a query.', '10 §1.2'],
  maxQueryValues: ['Values in one `$in`, `$nin`, `$all`, `$only` or include.', '10 §1.2'],
  maxSubqueries: ['Subqueries in a query.', '08 §8'],
  maxSubqueryValues: ['Values of all of a query’s subqueries.', '08 §8'],
  maxIncludes: ['Includes in a query.', '08 §9'],
  maxIncluded: ['Records included with a page.', '08 §9'],
  maxScheduled: ['Records an identity has scheduled, failed ones too.', '07 §7.1'],
  maxScheduleDays: ['Days ahead that a record can be scheduled.', '07 §7.1'],
  maxRegistrations: ['An identity’s registrations for push notifications.', '12 §1.1'],
  maxPushQueries: ['Queries in one registration.', '12 §1.1'],
  maxPushBytes: ['Bytes of a registration.', '12 §1.1'],
};

const WORK = (what: string) =>
  say(
    map(
      { ...int, description: 'The least work by this algorithm, in bits.', at: '02 §7' },
      { properties: { hashwx: say(int, 'The least work by HashWX, in bits.', '02 §7.1') }, propertyNames: { pattern: FIELD_NAME.source }, minProperties: 1 },
    ),
    `The least proof of work ${what} needs, in bits, by algorithm. Enough by any one of them will do.`,
    '10 §1.1',
  );
const days = { anyOf: [{ type: 'integer', minimum: 1 }, { const: 'forever' }] };

const RELAYS: Record<string, Schema> = {
  publish: {
    title: 'Request to publish',
    ...obj({
      record: say(ref('record'), 'The record to publish.', '07 §2'),
      definition: say(ref('definition'), 'The definition of its kind.', '07 §2'),
      'replaces?': say({ anyOf: [ref('cid'), { type: 'null' }] }, 'The version it replaces, by id, or `null` for none. The relay refuses the record if another is current.', '07 §2.1'),
    }),
    description: 'A record, with the definition of its kind.',
    at: '07 §2',
  },
  published: {
    title: 'Answer to publishing',
    ...obj({
      id: say(ref('cid'), 'The record’s id.', '07 §2'),
      'duplicate?': say({ const: true }, 'The relay had it already.', '07 §2'),
      'current?': say(ref('cid'), 'The address’s current version, when this isn’t it.', '07 §2'),
      'unindexed?': say(map(strings()), 'The indexes its kind asks for that the relay skips, by path.', '08 §13'),
    }),
    description: 'What the relay did with the record.',
    at: '07 §2',
  },
  error: {
    title: 'Error',
    ...obj({ error: say(ref('failure'), 'What went wrong.', '07 §1.6') }),
    description: 'Why a relay refused a request.',
    at: '07 §1.6',
  },
  failure: {
    title: 'What went wrong',
    ...obj(
      {
        code: say(
          { type: 'string', oneOf: Object.entries(ERROR_WORDS).map(([code, [description, at]]) => ({ const: code, description, at })) },
          'The same everywhere, to act on.',
          '07 §1.6',
        ),
        'message?': say(str, 'The same, for people.', '07 §1.6'),
        'key?': say(ref('cid'), 'With `key-missing`: the name of the key whose record is missing.', '07 §3'),
        'current?': say(ref('cid'), 'With `conflict`: the address’s current version.', '07 §2.1'),
        'challenges?': say(list(ref('challenge')), 'With `challenge-required`: what would let the request through, any one of them.', '10 §2'),
      },
      { open: true },
    ),
    description: 'Why a relay refused something, or failed.',
    at: '07 §1.6',
  },
  scheduled: {
    title: 'Scheduled records',
    ...obj({
      scheduled: say(
        list(
          obj({
            id: say(ref('cid'), 'The record’s id, to get or cancel it by.', '07 §7.3'),
            kind: say(ref('kind'), 'The record’s kind.', '07 §7.3'),
            time: say(ref('timestamp'), 'When it’s to be published: the record’s time.', '07 §7.3'),
            'error?': say(ref('failure'), 'Why it failed when its time came. Absent: it waits.', '07 §7.2'),
          }),
        ),
        'The identity’s scheduled records, the earliest first.',
        '07 §7.3',
      ),
    }),
    description: 'What an identity has scheduled, and what failed.',
    at: '07 §7.3',
  },
  challenge: {
    title: 'Challenge',
    anyOf: [
      obj(
        {
          type: say({ const: 'work' }, 'Proof of work: give the record more, and send again.', '10 §2'),
          alg: say({ type: 'string', pattern: FIELD_NAME.source }, 'The algorithm to do it by.', '02 §7'),
          id: say(ref('cid'), 'The record that is short of work.', '10 §2'),
          bits: say(int, 'How much work it needs.', '02 §7'),
        },
        { open: true },
      ),
      obj(
        {
          type: say({ const: 'url' }, 'A page: do what it asks, and send again.', '10 §2'),
          url: say({ type: 'string', format: 'uri' }, 'The page to open.', '10 §2'),
          expires: say(ref('timestamp'), 'When the challenge ends.', '10 §2'),
          'description?': say(str, 'What meeting it gives, for people.', '10 §2'),
        },
        { open: true },
      ),
      obj({ type: { type: 'string', not: { enum: ['work', 'url'] }, description: 'A later type, which clients ignore.' } }, { open: true }),
    ],
    description: 'Something to do before the relay takes the request.',
    at: '10 §2',
  },
  'challenge-status': {
    title: 'State of a challenge',
    ...obj(
      {
        status: say(oneOf({ pending: 'Not met yet.', done: 'Met: send the request again.', expired: 'Over: send again for a new one.' }), 'Whether it has been met.', '10 §2'),
        'expires?': say(ref('timestamp'), 'When it ends, while it’s `pending`.', '10 §2'),
        'description?': say(str, 'What meeting it gives, for people.', '10 §2'),
      },
      { open: true },
    ),
    description: 'What a `url` challenge’s page answers as JSON.',
    at: '10 §2',
  },
  info: {
    title: 'Relay information',
    ...obj(
      {
        path: say({ type: 'string', pattern: '^(/[A-Za-z0-9._~-]+)*$' }, 'Where its endpoints are, after its URL: empty, or like `/ankh`.', '07 §1.2'),
        'name?': say(str, 'Its name, for people.', '10 §1'),
        'description?': say(str, 'What it’s for, for people.', '10 §1'),
        'icon?': say(str, 'The URL of an image.', '10 §1'),
        'operator?': say(ref('identity'), 'Who runs it.', '10 §1'),
        'contact?': say(str, 'How to reach them, as a URL.', '10 §1'),
        'terms?': say(str, 'The URL of its rules, in words.', '10 §1'),
        'limits?': say(
          obj(
            Object.fromEntries(Object.entries(LIMIT_FLOORS).map(([n, floor]) => {
              const [d, at] = LIMIT_WORDS[n as keyof typeof LIMIT_FLOORS];
              return [`${n}?`, say({ type: 'integer', minimum: floor, default: floor }, `${d} At least ${floor.toLocaleString('en-US')}, which it is if absent.`, at)];
            })),
            { open: true },
          ),
          'Its limits, where they’re over the least a relay may have.',
          '10 §1.2',
        ),
        'auth?': say(
          obj(
            {
              'read?': say(bool, 'Whether queries, streams and counts need authentication.', '10 §1'),
              'restricted?': say(bool, 'Whether only those the relay lets in may authenticate.', '10 §1'),
              'work?': WORK('an `auth` record'),
            },
            { open: true },
          ),
          'What it asks of requests.',
          '10 §1',
        ),
        'publish?': say(list(ref('rule')), 'Which records it takes: each goes by the first rule that matches it. Absent: every record.', '10 §1.1'),
        'meta?': say(
          map(
            obj(
              {
                type: say({ type: 'string', enum: ['integer', 'string', 'boolean', 'timestamp'] }, 'What the field holds.', '10 §1'),
                'description?': say(str, 'What the field says, for people.', '10 §1'),
                'sort?': say(bool, 'Whether queries can sort by it.', '02 §4.8'),
              },
              { open: true, description: 'A `meta` field of the relay’s own.', at: '10 §1' },
            ),
          ),
          'The `meta` fields of its own, by name.',
          '10 §1',
        ),
        'accept?': say(
          obj(
            {
              'did?': say(strings(), 'DID methods.', '08 §7'),
              'root?': say(strings(), 'Types of root key.', '08 §7'),
              'signing?': say(strings(), 'Types of signing key.', '08 §7'),
              'encryption?': say(strings(), 'Types of encryption key.', '08 §7'),
              'cid?': say(strings(), 'Types of CID.', '08 §7'),
              'members?': say(strings(), 'The members a record may have.', '02 §2'),
              'indexModes?': say(strings(), 'The ways it can index a field.', '03 §7'),
            },
            { open: true },
          ),
          'The forms it takes, if more than every relay does.',
          '10 §1',
        ),
        'files?': say(
          obj(
            {
              'maxBytes?': say({ type: 'integer', minimum: MIN_FILE_LIMIT, default: MIN_FILE_LIMIT }, 'The largest file it takes, in bytes. 16 MiB if absent, which is the least.', '11 §7'),
              'types?': say(strings(), 'The media types it takes, each whole or with `*` after the `/`. Absent: all.', '11 §7'),
              'restricted?': say(bool, 'Whether only those it lets in may upload.', '11 §7'),
              'keep?': say(days, 'Days it keeps a file at least, or `"forever"`.', '11 §7'),
            },
            { open: true },
          ),
          'What files it takes. Absent: it stores none.',
          '11 §7',
        ),
        'follows?': say(
          obj(
            {
              by: say(list(obj({ $from: ref('record-filter'), $select: say(str, 'The path that whoever is followed is at.', '08 §8') }), { minItems: 1 }), 'Whom a user follows: what these find, with the user as `author` in `$from`.', '13 §4.1'),
              'max?': say({ type: 'integer', minimum: 1 }, 'The most people it follows for one user. Absent: no limit.', '13 §4.1'),
              'keep?': say(days, 'Days it keeps their records after they arrive, at least, or `"forever"`, which it is if absent.', '13 §4.1'),
              'restricted?': say(bool, 'Whether it does so only for those it lets in.', '13 §4.1'),
            },
            { open: true },
          ),
          'It gets what those whom its users follow publish, from their homes. Absent: it doesn’t.',
          '13 §4.1',
        ),
        'nostr?': say(obj({}, { open: true }), 'It’s on Nostr too, at the same URL with `wss` for `https`. Absent: it isn’t.', '07 §5.2'),
      },
      { additionalProperties: { type: 'object', description: 'Something else the relay does, by its name, with settings of its own.', at: '10 §1' } },
    ),
    description: 'What a relay does beyond what every relay does, and what it asks.',
    at: '10 §1',
  },
  rule: {
    title: 'Rule',
    ...obj(
      {
        where: say(ref('record-filter'), 'The records it’s for.', '10 §1.1'),
        'restricted?': say(bool, 'Whether it takes them only from authors it lets in.', '10 §1.1'),
        'work?': WORK('a record'),
        'maxBytes?': say({ ...int, default: MAX_RECORD_BYTES }, 'The largest it takes, in bytes. 65,536 if absent.', '10 §1.1'),
        'keep?': say(days, 'Days it keeps them at least, or `"forever"`.', '10 §1.1'),
        'history?': say(days, 'Days it keeps old versions, at least 30, or `"forever"`.', '10 §1.1'),
      },
      { open: true },
    ),
    description: 'Which records a relay takes, and on what terms.',
    at: '10 §1.1',
  },
};

// ---------------------------------------------------------------------------
// Push notifications

const PUSH_QUERIES = say(
  map(obj({ where: QUERIES.query!.properties!.where!, 'accept?': ref('accept') }, { description: 'One of the app’s queries, under a name it chose.', at: '12 §1.1' }), {
    minProperties: 1,
    propertyNames: { pattern: '^[A-Za-z0-9_-]{1,32}$' },
  }),
  'What to push, as queries by names of the app’s choice.',
  '12 §1.1',
);
const EXPIRES = say(ref('timestamp'), 'When the registration ends, unless it’s renewed.', '12 §1.1');

const PUSH: Record<string, Schema> = {
  registration: {
    title: 'Registration',
    ...obj({
      name: say({ type: 'string', minLength: 1, maxLength: 100 }, 'What people know the app and device by.', '12 §1.1'),
      target: ref('target'),
      queries: PUSH_QUERIES,
    }),
    description: 'What an app wants to hear of while it isn’t running, and where to push it.',
    at: '12 §1.1',
  },
  target: {
    title: 'Target',
    ...obj({
      url: say({ type: 'string', pattern: '^https://[^#]+$', maxLength: 2048 }, 'Where to push.', '12 §2'),
      p256dh: say(ref('base64url'), 'The app’s public key for encryption.', '12 §2'),
      auth: say(ref('base64url'), 'The secret that goes with it.', '12 §2'),
      vapid: say(ref('base64url'), 'The private key that the relay signs pushes with.', '12 §2'),
    }),
    description: 'Where to push, and the keys to do it with: a Web Push subscription.',
    at: '12 §2',
  },
  'push-queries': { title: 'Queries to push', ...PUSH_QUERIES },
  registered: {
    title: 'Answer to registering',
    ...obj({ id: say(ref('cid'), 'The registration’s id: the CID of `target.url`.', '12 §1.1'), expires: EXPIRES }),
    description: 'The registration, as the relay holds it.',
    at: '12 §1.1',
  },
  registrations: {
    title: 'Registrations',
    ...obj({
      registrations: say(
        list(
          obj({
            id: say(ref('cid'), 'The registration’s id, to remove it by.', '12 §1.3'),
            name: say(str, 'What people know the app and device by.', '12 §1.1'),
            host: say(str, 'The host of `target.url`. The relay gives nothing else of it.', '12 §1.2'),
            key: say(ref('cid'), 'The name of the signing key that registered it last.', '12 §1.2'),
            queries: PUSH_QUERIES,
            created: say(ref('timestamp'), 'When it was first registered.', '12 §1.2'),
            expires: EXPIRES,
          }),
        ),
        'The identity’s registrations, the latest first.',
        '12 §1.2',
      ),
    }),
    description: 'What an identity has registered.',
    at: '12 §1.2',
  },
  'push-message': {
    title: 'Pushed message',
    ...obj({
      relay: say(ref('relay-url'), 'The relay that sent it.', '12 §3.3'),
      identity: say(ref('identity'), 'Whose registration it is.', '12 §3.3'),
      queries: say(strings(), 'The names of the queries that matched.', '12 §3.3'),
      'record?': say(ref('record'), 'The record, whole, if it fits.', '12 §3.3'),
      'id?': say(ref('cid'), 'Otherwise its id, to query it by.', '12 §3.3'),
    }),
    description: 'What a push says, once decrypted.',
    at: '12 §3.3',
  },
};

// ---------------------------------------------------------------------------
// Files

const FILE_SIZE = say(int, 'How many bytes it has, exactly.', '11 §4');
const FILES: Record<string, Schema> = {
  file: {
    title: 'Kept file',
    ...obj({
      cid: say(ref('cid'), 'The CID of its bytes, which is its name.', '11 §1'),
      size: say(int, 'How many bytes it has.', '11 §3'),
      type: say(str, 'The media type it’s read as, by its first bytes.', '11 §3'),
      uploaded: say(ref('timestamp'), 'When it was first kept for the identity.', '11 §3'),
    }),
    description: 'A file that a relay keeps for an identity.',
    at: '11 §3',
  },
  'keep-request': {
    title: 'Request to keep files',
    ...obj({
      files: say(list(obj({ cid: say(ref('cid'), 'The file’s CID.', '11 §4'), size: FILE_SIZE }), { minItems: 1, maxItems: MAX_KEEP }), 'The files, each once.', '11 §4'),
      'from?': say(list({ ...str, maxLength: 2048 }, { minItems: 1, maxItems: 8, uniqueItems: true }), 'Where the relay may get those it lacks: URLs to put a hash in, for `{cid}` or `{sha256}`.', '11 §4'),
    }),
    description: 'Files for a relay to keep, by their CIDs, without sending them.',
    at: '11 §4',
  },
  kept: {
    title: 'Answer to keeping files',
    ...obj({
      files: say(
        list(
          obj({
            cid: say(ref('cid'), 'The file’s CID.', '11 §4'),
            state: say(
              oneOf({
                kept: 'The relay has it, and keeps it for the identity now.',
                fetching: 'The relay is getting it: ask again in a few seconds.',
                missing: 'The relay doesn’t have it: upload it.',
                refused: 'The relay wouldn’t take it.',
              }),
              'What became of it.',
              '11 §4',
            ),
            'error?': say(ref('failure'), 'With `refused`: why.', '11 §4'),
          }),
        ),
        'Every file asked for, in the same order.',
        '11 §4',
      ),
    }),
    description: 'Which files the relay keeps now, and which have to be sent.',
    at: '11 §4',
  },
  'file-list': {
    title: 'List of files',
    ...obj({
      files: say(list(ref('file')), 'A page of them, the latest first.', '11 §5'),
      'next?': say(str, 'Where the next page starts, for `after`. Absent: this was the last.', '11 §5'),
      used: say(int, 'Bytes of all that’s kept for the identity.', '11 §5'),
      'quota?': say(int, 'The most the relay keeps for it.', '11 §5'),
    }),
    description: 'What a relay keeps for the identity that asks.',
    at: '11 §5',
  },
};

// ---------------------------------------------------------------------------
// Signers

const IDENTITY = say(ref('identity'), 'Which of the identities the client holds to use.', '14 §1');
const DEFS = say(list(ref('definition')), 'The definitions of the kinds the request takes.', '14 §2.3');
const PUBLIC_KEY = say(ref('key'), 'The signing key.', '14 §3.6');
const ALLOW = say(ref('record-filter'), 'What the key may sign: records that match this.', '01 §4.1');
const NOSTR_KEY = say({ type: 'string', pattern: '^[0-9a-f]{64}$' }, 'The other side’s Nostr public key, in hex.', '14 §3.10');

const PARAMS: Record<string, [Record<string, Schema>, string, string]> = {
  connect: [
    {
      'permissions?': say(list(ref('permission')), 'What the client would like to do without asking each time.', '14 §4'),
      'definitions?': DEFS,
      'client?': say(
        obj({ 'name?': say(str, 'Its name.', '14 §3.1'), 'url?': say(str, 'Its site.', '14 §3.1'), 'image?': say(str, 'Its picture.', '14 §3.1') }, { open: true }),
        'What the client says it is.',
        '14 §3.1',
      ),
    },
    'Asks for an identity.',
    '14 §3.1',
  ],
  disconnect: [{ identity: IDENTITY }, 'Lets go of an identity.', '14 §3.2'],
  sign: [{ identity: IDENTITY, record: say(ref('template'), 'The record to sign.', '14 §3.3'), definition: say(ref('definition'), 'The definition of its kind.', '14 §3.3') }, 'Signs a record.', '14 §3.3'],
  derive: [{ identity: IDENTITY, info: say({ type: 'string', minLength: 1, maxLength: 256 }, 'Which of the app’s secrets.', '14 §3.5') }, 'Gives a secret of the app’s own.', '14 §3.5'],
  decrypt: [
    { identity: IDENTITY, record: say(obj({ ...optional(RECORD), author: RECORD.author, kind: RECORD.kind, body: RECORD.body, 'meta?': ref('meta') }, { open: true }), 'A record to open, or any object with its `author`, `kind` and `body`.', '14 §3.4'), definitions: DEFS },
    'Opens a record’s encrypted and sealed fields.',
    '14 §3.4',
  ],
  issue: [
    { identity: IDENTITY, publicKey: PUBLIC_KEY, 'allow?': ALLOW, 'definitions?': DEFS, 'until?': say(ref('timestamp'), 'After when the key signs nothing.', '01 §4') },
    'Issues a signing key.',
    '14 §3.6',
  ],
  revoke: [{ identity: IDENTITY, publicKey: PUBLIC_KEY, 'allow?': ALLOW, 'since?': say(ref('timestamp'), 'When it leaked: what relays received from it later is undone.', '01 §8.1') }, 'Revokes a signing key.', '14 §3.7'],
  'nostr-key': [{ identity: IDENTITY }, 'Gives the identity’s Nostr key.', '14 §3.8'],
  'nostr-sign': [{ identity: IDENTITY, event: say(ref('nostr-event'), 'The Nostr event to sign.', '14 §3.9') }, 'Signs a Nostr event.', '14 §3.9'],
  'nostr-nip44-encrypt': [{ identity: IDENTITY, publicKey: NOSTR_KEY, plaintext: say(str, 'What to encrypt.', '14 §3.10') }, 'Encrypts by NIP-44.', '14 §3.10'],
  'nostr-nip44-decrypt': [{ identity: IDENTITY, publicKey: NOSTR_KEY, ciphertext: say(str, 'What to decrypt.', '14 §3.10') }, 'Decrypts by NIP-44.', '14 §3.10'],
  'nostr-nip04-encrypt': [{ identity: IDENTITY, publicKey: NOSTR_KEY, plaintext: say(str, 'What to encrypt.', '14 §3.10') }, 'Encrypts by NIP-04.', '14 §3.10'],
  'nostr-nip04-decrypt': [{ identity: IDENTITY, publicKey: NOSTR_KEY, ciphertext: say(str, 'What to decrypt.', '14 §3.10') }, 'Decrypts by NIP-04.', '14 §3.10'],
};

/** The methods of signers (14 §3). */
export const SIGNER_METHODS = Object.keys(PARAMS);

const REQUEST_ID = (what: string, type: string | string[] = 'string') => say({ type }, what, '14 §2.1');
const SIGNERS: Record<string, Schema> = {
  'signer-request': {
    title: 'Request to a signer',
    anyOf: Object.entries(PARAMS).map(([method, [params, description, at]]) =>
      obj({
        id: REQUEST_ID('Which request it is, for the response to name.'),
        method: say({ const: method }, description, at),
        params: say(obj(params, { open: true }), 'What the method takes.', at),
      }),
    ),
    description: 'What a client asks a signer.',
    at: '14 §2.1',
  },
  opened: {
    title: 'Opened fields',
    ...obj({ fields: say({ type: 'object', minProperties: 1 }, 'What was in each field that the signer opened, by the field’s name.', '14 §3.4') }),
    description: 'What a signer opened of a record.',
    at: '14 §3.4',
  },
  'signer-response': {
    title: 'Response of a signer',
    ...obj({
      id: REQUEST_ID('The request it answers, or `null` if that had none.', ['string', 'null']),
      'result?': say(
        {
          anyOf: [
            obj({
              identity: say(ref('identity'), 'The identity the user picked.', '14 §3.1'),
              keyRecord: say(ref('record'), 'The record of the key the signer will use.', '14 §3.1'),
              methods: say(strings(), 'The optional methods it has for the identity.', '14 §3.1'),
            }),
            ref('record'),
            ref('opened'),
            ref('nostr-event'),
            str,
            { const: true },
          ],
        },
        'What the method gives.',
        '14 §3',
      ),
      'error?': say(
        obj(
          {
            code: say(
              oneOf({
                invalid: 'Malformed: fix the call.',
                'key-changed': 'The wrong key: `key` gives the right one.',
                'not-found': 'The client doesn’t hold the identity.',
                'not-allowed': 'The user declined, or didn’t answer.',
                unsupported: 'The signer can’t do this.',
                unavailable: 'It’s locked, or failed: try later.',
              }),
              'What went wrong, as a code to act on.',
              '14 §2.2',
            ),
            'message?': say(str, 'The same, for people.', '14 §2.2'),
            'key?': say(str, 'With `key-changed`: the right key.', '14 §2.2'),
          },
          { open: true },
        ),
        'Why it failed.',
        '14 §2.2',
      ),
      'secret?': say(ref('base64url'), 'With `connect`’s result: on a Unix socket, the client’s secret from now on; over a connection, that of the client’s pairing URI.', '14 §2.1'),
    }),
    description: 'What a signer answers.',
    at: '14 §2.1',
  },
  notification: {
    title: 'Notification',
    ...obj({ method: say(str, 'What happened.', 'kinds/connection-message.md#messages'), params: say({ type: 'object' }, 'What the protocol says of it.', 'kinds/connection-message.md#messages') }),
    description: 'A message over a connection that takes no answer.',
    at: 'kinds/connection-message.md#messages',
  },
  'signer-hello': {
    title: 'Hello, on a Unix socket',
    anyOf: [
      obj({ signer: say(str, 'The signer’s name: it greets first.', '14 §5.3') }, { open: true }),
      obj({ secret: say(ref('base64url'), 'The client’s secret from its first connection.', '14 §5.3') }, { open: true }),
    ],
    description: 'What each side says first on a Unix socket.',
    at: '14 §5.3',
  },
  permission: {
    title: 'Permission',
    ...obj(
      {
        method: say(str, 'The method it allows.', '14 §4'),
        'kind?': say({ anyOf: [ref('kind'), int] }, 'The kind it allows it for. A number for a Nostr event’s.', '14 §4'),
        'body?': say({ type: 'object' }, 'Only with these values, of paths in the kind’s `scope`.', '14 §4'),
        'slot?': say(str, 'Only at this slot, if it’s in the kind’s `scope`.', '14 §4'),
        'info?': say(str, 'For `derive`: only this secret.', '14 §4'),
      },
      { open: true },
    ),
    description: 'Something a client may do without asking.',
    at: '14 §4',
  },
};

// ---------------------------------------------------------------------------
// What isn't Ankh's own, or is only a kind's

const OTHERS: Record<string, Schema> = {
  'nostr-event': {
    title: 'Nostr event',
    ...obj(
      {
        'id?': say(str, 'Its hash, in hex.', '14 §3.9'),
        'pubkey?': say(str, 'Its author: their public key, in hex.', '14 §3.9'),
        created_at: say(int, 'When it was made, in seconds since 1970.', '14 §3.9'),
        kind: say(int, 'What kind of event it is, as a number.', '14 §3.9'),
        tags: say(list(strings()), 'What it refers to, and what it can be found by.', '14 §3.9'),
        content: say(str, 'What it says.', '14 §3.9'),
        'sig?': say(str, 'The signature of its `id`.', '14 §3.9'),
      },
      { open: true },
    ),
    description: 'Nostr’s signed object, as NIP-01 defines it.',
    at: '14 §3.9',
  },
};

/** Every schema, by name. Their `$ref`s are to `#/$defs/<name>`. */
export const SCHEMAS: Readonly<Record<string, Schema>> = { ...RECORDS, ...DEFINITIONS, ...QUERIES, ...RELAYS, ...PUSH, ...FILES, ...SIGNERS, ...OTHERS, ...VALUES };
