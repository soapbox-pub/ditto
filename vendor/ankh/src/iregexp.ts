// 03 §5.1: patterns. An I-Regexp (RFC 9485) that must match the whole
// string, checked against the RFC's grammar and Ankh's limits, and matched
// in time linear in the string's length by simulating a Thompson NFA, never
// by backtracking.
//
// This is a checking implementation (RFC 9485 §3.1): it refuses anything the
// grammar of RFC 9485 §3 doesn't produce.

import { fail } from './codec.ts';

/** 03 §5.1: the most characters a pattern has. */
export const MAX_PATTERN_LENGTH = 256;
/** 03 §5.1: the most atoms a pattern has, written out. */
export const MAX_ATOMS = 256;

/** Does a character, a code point, belong to a class? */
type Pred = (cp: number) => boolean;

type Node =
  | { t: 'seq'; items: Node[] }
  /** A parenthesized i-regexp, which counts at least 1 atom (03 §5.1). */
  | { t: 'group'; node: Node }
  | { t: 'alt'; alts: Node[] }
  | { t: 'char'; pred: Pred }
  /** `max` is Infinity for `*`, `+` and `{n,}`. `range` is true for `{…}`. */
  | { t: 'rep'; node: Node; min: number; max: number; range: boolean };

/** RFC 9485's IsCategory: the general categories, and their groups. */
const CATEGORIES = new Set([
  'L', 'Ll', 'Lm', 'Lo', 'Lt', 'Lu',
  'M', 'Mc', 'Me', 'Mn',
  'N', 'Nd', 'Nl', 'No',
  'P', 'Pc', 'Pd', 'Pe', 'Pf', 'Pi', 'Po', 'Ps',
  'Z', 'Zl', 'Zp', 'Zs',
  'S', 'Sc', 'Sk', 'Sm', 'So',
  'C', 'Cc', 'Cf', 'Cn', 'Co',
]);

const categoryTests = new Map<string, RegExp>();
/** Whether a code point is in a general category. A JS RegExp tests one code point here, never the string. */
function inCategory(name: string): Pred {
  let re = categoryTests.get(name);
  if (!re) {
    re = new RegExp(`^\\p{${name}}$`, 'u');
    categoryTests.set(name, re);
  }
  const r = re;
  return (cp) => r.test(String.fromCodePoint(cp));
}

const LF = 0x0a;
const CR = 0x0d;
/** XSD's `.`: any character but a line feed or a carriage return. */
const DOT: Pred = (cp) => cp !== LF && cp !== CR;

const ch = (s: string) => s.codePointAt(0)!;

/** RFC 9485 NormalChar: any character but `( ) * + . ? [ \ ] { | }` and surrogates. */
function isNormalChar(cp: number): boolean {
  return (
    cp <= 0x27 ||
    cp === ch(',') ||
    cp === ch('-') ||
    (cp >= 0x2f && cp <= 0x3e) ||
    (cp >= 0x40 && cp <= 0x5a) ||
    (cp >= 0x5e && cp <= 0x7a) ||
    (cp >= 0x7e && cp <= 0xd7ff) ||
    (cp >= 0xe000 && cp <= 0x10ffff)
  );
}

/** RFC 9485 CCchar, unescaped: anything but `- [ \ ]` and surrogates. */
function isClassChar(cp: number): boolean {
  return (cp <= 0x2c || (cp >= 0x2e && cp <= 0x5a) || (cp >= 0x5e && cp <= 0xd7ff) || cp >= 0xe000) && cp <= 0x10ffff;
}

/** RFC 9485 SingleCharEsc: what may follow `\` to stand for one character. */
const SINGLE_ESCAPES = new Map<string, number>([
  ...[...'()*+-.?[\\]^{|}'].map((c) => [c, ch(c)] as [string, number]),
  ['n', LF],
  ['r', CR],
  ['t', 0x09],
]);

const show = (cp: number | undefined) => (cp === undefined ? 'the end' : JSON.stringify(String.fromCodePoint(cp)));

class Parser {
  readonly cps: number[];
  pos = 0;
  constructor(pattern: string) {
    this.cps = [...pattern].map((c) => c.codePointAt(0)!);
  }
  peek(offset = 0): number | undefined {
    return this.cps[this.pos + offset];
  }
  error(what: string): never {
    fail('invalid', `pattern: ${what} at character ${this.pos + 1}`);
  }
  expect(c: string): void {
    if (this.peek() !== ch(c)) this.error(`expected ${JSON.stringify(c)}, found ${show(this.peek())}`);
    this.pos++;
  }

