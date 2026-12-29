import { type Definition, type KindLookup } from './kinds.ts';
import { type AnkhRecord } from './record.ts';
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
export declare function publishRequest(record: AnkhRecord, lookup: KindLookup, replaces?: string | null): PublishRequest;
/**
 * Check that what a request sends as a kind's definition is that (07 §2, 14 §3.3). `isKnown` says which kinds
 * needn't have theirs checked again; it never excuses one from being sent.
 */
export declare function readDefinition(given: unknown, kind: string, isKnown?: (kind: string) => boolean): Definition;
/** The definitions a request to a signer comes with (14 §2.3), by kind: each valid, and there once. */
export declare function readDefinitions(given: unknown[]): Map<string, Definition>;
/**
 * Read a request to publish: its record, and the definition of its kind.
 * `isKnown` is as `readDefinition` has it. Throws `invalid:`, or
 * `unsupported:` for a record in forms this version doesn't support.
 * Signatures aren't checked.
 */
export declare function readPublishRequest(body: unknown, isKnown?: (kind: string) => boolean): PublishRequest;
