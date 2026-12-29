// 07 §2: the body of a request to publish, a record with the definition of its kind.

import { fail, isObject, isWellFormedCid } from './codec.ts';
import { checkDefinition, kindOf, type Definition, type KindLookup } from './kinds.ts';
import { checkEnvelope, checkRecord, isAddressable, type AnkhRecord } from './record.ts';

/** The body of `POST /records` (07 §2). */
export interface PublishRequest {
  record: AnkhRecord;
  definition: Definition;
  /** The version it replaces, by id, or null if there should be none (07 §2.1). Absent: whatever is there. */
  replaces?: string | null;
}

/**
 * The request that publishes a record: with the definition of its kind, and
 * what it `replaces`, if the relay should check that. Throws if the record is
 * invalid, or `lookup` lacks the definition.
 */
export function publishRequest(record: AnkhRecord, lookup: KindLookup, replaces?: string | null): PublishRequest {
  checkRecord(record, lookup);
  return { record, definition: lookup(record.kind)!, ...(replaces === undefined ? {} : { replaces }) };
}

/**
 * Check that what a request sends as a kind's definition is that (07 §2, 14 §3.3). `isKnown` says which kinds
 * needn't have theirs checked again; it never excuses one from being sent.
 */
export function readDefinition(given: unknown, kind: string, isKnown: (kind: string) => boolean = () => false): Definition {
  if (!isObject(given)) fail('invalid', 'definition must be an object: that of the record\'s kind, which must be sent whether or not it\'s known');
  const d = given as unknown as Definition;
  if (kindOf(d) !== kind) fail('invalid', `definition: not that of ${kind}, the record's kind`);
  if (!isKnown(kind)) checkDefinition(given);
  return d;
}

/** The definitions a request to a signer comes with (14 §2.3), by kind: each valid, and there once. */
export function readDefinitions(given: unknown[]): Map<string, Definition> {
  const definitions = new Map<string, Definition>();
  for (const d of given) {
    if (!isObject(d)) fail('invalid', 'definitions: each must be an object');
    const kind = kindOf(d as unknown as Definition);
    if (definitions.has(kind)) fail('invalid', `definitions: that of ${kind} is there twice`);
    checkDefinition(d);
    definitions.set(kind, d as unknown as Definition);
  }
  return definitions;
}

/**
 * Read a request to publish: its record, and the definition of its kind.
 * `isKnown` is as `readDefinition` has it. Throws `invalid:`, or
 * `unsupported:` for a record in forms this version doesn't support.
 * Signatures aren't checked.
 */
export function readPublishRequest(body: unknown, isKnown?: (kind: string) => boolean): PublishRequest {
  if (!isObject(body)) fail('invalid', 'a request to publish is an object with record and definition');
  for (const m of Object.keys(body)) if (!['record', 'definition', 'replaces'].includes(m)) fail('invalid', `a request to publish has record, definition and replaces, not ${m}`);
  if (!('record' in body)) fail('invalid', 'record is missing: a request to publish has record and definition');
  const record = checkEnvelope(body.record);
  const { replaces } = body;
  if (replaces !== undefined) {
    if (replaces !== null && !isWellFormedCid(replaces)) fail('invalid', 'replaces must be the id of a version, or null');
    if (!isAddressable(record)) fail('invalid', 'a regular record replaces nothing');
  }
  const definition = readDefinition(body.definition, record.kind, isKnown);
  checkRecord(record, () => definition);
  return { record, definition, ...(replaces === undefined ? {} : { replaces }) };
}
