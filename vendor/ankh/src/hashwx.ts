// HashWX 1.0 (https://github.com/tevador/hashwx, doc/specification.md), the
// hash that proof of work is done with (02 §7). Its sections are named here as
// HashWX §n. A 32-byte seed makes a hash function: 32 small random programs,
// which CPUs run well and GPUs don't. The function takes a 64-bit nonce and
// gives a 64-bit hash.
//
// This was written from that document, not from its author's code. It has three
// ways to run a function, which all give the same: an interpreter; a compiler to
// WebAssembly, for trying many nonces; and an interpreter that is itself
// WebAssembly, for checking one, as there's nothing to compile for it.

const M64 = (1n << 64n) - 1n;

/** HashWX §1.4.2's opcodes, but for those that every program has in the same place. */
const OP = { MULOR: 0, MULXOR: 1, MULADD: 2, XORROR: 4, SUBLSR: 12 } as const;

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

// HashWX, Appendix B: where a program's multiplications are.
const TEMPLATES = `
  MMMXXXX MMXMXXX MMXXMXX MMXXXMX MMXXXXM MXMMXXX MXMXMXX MXMXXMX MXMXXXM MXXMMXX
  MXXMXMX MXXMXXM MXXXMMX MXXXMXM MXXXXMM XMMMXXX XMMXMXX XMMXXMX XMMXXXM XMXMMXX
  XMXMXMX XMXMXXM XMXXMMX XMXXMXM XMXXXMM XXMMMXX XXMMXMX XXMMXXM XXMXMMX XXMXMXM
  XXMXXMM XXXMMMX XXXMMXM XXXMXMM XXXXMMM
`.trim().split(/\s+/);

const permutations = (s: string) => s.trim().split(/\s+/).map((p) => [...p].map(Number));

// HashWX, Appendix D: which destination each instruction reads.
const SHALLOW = permutations(`
  02143675 03416752 04567123 06375214 10452376 13025476 13520476 13627054 13720645 13720654 13725406 13726054
  14503276 14572306 14603725 14672035 14672053 14702653 14703625 14752306 14753206 14763052 15670234 15670243
  15706234 15706243 15760324 15760423 16472053 16570243 17320654 17326045 17326054 17462035 17463052 17506234
  17506243 17560234 17560243 17605243 17642053 17643052 17650234 20463715 23017645 23106745 23170645 23170654
  24071653 24173650 24571306 24573106 24671035 24753106 25067341 25167034 25167304 25170634 25176034 25607134
  25670134 25760143 25760314 25760341 25760413 26157304 26157403 26157430 26175340 26175430 27105643 27143605
  27143650 27150643 27156034 27156304 27156340 27165304 27165403 27310654 27650341 30416725 30426751 30526741
  30615472 32016745 32017645 32105476 32106745 32107654 32157406 32160754 32716045 32716054 34071652 34617025
  34627051 34672051 34720651 35076421 35607124 35627041 35670124 35670241 35670421 35716042 35726014 35760124
  36507124 36705421 36715402 37412650 37516042 37516402 37615042 37615240 37615402 40321675 40326715 42051376
  42063715 42063751 42103675 42107635 42153076 42176053 42673015 42703615 42751306 43012675 43016752 43025176
  43026715 43027615 43027651 43062715 43527106 43572106 43602715 43620751 43627015 43627051 45061732 45302176
  45317206 45327106 45372106 46320715 46327015 46371052 46751230 47301625 47302651 47561203 50326471 50341276
  50342176 50461273 50461732 50463721 50473612 50742631 52041376 52043176 52067341 52067413 52106734 52317406
  52403176 52743106 52760341 53026741 53402176 53420176 53741206 53742106 54062713 54063172 54302176 54317206
  54607123 54607132 54761320 56041723 56043712 56043721 56402713 56403721 56741203 60315472 60315724 60325471
  60375412 60451273 60451372 60451723 60451732 60452371 60452731 60475312 60475321 60541273 60542173 60542731
  60543172 60543271 60745312 62043751 62157340 62403715 63015472 63527401 64317025 64502371 64571230 64571320
  64572130 65042173 65047321 67315204 67315402 67315420 67541230 70452613 70543612 72143650 72165340 72165430
  72560134 73415206 73516420 73526410 73615402 73650412 74651023 74651230 75041623 75316240 75316420 75326140
  76045213 76045312 76305412 76315420 76325410 76451032 76451230 76451320 76452130 76452310 76453120 76453210
  76540312 76541230 76541320 76542130
`);

