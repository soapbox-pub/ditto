export declare const SEED_BYTES = 24;
export declare const newSeed: () => Uint8Array;
/** A seed as text: `ankh-secret:`, and it and its check as 36 characters. */
export declare function formatSecret(seed: Uint8Array): string;
/** A seed from its text, as someone types or pastes it: with white space, or without `ankh-secret:`. */
export declare function parseSecret(typed: string): Uint8Array;
