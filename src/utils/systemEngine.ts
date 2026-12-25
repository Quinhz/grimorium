import type {
  Character,
  CustomCharacterData,
  CustomListEntry,
  CustomSystemSchema,
  SystemBlockDef,
  SystemSectionDef,
  SystemTabDef,
} from '../types';

/**
 * Safe, zero-eval AST formula, conditional visibility, and dice expression engine
 * for custom RPG systems (v1 and v2).
 *
 * Security & Stability Guarantees:
 * - Zero eval(), Function(), or dynamic code execution.
 * - Bounded token count & AST depth to prevent pathological/recursive hangs.
 * - Topological dependency sorting with explicit cycle detection for derived stats.
 * - Prototype-safe lookups (Object.create(null) / own-property guards).
 */

const MAX_TOKENS = 400;
const MAX_DEPTH = 40;
const MAX_DICE_QTY = 100;
const MAX_DICE_SIDES = 1000;

export type ScalarValue = number | string | boolean;

export interface SystemEvalContext {
  vars: Map<string, ScalarValue>; // lowercased key -> value
  lists: Map<string, CustomListEntry[]>; // lowercased key -> entries
  derived: Record<string, { value: ScalarValue; error?: string }>;
  resourceMaxes: Record<string, number>;
  skillTotals: Record<string, number>;
  trackerMaxes: Record<string, number>;
}

export interface ValidationIssue {
  level: 'error' | 'warning';
  location: string;
  message: string;
}

export interface DiceEvalResult {
  total: number;
  rolls: number[];
  keptRolls: number[];
  sides: number;
  qty: number;
  mod: number;
  hasDice: boolean;
  summary: string;
  detailText: string;
  error?: string;
}

/* ---------- Tokenizer ---------- */

type TokenType =
  | 'num'
  | 'str'
  | 'bool'
  | 'id'
  | 'dice'
  | 'op'
  | 'lparen'
  | 'rparen'
  | 'comma'
  | 'qmark'
  | 'colon';

interface Token {
  type: TokenType;
  value: string;
  raw?: string;
}

const RESERVED_DICE_PREFIX = /^(\d+)d(\d+)(?:(kh|kl)(\d+))?$/i;

function tokenize(input: string): Token[] {
  const tokens: Token[] = [];
  let i = 0;
  const len = input.length;

  while (i < len) {
    if (tokens.length >= MAX_TOKENS) {
      throw new Error('Expressão excedeu o limite máximo de tamanho.');
    }
    const ch = input[i];

    // Whitespace
    if (/\s/.test(ch)) {
      i++;
      continue;
    }

    // Two-char operators
    const two = input.slice(i, i + 2);
    if (two === '==' || two === '!=' || two === '<=' || two === '>=' || two === '&&' || two === '||') {
      tokens.push({ type: 'op', value: two });
      i += 2;
      continue;
    }

    // Single-char punctuation/operators
    if (ch === '(') {
      tokens.push({ type: 'lparen', value: '(' });
      i++;
      continue;
    }
    if (ch === ')') {
      tokens.push({ type: 'rparen', value: ')' });
      i++;
      continue;
    }
    if (ch === ',') {
      tokens.push({ type: 'comma', value: ',' });
      i++;
      continue;
    }
    if (ch === '?') {
      tokens.push({ type: 'qmark', value: '?' });
      i++;
      continue;
    }
    if (ch === ':') {
      tokens.push({ type: 'colon', value: ':' });
      i++;
      continue;
    }
    if ('+-*/%^<>!'.includes(ch)) {
      tokens.push({ type: 'op', value: ch });
      i++;
      continue;
    }

    // String literals "..." or '...'
    if (ch === '"' || ch === "'") {
      const quote = ch;
      i++;
      let str = '';
      let closed = false;
      while (i < len) {
        if (input[i] === '\\' && i + 1 < len) {
          str += input[i + 1];
          i += 2;
          continue;
        }
        if (input[i] === quote) {
          closed = true;
          i++;
          break;
        }
        str += input[i];
        i++;
      }
      if (!closed) {
        throw new Error('Texto entre aspas não foi fechado.');
      }
      tokens.push({ type: 'str', value: str });
      continue;
    }

    // Numbers & NdM dice literals (e.g. 1d6, 2d20kh1, 4d6kl1)
    if (/[0-9]/.test(ch) || (ch === '.' && /[0-9]/.test(input[i + 1] || ''))) {
      let start = i;
      while (i < len && /[0-9.]/.test(input[i])) i++;
      // Check if followed immediately by d<digits>[kh|kl<digits>]
      if (i < len && (input[i] === 'd' || input[i] === 'D') && /[0-9]/.test(input[i + 1] || '')) {
        i++; // consume 'd'
        while (i < len && /[0-9]/.test(input[i])) i++;
        const k2 = input.slice(i, i + 2).toLowerCase();
        if ((k2 === 'kh' || k2 === 'kl') && /[0-9]/.test(input[i + 2] || '')) {
          i += 2;
          while (i < len && /[0-9]/.test(input[i])) i++;
        }
        const rawDice = input.slice(start, i);
        if (!RESERVED_DICE_PREFIX.test(rawDice)) {
          throw new Error(`Notação de dado inválida: ${rawDice}`);
        }
        tokens.push({ type: 'dice', value: rawDice.toLowerCase(), raw: rawDice });
        continue;
      }
      const numStr = input.slice(start, i);
      if (Number.isNaN(Number(numStr))) {
        throw new Error(`Número inválido: ${numStr}`);
      }
      tokens.push({ type: 'num', value: numStr });
      continue;
    }

    // Dynamic dice literal starting with d<N> (e.g. d20 -> 1d20)
    if ((ch === 'd' || ch === 'D') && /[0-9]/.test(input[i + 1] || '')) {
      const prev = tokens[tokens.length - 1];
      if (!prev || prev.type === 'op' || prev.type === 'lparen' || prev.type === 'comma' || prev.type === 'qmark' || prev.type === 'colon') {
        const start = i;
        i++;
        while (i < len && /[0-9]/.test(input[i])) i++;
        const k2 = input.slice(i, i + 2).toLowerCase();
        if ((k2 === 'kh' || k2 === 'kl') && /[0-9]/.test(input[i + 2] || '')) {
          i += 2;
          while (i < len && /[0-9]/.test(input[i])) i++;
        }
        const rawDice = `1${input.slice(start, i)}`;
        tokens.push({ type: 'dice', value: rawDice.toLowerCase(), raw: input.slice(start, i) });
        continue;
      }
    }

    // Identifiers (@VAR, FOR, NIVEL, inventario.peso, etc.)
    if (ch === '@' || /[\p{L}_]/u.test(ch)) {
      const start = i;
      if (ch === '@') i++;
      if (i >= len || !/[\p{L}0-9_]/u.test(input[i])) {
        throw new Error('Identificador vazio após "@".');
      }
      while (i < len && /[\p{L}0-9_.]/u.test(input[i])) {
        i++;
      }
      let word = input.slice(start, i);
      const clean = word.startsWith('@') ? word.slice(1) : word;
      const lower = clean.toLowerCase();
      if (!word.startsWith('@') && (lower === 'true' || lower === 'false')) {
        tokens.push({ type: 'bool', value: lower });
      } else if (!word.startsWith('@') && (lower === 'e' || lower === 'and')) {
        tokens.push({ type: 'op', value: '&&' });
      } else if (!word.startsWith('@') && (lower === 'ou' || lower === 'or')) {
        tokens.push({ type: 'op', value: '||' });
      } else {
        tokens.push({ type: 'id', value: clean, raw: word });
      }
      continue;
    }

    throw new Error(`Caractere inesperado na fórmula: "${ch}"`);
  }

  return tokens;
}

