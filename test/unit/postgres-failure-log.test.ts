import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import test from 'node:test';

import { closingOnFailure } from '../helpers/closing-on-failure.js';
import { printablePostgresLog } from '../helpers/postgres-failure-log.js';

const at = '2026-12-22 08:01:02.345 UTC';

// The shape PostgreSQL 16 writes: continuation lines start with a tab.
const deadlock = [
  `${at} [71] ERROR:  deadlock detected`,
  `${at} [71] DETAIL:  Process 71 waits for ShareRowExclusiveLock on relation 16999 of database 5; blocked by process 88.`,
  '\tProcess 88 waits for ShareLock on transaction 1201; blocked by process 71.',
  '\tProcess 71: INSERT INTO "nsm_party" (name)',
  "\t\tVALUES ('Ada",
  "\tProcess 5: Lovelace', 4417.25)",
  '\tProcess 88: autovacuum: ANALYZE north_star_module.nsm_company',
  `${at} [71] HINT:  See server log for query details.`,
  `${at} [71] STATEMENT:  INSERT INTO "nsm_party" (name) VALUES ('Ada Lovelace')`,
].join('\n');

test('the printed database log names both parties of a deadlock', () => {
  assert.deepEqual(printablePostgresLog(deadlock), [
    'ERROR [71]: deadlock detected',
    '  Process 71 waits for ShareRowExclusiveLock on relation 16999 of database 5; blocked by process 88.',
    '  Process 88 waits for ShareLock on transaction 1201; blocked by process 71.',
    '  Process 71: INSERT INTO "nsm_party" (name) VALUES ( ...',
    '  Process 88: autovacuum: ANALYZE north_star_module.nsm_company',
  ]);
});

test('the printed database log holds no row value and no secret', () => {
  const log = [
    deadlock,
    `${at} [72] ERROR:  invalid input syntax for type uuid: "SECRET-1"`,
    `${at} [72] CONTEXT:  unnamed portal parameter $1 = 'SECRET-2'`,
    `${at} [72] STATEMENT:  SELECT 'SECRET-3'`,
    `${at} [73] ERROR:  duplicate key value violates unique constraint "party_name"`,
    `${at} [73] DETAIL:  Key (name)=(SECRET-4) already exists.`,
    `${at} [74] ERROR:  new row for relation "nsm_party" violates check constraint "limit"`,
    `${at} [74] DETAIL:  Failing row contains (SECRET-5, 12).`,
    `${at} [75] LOG:  execute <unnamed>: SELECT $1`,
    `${at} [75] DETAIL:  parameters: $1 = 'SECRET-6'`,
    `${at} [76] WARNING:  the note said SECRET-7`,
    `${at} [77] ERROR:  deadlock detected`,
    `${at} [77] DETAIL:  Process 77 waits for ShareLock on transaction 9; blocked by process 78.`,
    '\tProcess 78 waits for ShareLock on transaction 8; blocked by process 77.',
    '\tProcess 77: UPDATE t SET a = $$SECRET-8$$',
    '\tProcess 78: UPDATE t SET amount = 987654.32 -- SECRET-9',
    `${at} [79] ERROR:  relation "SECRET-10 x" does not exist`,
    '\tSECRET-11',
    'SECRET-12 on a line of no known shape',
  ].join('\n');
  const printed = printablePostgresLog(log).join('\n');
  assert.doesNotMatch(
    printed,
    /SECRET|Ada|Lovelace|4417|987654/u,
    'the printed database log holds a row value',
  );
  assert.match(printed, /violates unique constraint "party_name"/u);
  assert.match(printed, /ERROR \[72\]: \(text withheld/u);
  assert.match(printed, /Process 78: UPDATE t SET amount = \? \.\.\./u);
});

test('a long database log prints its newest entries only', () => {
  const printed = printablePostgresLog(
    Array.from(
      { length: 45 },
      (_, index) => `${at} [${String(index)}] ERROR:  deadlock detected`,
    ).join('\n'),
  );
  assert.equal(printed[0], '(5 earlier entries)');
  assert.equal(printed.length, 41);
  assert.equal(printed.at(-1), 'ERROR [44]: deadlock detected');
});

test('a set-up that fails closes the server it started and keeps its own error', async () => {
  const server = createServer();
  await new Promise<void>((resolve) =>
    server.listen(0, '127.0.0.1', () => {
      resolve();
    }),
  );
  const close = () =>
    new Promise<void>((resolve) =>
      server.close(() => {
        resolve();
      }),
    );
  await assert.rejects(
    closingOnFailure(close, () => Promise.reject(new Error('publish failed'))),
    /^Error: publish failed$/u,
  );
  assert.equal(server.listening, false);
  assert.equal(
    await closingOnFailure(
      () => Promise.reject(new Error('never called')),
      () => Promise.resolve('world'),
    ),
    'world',
  );
});