const DEEP = permutations(`
  02713456 03172456 04127356 05123746 06123475 10723456 17023456 20713456 27013456 30172456 37102456 40127356
  47120356 50123746 57123046 60123475 67123405 67123450 72013456 73102456 74120356 75123046 76123405 76123450
`);

const MUL_IMM = [1, 9, 33];
const PROGRAMS = 32;
const MEMORY = 16_384;
const REPEAT = 4;

// ---- The generator (HashWX, Appendix A) ----

const rotr = (x: bigint, n: bigint) => ((x >> n) | (x << (64n - n))) & M64;

type State = [bigint, bigint, bigint, bigint];

function sipRound(v: State): void {
  let [a, b, c, d] = v;
  a = (a + b) & M64;
  c = (c + d) & M64;
  b = rotr(b, 51n) ^ a;
  d = rotr(d, 48n) ^ c;
  a = rotr(a, 32n);
  c = (c + b) & M64;
  a = (a + d) & M64;
  b = rotr(b, 47n) ^ c;
  d = rotr(d, 43n) ^ a;
  c = rotr(c, 32n);
  v[0] = a;
  v[1] = b;
  v[2] = c;
  v[3] = d;
}

const INIT: State = [0x736f6d6570736575n, 0x646f72616e646f6dn, 0x6c7967656e657261n, 0x7465646279746573n];

/** Random 64-bit numbers from a key and a salt. */
function generator(k0: bigint, k1: bigint, salt: bigint): () => bigint {
  const v: State = [INIT[0] ^ k0, INIT[1] ^ k1, INIT[2] ^ k0, INIT[3] ^ k1 ^ salt];
  sipRound(v);
  v[0] ^= salt;
  v[2] ^= 0xbbn;
  for (let i = 0; i < 3; i++) sipRound(v);
  let left = 4;
  return () => {
    if (left === 0) {
      v[0] ^= k0;
      v[1] ^= k1;
      v[2] ^= k0;
      v[3] ^= k1;
      for (let i = 0; i < 4; i++) sipRound(v);
      left = 4;
    }
    return v[--left]!;
  };
}

// ---- Making a function (HashWX §2) ----

/** The hash function of a 32-byte seed. */
export function makeHashWX(seed: Uint8Array): HashWX {
  if (seed.length !== 32) throw new Error('a HashWX seed is 32 bytes');
  const view = new DataView(seed.buffer, seed.byteOffset, 32);
  const next = generator(view.getBigUint64(0, true), view.getBigUint64(8, true), M64);
  const programs = Array.from({ length: PROGRAMS }, (_, i) => makeProgram(Array.from({ length: 16 }, next), i === PROGRAMS - 1, i % 6 === 0));
  return { programs, k0: view.getBigUint64(16, true), k1: view.getBigUint64(24, true) };
}

function makeProgram(gen: bigint[], last: boolean, deep: boolean): Program {
  const low = (i: number) => Number(gen[i]! & 0xffffffffn);
  const mod = (i: number, n: number) => Number(gen[i]! % BigInt(n));
  // Appendix C: the registers, shuffled.
  const dst = [0];
  for (let i = 1; i < 8; i++) {
    const j = Number(gen[i - 1]! >> 32n) % (i + 1);
    dst[i] = i;
    dst[i] = dst[j]!;
    dst[j] = i;
  }
  const template = TEMPLATES[mod(7, TEMPLATES.length)]!;
  const from = deep ? DEEP[mod(7, DEEP.length)]! : SHALLOW[mod(7, SHALLOW.length)]!;
  const body = Array.from({ length: 7 }, (_, j): Instruction => {
    const op = template[j] === 'M' ? OP.MULOR + (low(j) % 3) : OP.XORROR + (low(j) % 9);
    const imm = op <= OP.MULADD ? MUL_IMM[mod(9 + j, 3)]! : op < OP.XORROR + 3 ? 1 + mod(9 + j, 63) : 1 + mod(9 + j, 3);
    return { op, dst: dst[j + 1]!, src: dst[from[j + 1]!]!, imm };
  });
  return { dst: dst[0]!, imm: 1 + mod(8, 63), body, last };
}

