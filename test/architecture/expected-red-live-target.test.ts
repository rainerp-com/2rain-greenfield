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
 * a view, a table's row-level-security switch, or a REVOKE (object, grantee,
 * privilege, columns). It is superseded by a later CREATE [OR REPLACE] or DROP
 * of the same function / trigger / view, a later CREATE / ALTER / DROP POLICY
 * of the same policy, a later ENABLE / DISABLE of the same RLS switch, a later
 * REVOKE covering the same privilege from the same grantee, a DROP of the
 * function a REVOKE names, or a DROP TABLE of the table a trigger, policy, RLS
 * switch or REVOKE hangs on.
 *
 * WHAT IT CANNOT SEE. Objects created by dynamic SQL inside DO blocks, names
 * resolved through search_path (names compare as written), and statements of
 * any other kind (they are counted as unclassified and never refused). It
 * proves the target is not statically superseded; only a controls run proves
 * the mutation reds.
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
      const tag = /^\$[A-Za-z_]*\$/u.exec(sql.slice(index))?.[0];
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
      `^alter table (?:if exists )?(?:only )?${NAME} (enable|disable|force|no force) row level security`,
      'u',
    ).exec(sql))
  ) {
    const key = `${at(match, 2).endsWith('force') ? 'force-rls' : 'rls'} ${unquote(at(match, 1))}`;
    return { defines: [key], supersedes: [key], object: key };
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
      earlier.startsWith(`revoke on-table ${name} `)
    );
  }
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
    if (migration === undefined) continue;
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
    if (statement === undefined || statement.effect.defines.length === 0) {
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
        const hit = later.effect.supersedes.some((key) =>
          statement.effect.defines.some((defined) => covers(key, defined)),
        );
        if (!hit) continue;
        redefinedIn ??= laterMigration.path;
        // The live definition is the last later statement that re-establishes
        // one of the keys; a final drop with nothing after it leaves none.
        liveIn = later.effect.defines.some((key) =>
          statement.effect.defines.includes(key),
        )
          ? laterMigration.path
          : undefined;
      }
    }
    if (redefinedIn !== undefined)
      offenders.push({
        entry: entry.name,
        file: entry.file,
        object: statement.effect.object ?? statement.effect.defines.join(', '),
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

test('every migration-targeted expected-red control mutates the live definition', () => {
  const entries = repositoryEntries();
  const verdict = analyse(repositoryMigrations(), entries);
  // Zero input is its own vacuity vector: the scan must have read and
  // classified a real population, or it proves nothing.
  assert.ok(
    entries.length >= 200,
    `only ${entries.length} migration-targeted entries were read`,
  );
  assert.ok(
    verdict.classified >= 150,
    `only ${verdict.classified} entries were classified`,
  );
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
