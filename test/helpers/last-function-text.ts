/**
 * The text of a database function as the last migration that states it leaves
 * it. A test that names a file goes on reading it when a later migration states
 * the function again, and stays green while the live text has lost a row.
 */
import assert from 'node:assert/strict';
import { globSync, readFileSync } from 'node:fs';

const migrations = () =>
  globSync('db/migrations/*.sql')
    .sort()
    .map((file) => ({ file, sql: readFileSync(file, 'utf8') }));

/** Each text a migration gives `name`, the first one first. */
export function functionTexts(
  name: string,
): { readonly file: string; readonly text: string }[] {
  const stated = new RegExp(
    `CREATE (?:OR REPLACE )?FUNCTION ${name.replaceAll('.', '\\.')}\\s*\\([\\s\\S]*?\\bAS\\s+(\\$\\w*\\$)[\\s\\S]*?\\1`,
    'gu',
  );
  return migrations().flatMap(({ file, sql }) =>
    [...sql.matchAll(stated)].map(([text]) => ({ file, text })),
  );
}

/** What stood in a function and what stands there now. */
type Swap = readonly [was: string, becomes: string];
const LITERAL = String.raw`(?:(\$\w+\$)([\s\S]*?)\1|'((?:[^']|'')*)')`;
const literal = (found: RegExpMatchArray): string =>
  found[2] ?? found[3]!.replaceAll("''", "'");

/**
 * What a migration changes in place of `name`, in either written form:
 * - a row of the schema, the function, what stood there and what stands there
 *   (0419, 0469, 0473), or the function by its signature (0497), each in
 *   dollars or in quotes;
 * - a block for this one function (0444, 0470): `was` and what it is replaced
 *   by, before, after or without `was` itself.
 * A block that opens the function in a form nobody taught this is refused, for
 * its change would be passed over without a word.
 */
export function changesInPlace(name: string, sql: string): readonly Swap[] {
  const [space, routine] = name.split('.');
  const rows = [
    ...sql.matchAll(
      new RegExp(
        `\\('${space!}(?:', '${routine!}|\\.${routine!}\\([^)']*\\))',\\s*${LITERAL},\\s*${LITERAL.replace('\\1', '\\4')}\\)`,
        'gu',
      ),
    ),
  ].map(([, , wasBare, wasQuoted, , bare, quoted]): Swap => [
    wasBare ?? wasQuoted!.replaceAll("''", "'"),
    bare ?? quoted!.replaceAll("''", "'"),
  ]);
  const opened = `pg_get_functiondef('${name}(`;
  const blocks = [...sql.matchAll(/^DO (\$\w*\$)[\s\S]*?\1;/gmu)]
    .map(([block]) => block)
    .filter((block) => block.includes(opened))
    .map((block): Swap => {
      const was = new RegExp(
        `\\bwas constant text\\s*:=\\s*${LITERAL}\\s*;`,
        'iu',
      ).exec(block);
      const now = new RegExp(
        `EXECUTE replace\\(said,\\s*was,\\s*${LITERAL}\\s*(\\|\\|\\s*was)?\\)`,
        'iu',
      ).exec(block);
      const after = new RegExp(
        `EXECUTE replace\\(said,\\s*was,\\s*was\\s*\\|\\|\\s*${LITERAL}\\)`,
        'iu',
      ).exec(block);
      if (was && after) return [literal(was), literal(was) + literal(after)];
      assert.ok(was && now, `${name} is changed in a form nobody can read`);
      return [literal(was), literal(now) + (now[4] ? literal(was) : '')];
    });
  // A block that looks the function up by its name alone (0489).
  if (!rows.length && !blocks.length)
    for (const [block] of sql.matchAll(/^DO (\$\w*\$)[\s\S]*?\1;/gmu))
      assert.ok(
        !(
          block.includes('pg_get_functiondef') &&
          block.includes(`'${routine!}'`)
        ),
        `${name} is changed in a form nobody can read`,
      );
  return [...rows, ...blocks];
}

/** `name` with its schema: "north_star_internal.staff_member_closed_part". */
export function lastFunctionText(name: string): string {
  const last = functionTexts(name).at(-1);
  assert.ok(last, `no migration states ${name}`);
  return migrations()
    .filter(({ file }) => file > last.file)
    .flatMap(({ sql }) => changesInPlace(name, sql))
    .reduce((text, [was, becomes]) => {
      assert.equal(text.split(was).length, 2, `${name} is not that text`);
      return text.replace(was, () => becomes);
    }, last.text);
}

/** Every migration's text, for what any of them may raise. */
export const allMigrations = (): string =>
  migrations()
    .map(({ sql }) => sql)
    .join('\n');
