/** What proves work by an algorithm, in the form that it has them (02 §2.11). */
export type Proof = number | string;
/** Proofs of work by algorithm: a record's `work` (02 §2.11). */
export type Proofs = Readonly<Record<string, Proof>>;
/** Bits of work by algorithm. Those of one say nothing of another's (02 §7). */
export type Bits = Readonly<Record<string, number>>;
/** A record as far as its work goes. */
interface Worked {
    id: string;
    work?: Proofs;
}
/** 02 §2.11: the most proofs a record has, and the most characters of one that is a string. */
export declare const MAX_PROOFS = 8;
export declare const MAX_PROOF_LENGTH = 1024;
/** How to look for a proof: from which nonce, in how many tries, and which part of all, when threads share them out. */
export interface Mining {
    start?: number;
    limit?: number;
    share?: {
        of: number;
        among: number;
    };
}
/** A way to prove work (02 §7). Its name stands for all of it: one that differs in anything has another. */
export interface WorkAlgorithm {
    /** Why this isn't a proof of its form, or undefined if it is. */
    problem(proof: Proof): string | undefined;
    /** The bits of work that a proof gives the record with this id. */
    bits(id: string, proof: Proof): number;
    /** The most bits a proof can give. */
    most: number;
    mine(id: string, bits: number, o: Mining): {
        proof: Proof;
        tries: number;
    };
}
/** The largest nonce: numbers are integers from 0 to 2^53 - 1 (05 §1). */
export declare const MAX_NONCE: number;
/** How many nonces in a row are tried with one hash function (02 §7.1). */
export declare const NONCES_PER_FUNCTION = 65536;
/** The most work there is: a hash has 64 bits. */
export declare const MOST_WORK = 64;
/** The algorithms this version has, by name. To add one is to add it here. */
export declare const WORK_ALGORITHMS: Readonly<Record<string, WorkAlgorithm>>;
/** Does this version have an algorithm of this name? */
export declare const knowsWork: (alg: string) => boolean;
/** Is this a name that an algorithm may have (02 §2.11)? */
export declare const isWorkName: (x: string) => boolean;
/** 02 §2.11: check a record's `work`. Of a proof by an algorithm it doesn't have, it checks only what holds for all. */
export declare function checkProofs(x: unknown): Proofs;
/** 02 §7: a record without the proofs that this version can't check, which a relay doesn't keep. The same one, if it has none. */
export declare function withKnownWork<T extends Worked>(record: T): T;
/** 02 §7: a record's work by an algorithm, in bits. One without a proof by it has none. */
export declare function workOf(record: Worked, alg: string): number;
/** Find a proof by an algorithm that gives the record with this id at least `bits` of work (02 §7). */
export declare function mine(alg: string, id: string, bits: number, o?: Mining): {
    proof: Proof;
    tries: number;
};
/** A record with a proof by an algorithm, in place of any it had. */
export declare function withProof<T extends Worked>(record: T, alg: string, proof: Proof): T;
/** A record with at least this much work by each algorithm named (02 §7): the same one, with other proofs where it has less. Whoever has it can do this. */
export declare function withWork<T extends Worked>(record: T, bits: Bits): T;
/** The most that any of these has by each algorithm, so that work as much as that does for all of them. */
export declare function mostWork(all: readonly (Bits | undefined)[]): Bits;
/**
 * The work to do where any one algorithm's is enough (10 §1.1): by the one
 * that asks the least of what's the `most` a client does by it. Undefined if
 * this version has none of them, or each asks for more than that.
 */
export declare function leastWork(asked: Bits, most: Bits): Bits | undefined;
export {};
