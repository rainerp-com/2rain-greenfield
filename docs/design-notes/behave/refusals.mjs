#!/usr/bin/env node
/**
 * BEHAVE-1: every refusal an act can reach, in TypeScript and in SQL.
 *
 *   node docs/design-notes/behave/refusals.mjs acts/<act>.json [--json]
 *   node docs/design-notes/behave/refusals.mjs --engines      (the whole manifest)
 *
 * An act file names where the act begins and what is fixed for it, nothing else:
 *   { "act", "entry": ["file.ts#symbol" | "sql:schema.name"],
 *     "fixed": { "<expression as written>": true|false|"text"|["text", ...] },
 *     "stop": { "<file#symbol or sql:name>": "why the walk ends there" },
 *     "sorted": [{ "in", "code", "says", "guard", "kind", "value" }] }
 * The script knows no engine. It walks from the entries through calls (by the
 * TypeScript checker), callbacks, SQL named in strings, SQL functions, and the
 * triggers of tables that are written. A branch that `fixed` makes impossible is
 * not walked. A check that looks at nothing but its own arguments is counted at
 * each place that calls it, because that is where the value is named.
 */
import { readFileSync, readdirSync, existsSync, writeFileSync } from 'node:fs';
import { dirname, resolve, relative } from 'node:path';
import { fileURLToPath } from 'node:url';
import ts from 'typescript';

const here = dirname(fileURLToPath(import.meta.url));
const root = resolve(here, '../../..');
const rel = (file) => relative(root, file);

// ---------------------------------------------------------------- conditions
const and = (a, b) =>
  a === false || b === false ? false : a && b ? true : undefined;
const or = (a, b) =>
  a === true || b === true ? true : a === false && b === false ? false : undefined;
const not = (a) => (a === undefined ? undefined : !a);
const flat = (text) => text.replace(/\s+/gu, ' ').trim();

