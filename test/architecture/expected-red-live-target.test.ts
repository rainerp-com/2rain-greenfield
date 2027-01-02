import assert from 'node:assert/strict';
import { globSync, readdirSync, readFileSync } from 'node:fs';
import test from 'node:test';

/**
 * CONTROL-ROT-2. An expected-red control whose `file` is a migration mutates
 * the text of one SQL statement. If a LATER migration (or a later statement of
 * the same migration) redefines the object that statement defines, the mutated
 * text is dead on a fresh replay: the database ends up with the later
 * definition, the suite stays green, and the control certifies nothing. Each
 * such entry must point at the statement that holds the LIVE definition.
 *
 * WHAT IS RECOGNISED. The statement enclosing `original` is classified as one
 * of: a function (name + argument types), a trigger or policy (name + table),
 * a view, a table's row-level-security switch, a REVOKE (object, grantee,
 * privilege, columns), a named table constraint (table + name) or a named
 * index. It is superseded by a later CREATE [OR REPLACE] or DROP of the same
 * function / trigger / view, a later CREATE / ALTER / DROP POLICY of the same
 * policy, a later ENABLE / DISABLE of the same RLS switch, a later REVOKE
 * covering the same privilege from the same grantee, a DROP of the function a
 * REVOKE names, a later ALTER TABLE ... DROP / ADD CONSTRAINT of the same
 * constraint, a later DROP / CREATE INDEX of the same index name, or a DROP
 * TABLE of the table a trigger, policy, RLS switch, REVOKE, constraint or index
 * hangs on.
 *
 * A constraint is keyed only when `CONSTRAINT <name>` opens the SAME top-level
 * table element (CREATE TABLE) or the SAME ALTER TABLE action (ADD CONSTRAINT)
 * that holds `original`. An unnamed CHECK is never attached to a neighbour's
 * name; it stays unclassified.
 *
 * WHAT IT CANNOT SEE. Objects created or dropped by dynamic SQL inside DO
 * blocks, names resolved through search_path (names compare as written; index
 * names compare without schema), and statements of any other kind (GRANT,
 * INSERT seed rows, ALTER FUNCTION, unnamed constraints). Those entries are
 * unclassified, and the repository test PINS their exact list: a new
 * unclassified entry fails until a reviewer adds it. The gate proves the target
 * is not statically superseded; only a controls run proves the mutation reds.
 */

export interface Statement {
  readonly text: string;
  readonly start: number;
  readonly end: number;
}

/** Splits SQL at top-level semicolons, honouring comments, strings, identifiers and dollar quotes. */
export function splitStatements(sql: string): Statement[] {
  const statements: Statement[] = [];
  let start = 0;
  let index = 0;
  while (index < sql.length) {
    const char = sql[index];
    const next = sql[index + 1];
    if (char === '-' && next === '-') {
      const newline = sql.indexOf('\n', index);
      index = newline === -1 ? sql.length : newline + 1;
    } else if (char === '/' && next === '*') {
      const close = sql.indexOf('*/', index + 2);
      index = close === -1 ? sql.length : close + 2;
    } else if (char === "'" || char === '"') {
      index += 1;
      while (index < sql.length) {
        if (sql[index] === char) {
          if (sql[index + 1] === char) index += 2;
          else break;
        } else index += 1;
      }
      index += 1;
    } else if (char === '$') {
      const tag = /^\$(?:[A-Za-z_][A-Za-z0-9_]*)?\$/u.exec(
        sql.slice(index),
      )?.[0];
      if (tag === undefined) index += 1;
      else {
        const close = sql.indexOf(tag, index + tag.length);
        index = close === -1 ? sql.length : close + tag.length;
      }
    } else if (char === ';') {
      statements.push({
        text: sql.slice(start, index + 1),
        start,
        end: index + 1,
      });
      index += 1;
      start = index;
    } else index += 1;
  }
  if (sql.slice(start).trim() !== '')
    statements.push({ text: sql.slice(start), start, end: sql.length });
  return statements;
}

/** The statement with comments removed, whitespace collapsed and keywords lower-cased. */
function normalise(text: string): string {
  return text
    .replaceAll(/--[^\n]*/gu, ' ')
    .replaceAll(/\/\*[\s\S]*?\*\//gu, ' ')
    .replaceAll(/\s+/gu, ' ')
    .trim()
    .toLowerCase();
}

/**
 * The text with comments blanked to spaces and the contents of string literals
 * and dollar quotes blanked to `x`, offset for offset, so parentheses, commas
 * and keywords can be scanned without being fooled by quoted text.
 */
function mask(text: string): string {
  let out = '';
  let index = 0;
  while (index < text.length) {
    const char = text[index] ?? '';
    const next = text[index + 1];
    let end = index + 1;
    let keep = 0;
    if (char === '-' && next === '-') {
      const newline = text.indexOf('\n', index);
      end = newline === -1 ? text.length : newline;
    } else if (char === '/' && next === '*') {
      const close = text.indexOf('*/', index + 2);
      end = close === -1 ? text.length : close + 2;
    } else if (char === "'") {
      end = index + 1;
      while (end < text.length) {
        if (text[end] === "'") {
          if (text[end + 1] === "'") end += 2;
          else break;
        } else end += 1;
      }
      end += 1;
      keep = 1;
    } else if (char === '$') {
      const tag = /^\$(?:[A-Za-z_][A-Za-z0-9_]*)?\$/u.exec(
        text.slice(index),
      )?.[0];
      if (tag !== undefined) {
        const close = text.indexOf(tag, index + tag.length);
        end = close === -1 ? text.length : close + tag.length;
        keep = tag.length;
      }
    }
    if (end === index + 1 && keep === 0) out += char;
    else if (keep === 0) out += ' '.repeat(end - index);
    else {
      const body = Math.max(0, end - index - 2 * keep);
      out +=
        text.slice(index, index + keep) +
        'x'.repeat(body) +
        text.slice(end - keep, end);
    }
    index = end;
  }
  return out.slice(0, text.length);
}

interface Span {
  readonly from: number;
  readonly to: number;
}

/** Top-level comma-separated spans of masked[from, to), each trimmed of whitespace. */
function topLevelSpans(masked: string, from: number, to: number): Span[] {
  const spans: Span[] = [];
  let depth = 0;
  let start = from;
  const push = (end: number) => {
    let a = start;
    let b = end;
    while (a < b && /\s/u.test(masked[a] ?? '')) a += 1;
    while (b > a && /\s/u.test(masked[b - 1] ?? '')) b -= 1;
    if (a < b) spans.push({ from: a, to: b });
  };
  for (let index = from; index < to; index += 1) {
    const char = masked[index];
    if (char === '(') depth += 1;
    if (char === ')') depth -= 1;
    if (char === ',' && depth === 0) {
      push(index);
      start = index + 1;
    }
  }
  push(to);
  return spans;
}

const NAME = String.raw`((?:"[^"]+"|[a-z_][a-z0-9_$]*)(?:\.(?:"[^"]+"|[a-z_][a-z0-9_$]*))?)`;
const unquote = (name: string): string => name.replaceAll('"', '');
/** A capture group that the pattern guarantees matched. */
const at = (match: RegExpExecArray, group: number): string =>
  match[group] ?? '';

/** Splits at top-level commas. */
function splitTopLevel(text: string): string[] {
  const parts: string[] = [];
  let depth = 0;
  let current = '';
  for (const char of text) {
    if (char === '(') depth += 1;
    if (char === ')') depth -= 1;
    if (char === ',' && depth === 0) {
      parts.push(current.trim());
      current = '';
    } else current += char;
  }
  if (current.trim() !== '') parts.push(current.trim());
  return parts;
}

/** The balanced parenthesised text starting at `open` (exclusive of the parentheses). */
function balanced(
  text: string,
  open: number,
): { inner: string; close: number } {
  let depth = 0;
  for (let index = open; index < text.length; index += 1) {
    if (text[index] === '(') depth += 1;
    if (text[index] === ')') {
      depth -= 1;
      if (depth === 0)
        return { inner: text.slice(open + 1, index), close: index };
    }
  }
  return { inner: text.slice(open + 1), close: text.length };
}

const TYPE_ALIASES: Record<string, string> = {
  int: 'integer',
  int4: 'integer',
  int8: 'bigint',
  int2: 'smallint',
  bool: 'boolean',
  timestamptz: 'timestamp with time zone',
  varchar: 'character varying',
  float8: 'double precision',
};
const MULTIWORD_TYPE =
  /^(?:double precision|character varying|bit varying|timestamp|time|interval|national)\b/u;

/** The argument-type signature PostgreSQL identifies a function by (OUT arguments excluded). */
export function signature(args: string): string {
  return splitTopLevel(args)
    .map((arg) => {
      let part = arg
        .replace(/\s+default\s[\s\S]*$/u, '')
        .replace(/\s*=[\s\S]*$/u, '');
      const mode = /^(in|out|inout|variadic)\s+/u.exec(part)?.[1];
      if (mode === 'out') return undefined;
      if (mode !== undefined) part = part.slice(mode.length).trim();
      if (!MULTIWORD_TYPE.test(part)) {
        const tokens = part.split(' ');
        if (tokens.length > 1) part = tokens.slice(1).join(' ');
      }
      part = unquote(part).replace(/^pg_catalog\./u, '');
      return TYPE_ALIASES[part] ?? part;
    })
    .filter((part): part is string => part !== undefined)
    .join(',');
}

/** What a statement defines or supersedes, as comparable keys. */
interface Effect {
  /** Keys this statement establishes (what a control mutating it would certify). */
  readonly defines: string[];
  /** Keys this statement overwrites when it comes later. */
  readonly supersedes: string[];
  /** A short description of the statement's object, for messages. */
  readonly object?: string;
  readonly movedFunction?: { from: string; to: string };
}

function privilegeKeys(
  privileges: string,
  objects: string[],
  grantees: string[],
): string[] {
  const keys: string[] = [];
  for (const privilege of splitTopLevel(privileges)) {
    const match = /^([a-z ]+?)\s*(?:\(([^)]*)\))?$/u.exec(privilege.trim());
    if (match === null) continue;
    const name = at(match, 1)
      .replace(/ privileges$/u, '')
      .trim();
    const columns =
      match[2]?.split(',').map((column) => unquote(column.trim())) ?? [];
    for (const object of objects)
      for (const grantee of grantees) {
        const base = `revoke ${object} ${grantee} ${name}`;
        if (columns.length === 0) keys.push(base);
        else for (const column of columns) keys.push(`${base} (${column})`);
      }
  }
  return keys;
}