/* ---------- AST Nodes ---------- */

type AstNode =
  | { kind: 'lit'; value: ScalarValue }
  | { kind: 'var'; name: string }
  | { kind: 'dice'; qtyExpr: AstNode; sides: number; keepMode?: 'kh' | 'kl'; keepCount?: number; compareOp?: '>=' | '<=' | '>' | '<'; compareVal?: AstNode }
  | { kind: 'unary'; op: '!' | '-' | '+'; expr: AstNode }
  | { kind: 'binary'; op: string; left: AstNode; right: AstNode }
  | { kind: 'ternary'; cond: AstNode; whenTrue: AstNode; whenFalse: AstNode }
  | { kind: 'call'; fn: string; args: AstNode[] };

/* ---------- Recursive Descent Parser ---------- */

function parseTokens(tokens: Token[]): AstNode {
  if (tokens.length === 0) {
    return { kind: 'lit', value: 0 };
  }
  let pos = 0;
  let depth = 0;

  const peek = () => tokens[pos];
  const consume = () => tokens[pos++];

  const guardDepth = <T,>(fn: () => T): T => {
    depth++;
    if (depth > MAX_DEPTH) {
      throw new Error('Fórmula muito aninhada.');
    }
    try {
      return fn();
    } finally {
      depth--;
    }
  };

  const parseTernary = (): AstNode =>
    guardDepth(() => {
      const cond = parseOr();
      if (peek()?.type === 'qmark') {
        consume();
        const whenTrue = parseTernary();
        if (peek()?.type !== 'colon') {
          throw new Error('Operador ternário "?" espera ":".');
        }
        consume();
        const whenFalse = parseTernary();
        return { kind: 'ternary', cond, whenTrue, whenFalse };
      }
      return cond;
    });

  const parseOr = (): AstNode => {
    let left = parseAnd();
    while (peek()?.type === 'op' && peek()?.value === '||') {
      consume();
      const right = parseAnd();
      left = { kind: 'binary', op: '||', left, right };
    }
    return left;
  };

  const parseAnd = (): AstNode => {
    let left = parseEquality();
    while (peek()?.type === 'op' && peek()?.value === '&&') {
      consume();
      const right = parseEquality();
      left = { kind: 'binary', op: '&&', left, right };
    }
    return left;
  };

  const parseEquality = (): AstNode => {
    let left = parseComparison();
    while (peek()?.type === 'op' && (peek()?.value === '==' || peek()?.value === '!=')) {
      const op = consume().value;
      const right = parseComparison();
      left = { kind: 'binary', op, left, right };
    }
    return left;
  };

  const parseComparison = (): AstNode => {
    let left = parseAddSub();
    while (
      peek()?.type === 'op' &&
      (peek()?.value === '<' ||
        peek()?.value === '<=' ||
        peek()?.value === '>' ||
        peek()?.value === '>=')
    ) {
      const op = consume().value;
      const right = parseAddSub();
      left = { kind: 'binary', op, left, right };
    }
    return left;
  };

  const parseAddSub = (): AstNode => {
    let left = parseMulDiv();
    while (peek()?.type === 'op' && (peek()?.value === '+' || peek()?.value === '-')) {
      const op = consume().value;
      const right = parseMulDiv();
      left = { kind: 'binary', op, left, right };
    }
    return left;
  };

  const parseMulDiv = (): AstNode => {
    let left = parsePow();
    while (
      peek()?.type === 'op' &&
      (peek()?.value === '*' || peek()?.value === '/' || peek()?.value === '%')
    ) {
      const op = consume().value;
      const right = parsePow();
      left = { kind: 'binary', op, left, right };
    }
    return left;
  };

  const parsePow = (): AstNode => {
    let left = parseUnary();
    if (peek()?.type === 'op' && peek()?.value === '^') {
      consume();
      const right = parsePow();
      return { kind: 'binary', op: '^', left, right };
    }
    return left;
  };

  const parseUnary = (): AstNode =>
    guardDepth(() => {
      const tok = peek();
      if (tok?.type === 'op' && (tok.value === '!' || tok.value === '-' || tok.value === '+')) {
        consume();
        return { kind: 'unary', op: tok.value as '!' | '-' | '+', expr: parseUnary() };
      }
      return parsePostfixDice();
    });

  const parsePostfixDice = (): AstNode => {
    const base = parsePrimary();
    // Support "(FOR + DES)d6" or "(FOR)d10kh1" -> followed by id starting with d<digits>
    const next = peek();
    if (next?.type === 'id') {
      const m = next.value.match(/^d(\d+)(?:(kh|kl)(\d+))?$/i);
      if (m) {
        consume();
        return {
          kind: 'dice',
          qtyExpr: base,
          sides: Number(m[1]),
          keepMode: m[2] ? (m[2].toLowerCase() as 'kh' | 'kl') : undefined,
          keepCount: m[3] ? Number(m[3]) : undefined,
        };
      }
    }
    return base;
  };

  const parsePrimary = (): AstNode =>
    guardDepth(() => {
      const tok = peek();
      if (!tok) {
        throw new Error('Expressão incompleta.');
      }

      if (tok.type === 'num') {
        consume();
        return { kind: 'lit', value: Number(tok.value) };
      }

      if (tok.type === 'str') {
        consume();
        return { kind: 'lit', value: tok.value };
      }

      if (tok.type === 'bool') {
        consume();
        return { kind: 'lit', value: tok.value === 'true' };
      }

      if (tok.type === 'dice') {
        consume();
        const m = tok.value.match(RESERVED_DICE_PREFIX);
        if (!m) throw new Error(`Dado inválido: ${tok.value}`);
        const node: AstNode = {
          kind: 'dice',
          qtyExpr: { kind: 'lit', value: Number(m[1]) },
          sides: Number(m[2]),
          keepMode: m[3] ? (m[3].toLowerCase() as 'kh' | 'kl') : undefined,
          keepCount: m[4] ? Number(m[4]) : undefined,
        };
        return node;
      }

      if (tok.type === 'id') {
        consume();
        // Function call?
        if (peek()?.type === 'lparen') {
          consume();
          const args: AstNode[] = [];
          if (peek()?.type !== 'rparen') {
            args.push(parseTernary());
            while (peek()?.type === 'comma') {
              consume();
              args.push(parseTernary());
            }
          }
          if (peek()?.type !== 'rparen') {
            throw new Error(`Faltou fechar ")" na função ${tok.value}().`);
          }
          consume();
          return { kind: 'call', fn: tok.value.toLowerCase(), args };
        }
        return { kind: 'var', name: tok.value };
      }

      if (tok.type === 'lparen') {
        consume();
        const expr = parseTernary();
        if (peek()?.type !== 'rparen') {
          throw new Error('Faltou fechar parêntese ")".');
        }
        consume();
        return expr;
      }

      throw new Error(`Símbolo inesperado: "${tok.value}"`);
    });

  const ast = parseTernary();
  if (pos < tokens.length) {
    throw new Error(`Trecho extra não reconhecido após "${tokens[pos].value}".`);
  }
  return ast;
}

