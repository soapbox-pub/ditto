// 06 §2.2: encrypted fields (03 §5.19), a value an author keeps for themselves,
// sealed to their own encryption key, which clients do. And a signer's
// `decrypt` (14 §3.4), which opens those and sealed fields (sealed.ts).

import { keySlot } from './algs.ts';
import { b64u, canonical, fail, utf8 } from './codec.ts';
import { checkValue, valueAt, type Definition, type KindLookup } from './kinds.ts';
import { checkBody } from './record.ts';
import { openRecord, padded, seal, sealedAt, unpadded, unseal } from './sealed.ts';

/** What an encrypted field is bound to (06 §2.2): it opens only as this field of a record of this kind by this author, by this key. */
export interface EncryptedPlace {
  author: string;
  kind: string;
  field: string;
  /** The author's encryption key it's sealed to, as records name keys (01 §4). */
  key: string;
}

const ENCRYPTED_CONTEXT = 'ankh/v1/encrypted';
const aadOf = ({ author, field, key, kind }: EncryptedPlace) => utf8(canonical({ author, field, key, kind }));

/** 06 §2.2: an encrypted field's value, sealed to its author's encryption key `ek`. */
export function encryptValue(value: unknown, ek: string, place: Omit<EncryptedPlace, 'key'>, random?: Uint8Array): string {
  return b64u.encode(seal(ek, ENCRYPTED_CONTEXT, aadOf({ ...place, key: keySlot(place.author, ek) }), padded(value), random));
}

/** 06 §2.2: what's in an encrypted field. Throws `invalid:` if it was made for another place, or changed. */
export function decryptValue(decapsulationKey: Uint8Array, place: EncryptedPlace, value: unknown): unknown {
  const path = `body.${place.field}`;
  const plaintext = unseal(decapsulationKey, ENCRYPTED_CONTEXT, aadOf(place), b64u.decode(value, path));
  if (plaintext === undefined) fail('invalid', `${path}: doesn't open as this field of a record of this kind by this author, by this key`);
  return unpadded(plaintext, path);
}

/** 03 §5: a value against its field's `of`, and as part of a body (02 §3). */
function checkPlain(d: Definition, field: string, value: unknown): void {
  checkBody(value, `body.${field}`, 2); // the body is the first level
  checkValue(d.body.fields[field]!.of!, value, `body.${field}`, d.types);
  canonical(value); // integers only (05 §1)
}

type Plain = { author?: string; kind: string; slot?: string; body: Record<string, unknown> };

/**
 * 06 §2.2: a template to be signed, with `fields`, the values of encrypted
 * fields by name, sealed to its author's encryption key `ek`, which it then
 * names. Fields not given stay as they are, so a client can edit a record
 * it may not decrypt, but not under a name of another key.
 */
export function encryptRecord<T extends Plain>(record: T, fields: Record<string, unknown>, d: Definition, author: string, ek: string, random?: (field: string) => Uint8Array): T {
  const body: Record<string, unknown> = { ...record.body };
  const out = { ...record, body };
  const key = keySlot(author, ek);
  const named = new Set<string>();
  for (const [field, value] of Object.entries(fields)) {
    const t = Object.hasOwn(d.body.fields, field) ? d.body.fields[field]! : undefined;
    if (t?.type !== 'encrypted') return fail('invalid', `body.${field}: isn't an encrypted field`);
    checkPlain(d, field, value);
    body[field] = encryptValue(value, ek, { author, kind: record.kind, field }, random?.(field));
    if (t.key === 'slot') out.slot = key;
    else body[t.key!.slice('body.'.length)] = key;
    named.add(t.key!);
  }
  for (const [field, t] of Object.entries(d.body.fields)) {
    if ((t.type !== 'encrypted' && t.type !== 'sealed') || Object.hasOwn(fields, field) || !Object.hasOwn(record.body, field)) continue;
    if (named.has(t.key!) && valueAt(t.key!, record) !== key) fail('invalid', `body.${field}: sealed to another key than ${t.key} now names`);
  }
  return out;
}

/** What a signer opens fields with: an encryption key's decapsulation key, by the CID records name it by (06 §1), if it has it. */
export type DecapsulationKeys = (key: string) => Uint8Array | undefined;

/** What was in the fields of a record that an identity can open, by name, and the kinds whose permission a client needs to have it (14 §3.4). */
export interface Decrypted {
  fields: Record<string, unknown>;
  kinds: string[];
}

/**
 * 14 §3.4: what's in a record's encrypted fields, if the identity is its
 * author, and in its sealed ones to the identity. Which are which is in the
 * definitions alone: `lookup` gives those the request came with, and no others
 * (14 §2.3). Throws `invalid:` without that of the record's kind, and
 * `unsupported:`, not saying which, without that of a kind sealed in it.
 * Whether the client may have it is the signer's to ask first.
 */
export function decryptRecord(record: Plain, lookup: KindLookup, identity: string, secrets: DecapsulationKeys): Decrypted {
  const d = lookup(record.kind) ?? fail('invalid', `definitions lacks that of ${record.kind}, the record's kind, which must be sent whether or not the signer has it`);
  const fields: Record<string, unknown> = {};
  const kinds = new Set<string>();
  const secretOf = (key: string, field: string) => secrets(key) ?? fail('unsupported', `body.${field}: sealed to an encryption key this signer doesn't have`);
  for (const [field, t] of Object.entries(d.body.fields)) {
    if (!Object.hasOwn(record.body, field)) continue;
    const v = record.body[field];
    if (t.type === 'encrypted' && record.author === identity) {
      const key = valueAt(t.key!, record) as string;
      const value = decryptValue(secretOf(key, field), { author: identity, kind: record.kind, field, key }, v);
      checkPlain(d, field, value);
      fields[field] = value;
      kinds.add(record.kind);
    } else if (t.type === 'sealed') {
      const { to, key, kind } = sealedAt(t, record);
      if (to !== identity) continue;
      const inner = openRecord(secretOf(key, field), { kind: record.kind, field, to, key }, v, lookup, kind);
      fields[field] = inner;
      kinds.add(inner.kind);
    }
  }
  if (kinds.size === 0) fail('invalid', 'nothing in it is for the identity to open');
  return { fields, kinds: [...kinds] };
}
