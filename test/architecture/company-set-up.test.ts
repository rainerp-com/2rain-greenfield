/**
 * COMPANY-2: a company is set up by the write that makes it or brings it back.
 * A record is made at one place of the interpreter and at one of the database
 * (`record-table-writes.test.ts` counts every other statement, with its
 * reason), and comes back from the archive at one. So each of them has to set a
 * company up, or never to be about one; and which type is the company is asked
 * of the storage plan, never of a name.
 */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';

const source = readFileSync(
  'packages/postgres-provider/src/module-runtime-interpreter.ts',
  'utf8',
);
const migration = readFileSync('db/migrations/0502_company_set_up.sql', 'utf8');
/** The function of this file in which each match stands, with its text. */
const functionsWith = (pattern: RegExp) =>
  [...source.matchAll(pattern)].map(({ index }) => {
    const start = Math.max(
      source.lastIndexOf('\nasync function ', index),
      source.lastIndexOf('\n  async ', index),
    );
    const text = source.slice(start, source.indexOf('\n}\n', index));
    return { name: /async (?:function )?(#?\w+)/u.exec(text)![1]!, text };
  });

test('the one writer that makes records sets a company up last', () => {
  const made = functionsWith(/INSERT INTO north_star_module\./gu);
  assert.deepEqual(
    made.map(({ name }) => name),
    ['insertRecord'],
  );
  assert.match(
    made[0]!.text,
    /await setUpCompany\(client, entity, input\.recordId, mode, true\);\s*$/u,
  );
});

test('the writer of an app leaves early, and never makes a company', () => {
  const calls = functionsWith(
    /await writeOfApp\(client, input\.recordId, null/gu,
  );
  assert.deepEqual(
    calls.map(({ name }) => name),
    ['insertRecord'],
  );
  const before = calls[0]!.text.split('await writeOfApp(')[0]!;
  assert.match(
    before,
    /if \(entity\.legalEntityMaster\) throw companyNotSetUp/u,
  );
});

test('the one way back from the archive sets a company up last', () => {
  const back = functionsWith(/archive \? 'clock_timestamp\(\)' : 'NULL'/gu);
  assert.deepEqual(
    back.map(({ name }) => name),
    ['setArchiveState'],
  );
  assert.match(
    back[0]!.text,
    /await setUpCompany\(client, entity, input\.recordId, mode, false\);\s*\}\s*$/u,
  );
  // Nobody else empties that column.
  assert.equal(
    [...source.matchAll(/archivedAtColumn\)\} = (?:NULL|null)/gu)].length,
    0,
  );
});

test('the set-up knows the company by the mark of the storage plan alone', () => {
  assert.match(migration, /\? 'legalEntityMaster'/u);
  assert.doesNotMatch(migration, /entity\.\w|northstar\./u);
});