  /** i-regexp = branch *( "|" branch ) */
  regexp(): Node {
    const alts = [this.branch()];
    while (this.peek() === ch('|')) {
      this.pos++;
      alts.push(this.branch());
    }
    return alts.length === 1 ? alts[0]! : { t: 'alt', alts };
  }

  /** branch = *piece */
  branch(): Node {
    const items: Node[] = [];
    while (this.peek() !== undefined && this.peek() !== ch('|') && this.peek() !== ch(')')) items.push(this.piece());
    return { t: 'seq', items };
  }

  /** piece = atom [ quantifier ] */
  piece(): Node {
    const atom = this.atom();
    const q = this.peek();
    if (q === ch('*')) return this.pos++, { t: 'rep', node: atom, min: 0, max: Infinity, range: false };
    if (q === ch('+')) return this.pos++, { t: 'rep', node: atom, min: 1, max: Infinity, range: false };
    if (q === ch('?')) return this.pos++, { t: 'rep', node: atom, min: 0, max: 1, range: false };
    if (q !== ch('{')) return atom;
    const at = this.pos;
    this.pos++;
    const min = this.number();
    let max: bigint | undefined = min;
    if (this.peek() === ch(',')) {
      this.pos++;
      max = this.peek() === ch('}') ? undefined : this.number();
    }
    this.expect('}');
    if (max !== undefined && max < min) {
      this.pos = at;
      this.error('a range quantifier\'s second number is smaller than its first');
    }
    if (hasRange(atom)) {
      this.pos = at;
      this.error('a range quantifier can\'t quantify one inside it');
    }
    // Numbers past 2^53 lose precision as Numbers, but the budget refuses them anyway, unless what they quantify counts 0.
    return { t: 'rep', node: atom, min: Number(min), max: max === undefined ? Infinity : Number(max), range: true };
  }

  /** QuantExact = 1*%x30-39, of any size: the atom budget bounds them. */
  number(): bigint {
    const start = this.pos;
    while (this.peek() !== undefined && this.peek()! >= 0x30 && this.peek()! <= 0x39) this.pos++;
    if (this.pos === start) this.error(`expected a number, found ${show(this.peek())}`);
    return BigInt(String.fromCodePoint(...this.cps.slice(start, this.pos)));
  }

  /** atom = NormalChar / charClass / ( "(" i-regexp ")" ) */
  atom(): Node {
    const c = this.peek();
    if (c === ch('(')) {
      this.pos++;
      const inner = this.regexp();
      this.expect(')');
      return { t: 'group', node: inner };
    }
    if (c === ch('.')) return this.pos++, { t: 'char', pred: DOT };
    if (c === ch('\\')) return { t: 'char', pred: this.escape(false) };
    if (c === ch('[')) return { t: 'char', pred: this.classExpr() };
    if (c !== undefined && isNormalChar(c)) {
      this.pos++;
      return { t: 'char', pred: (x) => x === c };
    }
    this.error(`unexpected ${show(c)}`);
  }

  /** SingleCharEsc, catEsc or complEsc, at a `\`. Ranges need the character, so `single` asks for one. */
  escape(single: true): number;
  escape(single: false): Pred;
  escape(single: boolean): Pred | number {
    this.expect('\\');
    const c = this.peek();
    if (c === ch('p') || c === ch('P')) {
      if (single) this.error('a category can\'t end a range');
      this.pos++;
      this.expect('{');
      const start = this.pos;
      while (this.peek() !== undefined && this.peek() !== ch('}')) this.pos++;
      const name = String.fromCodePoint(...this.cps.slice(start, this.pos));
      if (!CATEGORIES.has(name)) {
        this.pos = start;
        this.error(`\\${String.fromCodePoint(c)}{${name}} isn't a Unicode general category I-Regexp has`);
      }
      this.expect('}');
      const pred = inCategory(name);
      return c === ch('p') ? pred : (x: number) => !pred(x);
    }
    const lit = c === undefined ? undefined : SINGLE_ESCAPES.get(String.fromCodePoint(c));
    if (lit === undefined) this.error(`\\${c === undefined ? '' : String.fromCodePoint(c)} isn't an I-Regexp escape`);
    this.pos++;
    return single ? lit : (x: number) => x === lit;
  }