/* ---------- AST Inspection Helpers ---------- */

export function formulaContainsDice(expr: string | undefined): boolean {
  if (!expr || !expr.trim()) return false;
  try {
    const tokens = tokenize(expr);
    if (tokens.some((t) => t.type === 'dice')) return true;
    const ast = parseTokens(tokens);
    const hasDiceNode = (n: AstNode): boolean => {
      switch (n.kind) {
        case 'dice':
          return true;
        case 'unary':
          return hasDiceNode(n.expr);
        case 'binary':
          return hasDiceNode(n.left) || hasDiceNode(n.right);
        case 'ternary':
          return hasDiceNode(n.cond) || hasDiceNode(n.whenTrue) || hasDiceNode(n.whenFalse);
        case 'call':
          return n.args.some(hasDiceNode);
        default:
          return false;
      }
    };
    return hasDiceNode(ast);
  } catch {
    return false;
  }
}

export function extractFormulaDependencies(expr: string | undefined): string[] {
  if (!expr || !expr.trim()) return [];
  try {
    const ast = parseTokens(tokenize(expr));
    const deps = new Set<string>();
    const walk = (n: AstNode) => {
      switch (n.kind) {
        case 'var':
          deps.add(n.name.toLowerCase());
          break;
        case 'dice':
          walk(n.qtyExpr);
          break;
        case 'unary':
          walk(n.expr);
          break;
        case 'binary':
          walk(n.left);
          walk(n.right);
          break;
        case 'ternary':
          walk(n.cond);
          walk(n.whenTrue);
          walk(n.whenFalse);
          break;
        case 'call':
          n.args.forEach(walk);
          break;
      }
    };
    walk(ast);
    return Array.from(deps);
  } catch {
    return [];
  }
}

export function validateFormulaSyntax(expr: string | undefined): string | null {
  if (!expr || !expr.trim()) return null;
  try {
    parseTokens(tokenize(expr));
    return null;
  } catch (err) {
    return err instanceof Error ? err.message : 'Fórmula inválida.';
  }
}

/* ---------- AST Evaluation ---------- */

function toNum(v: ScalarValue): number {
  if (typeof v === 'number') return Number.isFinite(v) ? v : 0;
  if (typeof v === 'boolean') return v ? 1 : 0;
  const trimmed = String(v).trim();
  if (!trimmed) return 0;
  const parsed = Number(trimmed);
  return Number.isFinite(parsed) ? parsed : 0;
}

function toBool(v: ScalarValue): boolean {
  if (typeof v === 'boolean') return v;
  if (typeof v === 'number') return v !== 0 && !Number.isNaN(v);
  const s = String(v).trim().toLowerCase();
  if (!s || s === '0' || s === 'false' || s === 'não' || s === 'nao') return false;
  return true;
}

interface RollAccumulator {
  rolls: number[];
  keptRolls: number[];
  primarySides: number;
  primaryQty: number;
  hasDice: boolean;
  partsText: string[];
}