// ---- Interpreting (HashWX §3) ----

/** The hash of a nonce, by running the programs one instruction at a time. */
export function interpretHashWX(f: HashWX, nonce: bigint): bigint {
  const next = generator(f.k0, f.k1, nonce);
  const r = Array.from({ length: 8 }, next);
  const r8 = ((r[0]! ^ r[4]!) & (M64 - 7n)) | 3n;
  const memory = new DataView(new ArrayBuffer(MEMORY + 8));
  let sp = MEMORY;
  memory.setBigUint64(sp, r8, true);
  for (const reads of [false, true]) {
    for (let i = 0; i < REPEAT; i++) {
      let branches = PROGRAMS;
      for (const p of f.programs) {
        for (;;) {
          if (!reads) {
            sp -= 64;
            for (let j = 0; j < 8; j++) memory.setBigUint64(sp + 8 * j, r[7 - j]!, true);
          }
          r[p.dst] = rotr((r[p.dst]! * r8) & M64, BigInt(p.imm));
          const stays = !p.last && (r[p.dst]! & 32n) !== 0n;
          for (const { op, dst, src, imm } of p.body) {
            const from = reads ? memory.getBigUint64(Number(r[src]! & 16_383n), true) : r[src]!;
            r[dst] = arithmetic(op, r[dst]!, BigInt(imm), from);
          }
          if (branches === 0 || stays) break;
          branches--;
        }
      }
    }
  }
  const a = r.slice(0, 4) as State;
  const b = r.slice(4) as State;
  sipRound(a);
  sipRound(b);
  return a[3] ^ b[3] ^ r8;
}

function arithmetic(op: number, dst: bigint, imm: bigint, src: bigint): bigint {
  if (op === OP.MULOR) return ((dst | imm) * src) & M64;
  if (op === OP.MULXOR) return ((dst ^ imm) * src) & M64;
  if (op === OP.MULADD) return ((dst + imm) * src) & M64;
  const [shift, join] = xas(op);
  const x = shift === 0 ? rotr(dst, imm) : shift === 1 ? BigInt.asUintN(64, BigInt.asIntN(64, dst) >> imm) : dst >> imm;
  return join === 0 ? x ^ src : BigInt.asUintN(64, join === 1 ? x + src : x - src);
}

/** What the opcodes from XORROR on do: how they shift (rotate, arithmetic, logical), and then join (xor, add, subtract). */
const xas = (op: number): [number, number] => [Math.floor((op - OP.XORROR) / 3), (op - OP.XORROR) % 3];

// ---- Compiling to WebAssembly ----

// The few of WebAssembly 1.0's instructions that it takes.
const W = {
  block: [0x02, 0x40], loop: [0x03, 0x40], end: 0x0b, br: 0x0c, brIf: 0x0d, ret: 0x0f, call: 0x10,
  get: 0x20, set: 0x21, tee: 0x22, load64: [0x29, 0, 0], i32: 0x41, i64: 0x42,
  if: [0x04, 0x40], else: 0x05, brTable: 0x0e, load8: 0x2d, store8: 0x3a,
  eqz32: 0x45, ne32: 0x47, ltU32: 0x49, add32: 0x6a, sub32: 0x6b, mul32: 0x6c, remU32: 0x70, and32: 0x71, remU64: 0x82, extend: 0xad,
  eqz64: 0x50, ltU64: 0x54, geU64: 0x5a, clz: 0x79, add: 0x7c, sub: 0x7d, mul: 0x7e, and: 0x83, or: 0x84, xor: 0x85, shrS: 0x87, shrU: 0x88, rotr: 0x8a, wrap: 0xa7,
} as const;
const I32 = 0x7f;
const I64 = 0x7e;

function uleb(n: number): number[] {
  const out: number[] = [];
  do {
    out.push((n & 127) | (n > 127 ? 128 : 0));
    n >>>= 7;
  } while (n > 0);
  return out;
}