/** The function keys `drop function a(x), b(y)` names (a bare name drops its only overload). */
function functionRefs(list: string): string[] {
  return splitTopLevel(list).map((ref) => {
    const match = new RegExp(`^${NAME}\\s*(\\()?`, 'u').exec(ref);
    if (match === null) return `function ${ref}`;
    const name = unquote(at(match, 1));
    if (match[2] === undefined) return `function ${name}(*)`;
    return `function ${name}(${signature(balanced(ref, ref.indexOf('(')).inner)})`;
  });
}

/** An index name without its schema (an index lives in its table's schema). */
const bareName = (name: string): string =>
  unquote(name.trim()).replace(/^.*\./u, '');

/** The key one ALTER TABLE action touches, and whether it (re)establishes it. */
function alterActionKey(
  table: string,
  action: string,
): { key: string; defines: boolean } | undefined {
  const sql = normalise(action);
  let match: RegExpExecArray | null;
  if (
    (match = new RegExp(`^add constraint ${NAME}(?:\\s|\\(|$)`, 'u').exec(sql))
  )
    return {
      key: `constraint ${table}.${unquote(at(match, 1))}`,
      defines: true,
    };
  if (
    (match = new RegExp(
      `^drop constraint (?:if exists )?${NAME}(?:\\s|$)`,
      'u',
    ).exec(sql))
  )
    return {
      key: `constraint ${table}.${unquote(at(match, 1))}`,
      defines: false,
    };
  if (
    (match = /^(enable|disable|force|no force) row level security$/u.exec(sql))
  )
    return {
      key: `${at(match, 1).endsWith('force') ? 'force-rls' : 'rls'} ${table}`,
      defines: true,
    };
  return undefined;
}

/** The constraint key of one CREATE TABLE element, only when `constraint <name>` opens it. */
function tableElementKey(table: string, element: string): string | undefined {
  const match = new RegExp(`^constraint ${NAME}(?:\\s|\\(|$)`, 'u').exec(
    normalise(element),
  );
  return match === null
    ? undefined
    : `constraint ${table}.${unquote(at(match, 1))}`;
}

/**
 * A column-level `CONSTRAINT <name> CHECK (...)` inside a column element: keyed
 * only when the original lies wholly between that CONSTRAINT keyword and the
 * close of its own CHECK parentheses.
 */
function columnCheckKey(
  table: string,
  lower: string,
  span: Span,
  from: number,
  to: number,
): string | undefined {
  const pattern = new RegExp(`\\bconstraint\\s+${NAME}\\s+check\\s*\\(`, 'gu');
  const element = lower.slice(span.from, span.to);
  for (const match of element.matchAll(pattern)) {
    const start = span.from + match.index;
    const open = start + match[0].length - 1;
    const { close } = balanced(lower, open);
    if (from >= start && to <= close + 1)
      return `constraint ${table}.${unquote(match[1] ?? '')}`;
  }
  return undefined;
}

/**
 * For a CREATE TABLE or ALTER TABLE statement, the keys of exactly the
 * element(s) or action(s) that `original` (at [from, to) in the statement)
 * overlaps; [] when any overlapped one carries no key. Undefined for other
 * statements (their whole-statement keys apply).
 */
export function definesAt(
  text: string,
  from: number,
  to: number,
): string[] | undefined {
  const masked = mask(text);
  const lower = masked.toLowerCase();
  const ws = String.raw`\s+`;
  const SPACED_NAME = NAME.replaceAll(' ', '');
  // The original's own extent, without the separators it may carry.
  let a = from;
  let b = to;
  while (a < b && /[\s,]/u.test(text[a] ?? '')) a += 1;
  while (b > a && /[\s,]/u.test(text[b - 1] ?? '')) b -= 1;
  let header: RegExpExecArray | null;
  let spans: Span[];
  let keyOf: (span: Span) => string | undefined;
  if (
    (header = new RegExp(
      `^\\s*alter${ws}table${ws}(?:if${ws}exists${ws})?(?:only${ws})?${SPACED_NAME}\\s+`,
      'u',
    ).exec(lower))
  ) {
    const table = unquote(at(header, 1));
    const end = lower.lastIndexOf(';');
    spans = topLevelSpans(
      masked,
      header[0].length,
      end === -1 ? masked.length : end,
    );
    keyOf = (span) => {
      const key = alterActionKey(
        table,
        masked.slice(span.from, span.to).toLowerCase(),
      );
      return key?.defines === true ? key.key : undefined;
    };
  } else if (
    (header = new RegExp(
      `^\\s*create${ws}(?:unlogged${ws})?table${ws}(?:if${ws}not${ws}exists${ws})?${SPACED_NAME}\\s*\\(`,
      'u',
    ).exec(lower))
  ) {
    const table = unquote(at(header, 1));
    const open = header[0].length - 1;
    spans = topLevelSpans(masked, open + 1, balanced(masked, open).close);
    keyOf = (span) =>
      tableElementKey(table, masked.slice(span.from, span.to).toLowerCase()) ??
      columnCheckKey(table, lower, span, a, b);
  } else return undefined;
  const hit = spans.filter((span) => span.from < b && a < span.to);
  if (hit.length === 0) return [];
  const keys = hit.map(keyOf);
  return keys.every((key) => key !== undefined) ? (keys as string[]) : [];
}

