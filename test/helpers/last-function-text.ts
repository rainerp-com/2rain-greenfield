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
  const [space, routine] = name.split('.');
  // Then what later migrations change in place (0419, 0421): rows of the
  // schema, the function, what stood there and what stands there now.
  const row = new RegExp(
    `\\('${space!}', '${routine!}', \\$a\\$([\\s\\S]*?)\\$a\\$,\\s*\\$b\\$([\\s\\S]*?)\\$b\\$\\)`,
    'gu',
  );
  return migrations()
    .filter(({ file }) => file > last.file)
    .flatMap(({ sql }) => [...sql.matchAll(row)])
    .reduce((text, [, was, becomes]) => {
      assert.equal(text.split(was!).length, 2, `${name} is not that text`);
      return text.replace(was!, () => becomes!);
    }, last.text);
}

/** Every migration's text, for what any of them may raise. */
export const allMigrations = (): string =>
  migrations()
    .map(({ sql }) => sql)
    .join('\n');