function sleb(n: bigint): number[] {
  const out: number[] = [];
  for (;;) {
    const b = Number(n & 127n);
    n >>= 7n;
    if ((n === 0n && b < 64) || (n === -1n && b >= 64)) return [...out, b];
    out.push(b | 128);
  }
}

const i32 = (n: number) => [W.i32, ...sleb(BigInt(n))];
const i64 = (n: bigint) => [W.i64, ...sleb(BigInt.asIntN(64, n))];
const store64 = (offset: number) => [0x37, 0, ...uleb(offset)];

// The locals of the function `hash`: its nonce, R0 to R8, the store pointer, the branch counter, what's left to repeat, and whether to branch.
const R = 1;
const SP = 10;
const BC = 11;
const LEFT = 12;
const BRANCH = 13;

/** A SipRound on four locals. */
function sipCode(a: number, b: number, c: number, d: number): number[] {
  const add = (x: number, y: number) => [W.get, x, W.get, y, W.add, W.set, x];
  const turn = (x: number, n: bigint) => [W.get, x, ...i64(n), W.rotr, W.set, x];
  const mix = (x: number, n: bigint, y: number) => [W.get, x, ...i64(n), W.rotr, W.get, y, W.xor, W.set, x];
  return [
    ...add(a, b), ...add(c, d), ...mix(b, 51n, a), ...mix(d, 48n, c), ...turn(a, 32n),
    ...add(c, b), ...add(a, d), ...mix(b, 47n, c), ...mix(d, 43n, a), ...turn(c, 32n),
  ];
}

function programCode(p: Program, reads: boolean): number[] {
  const out: number[] = [...W.loop];
  if (!reads) {
    out.push(W.get, SP, ...i32(64), W.sub32, W.set, SP);
    for (let j = 0; j < 8; j++) out.push(W.get, SP, W.get, R + 7 - j, ...store64(8 * j));
  }
  out.push(W.get, R + p.dst, W.get, R + 8, W.mul, ...i64(BigInt(p.imm)), W.rotr, W.set, R + p.dst);
  for (const { op, dst, src, imm } of p.body) {
    const [shift, join] = xas(op);
    const multiplies = op <= OP.MULADD;
    out.push(W.get, R + dst, ...i64(BigInt(imm)));
    out.push(multiplies ? [W.or, W.xor, W.add][op]! : [W.rotr, W.shrS, W.shrU][shift]!);
    out.push(W.get, R + src);
    if (reads) out.push(W.wrap, ...i32(MEMORY - 1), W.and32, ...W.load64);
    out.push(multiplies ? W.mul : [W.xor, W.add, W.sub][join]!, W.set, R + dst);
  }
  // Branch if any are left and, but in the last, RMCG's register has bit 5 clear. No instruction after it wrote to that.
  out.push(W.get, BC, ...i32(0), W.ne32);
  if (!p.last) out.push(W.get, R + p.dst, W.wrap, ...i32(32), W.and32, W.eqz32, W.and32);
  out.push(W.set, BRANCH, W.get, BC, W.get, BRANCH, W.sub32, W.set, BC, W.get, BRANCH, W.brIf, 0, W.end);
  return out;
}

function hashCode(f: HashWX): number[] {
  const v = [R + 0, R + 1, R + 2, R + 3];
  const w = [R + 4, R + 5, R + 6, R + 7];
  const sip = ([a, b, c, d]: number[]) => sipCode(a!, b!, c!, d!);
  const nonce = [W.get, 0];
  const out: number[] = [
    // The generator's state in R0 to R3, for its first four numbers.
    ...i64(INIT[0] ^ f.k0), W.set, v[0]!, ...i64(INIT[1] ^ f.k1), W.set, v[1]!, ...i64(INIT[2] ^ f.k0), W.set, v[2]!,
    ...i64(INIT[3] ^ f.k1), ...nonce, W.xor, W.set, v[3]!,
    ...sip(v),
    W.get, v[0]!, ...nonce, W.xor, W.set, v[0]!, W.get, v[2]!, ...i64(0xbbn), W.xor, W.set, v[2]!,
    ...sip(v), ...sip(v), ...sip(v),
    // And mixed in R4 to R7, for the next four.
    ...[0, 1, 2, 3].flatMap((i) => [W.get, v[i]!, ...i64(i % 2 === 0 ? f.k0 : f.k1), W.xor, W.set, w[i]!]),
    ...sip(w), ...sip(w), ...sip(w), ...sip(w),
    // It gives them last first.
    ...[v, w].flatMap(([a, b, c, d]) => [W.get, a!, W.get, d!, W.set, a!, W.set, d!, W.get, b!, W.get, c!, W.set, b!, W.set, c!]),
    W.get, R, W.get, R + 4, W.xor, ...i64(-8n), W.and, ...i64(3n), W.or, W.set, R + 8,
    ...i32(MEMORY), W.set, SP, W.get, SP, W.get, R + 8, ...store64(0),
  ];
  for (const reads of [false, true]) {
    out.push(...i32(REPEAT), W.set, LEFT, ...W.loop, ...i32(PROGRAMS), W.set, BC);
    for (const p of f.programs) for (const b of programCode(p, reads)) out.push(b);
    out.push(W.get, LEFT, ...i32(1), W.sub32, W.tee, LEFT, W.brIf, 0, W.end);
  }
  out.push(...sip(v), ...sip(w), W.get, R + 3, W.get, R + 7, W.xor, W.get, R + 8, W.xor);
  return out;
}

