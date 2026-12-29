// The OpenAPI document of a relay's HTTP API (07 §1.2): its endpoints, over
// the schemas in schemas.ts, which it carries. scripts/build-schemas.ts writes
// it to schemas/openapi.json.

import { ERROR_STATUS, type ErrorCode } from './http.ts';
import { SCHEMAS, type Schema } from './schemas.ts';

type Json = Record<string, unknown>;

const schema = (name: string): Schema => ({ $ref: `#/$defs/${name}` });
const json = (name: string) => ({ 'application/json': { schema: schema(name) } });
const header = (description: string, s: Schema = { type: 'string' }) => ({ description, schema: s });

/** The errors an endpoint answers with, by status, besides those any may. */
function errors(...codes: ErrorCode[]): Json {
  const by = new Map<number, ErrorCode[]>();
  for (const code of [...codes, 'rate-limited', 'failed'] as const) by.set(ERROR_STATUS[code], [...(by.get(ERROR_STATUS[code]) ?? []), code]);
  return Object.fromEntries(
    [...by].sort(([a], [b]) => a - b).map(([status, cs]) => [
      String(status),
      {
        description: cs.map((c) => `\`${c}\``).join(', '),
        ...(status === 401 ? { headers: { 'WWW-Authenticate': header('`Ankh`') } } : status === 429 ? { headers: { 'Retry-After': header('Seconds to wait, if waiting helps.') } } : {}),
        content: json('error'),
      },
    ]),
  );
}

/** What anyone may be asked for: who they are, or a challenge. */
const ACCESS = ['auth-required', 'key-missing', 'key-revoked', 'key-expired', 'blocked', 'restricted', 'challenge-required'] as const;

const ANYONE = [{}, { ankh: [] }];

const Q = {
  name: 'q',
  in: 'query',
  description: 'The query, in canonical form, every UTF-8 byte but `A-Za-z0-9-._~` percent-encoded as uppercase `%XX`. No other form is taken, so each query has one URL. Required without `json`.',
  content: json('query'),
};
const COUNT_Q = { ...Q, content: json('count-query') };
const AFTER = { name: 'after', in: 'query', description: 'The `next` of the page before. Not with a stream.', schema: { type: 'string', pattern: '^[A-Za-z0-9._~-]+$' } };

const ANSWER = {
  200: {
    description: 'A page of records; or with `Accept: text/event-stream`, a stream of them, stored ones first and then new ones.',
    headers: { Vary: header('`Accept`') },
    content: {
      ...json('page'),
      'text/event-stream': {
        schema: {
          type: 'string',
          description:
            'Server-Sent Events, each `data` a line of JSON: `record` and `included`, a record; `incomplete`, `{"id": …}` of a record that has more to include; `live`, `{}`, once stored records are done; `gone`, `{"id": …}` of a record that matched and was deleted or replaced; and `closed`, an error, when the relay ends it.',
        },
      },
    },
  },
  ...errors('invalid', 'too-large', 'unsupported', ...ACCESS),
};
const COUNTED = { 200: { description: 'How many match.', content: json('count') }, ...errors('invalid', 'too-large', 'unsupported', ...ACCESS) };

/** The answer to a body compressed in a way the relay doesn't take (07 §1.4). */
const ENCODING = { 415: { description: 'The relay doesn’t take bodies in this encoding.', headers: { 'Accept-Encoding': header('What it takes.') }, content: json('error') } };

/** The answer to a `GET` for what the client has already (07 §1.5). */
const SAME = { 304: { description: 'The client has it, by its `If-None-Match`.' } };

const FILE_CID = [{ name: 'cid', in: 'path', required: true, description: 'The file’s CID.', schema: schema('cid') }];
const BYTES = { '*/*': { schema: { type: 'string', format: 'binary' } } };
const FILE_HEADERS = {
  ETag: header('The CID, in quotes.'),
  'Accept-Ranges': header('`bytes`'),
  'Cache-Control': header('`public, max-age=31536000, immutable`'),
  'Content-Security-Policy': header('`sandbox`'),
  'X-Content-Type-Options': header('`nosniff`'),
  'Cross-Origin-Resource-Policy': header('`cross-origin`'),
};

/** Reading a file (11 §2), or a definition, which every relay has as one (07 §4.1). */
const readFile = (operationId: string, summary: string, at: string): Json => ({
  operationId,
  summary,
  at,
  security: [{}],
  parameters: FILE_CID,
  responses: {
    200: { description: 'All of it. It never changes.', headers: FILE_HEADERS, content: BYTES },
    206: { description: 'The range that `Range` asks for.', headers: { ...FILE_HEADERS, 'Content-Range': header('Which bytes these are, and of how many.') }, content: BYTES },
    ...SAME,
    ...errors('invalid', 'not-found', 'unsupported'),
    416: { description: 'The file has no such range.', headers: { 'Content-Range': header('How many bytes it has.') }, content: json('error') },
  },
});

