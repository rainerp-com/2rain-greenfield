/**
 * STORAGE-DEADLOCK-1: a GRANT of REFERENCES or TRIGGER on a live table rewrites
 * its catalog row before the foreign key or trigger locks the table, the
 * reverse of autovacuum's order. `withMaterializerGrant` locks first; this
 * refuses such a GRANT anywhere else in the product's code. The PostgreSQL
 * proof is test/postgres/module-storage-lock-order.test.ts.
 */
import assert from 'node:assert/strict';
import { globSync, readFileSync } from 'node:fs';
import test from 'node:test';

const MATERIALIZER =
  'packages/postgres-provider/src/module-storage-materializer.ts';
const HELPER = 'async function withMaterializerGrant(';

const withoutComments = (source: string) =>
  source.replace(/\/\*[\s\S]*?\*\//gu, '').replace(/^\s*(?:\/\/|--).*$/gmu, '');

/** Each GRANT that lends REFERENCES or TRIGGER (named, ALL, or computed). */
const lendingGrants = (source: string) =>
  [
    ...withoutComments(source).matchAll(
      /\bGRANT\s+(?:[A-Z]+(?:\s*\([^)]*\))?\s*,\s*)*(?:REFERENCES|TRIGGER|ALL|\$\{\w+\})(?=[\s,(])/gu,
    ),
  ].map((match) => match[0].replaceAll(/\s+/gu, ' '));

function helperBody(source: string): string {
  const start = source.indexOf(HELPER);
  assert.ok(start >= 0, 'the locking helper is gone');
  return source.slice(start, source.indexOf('\n}\n', start));
}

test('no product code grants REFERENCES or TRIGGER outside the helper that locks first', () => {
  const files = globSync(['packages/*/src/**/*.ts', 'apps/*/src/**/*.ts']);
  assert.ok(files.includes(MATERIALIZER));
  for (const file of files) {
    let source = readFileSync(file, 'utf8');
    if (file === MATERIALIZER) {
      const helper = helperBody(source);
      assert.deepEqual(lendingGrants(helper), ['GRANT ${privilege}']);
      source = source.replace(helper, '');
    }
    assert.deepEqual(
      lendingGrants(source),
      [],
      `${file} grants REFERENCES or TRIGGER without withMaterializerGrant`,
    );
  }
});

test('the helper locks before it grants, and only two callers say the lock is already held', () => {
  const source = readFileSync(MATERIALIZER, 'utf8');
  const helper = helperBody(source);
  const lock = helper.indexOf('LOCK TABLE');
  assert.ok(lock >= 0 && lock < helper.indexOf('`GRANT '));
  assert.match(helper, /IN SHARE ROW EXCLUSIVE MODE/u);
  // A confirmed fact table (altered just above) and a new companion table.
  const outside = withoutComments(source.replace(helper, ''));
  assert.equal(outside.match(/'held'/gu)?.length, 2);
});

test('the scan sees each way to write such a grant', () => {
  for (const planted of [
    '`GRANT REFERENCES ON t TO r`',
    '`GRANT TRIGGER ON ${table} TO r`',
    '`GRANT SELECT, REFERENCES (id) ON t TO r`',
    '`GRANT SELECT, INSERT,\n  TRIGGER ON t TO r`',
    '`GRANT ALL ON t TO r`',
    '`GRANT ${right} ON t TO r`',
  ])
    assert.equal(lendingGrants(planted).length, 1, planted);
  for (const harmless of [
    '`GRANT SELECT, INSERT ON t TO r`',
    "`GRANT UPDATE (${names.join(', ')}) ON t TO r`",
    '// GRANT REFERENCES ON t',
  ])
    assert.deepEqual(lendingGrants(harmless), [], harmless);
});