/** The function `find(nonce, end, bits)`: the first nonce before `end` whose hash has that many leading zero bits, or `end`. */
const FIND = [
  ...W.block, ...W.loop,
  W.get, 0, W.get, 1, W.geU64, W.brIf, 1,
  W.get, 0, W.call, 0, W.clz, W.get, 2, W.geU64, W.brIf, 1,
  W.get, 0, ...i64(1n), W.add, W.set, 0, W.br, 0,
  W.end, W.end, W.get, 0,
];

interface Wasm {
  /** What each type of function takes and gives. */
  types: [number[], number[]][];
  /** Its functions, with their locals as WebAssembly writes them. Those with a name are exported. */
  functions: { type: number; locals: number[]; code: number[]; name?: string }[];
  /** What's in its memory from the start. */
  data?: { at: number; bytes: number[] };
}

/** A WebAssembly module with one page of memory, exported as `memory`. */
function wasmModule({ types, functions, data }: Wasm): Uint8Array<ArrayBuffer> {
  const out = [0x00, 0x61, 0x73, 0x6d, 1, 0, 0, 0];
  const add = (bytes: number[]) => {
    for (const b of bytes) out.push(b);
  };
  const section = (id: number, content: number[]) => {
    add([id, ...uleb(content.length)]);
    add(content);
  };
  const text = (t: string) => [t.length, ...[...t].map((c) => c.charCodeAt(0))];
  const named = functions.flatMap(({ name }, i) => (name ? [[...text(name), 0, i]] : []));
  section(1, [types.length, ...types.flatMap(([takes, gives]) => [0x60, takes.length, ...takes, gives.length, ...gives])]);
  section(3, [functions.length, ...functions.map((f) => f.type)]);
  section(5, [1, 0, 1]);
  section(7, [named.length + 1, ...text('memory'), 2, 0, ...named.flat()]);
  section(10, [functions.length].concat(...functions.map(({ locals, code }) => uleb(locals.length + code.length + 1).concat(locals, code, W.end))));
  if (data) section(11, [1, 0, ...i32(data.at), W.end, ...uleb(data.bytes.length), ...data.bytes]);
  return Uint8Array.from(out);
}

/** The module of one function, with `hash` and `find`. */
const moduleOf = (f: HashWX) =>
  wasmModule({
    types: [[[I64], [I64]], [[I64, I64, I64], [I64]]],
    functions: [
      { type: 0, locals: [2, 9, I64, 4, I32], code: hashCode(f), name: 'hash' },
      { type: 1, locals: [0], code: FIND, name: 'find' },
    ],
  });

/** A hash function, ready to run. */
export interface RunningHashWX {
  hash(nonce: bigint): bigint;
  /** The first nonce from `nonce` and before `end` whose hash has `bits` leading zero bits, or `end`. */
  find(nonce: bigint, end: bigint, bits: number): bigint;
}