function evalAstNode(
  node: AstNode,
  ctx: SystemEvalContext,
  rollAcc: RollAccumulator | null
): ScalarValue {
  switch (node.kind) {
    case 'lit':
      return node.value;

    case 'var': {
      const k = node.name.toLowerCase();
      if (ctx.vars.has(k)) {
        return ctx.vars.get(k)!;
      }
      // Support list.column dot-aggregation directly when written as @inventario.peso
      if (k.includes('.')) {
        const [listName, colName] = k.split('.', 2);
        const entries = ctx.lists.get(listName);
        if (entries) {
          let sum = 0;
          for (const e of entries) {
            if (colName === 'value') sum += toNum(e.value ?? 0);
            else if (e.fields && Object.prototype.hasOwnProperty.call(e.fields, colName)) {
              sum += toNum(e.fields[colName]);
            } else if (e.fields) {
              const matchedKey = Object.keys(e.fields).find(
                (fk) => fk.toLowerCase() === colName
              );
              if (matchedKey) sum += toNum(e.fields[matchedKey]);
            }
          }
          return Math.round(sum * 100) / 100;
        }
      }
      return 0;
    }

    case 'dice': {
      const qty = Math.max(1, Math.min(MAX_DICE_QTY, Math.floor(toNum(evalAstNode(node.qtyExpr, ctx, rollAcc)))));
      const sides = Math.max(2, Math.min(MAX_DICE_SIDES, Math.floor(node.sides)));

      if (!rollAcc) {
        // Deterministic context (e.g., if user writes "1d6 + 6" inside a resource formula):
        // Estimate average deterministic roll (floor((sides + 1)/2) * keepCount) cleanly without crashing!
        const avgPerDie = (sides + 1) / 2;
        const kept = node.keepCount ? Math.min(qty, Math.max(1, node.keepCount)) : qty;
        return Math.floor(avgPerDie * kept);
      }

      const rolled: number[] = [];
      for (let i = 0; i < qty; i++) {
        rolled.push(Math.floor(Math.random() * sides) + 1);
      }
      let kept = [...rolled];
      if (node.keepMode && node.keepCount) {
        const take = Math.max(1, Math.min(qty, node.keepCount));
        const sorted = [...rolled].sort((a, b) =>
          node.keepMode === 'kh' ? b - a : a - b
        );
        kept = sorted.slice(0, take);
      }
      rollAcc.hasDice = true;
      rollAcc.rolls.push(...rolled);
      rollAcc.keptRolls.push(...kept);
      if (rollAcc.primaryQty === 0) {
        rollAcc.primaryQty = qty;
        rollAcc.primarySides = sides;
      }
      const keepTag = node.keepMode ? `${node.keepMode}${node.keepCount}` : '';
      rollAcc.partsText.push(`${qty}d${sides}${keepTag}[${rolled.join(',')}]`);
      return kept.reduce((acc, n) => acc + n, 0);
    }

    case 'unary': {
      const v = evalAstNode(node.expr, ctx, rollAcc);
      if (node.op === '!') return !toBool(v);
      if (node.op === '-') return -toNum(v);
      return toNum(v);
    }

    case 'binary': {
      if (node.op === '&&') {
        const l = evalAstNode(node.left, ctx, rollAcc);
        return toBool(l) ? toBool(evalAstNode(node.right, ctx, rollAcc)) : false;
      }
      if (node.op === '||') {
        const l = evalAstNode(node.left, ctx, rollAcc);
        return toBool(l) ? true : toBool(evalAstNode(node.right, ctx, rollAcc));
      }

      const l = evalAstNode(node.left, ctx, rollAcc);
      const r = evalAstNode(node.right, ctx, rollAcc);

      switch (node.op) {
        case '+':
          if (typeof l === 'string' && typeof r === 'string') return l + r;
          return toNum(l) + toNum(r);
        case '-':
          return toNum(l) - toNum(r);
        case '*':
          return toNum(l) * toNum(r);
        case '/': {
          const den = toNum(r);
          return den === 0 ? 0 : toNum(l) / den;
        }
        case '%': {
          const den = toNum(r);
          return den === 0 ? 0 : toNum(l) % den;
        }
        case '^':
          return Math.pow(toNum(l), toNum(r));
        case '==':
          if (typeof l === 'string' || typeof r === 'string') {
            return String(l).trim().toLowerCase() === String(r).trim().toLowerCase();
          }
          return toNum(l) === toNum(r);
        case '!=':
          if (typeof l === 'string' || typeof r === 'string') {
            return String(l).trim().toLowerCase() !== String(r).trim().toLowerCase();
          }
          return toNum(l) !== toNum(r);
        case '<':
          return toNum(l) < toNum(r);
        case '<=':
          return toNum(l) <= toNum(r);
        case '>':
          return toNum(l) > toNum(r);
        case '>=':
          return toNum(l) >= toNum(r);
        default:
          return 0;
      }
    }

    case 'ternary': {
      const c = evalAstNode(node.cond, ctx, rollAcc);
      return toBool(c)
        ? evalAstNode(node.whenTrue, ctx, rollAcc)
        : evalAstNode(node.whenFalse, ctx, rollAcc);
    }

    case 'call': {
      const fn = node.fn;
      if (fn === 'if' || fn === 'se') {
        const cond = node.args[0] ? evalAstNode(node.args[0], ctx, rollAcc) : false;
        if (toBool(cond)) {
          return node.args[1] ? evalAstNode(node.args[1], ctx, rollAcc) : 1;
        }
        return node.args[2] ? evalAstNode(node.args[2], ctx, rollAcc) : 0;
      }
      if (fn === 'floor' || fn === 'rounddown') {
        return Math.floor(toNum(node.args[0] ? evalAstNode(node.args[0], ctx, rollAcc) : 0));
      }
      if (fn === 'ceil' || fn === 'roundup') {
        return Math.ceil(toNum(node.args[0] ? evalAstNode(node.args[0], ctx, rollAcc) : 0));
      }
      if (fn === 'round') {
        return Math.round(toNum(node.args[0] ? evalAstNode(node.args[0], ctx, rollAcc) : 0));
      }
      if (fn === 'abs') {
        return Math.abs(toNum(node.args[0] ? evalAstNode(node.args[0], ctx, rollAcc) : 0));
      }
      if (fn === 'min') {
        if (node.args.length === 0) return 0;
        return Math.min(...node.args.map((a) => toNum(evalAstNode(a, ctx, rollAcc))));
      }
      if (fn === 'max') {
        if (node.args.length === 0) return 0;
        return Math.max(...node.args.map((a) => toNum(evalAstNode(a, ctx, rollAcc))));
      }
      if (fn === 'clamp') {
        const val = toNum(node.args[0] ? evalAstNode(node.args[0], ctx, rollAcc) : 0);
        const lo = toNum(node.args[1] ? evalAstNode(node.args[1], ctx, rollAcc) : 0);
        const hi = toNum(node.args[2] ? evalAstNode(node.args[2], ctx, rollAcc) : 0);
        return Math.max(lo, Math.min(hi, val));
      }
      if (fn === 'count') {
        const arg = node.args[0];
        if (arg?.kind === 'var') {
          return (ctx.lists.get(arg.name.toLowerCase()) || []).length;
        }
        if (arg) {
          const val = String(evalAstNode(arg, ctx, rollAcc)).toLowerCase();
          return (ctx.lists.get(val) || []).length;
        }
        return 0;
      }
      if (fn === 'sum') {
        const arg = node.args[0];
        if (arg?.kind === 'var') {
          return toNum(evalAstNode(arg, ctx, rollAcc));
        }
        return node.args.reduce((acc, a) => acc + toNum(evalAstNode(a, ctx, rollAcc)), 0);
      }
      if (fn === 'has') {
        const haystack = String(
          node.args[0] ? evalAstNode(node.args[0], ctx, rollAcc) : ''
        ).toLowerCase();
        const needle = String(
          node.args[1] ? evalAstNode(node.args[1], ctx, rollAcc) : ''
        )
          .trim()
          .toLowerCase();
        if (!needle) return false;
        const listEntries =
          node.args[0]?.kind === 'var'
            ? ctx.lists.get(node.args[0].name.toLowerCase())
            : undefined;
        if (listEntries) {
          return listEntries.some((e) => e.title.toLowerCase().includes(needle));
        }
        return haystack.includes(needle);
      }
      throw new Error(`Função desconhecida: ${fn}()`);
    }
  }
}

