// 14: what a relay that stores files is asked and answers: files by their CIDs, kept for whoever uploads them. A
// definition is one too (07 §4.1). The bytes and who keeps them are the relay's (../../relay/).

import { operationKind } from './auth.ts';
import { cidHash, fail, hex, isCid, isObject, isWellFormedCid } from './codec.ts';
import type { ErrorCode } from './http.ts';
import { compilePattern } from './iregexp.ts';

/** The operations on files (11 §8). */
export const FILE_OPERATIONS = {
  upload: operationKind('file-upload'),
  list: operationKind('file-list'),
  delete: operationKind('file-delete'),
} as const;

/** The most files one request to keep them may name (11 §4). */
export const MAX_KEEP = 1_000;
/** The least that the largest file a relay takes may be, and what it is if it doesn't say (11 §7). */
export const MIN_FILE_LIMIT = 16_777_216;

/** What a relay says of the files it takes, as `files` in its information document (11 §7). */
export interface FilesInfo {
  maxBytes?: number;
  types?: string[];
  restricted?: boolean;
  keep?: number | 'forever';
}

/** A file as its relay lists it, and answers to an upload (11 §3, §5). */
export interface KeptFile {
  cid: string;
  size: number;
  type: string;
  uploaded: string;
}

/** The body of `POST /files` (11 §4). */
export interface KeepRequest {
  files: { cid: string; size: number }[];
  from?: string[];
}

/** What became of one file of a request to keep it (11 §4). */
export type KeepState = { cid: string; state: 'kept' | 'fetching' | 'missing' } | { cid: string; state: 'refused'; error: { code: ErrorCode } };