// ----------------------------------------------------------------------- SQL
/** The last definition of every function and trigger, as the migrations leave it. */
function readSql() {
  const functions = new Map();
  const triggers = new Map();
  const dir = resolve(root, 'db/migrations');
  for (const file of readdirSync(dir).filter((f) => f.endsWith('.sql')).sort()) {
    const text = readFileSync(resolve(dir, file), 'utf8');
    const lineAt = (at) => text.slice(0, at).split('\n').length;
    const make =
      /CREATE\s+(?:OR\s+REPLACE\s+)?FUNCTION\s+((?:platform|north_star_internal|north_star_module)\.\w+)\s*\(/giu;
    for (let m; (m = make.exec(text)); ) {
      const open = /\bAS\s+(\$\w*\$)/giu;
      open.lastIndex = m.index;
      const at = open.exec(text);
      if (!at) continue;
      const from = at.index + at[0].length;
      const to = text.indexOf(at[1], from);
      const head = text.slice(m.index + m[0].length, at.index);
      let depth = 1;
      let end = 0;
      while (depth && end < head.length)
        depth += head[end] === '(' ? 1 : head[end] === ')' ? -1 : 0, end++;
      // One entry for each number of arguments: an overload is another function.
      const arity = splitTop(head.slice(0, end - 1), ',').filter(
        (a) => a.trim() && !/^\s*OUT\s/iu.test(a),
      ).length;
      const name = m[1].toLowerCase();
      const of = functions.get(name) ?? new Map();
      of.set(arity, {
        name,
        file: `db/migrations/${file}`,
        line: lineAt(from),
        body: text.slice(from, to).replace(/--[^\n]*/gu, (c) => ' '.repeat(c.length)),
      });
      functions.set(name, of);
      make.lastIndex = to;
    }
    const trig =
      /CREATE\s+(?:OR\s+REPLACE\s+)?(?:CONSTRAINT\s+)?TRIGGER\s+(\w+)\s+([\s\S]*?)\sON\s+([\w.]+)[\s\S]*?EXECUTE\s+(?:FUNCTION|PROCEDURE)\s+([\w.]+)/giu;
    for (let m; (m = trig.exec(text)); )
      triggers.set(`${m[3]}/${m[1]}`.toLowerCase(), {
        table: m[3].toLowerCase(),
        events: m[2].toUpperCase(),
        calls: m[4].toLowerCase(),
      });
    const drop = /DROP\s+TRIGGER\s+(?:IF\s+EXISTS\s+)?(\w+)\s+ON\s+([\w.]+)/giu;
    for (let m; (m = drop.exec(text)); )
      if (!new RegExp(`CREATE[^;]*TRIGGER\\s+${m[1]}\\b`, 'iu').test(text.slice(m.index)))
        triggers.delete(`${m[2]}/${m[1]}`.toLowerCase());
  }
  return { functions, triggers: [...triggers.values()] };
}
function splitTop(text, by) {
  const parts = [];
  let depth = 0;
  let quote = false;
  let last = 0;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (c === "'") quote = !quote;
    if (quote) continue;
    if (c === '(' || c === '[') depth++;
    if (c === ')' || c === ']') depth--;
    if (!depth && text.startsWith(by, i) &&
        (by === ',' || (/\W/u.test(text[i - 1] ?? ' ') && /\W/u.test(text[i + by.length] ?? ' ')))) {
      parts.push(text.slice(last, i));
      last = i + by.length;
      i = last - 1;
    }
  }
  return [...parts, text.slice(last)];
}
/** true, false or not known, of a plpgsql condition, from what is fixed. */
function sqlTruth(condition, fixed) {
  let text = flat(condition);
  while (/^\(.*\)$/su.test(text) && splitTop(text.slice(1, -1), ')').length === 1 && balanced(text.slice(1, -1)))
    text = text.slice(1, -1).trim();
  const ors = splitTop(text, 'OR');
  if (ors.length > 1) return ors.map((p) => sqlTruth(p, fixed)).reduce(or);
  // BETWEEN ... AND is one test; nothing fixed is ever a range.
  const ands = /\bBETWEEN\b/iu.test(text) ? [text] : splitTop(text, 'AND');
  if (ands.length > 1) return ands.map((p) => sqlTruth(p, fixed)).reduce(and);
  if (/^NOT\b/iu.test(text)) return not(sqlTruth(text.slice(3), fixed));
  for (const [name, given] of Object.entries(fixed)) {
    if (Array.isArray(given)) {
      if (!text.startsWith(name)) continue;
      const each = given.map((value) => sqlTruth(text, { [name]: value }));
      if (each.every((x) => x === each[0])) return each[0];
      continue;
    }
    const value = given;
    if (typeof value !== 'string') {
      if (text === name) return value;
      continue;
    }
    if (!text.startsWith(name)) continue;
    const rest = text.slice(name.length).trim();
    let m;
    if ((m = /^=\s*'([^']*)'$/u.exec(rest))) return m[1] === value;
    if ((m = /^<>\s*'([^']*)'$/u.exec(rest))) return m[1] !== value;
    if ((m = /^(NOT\s+)?IN\s*\(([^)]*)\)$/iu.exec(rest))) {
      const has = [...m[2].matchAll(/'([^']*)'/gu)].some((x) => x[1] === value);
      return m[1] ? !has : has;
    }
  }
  return undefined;
}
const balanced = (text) => {
  let d = 0;
  for (const c of text) {
    d += c === '(' ? 1 : c === ')' ? -1 : 0;
    if (d < 0) return false;
  }
  return d === 0;
};
/** Walks IF / ELSIF / ELSE and gives each stretch of code with what guards it. */
function* sqlStretches(body, fixed) {
  const words = /'(?:[^']|'')*'|\bEND\s+(?:IF|CASE|LOOP)\b|\bELSIF\b|\bELSE\b|\bIF\b|\bCASE\b|\bEND\b|\bBEGIN\b|\bTHEN\b/giu;
  const stack = [{ kind: 'root', live: true, on: '' }];
  let from = 0;
  let waiting = null;
  const top = () => stack.at(-1);
  const live = () => stack.every((s) => s.live !== false);
  const guards = () => stack.filter((s) => s.on).map((s) => s.on);
  for (let m; (m = words.exec(body)); ) {
    const word = m[0].toUpperCase().replace(/\s+/gu, ' ');
    if (word[0] === "'") continue;
    const cut = function* () {
      if (live() && m.index > from) yield { at: from, text: body.slice(from, m.index), guards: guards() };
      from = m.index + m[0].length;
    };
    if (word === 'CASE') { stack.push({ kind: 'case', live: undefined, on: '' }); continue; }
    if (word === 'END CASE') { if (top().kind === 'case') stack.pop(); continue; }
    if (word === 'BEGIN' || word === 'END LOOP') continue;
    if (word === 'END') { if (top().kind === 'case') stack.pop(); continue; }
    if (top().kind === 'case') { if (word === 'IF') continue; if (word !== 'END IF') continue; }
    if (word === 'IF') {
      if (/\b(?:NOT\s+)?EXISTS/iu.test(body.slice(m.index + 2, m.index + 16)) && /(?:TABLE|INDEX|FUNCTION|TRIGGER)\s*$/iu.test(body.slice(0, m.index))) continue;
      yield* cut();
      waiting = { from };
    } else if (word === 'ELSIF') {
      yield* cut();
      const was = stack.pop();
      waiting = { from, prior: or(was.prior, was.truth) , chain: true };
    } else if (word === 'THEN') {
      if (!waiting) continue;
      const on = flat(body.slice(waiting.from, m.index));
      // The condition itself may call functions; it runs whatever it answers.
      if (live()) yield { at: waiting.from, text: body.slice(waiting.from, m.index), guards: guards(), condition: true };
      const truth = sqlTruth(on, fixed);
      stack.push({ kind: 'if', truth, prior: waiting.prior ?? false, on,
        live: and(truth, not(waiting.prior ?? false)) });
      waiting = null;
      from = m.index + m[0].length;
    } else if (word === 'ELSE') {
      if (top().kind !== 'if') continue;
      yield* cut();
      const s = stack.pop();
      const prior = or(s.prior, s.truth);
      stack.push({ kind: 'if', truth: undefined, prior, on: `NOT (${s.on})`, live: not(prior) });
    } else if (word === 'END IF') {
      yield* cut();
      if (top().kind === 'if') stack.pop();
    }
  }
  if (from < body.length) yield { at: from, text: body.slice(from), guards: [] };
}

