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

/** `name` with its schema: "north_star_internal.staff_member_closed_part". */
export function lastFunctionText(name: string): string {
  const last = functionTexts(name).at(-1);
  assert.ok(last, `no migration states ${name}`);
  return last.text;
}

/** Every migration's text, for what any of them may raise. */
export const allMigrations = (): string =>
  migrations()
    .map(({ sql }) => sql)
    .join('\n');