export function effect(text: string): Effect {
  const sql = normalise(text);
  let match: RegExpExecArray | null;

  if (
    (match = new RegExp(
      `^create (?:or replace )?function ${NAME}\\s*\\(`,
      'u',
    ).exec(sql))
  ) {
    const name = unquote(at(match, 1));
    const key = `function ${name}(${signature(balanced(sql, at(match, 0).length - 1).inner)})`;
    return { defines: [key], supersedes: [key], object: key };
  }
  if ((match = new RegExp(`^alter function ${NAME}\\s*\\(`, 'u').exec(sql))) {
    const { inner, close } = balanced(sql, at(match, 0).length - 1);
    const move = new RegExp(`^ (rename to|set schema) ${NAME};?$`, 'u').exec(
      sql.slice(close + 1),
    );
    if (move) {
      const name = unquote(at(match, 1));
      const target = unquote(at(move, 2));
      const separator = name.lastIndexOf('.');
      const nextName =
        move[1] === 'rename to'
          ? name.slice(0, separator + 1) + target
          : target + '.' + name.slice(separator + 1);
      const args = '(' + signature(inner) + ')';
      return {
        defines: [],
        supersedes: [],
        movedFunction: { from: name + args, to: nextName + args },
      };
    }
  }
  if (
    (match =
      /^drop function (?:if exists )?(.*?)(?: cascade| restrict)?;?$/u.exec(
        sql,
      ))
  ) {
    const keys = functionRefs(at(match, 1));
    // A drop also removes the privileges granted or revoked on it.
    const revokes = keys.map(
      (key) => `on-function ${key.slice('function '.length)}`,
    );
    return { defines: [], supersedes: [...keys, ...revokes] };
  }
  if (
    (match = new RegExp(
      `^create (?:or replace )?(?:constraint )?trigger ${NAME} .*? on ${NAME}`,
      'u',
    ).exec(sql))
  ) {
    const key = `trigger ${unquote(at(match, 2))}.${unquote(at(match, 1))}`;
    return { defines: [key], supersedes: [key], object: key };
  }
  if (
    (match = new RegExp(
      `^drop trigger (?:if exists )?${NAME} on ${NAME}`,
      'u',
    ).exec(sql))
  )
    return {
      defines: [],
      supersedes: [`trigger ${unquote(at(match, 2))}.${unquote(at(match, 1))}`],
    };
  if (
    (match = new RegExp(
      `^(create|alter|drop) policy (?:if exists )?${NAME} on ${NAME}`,
      'u',
    ).exec(sql))
  ) {
    const key = `policy ${unquote(at(match, 3))}.${unquote(at(match, 2))}`;
    return match[1] === 'create'
      ? { defines: [key], supersedes: [key], object: key }
      : match[1] === 'alter'
        ? { defines: [key], supersedes: [key], object: key }
        : { defines: [], supersedes: [key] };
  }
  if (
    (match = new RegExp(`^create (?:or replace )?view ${NAME}`, 'u').exec(sql))
  ) {
    const key = `view ${unquote(at(match, 1))}`;
    return { defines: [key], supersedes: [key], object: key };
  }
  if ((match = new RegExp(`^drop view (?:if exists )?${NAME}`, 'u').exec(sql)))
    return { defines: [], supersedes: [`view ${unquote(at(match, 1))}`] };
  if (
    (match = new RegExp(
      `^alter table (?:if exists )?(?:only )?${NAME} `,
      'u',
    ).exec(sql))
  ) {
    // Every action's key; the statement supersedes them all.
    const masked = normalise(mask(text));
    const head = new RegExp(
      `^alter table (?:if exists )?(?:only )?${NAME} `,
      'u',
    ).exec(masked);
    const table = unquote(at(match, 1));
    const keys: string[] = [];
    const defines: string[] = [];
    for (const action of splitTopLevel(
      masked.slice(head?.[0].length ?? masked.length).replace(/;$/u, ''),
    )) {
      const key = alterActionKey(table, action);
      if (key === undefined) continue;
      keys.push(key.key);
      if (key.defines) defines.push(key.key);
    }
    return { defines, supersedes: keys, object: defines.join(', ') };
  }
  if (
    (match = new RegExp(
      `^create (?:unique )?index (?:concurrently )?(?:if not exists )?${NAME} on (?:only )?${NAME}`,
      'u',
    ).exec(sql))
  ) {
    const key = `index ${bareName(at(match, 1))} on ${unquote(at(match, 2))}`;
    return { defines: [key], supersedes: [key], object: key };
  }
  if (
    (match =
      /^drop index (?:concurrently )?(?:if exists )?(.*?)(?: cascade| restrict)?;?$/u.exec(
        sql,
      ))
  )
    return {
      defines: [],
      supersedes: splitTopLevel(at(match, 1)).map(
        (name) => `index ${bareName(name)}`,
      ),
    };
  if (
    (match = new RegExp(
      `^create (?:unlogged )?table (?:if not exists )?${NAME}\\s*\\(`,
      'u',
    ).exec(sql))
  ) {
    const table = unquote(at(match, 1));
    const masked = normalise(mask(text));
    const open = masked.indexOf('(', at(match, 0).length - 1);
    const keys = splitTopLevel(balanced(masked, open).inner)
      .map((element) => tableElementKey(table, element))
      .filter((key): key is string => key !== undefined);
    return { defines: keys, supersedes: keys, object: `table ${table}` };
  }
  if (
    (match = /^drop table (?:if exists )?(.*?)(?: cascade| restrict)?;?$/u.exec(
      sql,
    ))
  ) {
    const tables = splitTopLevel(at(match, 1)).map(unquote);
    return { defines: [], supersedes: tables.map((table) => `table ${table}`) };
  }
  if (
    (match =
      /^revoke (?:grant option for )?(.*?) on (function |table )?(.*?) from (.*?)(?: cascade| restrict)?;?$/u.exec(
        sql,
      ))
  ) {
    const onFunction = match[2] === 'function ';
    const objects = onFunction
      ? functionRefs(at(match, 3)).map((key) => `on-${key}`)
      : splitTopLevel(at(match, 3)).map(
          (table) => `on-table ${unquote(table)}`,
        );
    const grantees = splitTopLevel(at(match, 4)).map(unquote);
    const defines = privilegeKeys(at(match, 1), objects, grantees);
    return {
      defines,
      supersedes: defines,
      object: `revoke ${objects.join(', ')} from ${grantees.join(', ')}`,
    };
  }
  return { defines: [], supersedes: [] };
}

/** Whether a later key overwrites an earlier defined key. */
function covers(later: string, earlier: string): boolean {
  if (later === earlier) return true;
  // drop function f (no argument list) or a create of f: the unqualified-overload form
  const fn = /^function (.*)\(\*\)$/u.exec(later);
  if (fn !== null && earlier.startsWith(`function ${at(fn, 1)}(`)) return true;
  const onFn = /^on-function (.*)\(\*\)$/u.exec(later);
  if (onFn !== null && earlier.startsWith(`revoke on-function ${at(onFn, 1)}(`))
    return true;
  // a dropped function drops the privileges revoked on it
  if (
    later.startsWith('on-function ') &&
    earlier.startsWith(`revoke ${later} `)
  )
    return true;
  // a dropped table drops its triggers, policies, RLS switches and privileges
  const table = /^table (.*)$/u.exec(later);
  if (table !== null) {
    const name = at(table, 1);
    return (
      earlier.startsWith(`trigger ${name}.`) ||
      earlier.startsWith(`policy ${name}.`) ||
      earlier === `rls ${name}` ||
      earlier === `force-rls ${name}` ||
      earlier.startsWith(`revoke on-table ${name} `) ||
      earlier.startsWith(`constraint ${name}.`) ||
      (earlier.startsWith('index ') && earlier.endsWith(` on ${name}`))
    );
  }
  // drop index n (it names no table) covers the index n on any table
  if (
    later.startsWith('index ') &&
    !later.includes(' on ') &&
    earlier.startsWith(`${later} on `)
  )
    return true;
  // a revoke of ALL, or of a whole-table privilege, covers a narrower revoke
  const revoke = /^revoke (\S+ \S+) (\S+) (\S+)(?: \((.*)\))?$/u.exec(later);
  const prior = /^revoke (\S+ \S+) (\S+) (\S+)(?: \((.*)\))?$/u.exec(earlier);
  if (revoke !== null && prior !== null) {
    const sameTarget = revoke[1] === prior[1] && revoke[2] === prior[2];
    const privilege = revoke[3] === 'all' || revoke[3] === prior[3];
    const columns = revoke[4] === undefined || revoke[4] === prior[4];
    return sameTarget && privilege && columns;
  }
  return false;
}