/** Compile a function to WebAssembly: worth it for more than a few nonces. Throws where a page's policy allows no WebAssembly. */
export function compileHashWX(f: HashWX): RunningHashWX {
  const { hash, find } = new WebAssembly.Instance(new WebAssembly.Module(moduleOf(f))).exports as Record<'hash' | 'find', (...of: bigint[]) => bigint>;
  return {
    hash: (nonce) => BigInt.asUintN(64, hash(nonce)),
    find: (nonce, end, bits) => BigInt.asUintN(64, find(nonce, end, BigInt(bits))),
  };
}

// ---- Checking one nonce ----

// Where the checker keeps what it works with, after the programs' own memory.
const AT = { regs: 16_400, seed: 16_464, dst: 16_496, programs: 16_512, gen: 17_536, templates: 21_632, shallow: 21_888, deep: 23_936, muls: 24_128 };
/** Opcodes without the gap that RMCG leaves between MULADD and XORROR. */
const DENSE_XAS = 3;

/** `for (local = 0; local < end; local += step)` */
const each = (local: number, end: number, step: number, code: number[]) => [
  ...i32(0), W.set, local, ...W.loop, ...code, W.get, local, ...i32(step), W.add32, W.tee, local, ...i32(end), W.ltU32, W.brIf, 0, W.end,
];
const load8 = (offset: number) => [W.load8, 0, ...uleb(offset)];
const store8 = (offset: number) => [W.store8, 0, ...uleb(offset)];
const load32 = (offset: number) => [0x28, 0, ...uleb(offset)];
const load64 = (offset: number) => [0x29, 0, ...uleb(offset)];

/** `fill(k0, k1, salt, out, end)`: the generator's numbers, from `out` to `end`, 32 bytes at a time. */
const FILL = (() => {
  const [k0, k1, salt, out, end, ...v] = [0, 1, 2, 3, 4, 5, 6, 7, 8] as [number, number, number, number, number, ...number[]];
  const sip = sipCode(v[0]!, v[1]!, v[2]!, v[3]!);
  const xor = (x: number, y: number[]) => [W.get, x, ...y, W.xor, W.set, x];
  const keys = [0, 1, 2, 3].flatMap((i) => xor(v[i]!, [W.get, i % 2 === 0 ? k0 : k1]));
  return [
    ...[0, 1, 2, 3].flatMap((i) => [...i64(INIT[i]!), W.set, v[i]!]), ...keys, ...xor(v[3]!, [W.get, salt]),
    ...sip, ...xor(v[0]!, [W.get, salt]), ...xor(v[2]!, i64(0xbbn)), ...sip, ...sip, ...sip,
    ...W.loop,
    ...[3, 2, 1, 0].flatMap((i, n) => [W.get, out, W.get, v[i]!, ...store64(8 * n)]),
    ...keys, ...sip, ...sip, ...sip, ...sip,
    W.get, out, ...i32(32), W.add32, W.tee, out, W.get, end, W.ltU32, W.brIf, 0,
    W.end,
  ];
})();

/**
 * `make()`: the programs of the seed, 32 bytes each. Every four are an
 * instruction: its opcode, where its registers are from the first, and its
 * immediate. RMCG's is first.
 */