  /** CCchar: one character in a class, raw or a SingleCharEsc. */
  classChar(): number {
    const c = this.peek();
    if (c === ch('\\')) {
      if (this.peek(1) === ch('p') || this.peek(1) === ch('P')) this.error('a category can\'t be part of a range');
      return this.escape(true);
    }
    if (c === undefined || !isClassChar(c)) this.error(`${show(c)} must be escaped in a character class`);
    this.pos++;
    return c;
  }

  /** charClassExpr = "[" [ "^" ] ( "-" / CCE1 ) *CCE1 [ "-" ] "]", but never `[^]`. */
  classExpr(): Pred {
    this.expect('[');
    if (this.peek() === ch('^') && this.peek(1) === ch(']')) this.error('[^] isn\'t allowed');
    let negated = false;
    if (this.peek() === ch('^')) {
      negated = true;
      this.pos++;
    }
    const preds: Pred[] = [];
    const dash = ch('-');
    if (this.peek() === dash) {
      this.pos++;
      preds.push((x) => x === dash);
    } else {
      preds.push(this.cce1());
    }
    while (this.peek() !== ch(']')) {
      if (this.peek() === dash) {
        if (this.peek(1) !== ch(']')) this.error('a - in a character class is first, last or in a range');
        this.pos++;
        preds.push((x) => x === dash);
        break;
      }
      preds.push(this.cce1());
    }
    this.expect(']');
    return negated ? (x) => !preds.some((p) => p(x)) : (x) => preds.some((p) => p(x));
  }

  /** CCE1 = ( CCchar [ "-" CCchar ] ) / charClassEsc */
  cce1(): Pred {
    if (this.peek() === ch('\\') && (this.peek(1) === ch('p') || this.peek(1) === ch('P'))) return this.escape(false);
    const start = this.pos;
    const lo = this.classChar();
    if (this.peek() !== ch('-') || this.peek(1) === ch(']')) return (x) => x === lo;
    this.pos++;
    const hi = this.classChar();
    if (hi < lo) {
      this.pos = start;
      this.error('a range in a character class ends before it starts');
    }
    return (x) => x >= lo && x <= hi;
  }
}

/**
 * 03 §5.1: how many atoms a node has, written out. A character or class
 * counts 1, a group the sum of what's in it, every branch included, but at
 * least 1, and a quantified atom its count times 1 for `?`, `*` and `+`, n
 * for `{n}`, n + 1 for `{n,}` and m for `{n,m}`.
 */
function atomCount(n: Node): number {
  switch (n.t) {
    case 'char':
      return 1;
    case 'seq':
      return n.items.reduce((sum, x) => sum + atomCount(x), 0);
    case 'alt':
      return n.alts.reduce((sum, x) => sum + atomCount(x), 0);
    case 'group':
      return Math.max(1, atomCount(n.node));
    case 'rep': {
      const inner = atomCount(n.node);
      if (inner === 0) return 0;
      const copies = !n.range ? 1 : n.max === Infinity ? n.min + 1 : n.max;
      return inner * copies;
    }
  }
}

function hasRange(n: Node): boolean {
  switch (n.t) {
    case 'char':
      return false;
    case 'rep':
      return n.range || hasRange(n.node);
    case 'group':
      return hasRange(n.node);
    case 'seq':
      return n.items.some(hasRange);
    case 'alt':
      return n.alts.some(hasRange);
  }
}

// ---------------------------------------------------------------------------
// A Thompson NFA, simulated over code points (as a Pike VM without captures).

class Nfa {
  /** A state that consumes a character: the class it takes, and the state after it. */
  readonly tests: (Pred | undefined)[] = [];
  readonly next: number[] = [];
  /** Moves that consume nothing. */
  readonly eps: number[][] = [];
  accept = -1;

  state(): number {
    this.tests.push(undefined);
    this.next.push(-1);
    this.eps.push([]);
    return this.tests.length - 1;
  }