export interface MigrationFile {
  readonly path: string;
  readonly sql: string;
}

export interface Offender {
  readonly entry: string;
  readonly file: string;
  readonly object: string;
  readonly redefinedIn: string;
  /** The migration holding the live definition, or why there is none. */
  readonly liveIn: string;
}

export interface Verdict {
  readonly offenders: Offender[];
  readonly classified: number;
  readonly unclassified: string[];
}

export interface ManifestEntry {
  readonly name: string;
  readonly file: string;
  readonly original: string;
}

/** Refuses each entry whose mutated statement a later statement supersedes. */
export function analyse(
  migrations: MigrationFile[],
  entries: ManifestEntry[],
): Verdict {
  const ordered = [...migrations].sort((a, b) => (a.path < b.path ? -1 : 1));
  const parsed = ordered.map((migration) => ({
    path: migration.path,
    sql: migration.sql,
    statements: splitStatements(migration.sql).map((statement) => ({
      ...statement,
      effect: effect(statement.text),
    })),
  }));
  const offenders: Offender[] = [];
  const unclassified: string[] = [];
  let classified = 0;
  for (const entry of entries) {
    const fileIndex = parsed.findIndex(
      (migration) => migration.path === entry.file,
    );
    const migration = parsed[fileIndex];
    assert.ok(
      migration !== undefined,
      `${entry.name}: ${entry.file} is not a migration the scan read (name must match NNNN_*.sql)`,
    );
    const at = migration.sql.indexOf(entry.original);
    assert.notEqual(
      at,
      -1,
      `${entry.name}: original not found in ${entry.file}`,
    );
    const statementIndex = migration.statements.findIndex(
      (statement) => at >= statement.start && at < statement.end,
    );
    const statement = migration.statements[statementIndex];
    let defines =
      statement === undefined
        ? []
        : (definesAt(
            statement.text,
            at - statement.start,
            at - statement.start + entry.original.length,
          ) ?? statement.effect.defines);
    if (statement === undefined || defines.length === 0) {
      unclassified.push(entry.name);
      continue;
    }
    classified += 1;
    let redefinedIn: string | undefined;
    let liveIn: string | undefined;
    for (const [file, laterMigration] of parsed.entries()) {
      if (file < fileIndex) continue;
      const from = file === fileIndex ? statementIndex + 1 : 0;
      for (const later of laterMigration.statements.slice(from)) {
        // PostgreSQL keeps the routine body and its ACL when it moves. A new
        // routine under the old name cannot supersede either one.
        const move = later.effect.movedFunction;
        if (move) {
          defines = defines.map((key) => {
            if (key === `function ${move.from}`) return `function ${move.to}`;
            const prefix = `revoke on-function ${move.from} `;
            return key.startsWith(prefix)
              ? `revoke on-function ${move.to} ${key.slice(prefix.length)}`
              : key;
          });
        }
        const hit = later.effect.supersedes.some((key) =>
          defines.some((defined) => covers(key, defined)),
        );
        if (!hit) continue;
        redefinedIn ??= laterMigration.path;
        // The live definition is the last later statement that re-establishes
        // one of the keys; a final drop with nothing after it leaves none.
        liveIn = later.effect.defines.some((key) => defines.includes(key))
          ? laterMigration.path
          : undefined;
      }
    }
    if (redefinedIn !== undefined)
      offenders.push({
        entry: entry.name,
        file: entry.file,
        object: defines.join(', '),
        redefinedIn,
        liveIn: liveIn ?? 'nothing (it is dropped)',
      });
  }
  return { offenders, classified, unclassified };
}

function repositoryMigrations(): MigrationFile[] {
  return readdirSync('db/migrations')
    .filter((name) => /^\d{4}_.+\.sql$/u.test(name))
    .map((name) => ({
      path: `db/migrations/${name}`,
      sql: readFileSync(`db/migrations/${name}`, 'utf8'),
    }));
}

function repositoryEntries(): ManifestEntry[] {
  const entries: ManifestEntry[] = [];
  for (const path of globSync('test/evidence/*.expected-red.json').sort()) {
    const manifest = JSON.parse(readFileSync(path, 'utf8')) as {
      entries: ManifestEntry[];
    };
    for (const entry of manifest.entries)
      if (entry.file.startsWith('db/migrations/')) entries.push(entry);
  }
  return entries;
}

/** The classified count over this tree; scripts/regen-shared.mjs regenerates CLASSIFIED from it. */
export function repositoryClassified(): number {
  return analyse(repositoryMigrations(), repositoryEntries()).classified;
}

/** Classified migration-targeted entries on this tip. */
// RESOURCE-ALLOCATION-1 review fix: 0197 replaces the unit exclusion by name
// (booking_unit_one_at_a_time); the controls that mutated the unnamed 0059 and
// 0088 exclusions now target it and are classified.
const CLASSIFIED = 3514;

/**
 * Entries the gate cannot classify, each reviewed by hand (CONTROL-ROT-2 fix
 * round 1; recounted by HARDEN-1): 15 GRANT, 17 DO blocks (15 dynamic SQL,
 * 2 one-shot checks), 2 DO-block data UPDATEs (0201), 4 INSERT seed rows,
 * 1 ALTER FUNCTION, 2 ALTER ROLE ... SET, 4 unnamed constraints (3 FOREIGN KEY,
 * 1 UNIQUE), 1 identity column (0298), 4 clauses that the DO block of 0436 puts
 * into functions that stand (WEAR-1), and six that the DO block of 0562 puts there (PICK-1),
 * and one each of 0507, 0509 and 0538 (BATCH-315).
 */