const MAKE = (() => {
  const [i, j, gen, program, op, k, template, perm] = [0, 1, 2, 3, 4, 5, 6, 7] as const;
  /** `local + index * size` */
  const plus = (local: number, index: number, size: number) => [W.get, local, W.get, index, ...i32(size), W.mul32, W.add32];
  const mod = (offset: number, n: number) => [W.get, gen, ...load64(offset), ...i64(BigInt(n)), W.remU64, W.wrap];
  return [
    ...i32(0), ...load64(AT.seed), ...i32(0), ...load64(AT.seed + 8), ...i64(-1n), ...i32(AT.gen), ...i32(AT.gen + PROGRAMS * 128), W.call, 0,
    ...each(i, PROGRAMS, 1, [
      ...i32(AT.gen), W.get, i, ...i32(128), W.mul32, W.add32, W.set, gen,
      ...i32(AT.programs), W.get, i, ...i32(32), W.mul32, W.add32, W.set, program,
      // Appendix C: the registers, shuffled. `j` is one less than the register.
      ...i32(0), ...i32(0), ...store8(AT.dst),
      ...each(j, 7, 1, [
        W.get, j, W.get, j, ...i32(1), W.add32, ...store8(AT.dst + 1),
        ...plus(gen, j, 8), ...load32(4), W.get, j, ...i32(2), W.add32, W.remU32, W.set, k,
        W.get, j, W.get, k, ...load8(AT.dst), ...store8(AT.dst + 1),
        W.get, k, W.get, j, ...i32(1), W.add32, ...store8(AT.dst),
      ]),
      ...mod(56, TEMPLATES.length), ...i32(7), W.mul32, W.set, template,
      W.get, i, ...i32(6), W.remU32, ...W.if,
      ...mod(56, SHALLOW.length), ...i32(8), W.mul32, ...i32(AT.shallow), W.add32, W.set, perm,
      W.else,
      ...mod(56, DEEP.length), ...i32(8), W.mul32, ...i32(AT.deep), W.add32, W.set, perm,
      W.end,
      W.get, program, ...i32(0), ...load8(AT.dst), ...i32(8), W.mul32, ...store8(1),
      W.get, program, ...mod(64, 63), ...i32(1), W.add32, ...store8(3),
      ...each(j, 7, 1, [
        ...plus(gen, j, 8), ...load32(0), W.set, op,
        ...plus(gen, j, 8), ...load64(72), // for the immediate
        W.get, template, W.get, j, W.add32, ...load8(AT.templates), W.set, k,
        W.get, k, W.eqz32, ...i32(6), W.mul32, ...i32(3), W.add32, W.set, k, // 3 opcodes multiply, and 9 don't
        W.get, op, W.get, k, W.remU32, W.get, k, ...i32(9), W.ltU32, W.eqz32, ...i32(DENSE_XAS), W.mul32, W.add32, W.set, op,
        // The number of immediates: 63 for a rotation, 3 for all else.
        W.get, op, ...i32(DENSE_XAS), W.sub32, ...i32(3), W.ltU32, ...i32(60), W.mul32, ...i32(3), W.add32, W.extend, W.remU64, W.wrap, W.set, k,
        ...plus(program, j, 4), W.get, op, ...store8(4),
        ...plus(program, j, 4), W.get, j, ...load8(AT.dst + 1), ...i32(8), W.mul32, ...store8(5),
        ...plus(program, j, 4), W.get, perm, W.get, j, W.add32, ...load8(1), ...load8(AT.dst), ...i32(8), W.mul32, ...store8(6),
        W.get, op, ...i32(DENSE_XAS), W.ltU32, ...W.if, W.get, k, ...load8(AT.muls), W.set, k, W.else, W.get, k, ...i32(1), W.add32, W.set, k, W.end,
        ...plus(program, j, 4), W.get, k, ...store8(7),
      ]),
    ]),
  ];
})();