  /** Build a node's states, a fresh copy each call, and return where they start and end. */
  build(n: Node): { s: number; e: number } {
    switch (n.t) {
      case 'char': {
        const s = this.state();
        const e = this.state();
        this.tests[s] = n.pred;
        this.next[s] = e;
        return { s, e };
      }
      case 'group':
        return this.build(n.node);
      case 'seq': {
        const s = this.state();
        let e = s;
        for (const item of n.items) {
          const f = this.build(item);
          this.eps[e]!.push(f.s);
          e = f.e;
        }
        return { s, e };
      }
      case 'alt': {
        const s = this.state();
        const e = this.state();
        for (const a of n.alts) {
          const f = this.build(a);
          this.eps[s]!.push(f.s);
          this.eps[f.e]!.push(e);
        }
        return { s, e };
      }
      case 'rep': {
        // What counts 0 atoms, such as `a{0}`, matches only the empty string, however often it repeats.
        if (atomCount(n.node) === 0) return this.build({ t: 'seq', items: [] });
        // n copies, then m - n optional ones, or a loop when there's no maximum.
        const s = this.state();
        let e = s;
        for (let i = 0; i < n.min; i++) {
          const f = this.build(n.node);
          this.eps[e]!.push(f.s);
          e = f.e;
        }
        if (n.max === Infinity) {
          const f = this.build(n.node);
          const end = this.state();
          this.eps[e]!.push(f.s, end);
          this.eps[f.e]!.push(f.s, end);
          return { s, e: end };
        }
        const end = this.state();
        for (let i = n.min; i < n.max; i++) {
          const f = this.build(n.node);
          this.eps[e]!.push(f.s, end);
          e = f.e;
        }
        this.eps[e]!.push(end);
        return { s, e: end };
      }
    }
  }
}

/** A checked, compiled pattern. */
export interface Pattern {
  readonly source: string;
  /** How many atoms it has, written out (03 §5.1): at most 256. */
  readonly atoms: number;
  /** Does the whole string match? In time linear in its length. */
  matches(s: string): boolean;
}

const compiled = new Map<string, Pattern>();

/**
 * Check a pattern (03 §5.1): an I-Regexp (RFC 9485 §3) of at most 256
 * characters, with no range quantifier nested in another, no quantifier or
 * class range running backwards, and at most 256 atoms written out.
 * Throws `invalid:` saying why not.
 */
export function compilePattern(source: string): Pattern {
  const done = compiled.get(source);
  if (done) return done;
  if (!source.isWellFormed()) fail('invalid', 'pattern: lone surrogate');
  if ([...source].length > MAX_PATTERN_LENGTH) fail('invalid', `pattern: more than ${MAX_PATTERN_LENGTH} characters`);
  const p = new Parser(source);
  const ast = p.regexp();
  if (p.pos < p.cps.length) p.error(`unexpected ${show(p.peek())}`);
  const atoms = atomCount(ast);
  if (atoms > MAX_ATOMS) fail('invalid', `pattern: written out, it has ${atoms > 1e9 ? 'billions of' : atoms} atoms, more than ${MAX_ATOMS}`);

  const nfa = new Nfa();
  const f = nfa.build(ast);
  nfa.accept = f.e;
  const start = f.s;
  const size = nfa.tests.length;

  const pattern: Pattern = {
    source,
    atoms,
    matches(s: string): boolean {
      // Each state is in a set at most once per step, so a step costs at most the number of states.
      const mark = new Int32Array(size).fill(-1);
      let current: number[] = [];
      const add = (list: number[], from: number, step: number) => {
        const stack = [from];
        while (stack.length > 0) {
          const x = stack.pop()!;
          if (mark[x] === step) continue;
          mark[x] = step;
          if (nfa.tests[x]) list.push(x);
          else if (x === nfa.accept) list.push(x);
          for (const y of nfa.eps[x]!) if (mark[y] !== step) stack.push(y);
        }
      };
      add(current, start, 0);
      let step = 0;
      for (const c of s) {
        const cp = c.codePointAt(0)!;
        step++;
        const nextList: number[] = [];
        for (const x of current) {
          const t = nfa.tests[x];
          if (t && t(cp)) add(nextList, nfa.next[x]!, step);
        }
        current = nextList;
        if (current.length === 0) return false;
      }
      return current.includes(nfa.accept);
    },
  };
  compiled.set(source, pattern);
  return pattern;
}

/** Is this a pattern 03 §5.1 allows? */
export function isPattern(x: unknown): x is string {
  try {
    compilePattern(x as string);
    return typeof x === 'string';
  } catch {
    return false;
  }
}