// ---------------------------------------------------------------- TypeScript
let program;
let checker;
function load() {
  if (program) return;
  const config = ts.readConfigFile(resolve(root, 'tsconfig.json'), ts.sys.readFile).config;
  const { options } = ts.parseJsonConfigFileContent(config, ts.sys, root);
  const files = ts.sys.readDirectory(resolve(root, 'packages'), ['.ts'], ['**/node_modules/**', '**/dist/**', '**/*.test.ts']);
  program = ts.createProgram(files.filter((f) => f.includes('/src/')), { ...options, noEmit: true });
  checker = program.getTypeChecker();
}
const textOf = (node) => flat(node.getText());
/** A `const` whose value is known to hold or not, from what is fixed. */
let locals = new Map();
function tsTruth(node, fixed) {
  while (ts.isParenthesizedExpression(node) || ts.isAsExpression(node) || ts.isNonNullExpression(node)) node = node.expression;
  const text = textOf(node);
  if (text in fixed && typeof fixed[text] === 'boolean') return fixed[text];
  if (node.kind === ts.SyntaxKind.TrueKeyword) return true;
  if (node.kind === ts.SyntaxKind.FalseKeyword || node.kind === ts.SyntaxKind.NullKeyword) return false;
  if (ts.isIdentifier(node)) return locals.get(checker.getSymbolAtLocation(node));
  if (ts.isAwaitExpression(node)) return tsTruth(node.expression, fixed);
  if (ts.isConditionalExpression(node)) {
    const c = tsTruth(node.condition, fixed);
    const [a, b] = [tsTruth(node.whenTrue, fixed), tsTruth(node.whenFalse, fixed)];
    return c === true ? a : c === false ? b : a === b ? a : undefined;
  }
  if (ts.isPrefixUnaryExpression(node) && node.operator === ts.SyntaxKind.ExclamationToken)
    return not(tsTruth(node.operand, fixed));
  if (ts.isBinaryExpression(node)) {
    const op = node.operatorToken.kind;
    const K = ts.SyntaxKind;
    if (op === K.AmpersandAmpersandToken) return and(tsTruth(node.left, fixed), tsTruth(node.right, fixed));
    if (op === K.BarBarToken) return or(tsTruth(node.left, fixed), tsTruth(node.right, fixed));
    if (op === K.EqualsEqualsEqualsToken || op === K.ExclamationEqualsEqualsToken) {
      const known = [fixed[textOf(node.left)] ?? []].flat().filter((x) => typeof x === 'string');
      if (known.length && ts.isStringLiteral(node.right)) {
        const each = known.map((x) => (x === node.right.text) === (op === K.EqualsEqualsEqualsToken));
        return each.every((x) => x === each[0]) ? each[0] : undefined;
      }
    }
  }
  return undefined;
}
const isFunction = (n) =>
  (ts.isFunctionDeclaration(n) || ts.isMethodDeclaration(n) || ts.isFunctionExpression(n) || ts.isArrowFunction(n) || ts.isConstructorDeclaration(n)) && n.body;