export function evaluateScalarFormula(
  formula: string | undefined,
  ctx: SystemEvalContext,
  fallback: ScalarValue = 0
): { value: ScalarValue; error?: string } {
  if (!formula || !formula.trim()) return { value: fallback };
  try {
    const ast = parseTokens(tokenize(formula));
    const res = evalAstNode(ast, ctx, null);
    if (typeof res === 'number') {
      if (!Number.isFinite(res)) return { value: fallback };
      return { value: Math.round(res * 100) / 100 };
    }
    return { value: res };
  } catch (err) {
    return {
      value: fallback,
      error: err instanceof Error ? err.message : 'Erro na fórmula.',
    };
  }
}

export function evaluateCondition(
  expr: string | undefined,
  ctx: SystemEvalContext,
  defaultVisible = true
): boolean {
  if (!expr || !expr.trim()) return defaultVisible;
  const res = evaluateScalarFormula(expr, ctx, defaultVisible);
  if (res.error) return defaultVisible;
  return toBool(res.value);
}

export function evaluateDiceExpression(
  expr: string,
  ctx: SystemEvalContext,
  labelPrefix?: string
): DiceEvalResult {
  const cleaned = (expr || '').trim();
  if (!cleaned) {
    return {
      total: 0,
      rolls: [],
      keptRolls: [],
      sides: 20,
      qty: 1,
      mod: 0,
      hasDice: false,
      summary: `${labelPrefix ? `${labelPrefix} · ` : ''}0`,
      detailText: '0',
      error: 'Expressão vazia.',
    };
  }

  try {
    const ast = parseTokens(tokenize(cleaned));
    const rollAcc: RollAccumulator = {
      rolls: [],
      keptRolls: [],
      primarySides: 0,
      primaryQty: 0,
      hasDice: false,
      partsText: [],
    };
    const rawTotal = evalAstNode(ast, ctx, rollAcc);
    const total = Math.round(toNum(rawTotal) * 100) / 100;

    if (!rollAcc.hasDice) {
      // Allow plain numeric roll or expression; wrap nicely
      const detail = `${cleaned} = ${total}`;
      return {
        total,
        rolls: [total],
        keptRolls: [total],
        sides: 20,
        qty: 1,
        mod: total,
        hasDice: false,
        summary: labelPrefix ? `${labelPrefix} · ${detail}` : detail,
        detailText: detail,
      };
    }

    const keptSum = rollAcc.keptRolls.reduce((a, b) => a + b, 0);
    const mod = Math.round((total - keptSum) * 100) / 100;
    const modStr = mod === 0 ? '' : mod > 0 ? `+${mod}` : String(mod);
    const diceDetail = rollAcc.partsText.join(' + ');
    const detailText = `${diceDetail}${modStr} = ${total}`;
    const summary = labelPrefix ? `${labelPrefix} · ${detailText}` : detailText;

    return {
      total,
      rolls: rollAcc.rolls,
      keptRolls: rollAcc.keptRolls,
      sides: rollAcc.primarySides || 20,
      qty: rollAcc.primaryQty || 1,
      mod,
      hasDice: true,
      summary,
      detailText,
    };
  } catch (err) {
    return {
      total: 0,
      rolls: [],
      keptRolls: [],
      sides: 20,
      qty: 1,
      mod: 0,
      hasDice: false,
      summary: `${labelPrefix ? `${labelPrefix} · ` : ''}Erro`,
      detailText: 'Erro na expressão',
      error: err instanceof Error ? err.message : 'Expressão inválida.',
    };
  }
}

/* ---------- Schema Block Extraction & Context Builder ---------- */

export function collectAllBlocks(schema: CustomSystemSchema): SystemBlockDef[] {
  if (schema.tabs && schema.tabs.length > 0) {
    const out: SystemBlockDef[] = [];
    for (const tab of schema.tabs) {
      for (const sec of tab.sections || []) {
        for (const blk of sec.blocks || []) {
          out.push(blk);
        }
      }
    }
    return out;
  }
  return [];
}