const PINNED_UNCLASSIFIED = [
  'a6-files-closed', // DO block (0473 changes staff_member_closed_part in place; nothing later restates it)
  'a6-files-closed-in-sets', // DO block (0473, the same for staff_part_waits)
  'a6-store-not-counted', // DO block (0484, what carry_record_files asks of the room; nothing later restates it)
  'a6-undo-over-added-file', // DO block (0473 changes press_touched in place; nothing later restates it)
  'adopt-mismatched-attempt', // Migration 0538 inserts the consent's attempt in the live open_item_adopt_groups function.
  'adopt-rule-once-for-a-group', // DO block (0522 puts the check into ledger_adopts_complete; nothing later restates it)
  'adopt-yes-that-ended', // what the DO block of 0538 puts into open_item_adopt_groups
  'answers-row-asks-again', // DO block (0511 changes staff_upgrade_maker in place; run red, nothing later restates it)
  'answers-sender-approves', // DO block (0511, the same for staff_release_target)
  // ASK-PERSON-1: it changes a body by its text, in a DO; read by hand, and run red.
  'ask-own-person-answers',
  'aw-row-in-the-database', // DO block (0472, the row it puts into staff_member_closed_part; nothing later restates it)
  'aw-set-in-the-database', // DO block (it adds the rule asked only of some to staff_part_waits; nothing later rewrites it)
  // BATCH-294: they change the text a DO puts into staff_part_waits; read by hand, and run red.
  // TOGETHER-1 (0444): it changes staff_part_waits by its text, in a DO; what 0469 and
  // 0470 put in after it stands elsewhere in that text. Read by hand.
  'b296-closed-part-inside-a-set',
  'b298-app-closes-a-month', // DO-block exchange (0469 role_press_held; run red, nothing later restates it)
  'b298-app-gets-the-box', // DO-block exchange (0469 staff_choice_grants; run red, nothing later restates it)
  'b299-old-months-net-at-once', // DO-block phrase of bank_undone_pairs (0453; read by hand: nothing later says that function anew)
  'b302-files-row-read-in-place', // DO block (0473, the row of a6-files-closed, read by the tests' own reader)
  'b303-booked-hours-told-in-one-zone', // DO block (0479 changes booking_move_open in place; nothing later restates it)
  'b303-moved-into-the-night', // DO block (0479, the same for booking_guard_plan)
  'b303-moved-to-the-hours-that-were-typed', // DO block (0479, the same for booking_resolve_window)
  'b303-plan-closed-in-sets', // DO block (0477, the row it puts into staff_part_waits; nothing later restates it)
  'b303-set-parts-closed-in-sets', // DO block (0478, the row it puts into staff_part_waits; nothing later restates it)
  'b304-currency-told-before-the-yes', // DO block (0489, the phrase it puts into opening_bills_read; nothing later restates it)
  'b312-part-db-finishes', // DO block (0537 adds finishes to staff_member_closed_part, never restated later)
  'bank-explicit-only', // DO-block UPDATE (0201 bank engine grant rows explicit-only; nothing later rewrites them)
  'batch-257-send-recorded-by-a-robot', // DO-block trigger list (0245: the sends' rows)
  'batch-257-tracking-yes-by-a-robot', // DO-block trigger list (0245: the tracking switch's row)
  'bt-closed-in-sign-in', // DO block (0478, the row it puts into staff_member_closed_part; nothing later restates it)
  'c5-everybody-may-keep-a-basket', // DO-block dynamic SQL (what is taken from everybody in 0468)
  'c6-without-a-page', // DO block (0483 changes outside_sorted in place; nothing later restates it)
  'calendar-backfill-verbatim', // INSERT seed (0073 backfill)
  'calendar-set-booking-of-its-moment', // DO block (0479 changes the readers of the frozen calendar in place; nothing later restates them)
  // CHANGE-ACT: a row of the live text of `staff_member_closed_part`, put in place by its migration.
  'change-act-asking-closed',
  // 0553 changes the standing staff_live_needs and staff_live_holds in place.
  'change-value-actions',
  'change-value-global',
  'change-value-mixed',
  'change-value-moved',
  'change-value-owner',
  'change-value-resource',
  'changed-terms-told-to-nobody', // DO block (0509 changes staff_apply_decision in place; run red, nothing later restates it)
  'code-flow-signed-in-rows-closed', // DO block (0507 puts the one word into functions that stand; nothing later restates them)
  'company-set-up-grant', // GRANT EXECUTE of a function of 0502, granted once and never again
  'confirmation-grant-issuer-log-parameters', // ALTER ROLE (0213 issuer log parameters; nothing later resets them)
  'confirmation-grant-runtime-login-issues', // GRANT (0213 confirmation_grant_issue to the approval issuer only)
  'daily-step-worker-only', // GRANT (0255 item functions to the worker login only)
  'documents-stored-quota', // DO block (0484, the same for document_publish_stage)
  'door-1b-design-asks-the-call', // DO-block dynamic SQL (0469 adds the question to read_tenant_release_artifacts, 0033; nothing later rewrites it)
  'door-1b-member-of-nothing', // GRANT (0469: the answering login; the control makes it a member of the pages' login)
  'door-1b-no-rule-for-everybody', // GRANT (0469; the control adds a row rule for everybody after it)
  'door-1c-no-report-without-a-line', // GRANT (0469; the control gives the answering login one function more)
  'door-2-an-unsigned-run-says-yes', // 0498 changes program_ask_answerable in place. No later migration replaces this guard.
  'erasing-cost-object', // INSERT seed (0486: the answer for the dimension sets of the books; nothing later rewrites the row)
  'erasing-no-login-more', // DO-block REVOKE (0486: every function of the rules is taken from everybody, then given by name)
  'fa-cost-line-company', // unnamed FOREIGN KEY (0191 fixed_assets source entry)
  'fa-wiring-explicit-only', // INSERT seed (0206 capability_engine_grants; no later migration rewrites the row)
  'file-list-to-its-readers', // DO-block text put into file_readings_read (0464; nothing later replaces that function)
  'file-room-customers-beside-staff', // text a DO puts into contact_upload_stage (0484, nothing later restates it); read by hand, and run red
  'file-room-ends', // text a DO puts into document_publish_stage (0484, nothing later restates it); read by hand, and run red
  'g12-company', // unnamed FOREIGN KEY (0083 open_item_post_dispositions)
  'g12-s2-company-account', // unnamed FOREIGN KEY (0090 ledger_account_bindings)
  'goods-odd-refused-in-real-sign-in', // DO block (0493, the row it puts into staff_member_closed_part; nothing later restates it)
  'history-order-given-by-the-database', // ADD COLUMN identity (0298 stored_order; nothing later alters it)
  'intercompany-binding-storage-own-company', // unnamed FOREIGN KEY (0185 ledger_intercompany_accounts; no later migration drops or replaces it)
  'intercompany-explicit-only', // DO-block UPDATE (0201 intercompany engine grant rows explicit-only; nothing later rewrites them)
  'issued-into-books-that-began', // DO-block clause (0521, put into open_item_post_account_plan; read by hand: nothing later restates it)
  'join-closed-alone-database', // DO block (0550, the two lines it puts into staff_change_admitted; run red, nothing later restates it)
  'ledger-balanced-definer', // ALTER FUNCTION ... SECURITY DEFINER (0074)
  'ledger-chart-execute', // GRANT (0074)
  'ledger-core-role-pin', // INSERT seed (0071)
  'ledger-forced-rls', // DO-block dynamic SQL (0071)
  'ledger-no-table-grant', // GRANT (0071)
  'ledger-op-execute', // GRANT (0074)
  'ledger-put-execute', // GRANT (0074)
  'lh-row-in-the-database', // DO block (it adds a record that has to name it to staff_member_closed_part; nothing later rewrites it)
  'lh-set-in-the-database', // DO block (the same to staff_part_waits; nothing later rewrites it)
  'mc-wear-before-the-way-back', // DO-block clause (0436 own_equipment_plan; the text that stands, nothing later restates it)
  'moving-over-machine-not-twice', // DO-block phrase of fixed_asset_entry_stands (0444; read by hand: nothing later says that function anew)
  'old-bill-past-an-approval', // DO-block clause (0521, put into open_item_carry_in; read by hand: nothing later restates it)
  // Its migration puts one line into the live staff_part_waits, as the door for a
  // company's own apps does before it.
  'outside-b1-closed-set',
  'outside-customer-closed-list', // GRANT (two functions to the customers' login; no later migration grants it more)
  'outside-door-rights-per-login', // GRANT (outside_note_write to the worker's verifier login only)
  'outside-pictures-no-login-more', // GRANT (the three functions of the small copies to the worker's clean-up login only)
  'outside-visitor-effective-rights', // GRANT (the schema to the visitor's login; no later migration grants it more)
  'outside-visitor-lock-functions', // DO-block dynamic SQL (each login may run only what it needs)
  'outside-visitor-policy-of-the-reader', // DO-block dynamic SQL (the reader's policy on tables that stand)
  'p2b-open-changed', // Migration 0539 adds a second count to part_go_live. No later migration restates it.
  // PARTS-2-JOIN-1: each read by hand, and run red. 0534 puts a clause into three functions
  // that stand; nothing later restates them.
  'p2j-equipment-old-number',
  'p2j-kind-by-old-number',
  'p2j-unit-gone-by-old-number',
  'p2r-carried-switch-is-on', // INSERT (0528 carries the rows of 0306 and 0514 over; nothing later rewrites them)
  'parts1-closed-in-the-database', // DO block (0537, a line it puts into staff_member_closed_part; nothing later restates it)
  'parts1-count-for-two-logins', // GRANT (part_boxes_held to the two logins of the switch, 0537; no later migration grants it more)
  'parts1-program-written-company', // DO block (0536 binds program_act_write's read of its result to the company; no later restatement)
  // PROGRAMS-APPS-SIGNED-1 (0508): what a DO puts into connection_key_live; nothing later restates it.
  'pas1-open-call-goes-on',
  'pas1-word-lapses-questions', // the same (0508), in program_asks_off
  'payment-id-earned', // 0545 changes the live supplied-line date check in open_item_post in place.
  'payment-id-self', // 0543 builds the typed open_item_target_shape from the original predicate in a DO block.
  'payment-line-clock-running', // 0541 inserts this in open_item_settle. The 0542 edits preserve that check.
  'pick-booking-days-by-calendar',
  // PICK-1 (0562): each exact original occurs once in the regenerated live
  // routine and once in its migration. 0563 does not restate either writer.
  'pick-booking-raw-begins-now', // booking_apply, after endpoint permissions
  'pick-booking-raw-kit-length', // booking_apply_kit, unconditional member check
  'pick-booking-raw-length', // booking_apply, exact released length after permissions
  'pick-booking-raw-one-only', // booking_apply, after endpoint permissions
  'pick-booking-raw-outage-length', // booking_apply, unconditional non-commitment dispatch
  'ps1-failed-runs-hide-no-decision', // DO block (0507 puts the one word into functions that stand; nothing later restates them)
  'ps1-no-answer-is-taken', // DO block (0507 puts the one word into functions that stand; nothing later restates them)
  'ps1-no-clock-is-set', // DO block (0507 puts the one word into functions that stand; nothing later restates them)
  'ps1-no-retry-while-shut', // DO block (0507 puts the one word into functions that stand; nothing later restates them)
  'ps1-no-run-is-ended-by-the-older-door', // DO block (0507 puts the one word into functions that stand; nothing later restates them)
  'ps1-no-run-is-stopped-from-outside', // DO block (0507 puts the one word into functions that stand; nothing later restates them)
  'ps1-no-start-by-mail-is-chosen', // DO block (0507 puts the one word into functions that stand; nothing later restates them)
  'ps1-no-waiting-start-begins', // DO block (0507 puts the one word into functions that stand; nothing later restates them)
  'ps1-the-program-is-read-before-it-is-signed', // DO block (0507 puts the one word into functions that stand; nothing later restates them)
  'ps1-the-word-is-off', // DO block (0507 puts the one word into functions that stand; nothing later restates them)
  'purchase-author-reviews-own-design', // DO block (0511, the same text as answers-sender-approves; nothing later restates it)
  'role-outlives-reads-after-the-drop', // DO block (0527 changes workflow_role_put in place; run red, nothing later restates it)
  'role-outlives-says-it-runs-on', // DO block (0513 changes workflow_role_terms in place; run red, nothing later restates it)
  'role-tree-open-in-the-database', // DO block (0495, the row it puts into staff_member_closed_part; nothing later restates it)
  'rt-closed-in-sign-in', // DO block (0477, the row it puts into staff_member_closed_part; nothing later restates it)
  'runtime-writes-give-up', // GRANT (0190 give-ups: runtime reads, never writes; no later migration grants on the table)
  'sched-3a-no-booking-yes', // DO-block trigger list (0245: the booking grant table's row)
  'sched4a-runtime-cannot-deliver', // GRANT (0144 deliver_schedule_inbox_entry to the worker only)
  'sched4a-worker-cannot-read', // GRANT (0144 schedule inbox reads and mark to the staff runtime only)
  'settlement-company-grant', // 0542 inserts the exact ID check into open_item_verify_legs. No later migration replaces it.
  'sign-slot-floor-grant', // GRANT (0138 consent floor and waiting count to the Customize login only)
  'signed-terms-decide-at-the-migration', // UPDATE backfill (0390 approved_changes; runs once, nothing later rewrites it)
  'step-back-design-reviewer', // DO block (0509, the same for staff_upgrade_preparation)
  'step-back-worker-names-another', // DO block (0509, the same for staff_insert_review_preparation)
  'supplier-return-grant-row-implied', // INSERT seed (0234 capability_engine_grants; no later migration rewrites the row)
  'sy1-a-paper-of-another-day', // DO-block text (0519 puts it into standing_yes_figure; nothing later restates it); read by hand, and run red
  'sy1-a-payment-is-for-this-document', // DO-block text (0519 puts it into standing_yes_figure; nothing later restates it); read by hand, and run red
  'sy1-a-refund-is-no-bill', // DO-block text (0519 puts it into standing_act_never; nothing later restates it); read by hand, and run red
  'sy1-an-issue-names-its-use', // DO-block text (0519 puts it into the guard of the open-item grants; nothing later restates it); read by hand, and run red
  'sy1-finished-goods-stay-a-persons', // DO-block text (0512 puts it into standing_act_never; nothing later restates it); read by hand, and run red
  'sy1-one-post-carries-two-acts', // DO-block text (0519 puts it into standing_yes_figure; nothing later restates it); read by hand, and run red
  'sy1-payment-settles-the-bill', // 0519 adds the balance after the application check to standing_yes_figure in a DO block. No later definition replaces it.
  'sy1-the-grant-names-its-use', // DO-block text (0512 puts it into the guard of the inventory grants; nothing later restates it); read by hand, and run red
  'sy1-use-the-signed-payment', // 0519 adds the source payment check to standing_yes_figure in a DO block. No later definition replaces it.
  'sy1-what-starts-when-it-is-paid', // DO-block text (0519 puts it into standing_act_parts; nothing later restates it); read by hand, and run red
  't1-rights-no-wider', // INSERT seed (0296 capability_engine_grants; no later migration rewrites the rows)
  'tasks-survive-runtime-login-logs-no-parameters', // ALTER ROLE ... SET (0213 runtime log_parameter_max_length; nothing later resets it)
  'tax-forced-rls', // DO-block dynamic SQL (0072)
  'tax-function-execute', // DO-block dynamic SQL (0072)
  'tax-no-table-grant', // DO-block dynamic SQL (0072)
  'tax-starter-pinned', // INSERT seed (0072)
  'upgrade-inserter-verifier-only', // GRANT (0207 upgrade inserter, pre-check and evidence witness to the verifier only; nothing later grants them)
  'void-of-an-entry-before-the-day', // DO-block clause (0521, put into open_item_post_v1; read by hand: nothing later restates it)
  'void-outside-with-tax', // DO-block clause (0521, put into open_item_post_v1; read by hand: nothing later restates it)
  'wa-closed-in-a-set-sql', // DO block (it adds the words a person agrees to to staff_part_waits; nothing later rewrites it)
  'wa-closed-sql', // DO block (0476, the same to staff_member_closed_part; nothing later rewrites it)
  'wear-own-equipment-as-read', // DO-block clause (0436 own_equipment_plan; nothing later restates it)
  'wear-plan-needs-the-right', // DO-block clause (0436 fixed_asset_review; nothing later restates it)
  'wear-sold-before-it-is-worn', // DO-block clause (0436 fixed_asset_dispose; nothing later restates it)
  'work-log-read-not-for-customers', // GRANT (0134 work_log_for_record to the staff runtime only)
  'workflow-yes-closed-not-listed', // DO block (0507 puts the one word into functions that stand; nothing later restates them)
  'workflow-yes-lapsed-not-applied', // what the DO block of 0509 puts into staff_apply_decision
  'workflow-yes-pushes-nothing-off', // what the DO block of 0507 puts into staff_review_choices
  'workflow-yes-ships-closed', // DO block (0507 puts the one word into functions that stand; nothing later restates them)
  'x14-sign-flag-grant', // GRANT (0128 signature_seal_flag to the staff runtime only)
  'x14-sign-seal-grant', // GRANT (0128 signature_seal to the sealer login)
  'x30-refuse-pending-legacy-amendment', // one-shot DO check (0122)
  'x30-refuse-pending-legacy-approval', // one-shot DO check (0122)
  'x38-edition-across-definitions', // unnamed UNIQUE (0124 customer_statement_captures)
];