const PATHS: Json = {
  '/.well-known/ankh/relay.json': {
    servers: [{ url: 'https://example.com', description: 'The relay’s origin, whatever its `path`.' }],
    get: {
      operationId: 'getInfo',
      summary: 'Where the relay’s endpoints are, and what it takes, asks and allows',
      at: '10 §1',
      security: [{}],
      responses: { 200: { description: 'The relay’s information document.', content: json('info') }, ...SAME, ...errors() },
    },
  },
  '/records': {
    post: {
      operationId: 'publish',
      summary: 'Publish a record',
      at: '07 §2',
      security: ANYONE,
      requestBody: { required: true, content: json('publish') },
      responses: {
        200: { description: 'The relay had it already.', content: json('published') },
        201: { description: 'Stored.', headers: { Location: header('The query for the record by its id.', { type: 'string', format: 'uri' }) }, content: json('published') },
        202: { description: 'Passed on to subscribers, and not stored, as its kind says.', content: json('published') },
        ...errors('invalid', 'future', 'refused', 'conflict', 'deleted', 'expired', 'too-large', 'unsupported', ...ACCESS),
        ...ENCODING,
      },
    },
  },
  '/query': {
    get: { operationId: 'query', summary: 'Records that match, as a page or a stream', at: '08 §1', security: ANYONE, parameters: [Q, AFTER], responses: { ...ANSWER, ...SAME } },
    post: {
      operationId: 'queryByBody',
      summary: 'The same, for a query too long for a URL',
      at: '08 §1',
      security: ANYONE,
      parameters: [AFTER],
      requestBody: { required: true, content: json('query') },
      responses: { ...ANSWER, ...ENCODING },
    },
  },
  '/count': {
    get: { operationId: 'count', summary: 'How many records match', at: '08 §11', security: ANYONE, parameters: [COUNT_Q], responses: { ...COUNTED, ...SAME } },
    post: {
      operationId: 'countByBody',
      summary: 'The same, for a query too long for a URL',
      at: '08 §11',
      security: ANYONE,
      requestBody: { required: true, content: json('count-query') },
      responses: { ...COUNTED, ...ENCODING },
    },
  },
  '/files': {
    get: {
      operationId: 'listFiles',
      summary: 'The files kept for the identity',
      at: '11 §5',
      security: [{ ankh: [] }],
      parameters: [{ name: 'after', in: 'query', description: 'The `next` of the page before.', schema: { type: 'string', pattern: '^[A-Za-z0-9._~-]+$' } }],
      responses: { 200: { description: 'A page of them, the latest first.', content: json('file-list') }, ...errors('invalid', 'unsupported', ...ACCESS) },
    },
    post: {
      operationId: 'keepFiles',
      summary: 'Keep files without sending them, and learn which have to be sent',
      at: '11 §4',
      security: [{ ankh: [] }],
      requestBody: { required: true, content: json('keep-request') },
      responses: { 200: { description: 'What became of each.', content: json('kept') }, ...errors('invalid', 'too-large', 'unsupported', ...ACCESS), ...ENCODING },
    },
  },
  '/files/{cid}': {
    get: readFile('getFile', 'A file, or a range of it. A kind’s definition is one, whose CID is the kind', '11 §2'),
    put: {
      operationId: 'uploadFile',
      summary: 'Upload a file',
      at: '11 §3',
      security: [{ ankh: [] }],
      parameters: FILE_CID,
      requestBody: { required: true, content: BYTES },
      responses: {
        200: { description: 'It was kept for the identity already.', content: json('file') },
        201: { description: 'It’s kept for the identity now.', headers: { Location: header('The file’s URL.', { type: 'string', format: 'uri' }) }, content: json('file') },
        ...errors('invalid', 'refused', 'too-large', 'unsupported', ...ACCESS),
        411: { description: 'The relay needs `Content-Length`.', content: json('error') },
        415: { description: 'The body has a `Content-Encoding`.', content: json('error') },
      },
    },
    delete: {
      operationId: 'deleteFile',
      summary: 'Keep a file no longer',
      at: '11 §6',
      security: [{ ankh: [] }],
      parameters: FILE_CID,
      responses: { 204: { description: 'It isn’t kept for the identity any more.' }, ...errors('invalid', 'not-found', 'unsupported', ...ACCESS) },
    },
  },
  '/scheduled': {
    get: {
      operationId: 'listScheduled',
      summary: 'The identity’s scheduled records, and those that failed',
      at: '07 §7.3',
      security: [{ ankh: [] }],
      responses: { 200: { description: 'The records, the earliest first.', content: json('scheduled') }, ...SAME, ...errors('invalid', 'unsupported', ...ACCESS) },
    },
    post: {
      operationId: 'schedule',
      summary: 'Schedule a record, to be published at its time',
      at: '07 §7.1',
      security: [{ ankh: [] }],
      requestBody: { required: true, content: json('publish') },
      responses: {
        200: { description: 'The relay holds it already, or it’s published.', content: json('published') },
        201: { description: 'Scheduled.', headers: { Location: header('Where to get or cancel it.', { type: 'string', format: 'uri' }) }, content: json('published') },
        ...errors('invalid', 'future', 'refused', 'deleted', 'expired', 'too-large', 'unsupported', ...ACCESS),
        ...ENCODING,
      },
    },
  },
  '/scheduled/{id}': {
    get: {
      operationId: 'getScheduled',
      summary: 'A scheduled record, as it was sent',
      at: '07 §7.3',
      security: [{ ankh: [] }],
      parameters: [{ name: 'id', in: 'path', required: true, description: 'The record’s id.', schema: schema('cid') }],
      responses: { 200: { description: 'The record, its kind’s definition, and what it replaces.', content: json('publish') }, ...SAME, ...errors('invalid', 'not-found', 'unsupported', ...ACCESS) },
    },
    delete: {
      operationId: 'cancelScheduled',
      summary: 'Cancel a scheduled record, or clear one that failed',
      at: '07 §7.3',
      security: [{ ankh: [] }],
      parameters: [{ name: 'id', in: 'path', required: true, description: 'The record’s id.', schema: schema('cid') }],
      responses: { 204: { description: 'Canceled.' }, ...errors('invalid', 'not-found', 'unsupported', ...ACCESS) },
    },
  },
  '/push': {
    get: {
      operationId: 'listRegistrations',
      summary: 'The identity’s registrations for push notifications',
      at: '12 §1.2',
      security: [{ ankh: [] }],
      responses: { 200: { description: 'The registrations.', content: json('registrations') }, ...SAME, ...errors('invalid', 'unsupported', ...ACCESS) },
    },
    post: {
      operationId: 'register',
      summary: 'Register for push notifications, or replace a registration',
      at: '12 §1.1',
      security: [{ ankh: [] }],
      requestBody: { required: true, content: json('registration') },
      responses: { 200: { description: 'Registered.', content: json('registered') }, ...errors('invalid', 'too-large', 'unsupported', ...ACCESS), ...ENCODING },
    },
  },
  '/push/{id}': {
    delete: {
      operationId: 'removeRegistration',
      summary: 'Stop push notifications',
      at: '12 §1.3',
      security: [{ ankh: [] }],
      parameters: [{ name: 'id', in: 'path', required: true, description: 'The registration’s id.', schema: schema('cid') }],
      responses: { 204: { description: 'Removed.' }, ...errors('invalid', 'not-found', 'unsupported', ...ACCESS) },
    },
  },
};