function declarationOf(node) {
  let symbol = checker.getSymbolAtLocation(node);
  if (symbol && symbol.flags & ts.SymbolFlags.Alias) symbol = checker.getAliasedSymbol(symbol);
  for (const d of symbol?.declarations ?? []) {
    if (isFunction(d)) return d;
    if (ts.isClassDeclaration(d)) return d;
    if (ts.isVariableDeclaration(d) && d.initializer) {
      let i = d.initializer;
      while (ts.isParenthesizedExpression(i) || ts.isAsExpression(i)) i = i.expression;
      if (isFunction(i)) return i;
    }
  }
  return null;
}
const ends = (s) =>
  ts.isReturnStatement(s) || ts.isThrowStatement(s) || ts.isContinueStatement(s) ||
  (ts.isBlock(s) && s.statements.some(ends));

// --------------------------------------------------------------- sorting
/** What the code of a refusal says by its own words, in any engine. */
const WORDS = {
  guard:
    /stale|permission|denied|not_?permitted|policy|release|fence|approval|request_?key|idempotenc|conflict|lock|isolation|capability|storage|mismatch|immutable|unavailable|unsupported|binding|evidence|scope|unexpected|diverged|regression|already|tampered|cursor|authority|actor|grant|verif/iu,
  moment:
    /inactive|closed|taken|negative|duplicate|no_?longer|occupied|elapsed|in_?past|forward_?date|backdate|expired|blocked|ineligible|shortage|not_?assigned|exceed|counted_?later|overtaken|merged|state|limit|short|lost|not_?arrived/iu,
};
const ABSENT_TS =
  /(?:[=!]==? ?(?:null|undefined)\b|^!\w|!\(?[\w.]+\)?(?: |$)|typeof [\w.]+ !== |\.length === 0|\.trim\(\)\.length === 0)/u;
