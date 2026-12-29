/** 03 §5.1: the most characters a pattern has. */
export declare const MAX_PATTERN_LENGTH = 256;
/** 03 §5.1: the most atoms a pattern has, written out. */
export declare const MAX_ATOMS = 256;
/** A checked, compiled pattern. */
export interface Pattern {
    readonly source: string;
    /** How many atoms it has, written out (03 §5.1): at most 256. */
    readonly atoms: number;
    /** Does the whole string match? In time linear in its length. */
    matches(s: string): boolean;
}
/**
 * Check a pattern (03 §5.1): an I-Regexp (RFC 9485 §3) of at most 256
 * characters, with no range quantifier nested in another, no quantifier or
 * class range running backwards, and at most 256 atoms written out.
 * Throws `invalid:` saying why not.
 */
export declare function compilePattern(source: string): Pattern;
/** Is this a pattern 03 §5.1 allows? */
export declare function isPattern(x: unknown): x is string;