test('every migration-targeted expected-red control mutates the live definition', () => {
  const entries = repositoryEntries();
  const verdict = analyse(repositoryMigrations(), entries);
  // Zero input is its own vacuity vector, and so is a regression that moves
  // entries out of the classified population: both counts are exact. An entry
  // that the gate cannot classify is never refused, so the unclassified list
  // is pinned by name; a new one (DO-block dynamic SQL, GRANT, INSERT seed,
  // ALTER FUNCTION, an unnamed constraint, a mis-split statement) fails here
  // until a reviewer confirms by hand that nothing later supersedes it and
  // adds it below. A new classified entry only moves CLASSIFIED.
  assert.deepEqual(
    [...verdict.unclassified].sort(),
    PINNED_UNCLASSIFIED,
    'a migration-targeted control the gate cannot classify: review it by hand, then pin it',
  );
  assert.equal(
    verdict.classified,
    CLASSIFIED,
    'the classified population moved; if entries were added or removed, update CLASSIFIED',
  );
  assert.equal(entries.length, CLASSIFIED + PINNED_UNCLASSIFIED.length);
  assert.deepEqual(
    verdict.offenders.map(
      (offender) =>
        `${offender.entry}: ${offender.object} in ${offender.file} is redefined by ${offender.redefinedIn}; live in ${offender.liveIn}`,
    ),
    [],
    'these controls mutate a definition a later migration replaces; point `file` at the live one',
  );
});