const ABSENT_SQL = /\bIS NULL\b|IS DISTINCT FROM 'array'|\bNOT \(?input \? /iu;
function sort({ code, guard, own, language, reads }) {
  // What it says of itself comes first: a permission that is absent is no box.
  const said = `${code} `;
  if (WORDS.guard.test(said)) return ['guard', 'its own words'];
  if (/required|missing|reason_?required/iu.test(said)) return ['must', 'its own words'];
  if (WORDS.moment.test(said)) return ['moment', 'its own words'];
  if (own && language === 'ts')
    return reads ? ['guard', 'checks what was read, not what was given'] : ['must', 'looks at one given value only'];
  if (guard && (language === 'ts' ? ABSENT_TS : ABSENT_SQL).test(guard)) {
    if (language === 'sql' && !/input|entered|amount/iu.test(guard)) return [null, 'absence of something not given'];
    if (language === 'ts' && /rows|result|stored|persisted|row\b|binding/iu.test(guard)) return [null, 'absence in what was read'];
    return ['must', 'asks whether a given value is absent'];
  }
  return [null, 'nothing in it says'];
}

const PLATFORM = [
  '^packages/(?:runtime|platform-runtime|compiler)/',
  '^packages/postgres-provider/src/(?:migrations|request-context|module-runtime-interpreter|current-policy|trust/[^#]*)\\.ts#',
];

// ----------------------------------------------------------------- the walk
export function refusalsOf(act, sql = readSql()) {
  load();
  locals = new Map();
  const fixed = act.fixed ?? {};
  const found = [];
  const seen = new Set();
  const queue = [];
  const ports = new Map();
  const dynamic = [];
  const cameBy = new Map();
  let now = 'entry';
  const push = (kind, name, via) => {
    const key = kind === 'ts' ? name : `sql:${name}`;
    if (seen.has(key)) return;
    seen.add(key);
    queue.push({ kind, name, via });
    const label = kind === 'ts' ? `${rel(name.getSourceFile().fileName)}#${nameOf(name)}` : name;
    if (!cameBy.has(label)) cameBy.set(label, `${now} (${via})`);
  };
  const sqlNamed = (text, via) => {
    for (const m of text.matchAll(/\b((?:platform|north_star_internal)\.\w+)\s*\(/giu)) {
      const name = m[1].toLowerCase();
      if (sql.functions.has(name) && !/\bINTO\s+$/iu.test(text.slice(0, m.index))) push('sql', name, via);
    }
    for (const m of text.matchAll(/\b(INSERT\s+INTO|UPDATE|DELETE\s+FROM)\s+((?:platform)\.\w+)/giu)) {
      const event = m[1].slice(0, 6).toUpperCase();
      for (const t of sql.triggers)
        if (t.table === m[2].toLowerCase() && t.events.includes(event)) push('sql', t.calls, `${via} > trigger on ${t.table}`);
    }
  };
  const where = (node) => {
    const f = node.getSourceFile();
    return `${rel(f.fileName)}:${f.getLineAndCharacterOfPosition(node.getStart()).line + 1}`;
  };
  const add = (one) => {
    const [kind, why] = sort(one);
    found.push({ ...one, sorted: kind, why });
  };
  const nameOf = (fn) =>
    fn.name ? fn.name.getText() : ts.isConstructorDeclaration(fn) ? 'constructor' : ts.isVariableDeclaration(fn.parent) ? fn.parent.name.getText() : 'callback';

  /** The code a thrown thing carries: the first literal that looks like one. */
  const codeOf = (expression, depth = 0) => {
    let code = null;
    let text = null;
    const look = (n) => {
      if (code) return;
      if (ts.isConditionalExpression(n)) {
        const truth = tsTruth(n.condition, fixed);
        if (truth !== undefined) return look(truth ? n.whenTrue : n.whenFalse);
      }
      // A code kept under a name: the constant itself, or picked just before.
      if (ts.isIdentifier(n) && !(ts.isPropertyAccessExpression(n.parent) && n.parent.name === n) && depth < 3) {
        let symbol = checker.getSymbolAtLocation(n);
        if (symbol && symbol.flags & ts.SymbolFlags.Alias) symbol = checker.getAliasedSymbol(symbol);
        const d = symbol?.valueDeclaration;
        if (d && ts.isVariableDeclaration(d) && d.initializer && (ts.isStringLiteralLike(d.initializer) || ts.isConditionalExpression(d.initializer))) {
          look(d.initializer);
          return;
        }
      }
      if (ts.isStringLiteral(n) || ts.isNoSubstitutionTemplateLiteral(n)) {
        if (/^[A-Z][A-Z0-9]+_[A-Z0-9_]+$|^[a-z][\w]*\.[a-z]\w+$/u.test(n.text)) code = n.text;
        else text ??= n.text;
      } else if (ts.isTemplateExpression(n)) text ??= textOf(n);
      ts.forEachChild(n, look);
    };
    look(expression);
    if (!code && depth < 3) {
      const inner = ts.isCallExpression(expression) ? declarationOf(ts.isPropertyAccessExpression(expression.expression) ? expression.expression.name : expression.expression) : null;
      if (inner && !ts.isClassDeclaration(inner)) {
        const given = codeOf(inner.body, depth + 1);
        code = given.code;
        text ??= given.text;
        for (const p of inner.parameters) if (!code && p.initializer) code = codeOf(p.initializer, 3).code;
      }
    }
    return { code, text };
  };
  /** A function that always throws, or makes the error: `throw f(...)`. */
  const alwaysThrows = (fn) =>
    !!fn && !ts.isClassDeclaration(fn) && ts.isBlock(fn.body) && fn.body.statements.length > 0 &&
    ts.isThrowStatement(fn.body.statements.at(-1)) && !fn.body.statements.slice(0, -1).some((s) => ts.isIfStatement(s));
  /** A check of its own arguments alone: no await, no `this`, short. */
  const ownChecks = new Map();
  const ownCheck = (fn) => {
    if (ownChecks.has(fn)) return ownChecks.get(fn);
    ownChecks.set(fn, null);
    if (ts.isClassDeclaration(fn) || !fn.parameters.length || !ts.isBlock(fn.body)) return null;
    let pure = fn.body.getText().split('\n').length <= 30;
    const throwing = [];
    const walk = (n) => {
      if (ts.isAwaitExpression(n) || n.kind === ts.SyntaxKind.ThisKeyword) pure = false;
      if (ts.isThrowStatement(n)) throwing.push(n);
      if (ts.isCallExpression(n)) {
        const d = declarationOf(ts.isPropertyAccessExpression(n.expression) ? n.expression.name : n.expression);
        if (d && alwaysThrows(d)) throwing.push(n);
      }
      ts.forEachChild(n, walk);
    };
    walk(fn.body);
    const answer = pure && throwing.length === 1 ? throwing[0] : null;
    ownChecks.set(fn, answer);
    return answer;
  };

  const visitFunction = (fn, via) => {
    const place = nameOf(fn);
    const reading = /\bawait\b/u.test(fn.body.getText());
    const guards = [];
    const reach = (n) => {
      if (ts.isIfStatement(n)) {
        reach(n.expression);
        const truth = tsTruth(n.expression, fixed);
        const on = textOf(n.expression);
        if (truth !== false) { guards.push(on); reach(n.thenStatement); guards.pop(); }
        if (n.elseStatement && truth !== true) { guards.push(`!(${on})`); reach(n.elseStatement); guards.pop(); }
        return;
      }
      if (ts.isConditionalExpression(n)) {
        reach(n.condition);
        const truth = tsTruth(n.condition, fixed);
        const on = textOf(n.condition);
        if (truth !== false) { guards.push(on); reach(n.whenTrue); guards.pop(); }
        if (truth !== true) { guards.push(`!(${on})`); reach(n.whenFalse); guards.pop(); }
        return;
      }
      if (ts.isBinaryExpression(n) && [ts.SyntaxKind.AmpersandAmpersandToken, ts.SyntaxKind.BarBarToken, ts.SyntaxKind.QuestionQuestionToken].includes(n.operatorToken.kind)) {
        reach(n.left);
        const truth = tsTruth(n.left, fixed);
        const op = n.operatorToken.kind;
        if (op === ts.SyntaxKind.AmpersandAmpersandToken && truth === false) return;
        if (op === ts.SyntaxKind.BarBarToken && truth === true) return;
        guards.push(textOf(n.left)); reach(n.right); guards.pop();
        return;
      }
      if (ts.isBlock(n)) {
        for (const s of n.statements) {
          reach(s);
          if (ts.isIfStatement(s)) {
            const truth = tsTruth(s.expression, fixed);
            if ((truth === true && ends(s.thenStatement)) || (truth === false && s.elseStatement && ends(s.elseStatement))) return;
          }
        }
        return;
      }
      if (ts.isVariableDeclaration(n) && n.initializer && ts.isIdentifier(n.name) && n.parent.flags & ts.NodeFlags.Const) {
        const truth = tsTruth(n.initializer, fixed);
        if (truth !== undefined) locals.set(checker.getSymbolAtLocation(n.name), truth);
      }
      if (ts.isThrowStatement(n) && !(ts.isIdentifier(n.expression) && ts.isCatchClause(closest(n)))) {
        const { code, text } = codeOf(n.expression);
        add({ language: 'ts', at: where(n), in: place, code: code ?? '', says: text ?? textOf(n.expression).slice(0, 90), guard: guards.at(-1) ?? '', own: false });
        if (ts.isCallExpression(n.expression)) n.expression.arguments.forEach(reach);
        return;
      }
      if (ts.isStringLiteralLike(n) || ts.isTemplateExpression(n)) {
        const text = n.getText();
        sqlNamed(text, where(n));
        if (/\b(?:INSERT INTO|UPDATE|DELETE FROM)\s+\$\{/iu.test(text)) dynamic.push(where(n));
      }
      if (ts.isCallExpression(n) || ts.isNewExpression(n)) {
        const callee = ts.isPropertyAccessExpression(n.expression) ? n.expression.name : n.expression;
        const target = declarationOf(callee);
        if (target && ts.isClassDeclaration(target)) {
          const c = target.members.find((m) => ts.isConstructorDeclaration(m) && m.body);
          if (c && !/Error$|Refused?$/u.test(target.name?.getText() ?? '')) push('ts', c, where(n));
        } else if (target) {
          if (alwaysThrows(target)) {
            const { code, text } = codeOf(n);
            add({ language: 'ts', at: where(n), in: place, code: code ?? '', says: text ?? textOf(n).slice(0, 90), guard: guards.at(-1) ?? '', own: false });
          } else {
            const own = ownCheck(target);
            if (own) {
              const { code, text } = codeOf(ts.isThrowStatement(own) ? own.expression : own);
              add({ language: 'ts', at: where(n), in: place, code: code ?? '', says: `${nameOf(target)}(${n.arguments.map(textOf).join(', ').slice(0, 70)})`, guard: text ?? '', own: true, reads: reading });
              for (const inner of [target]) push('ts', inner, 'own');
            } else push('ts', target, where(n));
          }
        } else if (ts.isPropertyAccessExpression(n.expression)) {
          const symbol = checker.getSymbolAtLocation(callee);
          const d = symbol?.declarations?.[0];
          if (d && d.getSourceFile().fileName.startsWith(resolve(root, 'packages')))
            ports.set(`${callee.getText()} (${rel(d.getSourceFile().fileName)})`, where(n));
        }
      } else if (ts.isIdentifier(n) && !ts.isPropertyAccessExpression(n.parent) && !ts.isCallExpression(n.parent)) {
        const target = declarationOf(n);
        if (target && !ts.isClassDeclaration(target) && target !== n.parent) push('ts', target, where(n));
      } else if (ts.isIdentifier(n) && ts.isCallExpression(n.parent) && n.parent.expression !== n) {
        const target = declarationOf(n);
        if (target && !ts.isClassDeclaration(target)) push('ts', target, where(n));
      }
      ts.forEachChild(n, reach);
    };
    reach(fn.body);
  };
  function closest(n) {
    let p = n.parent;
    while (p && !ts.isCatchClause(p) && !isFunction(p)) p = p.parent;
    return p ?? n;
  }

  for (const entry of act.entry) {
    if (entry.startsWith('sql:')) { push('sql', entry.slice(4), 'entry'); continue; }
    const [file, name] = entry.split('#');
    const source = program.getSourceFile(resolve(root, file));
    if (!source) throw new Error(`no such file: ${file}`);
    let hit = 0;
    const look = (n) => {
      if (isFunction(n) && nameOf(n) === name) { hit++; push('ts', n, 'entry'); }
      ts.forEachChild(n, look);
    };
    look(source);
    if (!hit) throw new Error(`no function ${name} in ${file}`);
  }
  // Below every engine lies the platform: signing in, rights at the press, the
  // read-back, the trust log, migrations. It refuses alike for every act.
  const stop = [...PLATFORM, ...Object.keys(act.stop ?? {})].map((s) => new RegExp(s, 'u'));
  const reached = { ts: new Set(), sql: new Set() };
  while (queue.length) {
    const { kind, name, via } = queue.shift();
    if (kind === 'ts') {
      if (via === 'own') continue;
      const label = `${rel(name.getSourceFile().fileName)}#${nameOf(name)}`;
      if (stop.some((s) => s.test(label))) { ports.set(`stopped: ${label}`, via); continue; }
      reached.ts.add(label);
      now = label;
      visitFunction(name, via);
      continue;
    }
    if (stop.some((s) => s.test(`sql:${name}`))) { ports.set(`stopped: ${name}`, via); continue; }
    for (const fn of sql.functions.get(name)?.values() ?? []) {
      reached.sql.add(name);
      now = name;
      for (const part of sqlStretches(fn.body, fixed)) {
        sqlNamed(part.text, fn.name);
        const line = (at) => fn.line + fn.body.slice(0, part.at + at).split('\n').length - 1;
        for (const m of part.text.matchAll(/RAISE\s+(?:EXCEPTION\s+)?'([^']*)'|'refused'\s*,\s*'([^']*)'|RAISE\s+EXCEPTION\s+USING[^;]*?MESSAGE\s*=\s*'([^']*)'|RAISE\s+(check_violation|insufficient_privilege|invalid_parameter_value|foreign_key_violation|unique_violation)|RETURN\s+'([a-z]\w*\.[a-z]\w+)'/giu)) {
          if (/^RAISE\s+(?:NOTICE|WARNING|DEBUG)/iu.test(m[0])) continue;
          add({ language: 'sql', at: `${fn.file}:${line(m.index)}`, in: fn.name, code: m[1] ?? m[2] ?? m[3] ?? m[4] ?? m[5], says: '', guard: part.guards.at(-1) ?? '', own: false });
        }
      }
    }
  }
  // The same place reached twice is one refusal.
  const once = new Map(found.map((f) => [`${f.at}|${f.code}|${f.says}`, f]));
  const list = [...once.values()].sort((a, b) => a.at.localeCompare(b.at, 'en', { numeric: true }));
  // What a hand sorted: by place and code, each with its reason.
  for (const one of list) {
    const rule = (act.sorted ?? []).find(
      (r) => (!r.in || new RegExp(`^(?:${r.in})$`, 'u').test(one.in)) && (!r.code || new RegExp(`^(?:${r.code})$`, 'u').test(one.code)) && (!r.says || new RegExp(r.says, 'u').test(one.says)) && (!r.guard || new RegExp(r.guard, 'u').test(one.guard)),
    );
    one.kind = rule?.kind ?? one.sorted;
    one.by = rule ? (rule.kind === one.sorted ? 'script, a hand agrees' : one.sorted ? 'hand, against the script' : 'hand') : one.sorted ? 'script' : null;
    if (rule?.value) one.value = rule.value;
    if (rule?.choice) one.choice = rule.choice;
  }
  return { act: act.act, list, reached, cameBy, ports, dynamic: [...new Set(dynamic)] };
}
/** The list as it is kept, one refusal to a line. */
export const listOf = ({ list }) =>
  [
    'kind\tvalue\tsorted by\tat\tin\tcode',
    ...list.map((o) => [o.kind ?? '?', o.value ?? '', o.by ?? '', o.at, o.in.split('.').at(-1), o.code || o.says].join('\t').replace(/\n/gu, ' ')),
  ].join('\n') + '\n';
export const count = (list, key) =>
  list.reduce((n, one) => ({ ...n, [one[key] ?? 'left']: (n[one[key] ?? 'left'] ?? 0) + 1 }), {});

/** Everything an engine offers the rest: its exported functions, the open methods
 * of its classes and the `platform` functions its migrations made. */
function engineAct(engine, all, sql) {
  load();
  const mine = new Set(engine.files);
  const entry = [];
  for (const file of engine.files.filter((f) => f.endsWith('.ts'))) {
    const source = program.getSourceFile(resolve(root, file));
    if (!source) { console.log('not found:', file); continue; }
    const names = new Set();
    for (const s of source.statements) {
      const open = s.modifiers?.some((m) => m.kind === ts.SyntaxKind.ExportKeyword);
      if (ts.isFunctionDeclaration(s) && s.body && open) names.add(s.name.text);
      if (ts.isVariableStatement(s) && open)
        for (const d of s.declarationList.declarations)
          if (d.initializer && isFunction(d.initializer)) names.add(d.name.getText());
      if (ts.isClassDeclaration(s))
        for (const m of s.members)
          if (ts.isMethodDeclaration(m) && m.body && ts.isIdentifier(m.name) && !m.modifiers?.some((x) => x.kind === ts.SyntaxKind.PrivateKeyword)) names.add(m.name.text);
    }
    for (const n of names) entry.push(`${file}#${n}`);
  }
  const made = new Set();
  for (const file of engine.files.filter((f) => f.endsWith('.sql')))
    for (const m of readFileSync(resolve(root, file), 'utf8').matchAll(/CREATE\s+(?:OR\s+REPLACE\s+)?FUNCTION\s+(platform\.\w+)/giu))
      if (sql.functions.has(m[1].toLowerCase())) made.add(`sql:${m[1].toLowerCase()}`);
  const others = all.filter((e) => e !== engine).flatMap((e) => e.files).filter((f) => f.endsWith('.ts') && !mine.has(f));
  return {
    act: engine.id,
    entry: [...entry, ...made],
    stop: Object.fromEntries(others.map((f) => [`^${f.replaceAll('.', '\\.')}#`, 'another engine'])),
  };
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const say = (flag) => process.argv.includes(flag);
  const sql = readSql();
  if (say('--engines')) {
    const { engines } = JSON.parse(readFileSync(resolve(root, 'test/architecture/engines.manifest.json'), 'utf8'));
    console.log('| engine | doors | functions reached (TypeScript, SQL) | refusals | guard | must | moment | left for a hand |');
    console.log('|---|---|---|---|---|---|---|---|');
    const sum = {};
    for (const engine of engines) {
      const act = engineAct(engine, engines, sql);
      const { list, reached } = refusalsOf(act, sql);
      const c = count(list, 'sorted');
      const row = [act.entry.length, `${reached.ts.size}, ${reached.sql.size}`, list.length, c.guard ?? 0, c.must ?? 0, c.moment ?? 0, c.left ?? 0];
      console.log(`| ${engine.id} | ${row.join(' | ')} |`);
      for (const o of list) sum[`${o.at}|${o.code}|${o.says}`] = o.sorted ?? 'left';
    }
    const all = Object.values(sum);
    console.log(`counted once, reached from several engines or one: ${all.length}, of them left for a hand: ${all.filter((k) => k === 'left').length}`);
  }
  for (const name of process.argv.slice(2).filter((a) => !a.startsWith('--'))) {
    const answer = refusalsOf(JSON.parse(readFileSync(existsSync(name) ? name : resolve(here, name), 'utf8')), sql);
    if (say('--functions')) {
      const by = Object.entries(count(answer.list.map((o) => ({ in: o.language === 'ts' ? `${o.at.split(':')[0]}#${o.in}` : o.in })), 'in'));
      for (const [f, n] of by.sort((a, b) => b[1] - a[1])) console.log(n, f, '<-', answer.cameBy.get(f));
    } else if (say('--json')) console.log(JSON.stringify(answer.list, null, 1));
    else if (say('--tsv')) {
      writeFileSync(resolve(here, name).replace(/\.json$/u, '.tsv'), listOf(answer));
    } else if (!say('--short'))
      for (const o of answer.list)
        console.log([o.kind ?? '?', o.at, o.in, o.code, o.says, o.guard.slice(0, 160)].join(' | '));
    if (say('--json')) continue;
    console.log(`\n${answer.act}: ${answer.list.length} refusals in ${answer.reached.ts.size} TypeScript and ${answer.reached.sql.size} SQL functions`);
    console.log('by the script alone', count(answer.list, 'sorted'));
    console.log('with the hand', count(answer.list, 'kind'), count(answer.list, 'by'));
    console.log('calls through an interface, not followed:', answer.ports.size, '; writes to tables only known at run time:', answer.dynamic.length);
    if (say('--ports')) console.log([...answer.ports], answer.dynamic);
  }
}