export function buildSystemContext(
  schema: CustomSystemSchema,
  cd: CustomCharacterData | undefined,
  character: Pick<Character, 'level' | 'name' | 'class'>
): SystemEvalContext {
  const vars = new Map<string, ScalarValue>();
  const lists = new Map<string, CustomListEntry[]>();

  const lvl = Math.max(1, Number(character.level) || 1);
  const archetype = cd?.archetype ?? character.class ?? '';
  vars.set('nivel', lvl);
  vars.set('level', lvl);
  vars.set('arquetipo', archetype);
  vars.set('classe', archetype);
  vars.set('nome', character.name || '');

  // Lists first so derived stats can use count(lista) or sum(lista.col)
  if (cd?.lists) {
    for (const [k, entries] of Object.entries(cd.lists)) {
      const lower = k.toLowerCase();
      const arr = Array.isArray(entries) ? entries : [];
      lists.set(lower, arr);
      vars.set(lower, arr.length);
    }
  }

  // Gather schema defaults & character values
  const blocks = collectAllBlocks(schema);
  const blockMap = new Map<string, SystemBlockDef>();
  for (const b of blocks) {
    if (b.key) blockMap.set(b.key.toLowerCase(), b);
  }

  // Legacy/synced attributes
  for (const a of schema.attributes || []) {
    const val = Number(cd?.attributes?.[a.key] ?? a.defaultValue ?? 0);
    vars.set(a.key.toLowerCase(), Number.isFinite(val) ? val : 0);
  }
  if (cd?.attributes) {
    for (const [k, v] of Object.entries(cd.attributes)) {
      vars.set(k.toLowerCase(), Number(v) || 0);
    }
  }

  // Fields & Toggles
  for (const b of blocks) {
    if (b.kind === 'attribute') {
      const val = Number(cd?.attributes?.[b.key] ?? b.defaultValue ?? 0);
      vars.set(b.key.toLowerCase(), Number.isFinite(val) ? val : 0);
    } else if (b.kind === 'field') {
      const k = b.key.toLowerCase();
      if (b.fieldType === 'checkbox') {
        const boolVal =
          cd?.toggles && Object.prototype.hasOwnProperty.call(cd.toggles, b.key)
            ? Boolean(cd.toggles[b.key])
            : cd?.fields?.[b.key] !== undefined
            ? cd.fields[b.key] === 'true' || cd.fields[b.key] === '1'
            : Boolean(b.defaultBool);
        vars.set(k, boolVal);
      } else if (b.fieldType === 'number') {
        const raw = cd?.fields?.[b.key] ?? b.defaultText ?? '0';
        vars.set(k, Number(raw) || 0);
      } else {
        const raw = cd?.fields?.[b.key] ?? b.defaultText ?? '';
        vars.set(k, raw);
      }
    } else if (b.kind === 'tracker') {
      const rawTracker = cd?.trackers?.[b.key];
      const count = Array.isArray(rawTracker)
        ? rawTracker.filter(Boolean).length
        : Number(rawTracker ?? b.defaultValue ?? 0);
      vars.set(b.key.toLowerCase(), Number.isFinite(count) ? count : 0);
    } else if (b.kind === 'list') {
      const entries = cd?.lists?.[b.key] || [];
      lists.set(b.key.toLowerCase(), entries);
      vars.set(b.key.toLowerCase(), entries.length);
    }
  }

  for (const f of schema.fields || []) {
    const k = f.key.toLowerCase();
    if (!vars.has(k)) {
      vars.set(k, cd?.fields?.[f.key] ?? '');
    }
  }

  if (cd?.toggles) {
    for (const [k, v] of Object.entries(cd.toggles)) {
      vars.set(k.toLowerCase(), Boolean(v));
    }
  }

  // Context object ready for topological derived resolution
  const ctx: SystemEvalContext = {
    vars,
    lists,
    derived: {},
    resourceMaxes: {},
    skillTotals: {},
    trackerMaxes: {},
  };

  // Topological evaluation of derived blocks (supports derived referencing other derived)
  const derivedBlocks = blocks.filter((b) => b.kind === 'derived');
  const derivedByKey = new Map<string, SystemBlockDef>();
  for (const db of derivedBlocks) {
    if (db.key) derivedByKey.set(db.key.toLowerCase(), db);
  }

  const state = new Map<string, 'visiting' | 'done'>();
  const resolveDerived = (keyLower: string) => {
    const st = state.get(keyLower);
    if (st === 'done') return;
    if (st === 'visiting') {
      const orig = derivedByKey.get(keyLower);
      if (orig) {
        ctx.derived[orig.key] = {
          value: 0,
          error: 'Referência circular entre fórmulas.',
        };
        ctx.vars.set(keyLower, 0);
      }
      return;
    }

    const blk = derivedByKey.get(keyLower);
    if (!blk) return;

    state.set(keyLower, 'visiting');
    const deps = extractFormulaDependencies(blk.formula);
    for (const dep of deps) {
      if (derivedByKey.has(dep) && dep !== keyLower) {
        resolveDerived(dep);
      } else if (dep === keyLower) {
        ctx.derived[blk.key] = {
          value: 0,
          error: 'Auto-referência circular na fórmula.',
        };
        ctx.vars.set(keyLower, 0);
        state.set(keyLower, 'done');
        return;
      }
    }

    if (!ctx.derived[blk.key]) {
      const res = evaluateScalarFormula(blk.formula, ctx, blk.defaultValue ?? 0);
      ctx.derived[blk.key] = res;
      ctx.vars.set(keyLower, res.value);
    }
    state.set(keyLower, 'done');
  };

  for (const db of derivedBlocks) {
    if (db.key) resolveDerived(db.key.toLowerCase());
  }

  // Skills: make skill totals available both by key & skill name
  const skillBlocks = blocks.filter((b) => b.kind === 'skill');
  if (skillBlocks.length > 0) {
    for (const sb of skillBlocks) {
      const rawVal = Number(cd?.skills?.[sb.label] ?? cd?.skills?.[sb.key] ?? sb.defaultValue ?? 0);
      let total = rawVal;
      if (sb.formula && sb.formula.trim()) {
        const res = evaluateScalarFormula(sb.formula, ctx, rawVal);
        total = toNum(res.value);
      } else if (sb.attributeKey) {
        const attrVal = toNum(ctx.vars.get(sb.attributeKey.toLowerCase()) ?? 0);
        total = rawVal + attrVal;
      }
      ctx.skillTotals[sb.key] = Math.round(total * 100) / 100;
      ctx.skillTotals[sb.label] = ctx.skillTotals[sb.key];
      if (sb.key) {
        ctx.vars.set(sb.key.toLowerCase(), ctx.skillTotals[sb.key]);
        ctx.vars.set(`${sb.key.toLowerCase()}_val`, rawVal);
      }
      if (sb.label) {
        ctx.vars.set(sb.label.toLowerCase(), ctx.skillTotals[sb.key]);
      }
    }
  } else {
    for (const sk of schema.skills || []) {
      const rawVal = Number(cd?.skills?.[sk.name] ?? sk.defaultValue ?? 0);
      ctx.skillTotals[sk.name] = rawVal;
      ctx.vars.set(sk.name.toLowerCase(), rawVal);
      ctx.vars.set(`${sk.name.toLowerCase()}_val`, rawVal);
    }
  }

  // Resources: evaluate max formula & expose current + max
  const resourceBlocks = blocks.filter((b) => b.kind === 'resource');
  if (resourceBlocks.length > 0) {
    for (const rb of resourceBlocks) {
      const baseMax = toNum(
        evaluateScalarFormula(rb.formula, ctx, rb.defaultMax ?? 10).value
      );
      const st = cd?.resources?.[rb.key];
      const totalMax = baseMax + Number(st?.maxBonus || 0);
      const current = st?.current ?? totalMax;
      ctx.resourceMaxes[rb.key] = Math.round(baseMax * 100) / 100;
      ctx.vars.set(rb.key.toLowerCase(), current);
      ctx.vars.set(`${rb.key.toLowerCase()}_max`, totalMax);
    }
  } else {
    for (const r of schema.resources || []) {
      const baseMax = toNum(
        evaluateScalarFormula(r.formula, ctx, r.defaultMax ?? 10).value
      );
      const st = cd?.resources?.[r.key];
      const totalMax = baseMax + Number(st?.maxBonus || 0);
      const current = st?.current ?? totalMax;
      ctx.resourceMaxes[r.key] = Math.round(baseMax * 100) / 100;
      ctx.vars.set(r.key.toLowerCase(), current);
      ctx.vars.set(`${r.key.toLowerCase()}_max`, totalMax);
    }
  }

  // Tracker dynamic maxes
  for (const tb of blocks) {
    if (tb.kind === 'tracker') {
      const base = Math.max(1, Math.min(24, tb.max || 6));
      const evaluated = tb.maxFormula
        ? Math.max(1, Math.min(24, Math.floor(toNum(evaluateScalarFormula(tb.maxFormula, ctx, base).value))))
        : base;
      ctx.trackerMaxes[tb.key] = evaluated;
    }
  }

  return ctx;
}