// --- Negative controls: each varies one property and must be refused. -----

const base = (sql: string): MigrationFile => ({
  path: 'db/migrations/0001_a.sql',
  sql,
});
const later = (sql: string): MigrationFile => ({
  path: 'db/migrations/0002_b.sql',
  sql,
});
const entry = (original: string): ManifestEntry => ({
  name: 'control',
  file: 'db/migrations/0001_a.sql',
  original,
});
const FUNCTION = (body: string, args = 'company uuid, amount numeric') =>
  `CREATE OR REPLACE FUNCTION platform.check_it(${args}) RETURNS void LANGUAGE plpgsql AS $fn$\nBEGIN\n  ${body};\nEND;\n$fn$;\n`;
const refused = (migrations: MigrationFile[], original: string): string[] =>
  analyse(migrations, [entry(original)]).offenders.map(
    (offender) => offender.redefinedIn,
  );

test('a later CREATE OR REPLACE of the same function is refused, naming the redefiner', () => {
  const migrations = [
    base(FUNCTION('IF amount < 0 THEN RAISE')),
    later(FUNCTION('PERFORM 1', 'c uuid, a numeric')),
  ];
  assert.deepEqual(refused(migrations, 'IF amount < 0'), [
    'db/migrations/0002_b.sql',
  ]);
});

test('a moved function keeps its body through reuse of its name until the moved overload is replaced', () => {
  const created = base(
    'CREATE FUNCTION a.f(x int) RETURNS int AS $$ SELECT 101 $$ LANGUAGE sql;',
  );
  const check = entry('SELECT 101');
  const moves =
    'ALTER FUNCTION a.f(int) SET SCHEMA b; ALTER FUNCTION b.f(int) RENAME TO g; CREATE FUNCTION a.f(x int) RETURNS int AS $$ SELECT 102 $$ LANGUAGE sql;';
  assert.deepEqual(analyse([created, later(moves)], [check]).offenders, []);
  const changed = later(
    moves +
      ' CREATE OR REPLACE FUNCTION b.g(x int) RETURNS int AS $$ SELECT 103 $$ LANGUAGE sql;',
  );
  assert.equal(
    analyse([created, changed], [check]).offenders[0]?.liveIn,
    changed.path,
  );
});

test('a same-file later redefinition, a DROP FUNCTION and a DROP+CREATE are refused', () => {
  assert.deepEqual(
    refused(
      [base(FUNCTION('IF amount < 0 THEN RAISE') + FUNCTION('PERFORM 2'))],
      'IF amount < 0',
    ),
    ['db/migrations/0001_a.sql'],
  );
  assert.equal(
    refused(
      [
        base(FUNCTION('IF amount < 0 THEN RAISE')),
        later('DROP FUNCTION platform.check_it(uuid, numeric);'),
      ],
      'IF amount < 0',
    ).length,
    1,
  );
  assert.equal(
    refused(
      [
        base(FUNCTION('IF amount < 0 THEN RAISE')),
        later('DROP FUNCTION IF EXISTS platform.check_it;'),
      ],
      'IF amount < 0',
    ).length,
    1,
  );
});

test('a different overload, or a function only called later, is not refused', () => {
  const migrations = [
    base(FUNCTION('IF amount < 0 THEN RAISE')),
    later(
      `${FUNCTION('PERFORM 1', 'company uuid')}SELECT platform.check_it(NULL, 1);`,
    ),
  ];
  assert.deepEqual(refused(migrations, 'IF amount < 0'), []);
  assert.equal(analyse(migrations, [entry('IF amount < 0')]).classified, 1);
});

test('a schema move preserves the function body until it is replaced at its new home', () => {
  const original = 'IF amount < 0';
  const migrations = [
    base(FUNCTION(`${original} THEN RAISE`)),
    later(
      'ALTER FUNCTION platform.check_it(uuid, numeric) SET SCHEMA internal;\n' +
        FUNCTION('PERFORM 1'),
    ),
  ];
  assert.deepEqual(refused(migrations, original), []);

  const replacement = {
    path: 'db/migrations/0003_c.sql',
    sql: FUNCTION('PERFORM 2').replace(
      'platform.check_it',
      'internal.check_it',
    ),
  };
  assert.deepEqual(refused([...migrations, replacement], original), [
    replacement.path,
  ]);
});

test('triggers, policies, RLS switches and REVOKEs are superseded by their later forms', () => {
  const trigger =
    'CREATE TRIGGER t_guard BEFORE UPDATE ON platform.t FOR EACH ROW EXECUTE FUNCTION platform.g();';
  assert.equal(
    refused(
      [base(trigger), later('DROP TRIGGER t_guard ON platform.t;')],
      'BEFORE UPDATE',
    ).length,
    1,
  );
  assert.equal(
    refused([base(trigger), later('DROP TABLE platform.t;')], 'BEFORE UPDATE')
      .length,
    1,
  );
  assert.equal(
    refused(
      [base(trigger), later('DROP TRIGGER other ON platform.t;')],
      'BEFORE UPDATE',
    ).length,
    0,
  );

  const policy = 'CREATE POLICY p ON platform.t USING (tenant_id = 1);';
  assert.equal(
    refused(
      [base(policy), later('ALTER POLICY p ON platform.t USING (true);')],
      'tenant_id = 1',
    ).length,
    1,
  );

  const rls = 'ALTER TABLE platform.t\n  ENABLE ROW LEVEL SECURITY;';
  assert.equal(
    refused(
      [base(rls), later('ALTER TABLE platform.t ENABLE ROW LEVEL SECURITY;')],
      'ENABLE ROW',
    ).length,
    1,
  );
  assert.equal(
    refused(
      [base(rls), later('ALTER TABLE platform.t FORCE ROW LEVEL SECURITY;')],
      'ENABLE ROW',
    ).length,
    0,
  );

  const revoke = 'REVOKE UPDATE (status, reason) ON platform.t FROM worker;';
  assert.equal(
    refused(
      [base(revoke), later('REVOKE UPDATE ON platform.t FROM worker;')],
      'REVOKE UPDATE',
    ).length,
    1,
  );
  assert.equal(
    refused(
      [base(revoke), later('REVOKE ALL ON platform.t FROM worker;')],
      'REVOKE UPDATE',
    ).length,
    1,
  );
  assert.equal(
    refused(
      [base(revoke), later('REVOKE UPDATE ON platform.t FROM other;')],
      'REVOKE UPDATE',
    ).length,
    0,
  );

  const revokeFn = 'REVOKE ALL ON FUNCTION platform.f(uuid) FROM PUBLIC;';
  assert.equal(
    refused(
      [base(revokeFn), later('DROP FUNCTION platform.f(uuid);')],
      'REVOKE ALL',
    ).length,
    1,
  );
  assert.equal(
    refused(
      [base(revokeFn), later('DROP FUNCTION platform.f(text);')],
      'REVOKE ALL',
    ).length,
    0,
  );
});

