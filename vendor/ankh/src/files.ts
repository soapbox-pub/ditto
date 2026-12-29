// 06 §3: encrypted files, each under a secret of its own that the record naming the file holds (kinds/media.md).

import { chacha20poly1305 } from '@noble/ciphers/chacha.js';
import { randomBytes } from '@noble/hashes/utils.js';
import { formatKey, KEY_LENGTH, parseKey } from './algs.ts';
import { fail } from './codec.ts';

/** 06 §3: the bytes of a chunk before it's encrypted, and what encrypting adds to each. */
export const FILE_CHUNK = 65_536;
const TAG_LENGTH = 16;
const SEALED_CHUNK = FILE_CHUNK + TAG_LENGTH;

/** 06 §3: the fewest bytes a file is padded to. */
const MIN_PADDED_FILE = 1024;

/** 06 §3: a new file's secret. Never use one for two files. */
export function createFileSecret(): string {
  return formatKey('chacha20poly1305', randomBytes(KEY_LENGTH.chacha20poly1305));
}

/** 06 §3: the bytes a file of `size` bytes is padded to: Padmé, of at least 1,024. */
export function paddedFileSize(size: number): number {
  if (!Number.isSafeInteger(size) || size < 0) fail('invalid', 'size: must be a number of bytes');
  const n = Math.max(size, MIN_PADDED_FILE);
  const bits = (x: number) => x.toString(2).length;
  const e = bits(n) - 1;
  const step = 2 ** (e - bits(e));
  return Math.ceil(n / step) * step;
}

const chunksOf = (size: number) => Math.ceil(paddedFileSize(size) / FILE_CHUNK);

/** 06 §3: the bytes to fetch of a file whose `size`, before it was encrypted, is this. */
export function encryptedFileSize(size: number): number {
  return paddedFileSize(size) + chunksOf(size) * TAG_LENGTH;
}

/** 06 §3: chunk `i`'s nonce: its number in 11 bytes, and whether it's the last in one. */
function chunkNonce(i: number, last: boolean): Uint8Array {
  const nonce = new Uint8Array(12);
  new DataView(nonce.buffer).setBigUint64(3, BigInt(i));
  nonce[11] = last ? 1 : 0;
  return nonce;
}

/** 06 §3: a file, encrypted. Its record names the CID of what this returns, and the size of what it's given. */
export function encryptFile(secret: string, file: Uint8Array): Uint8Array {
  const key = parseKey(secret, 'file').publicKey;
  const m = new Uint8Array(paddedFileSize(file.length));
  m.set(file);
  const out = new Uint8Array(encryptedFileSize(file.length));
  const chunks = chunksOf(file.length);
  for (let i = 0; i < chunks; i++) {
    out.set(chacha20poly1305(key, chunkNonce(i, i === chunks - 1)).encrypt(m.subarray(i * FILE_CHUNK, (i + 1) * FILE_CHUNK)), i * SEALED_CHUNK);
  }
  return out;
}

/** Open whole chunks, from number `first` on. */
function openChunks(secret: string, size: number, first: number, bytes: Uint8Array): Uint8Array {
  const key = parseKey(secret, 'file').publicKey;
  const chunks = chunksOf(size);
  const count = Math.ceil(bytes.length / SEALED_CHUNK);
  const out = new Uint8Array(bytes.length - count * TAG_LENGTH);
  for (let j = 0; j < count; j++) {
    const i = first + j;
    try {
      out.set(chacha20poly1305(key, chunkNonce(i, i === chunks - 1)).decrypt(bytes.subarray(j * SEALED_CHUNK, (j + 1) * SEALED_CHUNK)), j * FILE_CHUNK);
    } catch {
      fail('invalid', `file: chunk ${i} doesn't open`);
    }
  }
  return out;
}

/** 06 §3: a file, decrypted, given its record's `secret` and `size`. Throws `unsupported:` for a secret of a type this version doesn't have. */
export function decryptFile(secret: string, size: number, encrypted: Uint8Array): Uint8Array {
  parseKey(secret, 'file');
  if (encrypted.length !== encryptedFileSize(size)) fail('invalid', `file: must be ${encryptedFileSize(size)} bytes encrypted`);
  return openChunks(secret, size, 0, encrypted).slice(0, size);
}

/** 06 §3: which bytes of an encrypted file to fetch to read those of the file from `start` up to, not including, `end`. */
export function encryptedRange(size: number, start: number, end: number): { start: number; end: number } {
  if (!(Number.isSafeInteger(start) && Number.isSafeInteger(end) && 0 <= start && start < end && end <= size)) fail('invalid', 'range: must be bytes of the file');
  return { start: Math.floor(start / FILE_CHUNK) * SEALED_CHUNK, end: Math.min(Math.ceil(end / FILE_CHUNK) * SEALED_CHUNK, encryptedFileSize(size)) };
}

/** 06 §3: the bytes of a file from `start` up to `end`, given the bytes `encryptedRange` says to fetch for them. */
export function decryptRange(secret: string, size: number, start: number, end: number, encrypted: Uint8Array): Uint8Array {
  const range = encryptedRange(size, start, end);
  if (encrypted.length !== range.end - range.start) fail('invalid', `file: must be ${range.end - range.start} bytes encrypted`);
  const first = range.start / SEALED_CHUNK;
  return openChunks(secret, size, first, encrypted).slice(start - first * FILE_CHUNK, end - first * FILE_CHUNK);
}