/** `hash(nonce)`, by the programs that `make` made. */
const CHECK = (() => {
  const [nonce, r8, d, m, s, sp, reads, repeat, program, bc, stays, at, to] = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12] as const;
  const x = [13, 14, 15, 16] as const;
  const reg = (i: number) => [...i32(0), ...load64(AT.regs + 8 * i)];
  // Each case has d, the immediate and the operand in locals, and leaves its result in d.
  const cases = [
    ...[W.or, W.xor, W.add].map((heal) => [W.get, d, W.get, m, heal, W.get, s, W.mul, W.set, d]),
    ...[W.rotr, W.shrS, W.shrU].flatMap((shift) => [W.xor, W.add, W.sub].map((join) => [W.get, d, W.get, m, shift, W.get, s, join, W.set, d])),
  ];
  const dispatch = [
    ...W.block, ...cases.flatMap(() => W.block),
    W.get, at, ...load8(AT.programs + 4), W.brTable, cases.length - 1, ...cases.map((_, i) => i),
    ...cases.flatMap((code, i) => [W.end, ...code, W.br, cases.length - 1 - i]),
    W.end,
  ];
  const run = [
    W.get, reads, W.eqz32, ...W.if,
    W.get, sp, ...i32(64), W.sub32, W.set, sp,
    ...[0, 1, 2, 3, 4, 5, 6, 7].flatMap((i) => [W.get, sp, ...reg(7 - i), ...store64(8 * i)]),
    W.end,
    W.get, program, ...load8(AT.programs + 1), W.tee, to,
    W.get, to, ...load64(AT.regs), W.get, r8, W.mul, W.get, program, ...load8(AT.programs + 3), W.extend, W.rotr, W.tee, d, ...store64(AT.regs),
    W.get, d, W.wrap, ...i32(32), W.and32, W.set, stays,
    W.get, program, W.set, at,
    ...W.loop,
    W.get, at, ...load8(AT.programs + 6), ...load64(AT.regs), W.set, s,
    W.get, reads, ...W.if, W.get, s, W.wrap, ...i32(MEMORY - 1), W.and32, ...W.load64, W.set, s, W.end,
    W.get, at, ...load8(AT.programs + 7), W.extend, W.set, m,
    W.get, at, ...load8(AT.programs + 5), W.tee, to, ...load64(AT.regs), W.set, d,
    ...dispatch,
    W.get, to, W.get, d, ...store64(AT.regs),
    W.get, at, ...i32(4), W.add32, W.tee, at, W.get, program, ...i32(28), W.add32, W.ltU32, W.brIf, 0,
    W.end,
  ];
  const mix = (from: number) => [...x.flatMap((l, i) => [...reg(from + i), W.set, l]), ...sipCode(...x)];
  return [
    ...i32(0), ...load64(AT.seed + 16), ...i32(0), ...load64(AT.seed + 24), W.get, nonce, ...i32(AT.regs), ...i32(AT.regs + 64), W.call, 0,
    ...reg(0), ...reg(4), W.xor, ...i64(-8n), W.and, ...i64(3n), W.or, W.set, r8,
    ...i32(MEMORY), W.set, sp, W.get, sp, W.get, r8, ...store64(0),
    ...each(reads, 2, 1, each(repeat, REPEAT, 1, [
      ...i32(PROGRAMS), W.set, bc,
      ...each(program, PROGRAMS * 32, 32, [
        ...W.loop, ...run,
        // UBRANCH is the last program's, CBRANCH the others'.
        W.get, bc, ...i32(0), W.ne32,
        W.get, stays, W.eqz32, W.get, program, ...i32((PROGRAMS - 1) * 32), W.ltU32, W.eqz32, W.add32, ...i32(0), W.ne32, W.and32,
        W.tee, stays, W.get, bc, W.get, stays, W.sub32, W.set, bc, W.brIf, 0,
        W.end,
      ]),
    ])),
    ...mix(0), W.get, x[3], W.get, r8, W.xor, W.set, r8,
    ...mix(4), W.get, x[3], W.get, r8, W.xor,
  ];
})();

let checker: { memory: WebAssembly.Memory; make(): void; hash(nonce: bigint): bigint } | null | undefined;

/** The hash of one nonce by the function of a seed: the quickest way to check work. */
export function checkHashWX(seed: Uint8Array, nonce: bigint): bigint {
  if (seed.length !== 32) throw new Error('a HashWX seed is 32 bytes');
  if (checker === undefined) {
    try {
      checker = new WebAssembly.Instance(new WebAssembly.Module(checkerModule())).exports as unknown as NonNullable<typeof checker>;
    } catch {
      checker = null;
    }
  }
  if (checker === null) return interpretHashWX(makeHashWX(seed), nonce);
  new Uint8Array(checker.memory.buffer).set(seed, AT.seed);
  checker.make();
  return BigInt.asUintN(64, checker.hash(nonce));
}

function checkerModule(): Uint8Array<ArrayBuffer> {
  const data = [
    ...TEMPLATES.flatMap((t) => [...t].map((c) => (c === 'M' ? 1 : 0))),
    ...Array<number>(AT.shallow - AT.templates - TEMPLATES.length * 7).fill(0),
    ...SHALLOW.flat(), ...DEEP.flat(), ...MUL_IMM,
  ];
  return wasmModule({
    types: [[[I64, I64, I64, I32, I32], []], [[], []], [[I64], [I64]]],
    functions: [
      { type: 0, locals: [1, 4, I64], code: FILL },
      { type: 1, locals: [1, 8, I32], code: MAKE, name: 'make' },
      { type: 2, locals: [3, 4, I64, 8, I32, 4, I64], code: CHECK, name: 'hash' },
    ],
    data: { at: AT.templates, bytes: data },
  });
}