test('semicolons inside dollar quotes, strings and comments do not split a statement', () => {
  const sql =
    "-- a; b\nCREATE FUNCTION f() RETURNS text AS $x$ SELECT ';' ; $x$ LANGUAGE sql;\nSELECT 'a;b';";
  assert.equal(splitStatements(sql).length, 2);
  assert.equal(
    signature('in company uuid, out total numeric, amount numeric default 0'),
    'uuid,numeric',
  );
  assert.equal(
    signature('at timestamp with time zone, n int'),
    'timestamp with time zone,integer',
  );
});

// --- CONTROL-ROT-2 fix round 1: constraints and indexes. ---------------------

test('the pre-fix pur-2b entry (0023 digest-version CHECK) is refused against the real migrations, live in 0099', () => {
  const verdict = analyse(repositoryMigrations(), [
    {
      name: 'migration-does-not-admit-version-four (as it stood at 30bd1bd)',
      file: 'db/migrations/0023_inventory_stock_count_companion_digest_version.sql',
      original: '  CHECK (input_digest_version IN (1, 2, 3, 4));',
    },
  ]);
  assert.deepEqual(
    verdict.offenders.map((offender) => [
      offender.object,
      offender.redefinedIn,
      offender.liveIn,
    ]),
    [
      [
        'constraint platform.semantic_operation_receipts.semantic_operation_receipts_input_digest_version',
        'db/migrations/0027_receipt_posting.sql',
        'db/migrations/0099_document_stock_issue.sql',
      ],
    ],
  );
});

test('a named constraint is superseded by a later DROP CONSTRAINT, DROP+ADD, or DROP TABLE', () => {
  const table =
    'CREATE TABLE platform.t (\n  id int,\n  CONSTRAINT t_shape CHECK (id > 0),\n  CHECK (id < 9)\n);';
  assert.deepEqual(
    refused(
      [base(table), later('ALTER TABLE platform.t DROP CONSTRAINT t_shape;')],
      'CHECK (id > 0)',
    ),
    ['db/migrations/0002_b.sql'],
  );
  assert.equal(
    refused([base(table), later('DROP TABLE platform.t;')], 'CHECK (id > 0)')
      .length,
    1,
  );
  assert.equal(
    refused(
      [base(table), later('ALTER TABLE platform.t DROP CONSTRAINT t_other;')],
      'CHECK (id > 0)',
    ).length,
    0,
  );
  // The pur-2b shape: ADD CONSTRAINT, then a later DROP + ADD of the same name.
  const add =
    'ALTER TABLE platform.r\n  ADD CONSTRAINT r_version\n  CHECK (v IN (1, 2));';
  const verdict = analyse(
    [
      base(add),
      later(
        'ALTER TABLE platform.r\n  DROP CONSTRAINT r_version;\nALTER TABLE platform.r\n  ADD CONSTRAINT r_version\n  CHECK (v IN (1, 2, 3));',
      ),
    ],
    [entry('  CHECK (v IN (1, 2));')],
  );
  assert.deepEqual(
    verdict.offenders.map((offender) => offender.liveIn),
    ['db/migrations/0002_b.sql'],
  );
  // A single DROP X, ADD X statement (0042's form) re-establishes it.
  assert.deepEqual(
    analyse(
      [
        base(add),
        later(
          'ALTER TABLE platform.r DROP CONSTRAINT r_version, ADD CONSTRAINT r_version CHECK (v IN (1));',
        ),
      ],
      [entry('CHECK (v IN (1, 2))')],
    ).offenders.map((offender) => offender.liveIn),
    ['db/migrations/0002_b.sql'],
  );
});

test('an unnamed CHECK is not attached to a neighbouring constraint name; a column-level named CHECK is keyed', () => {
  const table =
    'CREATE TABLE platform.t (\n  id int CHECK (id <> 5),\n  n int NOT NULL CONSTRAINT t_n CHECK (n >= 0),\n  CONSTRAINT t_shape CHECK (id > 0),\n  CHECK (id < 9)\n);';
  const dropShape = later(
    'ALTER TABLE platform.t DROP CONSTRAINT t_shape, DROP CONSTRAINT t_n;',
  );
  // The unnamed table CHECK after t_shape and the unnamed column CHECK stay unclassified.
  for (const original of ['CHECK (id < 9)', 'CHECK (id <> 5)']) {
    const verdict = analyse([base(table), dropShape], [entry(original)]);
    assert.deepEqual(verdict.unclassified, ['control'], original);
    assert.equal(verdict.offenders.length, 0, original);
  }
  // A span crossing a named and an unnamed element is not classified either.
  assert.deepEqual(
    analyse(
      [base(table), dropShape],
      [entry('CHECK (id > 0),\n  CHECK (id < 9)')],
    ).unclassified,
    ['control'],
  );
  // `n int NOT NULL CONSTRAINT t_n CHECK (...)`: the CHECK is t_n's.
  assert.equal(refused([base(table), dropShape], 'CHECK (n >= 0)').length, 1);
  // ...but NOT NULL before the CONSTRAINT keyword is not t_n's.
  assert.deepEqual(
    analyse([base(table), dropShape], [entry('n int NOT NULL')]).unclassified,
    ['control'],
  );
  // An unnamed ADD action next to a named DROP in the same ALTER is unclassified.
  assert.deepEqual(
    analyse(
      [
        base(
          'ALTER TABLE platform.t DROP CONSTRAINT t_old,\n  ADD EXCLUDE USING gist (k WITH =) WHERE (live);',
        ),
      ],
      [entry('WHERE (live)')],
    ).unclassified,
    ['control'],
  );
});

test('a named index is superseded by a later DROP INDEX (schema-qualified or not) or DROP TABLE', () => {
  const index =
    "CREATE UNIQUE INDEX t_key ON platform.t (a, b)\n  WHERE kind IN ('x', 'y');";
  assert.deepEqual(
    refused(
      [base(index), later('DROP INDEX platform.t_key;')],
      "WHERE kind IN ('x', 'y')",
    ),
    ['db/migrations/0002_b.sql'],
  );
  assert.equal(
    refused([base(index), later('DROP INDEX IF EXISTS t_key;')], 'WHERE kind')
      .length,
    1,
  );
  assert.equal(
    refused([base(index), later('DROP TABLE platform.t;')], 'WHERE kind')
      .length,
    1,
  );
  assert.equal(
    refused([base(index), later('DROP INDEX platform.t_other;')], 'WHERE kind')
      .length,
    0,
  );
  assert.equal(analyse([base(index)], [entry('WHERE kind')]).classified, 1);
});

test('dollar-quote tags with digits do not split a statement; a manifest file the scan did not read is an error', () => {
  const sql =
    'CREATE FUNCTION f() RETURNS text AS $fn1$ SELECT 1; SELECT 2; $fn1$ LANGUAGE sql;\nSELECT 3;';
  assert.equal(splitStatements(sql).length, 2);
  assert.throws(
    () =>
      analyse(
        [base('SELECT 1;')],
        [{ name: 'control', file: 'db/migrations/1_bad.sql', original: 'x' }],
      ),
    /is not a migration the scan read/u,
  );
});