/** Before `at` and `$ref`s are resolved (scripts/build-schemas.ts). */
export const OPENAPI: Json = {
  openapi: '3.1.1',
  info: {
    title: 'Ankh relay',
    version: '0',
    summary: 'The HTTP API of Ankh relays.',
    description:
      'Draft 0. The specification is the authority: this says as much of it as OpenAPI can. Every endpoint allows cross-origin requests, takes request bodies compressed with `gzip` or `zstd`, and compresses its answers in JSON. A relay that stores no files has only the definitions of kinds at `/files/`, and what a relay leaves out answers `unsupported`. Resuming uploads isn’t here, as it’s by another specification.',
  },
  servers: [{ url: 'https://example.com/ankh', description: 'A relay’s base URL: its origin, and the `path` that its information document gives.' }],
  paths: PATHS,
  components: {
    securitySchemes: {
      ankh: {
        type: 'http',
        scheme: 'Ankh',
        description: 'A signed `auth` record, whole, in base64url: `Authorization: Ankh <token>`. Its `url` is the relay’s, without the `path`. If it has `kinds`, they list the operation: `relay-publish`, `relay-query`, `relay-count`, `relay-schedule`, `relay-push`, `file-upload`, `file-list` or `file-delete`.',
      },
    },
    schemas: SCHEMAS,
  },
};