/* ---------- Schema Validation ---------- */

export function validateSystemSchema(schema: CustomSystemSchema): ValidationIssue[] {
  const issues: ValidationIssue[] = [];
  const tabs: SystemTabDef[] = schema.tabs || [];
  const seenKeys = new Map<string, string>();
  const derivedGraph = new Map<string, string[]>();

  const checkKey = (key: string, location: string) => {
    const clean = key.trim();
    if (!clean) {
      issues.push({
        level: 'error',
        location,
        message: 'A chave (identificador) do bloco não pode ficar vazia.',
      });
      return;
    }
    if (!/^[\p{L}_][\p{L}0-9_]*$/u.test(clean)) {
      issues.push({
        level: 'warning',
        location,
        message: `Chave "${clean}" contém espaços ou símbolos; use letras, números e "_" para referenciar em fórmulas (ex: FOR_MOD).`,
      });
    }
    const lower = clean.toLowerCase();
    if (seenKeys.has(lower)) {
      issues.push({
        level: 'warning',
        location,
        message: `Chave "${clean}" duplicada (já usada em ${seenKeys.get(lower)}).`,
      });
    } else {
      seenKeys.set(lower, location);
    }
  };

  for (const tab of tabs) {
    const tabLoc = `Aba "${tab.label || tab.id}"`;
    const tabVisErr = validateFormulaSyntax(tab.visibleIf);
    if (tabVisErr) {
      issues.push({ level: 'error', location: tabLoc, message: `Condição visibleIf: ${tabVisErr}` });
    }

    for (const sec of tab.sections || []) {
      const secLoc = `${tabLoc} › ${sec.title || 'Seção'}`;
      const secVisErr = validateFormulaSyntax(sec.visibleIf);
      if (secVisErr) {
        issues.push({ level: 'error', location: secLoc, message: `Condição visibleIf: ${secVisErr}` });
      }

      for (const blk of sec.blocks || []) {
        const blkLoc = `${secLoc} › ${blk.label || blk.key || blk.kind}`;
        if (blk.kind !== 'note' || blk.key) {
          checkKey(blk.key, blkLoc);
        }

        const fErr = validateFormulaSyntax(blk.formula);
        if (fErr) {
          issues.push({ level: 'error', location: blkLoc, message: `Fórmula: ${fErr}` });
        }
        const mErr = validateFormulaSyntax(blk.maxFormula);
        if (mErr) {
          issues.push({ level: 'error', location: blkLoc, message: `Máximo: ${mErr}` });
        }
        const rErr = validateFormulaSyntax(blk.rollFormula);
        if (rErr) {
          issues.push({ level: 'error', location: blkLoc, message: `Rolagem: ${rErr}` });
        }
        const vErr = validateFormulaSyntax(blk.visibleIf);
        if (vErr) {
          issues.push({ level: 'error', location: blkLoc, message: `Visibilidade: ${vErr}` });
        }

        if (blk.kind === 'derived' && blk.key) {
          derivedGraph.set(blk.key.toLowerCase(), extractFormulaDependencies(blk.formula));
        }
      }
    }
  }

  for (const sc of schema.diceShortcuts || []) {
    const loc = `Atalho "${sc.label || 'Rolagem'}"`;
    if (sc.expression) {
      const err = validateFormulaSyntax(sc.expression);
      if (err) issues.push({ level: 'error', location: loc, message: err });
    } else if (sc.modFormula) {
      const err = validateFormulaSyntax(sc.modFormula);
      if (err) issues.push({ level: 'error', location: loc, message: `Modificador: ${err}` });
    }
  }

  // Cycle detection across derived graph
  const visitState = new Map<string, 'visiting' | 'done'>();
  const dfsCycle = (node: string, trail: string[]) => {
    const st = visitState.get(node);
    if (st === 'done') return;
    if (st === 'visiting') {
      issues.push({
        level: 'error',
        location: `Derivado "${node}"`,
        message: `Ciclo detectado entre fórmulas: ${[...trail, node].join(' → ')}.`,
      });
      return;
    }
    visitState.set(node, 'visiting');
    const deps = derivedGraph.get(node) || [];
    for (const d of deps) {
      if (derivedGraph.has(d)) dfsCycle(d, [...trail, node]);
    }
    visitState.set(node, 'done');
  };
  for (const k of derivedGraph.keys()) {
    dfsCycle(k, []);
  }

  return issues;
}

