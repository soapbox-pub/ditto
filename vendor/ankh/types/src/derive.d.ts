/** 01 §10: what an identity's keys are made from, each from its one seed: the root, and encryption key `n`. Signing keys aren't. */
export declare const keySeeds: {
    root: (seed: Uint8Array) => Uint8Array<ArrayBuffer>;
    encryption: (seed: Uint8Array, n: number) => Uint8Array<ArrayBuffer>;
};
/** 01 §10: the derivation key of a seed. */
export declare function derivationKey(seed: Uint8Array): Uint8Array;
/** 14 §3.5: `derive`. The transport gives `namespace`, never the client's params; `info` is the client's. */
export declare function deriveSecret(derivationKey: Uint8Array, namespace: string, info: unknown): Uint8Array;
/** 14 §6.3: an identity's default Nostr key. Signers never give clients `secretKey`. */
export declare function nostrKeyPair(derivationKey: Uint8Array): {
    secretKey: Uint8Array;
    publicKey: string;
};
