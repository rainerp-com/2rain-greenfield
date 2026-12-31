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
  // SHOP-PLAN-3: or changes in place, in the text that stands in the database.
  const inPlace = new RegExp(
    `pg_get_functiondef\\('${name.replaceAll('.', '\\.')}\\(`,
    'u',
  );
  const texts: { file: string; text: string }[] = [];
  for (const { file, sql } of migrations()) {
    for (const [text] of sql.matchAll(stated)) texts.push({ file, text });
    for (const [block] of sql.matchAll(/^DO \$\$[\s\S]*?END \$\$;/gmu)) {
      if (!inPlace.test(block)) continue;
      const was = /was constant text:='((?:[^']|'')*)';/u.exec(block)?.[1];
      const now =
        /replace\(said,\s*was,\s*\$b\$([\s\S]*?)\$b\$(\|\|was)?\)/u.exec(block);
      const last = texts.at(-1);
      assert.ok(was && now && last, `${file} changes ${name} in another way`);
      const from = was.replaceAll("''", "'");
      assert.equal(last.text.split(from).length, 2, `${file}: ${from}`);
      const to = now[1]! + (now[2] ? from : '');
      texts.push({ file, text: last.text.split(from).join(to) });
    }
  }
  return texts;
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