/* ---------- Prototype Pollution & Unsafe JSON Sanitizer ---------- */

export function sanitizeJsonValue(val: unknown, depth = 0): unknown {
  if (depth > 18) return undefined;
  if (val === null || typeof val === 'string' || typeof val === 'number' || typeof val === 'boolean') {
    return val;
  }
  if (Array.isArray(val)) {
    return val.map((item) => sanitizeJsonValue(item, depth + 1)).filter((x) => x !== undefined);
  }
  if (typeof val === 'object') {
    const clean: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(val as Record<string, unknown>)) {
      if (k === '__proto__' || k === 'constructor' || k === 'prototype') continue;
      const sanitized = sanitizeJsonValue(v, depth + 1);
      if (sanitized !== undefined) {
        clean[k] = sanitized;
      }
    }
    return clean;
  }
  return undefined;
}

export function extractLegacySectionCompat(tabs: SystemTabDef[]): {
  attributes: CustomSystemSchema['attributes'];
  resources: CustomSystemSchema['resources'];
  skills: CustomSystemSchema['skills'];
  fields: CustomSystemSchema['fields'];
  lists: CustomSystemSchema['lists'];
} {
  const attributes: CustomSystemSchema['attributes'] = [];
  const resources: CustomSystemSchema['resources'] = [];
  const skills: CustomSystemSchema['skills'] = [];
  const fields: CustomSystemSchema['fields'] = [];
  const lists: CustomSystemSchema['lists'] = [];

  for (const tab of tabs) {
    for (const sec of tab.sections || []) {
      for (const blk of sec.blocks || []) {
        if (blk.kind === 'attribute') {
          attributes.push({
            id: blk.id,
            key: blk.key,
            label: blk.label,
            defaultValue: Number(blk.defaultValue) || 0,
          });
        } else if (blk.kind === 'resource') {
          resources.push({
            id: blk.id,
            key: blk.key,
            label: blk.label,
            defaultMax: Number(blk.defaultMax) || 10,
            formula: blk.formula || '',
            allowNegative: Boolean(blk.allowNegative),
          });
        } else if (blk.kind === 'skill') {
          skills.push({
            id: blk.id,
            name: blk.label || blk.key,
            defaultValue: Number(blk.defaultValue) || 0,
            attributeKey: blk.attributeKey || '',
          });
        } else if (blk.kind === 'field') {
          fields.push({
            id: blk.id,
            key: blk.key,
            label: blk.label,
            multiline: blk.fieldType === 'textarea',
            placeholder: blk.placeholder || '',
          });
        } else if (blk.kind === 'list') {
          lists.push({
            id: blk.id,
            key: blk.key,
            label: blk.label,
            itemLabel: blk.itemLabel || 'Item',
          });
        }
      }
    }
  }

  return { attributes, resources, skills, fields, lists };
}

export function normalizeTabsStructure(tabs: SystemTabDef[]): SystemTabDef[] {
  return tabs.map((tab, tIdx) => ({
    id: String(tab.id || `tab-${tIdx + 1}`),
    label: String(tab.label || `Aba ${tIdx + 1}`),
    columns: tab.columns === 2 ? 2 : 1,
    visibleIf: tab.visibleIf ? String(tab.visibleIf) : undefined,
    showIdentityHeader: Boolean(tab.showIdentityHeader),
    sections: Array.isArray(tab.sections)
      ? tab.sections.map((sec: SystemSectionDef, sIdx: number) => ({
          id: String(sec.id || `sec-${tIdx + 1}-${sIdx + 1}`),
          title: String(sec.title || `Seção ${sIdx + 1}`),
          description: sec.description ? String(sec.description) : undefined,
          columns: sec.columns === 3 ? 3 : sec.columns === 2 ? 2 : 1,
          collapsible: Boolean(sec.collapsible),
          visibleIf: sec.visibleIf ? String(sec.visibleIf) : undefined,
          blocks: Array.isArray(sec.blocks)
            ? sec.blocks.map((blk: SystemBlockDef, bIdx: number) => ({
                ...blk,
                id: String(blk.id || `blk-${tIdx + 1}-${sIdx + 1}-${bIdx + 1}`),
                key: String(blk.key || `campo_${bIdx + 1}`).trim(),
                label: String(blk.label || blk.key || 'Bloco'),
              }))
            : [],
        }))
      : [],
  }));
}