/** 11 §4: a URL with one `{sha256}` or `{cid}` in it, after the host. */
const TEMPLATE = compilePattern('https://[a-z0-9.\\-]+(:[0-9]+)?/[!$-z|~]*\\{(cid|sha256)\\}[!$-z|~]*');
const isCount = (x: unknown): x is number => Number.isSafeInteger(x) && (x as number) >= 0;
/** A media type, or all of one top-level type. */
const TYPES = /^[a-z0-9][a-z0-9!#$&^_.+-]*\/(\*|[a-z0-9][a-z0-9!#$&^_.+-]*)$/;

/**
 * What files of each type start with (11 §2.1): bytes in hexadecimal, ASCII in quotes, `..` for any byte, and `…` for
 * any number of them. The first type that fits is the one.
 */
export const FILE_TYPES: Readonly<Record<string, readonly string[]>> = {
  'image/avif': ['.. .. .. .. "ftypavif"', '.. .. .. .. "ftypavis"'],
  'image/gif': ['"GIF87a"', '"GIF89a"'],
  'image/jpeg': ['FF D8 FF'],
  'image/jxl': ['00 00 00 0C "JXL " 0D 0A 87 0A'],
  'image/png': ['89 "PNG" 0D 0A 1A 0A'],
  'image/webp': ['"RIFF" .. .. .. .. "WEBP"'],
  'video/mp4': ['.. .. .. .. "ftypiso"', '.. .. .. .. "ftypmp4"', '.. .. .. .. "ftypavc1"', '.. .. .. .. "ftypdash"', '.. .. .. .. "ftypM4V "'],
  'video/quicktime': ['.. .. .. .. "ftypqt" 20 20'],
  'video/webm': ['1A 45 DF A3 … 42 82 .. "webm"'],
  'audio/flac': ['"fLaC"'],
  'audio/mp4': ['.. .. .. .. "ftypM4A "', '.. .. .. .. "ftypM4B "'],
  'audio/mpeg': ['"ID3"', 'FF FB', 'FF FA', 'FF F3', 'FF F2', 'FF E3', 'FF E2'],
  'audio/ogg': ['"OggS" … "OpusHead"', '"OggS" … 01 "vorbis"'],
  'audio/wav': ['"RIFF" .. .. .. .. "WAVE"'],
  'application/pdf': ['"%PDF-"'],
  'application/zip': ['"PK" 03 04'],
  'text/vtt': ['"WEBVTT"', 'EF BB BF "WEBVTT"'],
};

/** How many of a file's first bytes `typeOfBytes` looks at. */
export const TYPE_BYTES = 64;

/** A pattern for what a file starts with, each byte a character. */
const startOf = (start: string) =>
  new RegExp(`^${start.replace(/"([^"]*)"|([0-9A-F]{2})|(\.\.)|(…)| /g, (_, text?: string, byte?: string, any?: string, many?: string) => text ?? (byte ? `\\x${byte}` : any ? '.' : many ? '.*' : ''))}`, 's');
const STARTS = Object.entries(FILE_TYPES).flatMap(([type, starts]) => starts.map((s) => [startOf(s), type] as const));

/** The media type that a file is read as (11 §2.1), by its first `TYPE_BYTES` bytes. */
export function typeOfBytes(start: Uint8Array): string {
  const text = String.fromCharCode(...start.subarray(0, TYPE_BYTES));
  return STARTS.find(([pattern]) => pattern.test(text))?.[1] ?? 'application/octet-stream';
}

/** Where the relay with a base URL (07 §1.2) has a file (11 §1). */
export const fileAt = (base: string, cid: string): string => `${base}/files/${cid}`;

/** Check the CID that names a file, all that its URL has after `/files/`: `unsupported` if it's only well-formed (11 §1). */
export function checkFileCid(cid: unknown): asserts cid is string {
  if (!isWellFormedCid(cid)) fail('invalid', 'a file\'s name is its CID, in the form 05 §2 allows, with nothing after it');
  if (!isCid(cid)) fail('unsupported', 'a file is named by a CID of raw and sha2-256');
}

/** Where the file with this CID is, by one of the URLs that `from` has (11 §4). */
export function fileUrl(template: string, cid: string): string {
  if (!TEMPLATE.matches(template)) fail('invalid', 'from: must be an https URL with one {sha256} or {cid}');
  if (!isCid(cid)) fail('unsupported', 'cid: not of a type this version supports');
  return template.replace('{sha256}', hex(cidHash(cid))).replace('{cid}', cid);
}

/** Read the body of `POST /files` (11 §4). A CID of another type is left in it, for its own answer. Throws `invalid:`. */
export function readKeepRequest(body: unknown, o: { loopback?: boolean } = {}): KeepRequest {
  if (!isObject(body)) fail('invalid', 'a request to keep files is an object with files');
  for (const m of Object.keys(body)) if (m !== 'files' && m !== 'from') fail('invalid', `a request to keep files has files and from, not ${m}`);
  const { files, from } = body;
  if (!Array.isArray(files) || files.length < 1 || files.length > MAX_KEEP) fail('invalid', `files is an array of 1 to ${MAX_KEEP}`);
  const seen = new Set<string>();
  for (const [i, f] of files.entries()) {
    if (!isObject(f) || !isWellFormedCid(f.cid) || !isCount(f.size) || Object.keys(f).length !== 2) fail('invalid', `files[${i}] has a cid and a size, and nothing else`);
    if (seen.has(f.cid)) fail('invalid', `files[${i}]: ${f.cid} is there twice`);
    seen.add(f.cid);
  }
  if (from !== undefined) {
    if (!Array.isArray(from) || from.length < 1 || from.length > 8 || new Set(from).size !== from.length) fail('invalid', 'from is an array of 1 to 8 URLs, each once');
    for (const u of from) {
      // On loopback, only for trying a relay out.
      const url = o.loopback && typeof u === 'string' ? u.replace(/^http:/, 'https:') : u;
      if (typeof url !== 'string' || url.length > 2048 || !TEMPLATE.matches(url)) fail('invalid', 'from: each is an https URL with one {sha256} or {cid}');
    }
  }
  return body as unknown as KeepRequest;
}

/** Does a relay that says this of itself take files of a type (11 §7)? */
export function takesType(info: FilesInfo, type: string): boolean {
  return info.types === undefined || info.types.some((t) => t === type || (t.endsWith('/*') && type.startsWith(t.slice(0, -1))));
}

/** Check a relay's `files` (11 §7). Members it doesn't know are ignored. Throws `invalid:`. */
export function checkFilesInfo(x: unknown): FilesInfo {
  if (!isObject(x)) fail('invalid', 'files is an object');
  if ('maxBytes' in x && !(isCount(x.maxBytes) && x.maxBytes >= MIN_FILE_LIMIT)) fail('invalid', `files: maxBytes is at least ${MIN_FILE_LIMIT}`);
  if ('types' in x && !(Array.isArray(x.types) && x.types.every((t) => typeof t === 'string' && TYPES.test(t)))) fail('invalid', 'files: types is an array of media types');
  if ('restricted' in x && typeof x.restricted !== 'boolean') fail('invalid', 'files: restricted is true or false');
  if ('keep' in x && x.keep !== 'forever' && !(isCount(x.keep) && x.keep > 0)) fail('invalid', 'files: keep is a number of days, or "forever"');
  return x as FilesInfo;
}

/** The media type of a kind's definition, which is a file (07 §4.1). */
export const DEFINITION_TYPE = 'application/json';

/** A request's headers that matter to reading a file. */
export interface FileRequest {
  range?: string | undefined;
  ifRange?: string | undefined;
  ifNoneMatch?: string | undefined;
}

/** How to answer who reads a file: the bytes from `start` to before `end`, unless it's 304 or 416. */
export interface FileAnswer {
  status: 200 | 206 | 304 | 416;
  headers: Record<string, string>;
  start: number;
  end: number;
}

/** How a relay that has a file answers a `GET` for it (11 §2). For `HEAD`, leave out `range`. The headers are all but CORS's. */
export function fileAnswer(cid: string, file: { size: number; type: string }, request: FileRequest = {}): FileAnswer {
  const etag = `"${cid}"`;
  const { size } = file;
  const headers: Record<string, string> = {
    ETag: etag,
    'Accept-Ranges': 'bytes',
    'Cache-Control': 'public, max-age=31536000, immutable',
    'Content-Type': file.type,
    'X-Content-Type-Options': 'nosniff',
    'Content-Security-Policy': 'sandbox',
    'Cross-Origin-Resource-Policy': 'cross-origin',
  };
  const answer = (status: FileAnswer['status'], start = 0, end = 0): FileAnswer => ({ status, headers, start, end });
  const whole = () => {
    headers['Content-Length'] = String(size);
    return answer(200, 0, size);
  };
  if (request.ifNoneMatch?.split(',').some((t) => ['*', etag].includes(t.trim().replace(/^W\//, '')))) return answer(304);
  // Several ranges, or one in a form that isn't known, get the whole, as HTTP lets it.
  const asked = (request.ifRange ?? etag) === etag ? /^bytes=(\d*)-(\d*)$/.exec(request.range ?? '') : null;
  if (!asked) return whole();
  const [from, to] = [asked[1]!, asked[2]!];
  // One that ends before it starts, or has neither, isn't a range.
  if (from === '' ? to === '' : to !== '' && Number(to) < Number(from)) return whole();
  const start = from === '' ? Math.max(0, size - Number(to)) : Number(from);
  const end = from === '' || to === '' ? size : Math.min(size, Number(to) + 1);
  if (start >= size) {
    return { status: 416, headers: { 'Content-Range': `bytes */${size}` }, start: 0, end: 0 };
  }
  headers['Content-Range'] = `bytes ${start}-${end - 1}/${size}`;
  headers['Content-Length'] = String(end - start);
  return answer(206, start, end);
}
