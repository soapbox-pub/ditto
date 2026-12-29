/** An arithmetic instruction: `dst = f(dst, imm) ∘ src`. */
interface Instruction {
    op: number;
    dst: number;
    src: number;
    imm: number;
}
/** A program (HashWX §2.2): STORE, RMCG, seven instructions, and a branch back to its start. */
interface Program {
    /** RMCG's register and rotation. Bit 5 of the register then says whether CBRANCH branches. */
    dst: number;
    imm: number;
    body: Instruction[];
    /** Whether the branch is UBRANCH, taken whatever RMCG gave. */
    last: boolean;
}
/** A hash function (HashWX §2): its programs, and the key that nonces are hashed with first. */
export interface HashWX {
    programs: Program[];
    k0: bigint;
    k1: bigint;
}
/** The hash function of a 32-byte seed. */
export declare function makeHashWX(seed: Uint8Array): HashWX;
/** The hash of a nonce, by running the programs one instruction at a time. */
export declare function interpretHashWX(f: HashWX, nonce: bigint): bigint;
/** A hash function, ready to run. */
export interface RunningHashWX {
    hash(nonce: bigint): bigint;
    /** The first nonce from `nonce` and before `end` whose hash has `bits` leading zero bits, or `end`. */
    find(nonce: bigint, end: bigint, bits: number): bigint;
}
/** Compile a function to WebAssembly: worth it for more than a few nonces. Throws where a page's policy allows no WebAssembly. */
export declare function compileHashWX(f: HashWX): RunningHashWX;
/** The hash of one nonce by the function of a seed: the quickest way to check work. */
export declare function checkHashWX(seed: Uint8Array, nonce: bigint): bigint;
export {};
