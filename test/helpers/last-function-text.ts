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
    .map((file) => readFileSync(file, 'utf8'));

/** `name` with its schema: "north_star_internal.staff_member_closed_part". */
export function lastFunctionText(name: string): string {
  const stated = new RegExp(
    `CREATE (?:OR REPLACE )?FUNCTION ${name.replaceAll('.', '\\.')}\\s*\\([\\s\\S]*?\\bAS\\s+(\\$\\w*\\$)[\\s\\S]*?\\1`,
    'gu',
  );
  const texts = migrations().flatMap((sql) => [
    ...[...sql.matchAll(stated)].map((found) => found[0]),
  ]);
  const last = texts.at(-1);
  assert.ok(last, `no migration states ${name}`);
  return last;
}

/** Every migration's text, for what any of them may raise. */
export const allMigrations = (): string => migrations().join('\n');
