// postgres-suite: postgres-826 (estimate 90 s)
/**
 * TASKS-BOOKS, task 4 of the forty everyday tasks: the old customer list from
 * a file, by the older page for a file (`record-import-jobs.ts`), which a test
 * writes into the design. It saves all rows or none. An owner uses the page of
 * IMPORT-FILE-1, which saves the ten good rows and takes them back in one press
 * (`tasks-books`, task 4). Invented names only.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import { startComposedApplication } from '../../apps/api/src/composition-root.js';
import { COMPANY, NS, worldOver } from '../agent/agent-world.js';
import {
  LINEAGE_INSTALL_VOLUME,
  withEphemeralPostgres,
} from '../helpers/postgres.js';
import {
  customer,
  field,
  importApplication,
  taskId,
} from '../helpers/record-import-fixture.js';

const NAMES = [
  'Aldo Reyes',
  'Tamsin Howe',
  'Casey Lund',
  'Ruben Oak',
  'Brightwater Farm',
  'Elm Yard',
  '',
  'Maple Farm',
  'Corner Bakery',
  'North Marina',
  'Casey Lund',
  'Delmar Gates',
];
/** Row 7 has no name; row 11 is the same as row 3. */
const row = (name: string, at: number) =>
  `C-${String(at === 10 ? 3 : at + 1)},${name}`;
const file = (rows: readonly string[]) =>
  Buffer.from(['Customer Code,Trading Name', ...rows, ''].join('\n')).toString(
    'base64',
  );

test('task 4: the customer list from a file', { timeout: 600_000 }, (t) =>
  withEphemeralPostgres(
    'tasks-books-import',
    async ({ connection: c, pool }) => {
      await pool.query(
        "ALTER DATABASE postgres SET north_star.isolated_document_demo = 'on'",
      );
      const databaseUrl = `postgresql://${String(c.user)}@${String(c.host)}:${String(c.port)}/${String(c.database)}`;
      const app = await startComposedApplication({
        databaseUrl,
        tenantSlug: 'tasks-books-import',
        port: 0,
        compiledApplication: importApplication(),
        documentDemoScanner: true,
      });
      try {
        const world = worldOver(
          app.runtime,
          String(c.database),
          databaseUrl,
          'tasks-books-import',
        );
        const service = app.runtime.recordImports!;
        const nora = { headers: { cookie: 'northstar-demo-actor=manager' } };
        const submit = (form: Record<string, string>) =>
          app.runtime.entry.run(nora, (view) =>
            service.submit(
              view,
              taskId(customer),
              COMPANY,
              form,
              app.runtime.operationMediation.issueInvocation(view, 'UI'),
            ),
          );
        /** Sent, its columns matched, and read through before any yes. */
        const reviewed = async (rows: readonly string[]) => {
          const { jobId } = await submit({
            importAction: 'upload',
            artifact: file(rows),
          });
          await submit({
            importAction: 'rehearse',
            jobId,
            revision: '1',
            'column-1': field(customer, 'customer_code'),
            'column-2': field(customer, 'trading_name'),
          });
          const state = await app.runtime.entry.run(nora, (view) =>
            service.read(view, taskId(customer), COMPANY, jobId),
          );
          assert.ok(state.stage === 'review', JSON.stringify(state));
          return { state, jobId };
        };
        const customers = async () =>
          (await world.list(`${NS}:query.${customer}_list`)).length;
        const rows = NAMES.map(row);

        await t.test(
          'the older page names rows 7 and 11, and saves all of a file or none',
          async () => {
            const { state } = await reviewed(rows);
            const refused = state.rows.filter((one) => one.outcome !== 'ok');
            assert.deepEqual(
              refused.map((one) => [one.row, one.column, one.code]),
              [
                [7, 2, 'MODULE_REQUIRED_FIELD_MISSING'],
                [11, 1, 'MODULE_UNIQUE_VIOLATION'],
              ],
            );
            assert.equal(state.terms, null, 'the other ten can be confirmed');
            assert.equal(await customers(), 0);
          },
        );
        await t.test('the file without the two rows makes ten', async () => {
          const { state } = await reviewed(
            rows.filter((_, at) => at !== 6 && at !== 10),
          );
          assert.ok(state.terms);
          await submit({
            importAction: 'confirm',
            ...Object.fromEntries(
              Object.entries(state.terms).map(([k, v]) => [k, String(v)]),
            ),
          });
          assert.equal(await customers(), 10);
          const { rows: booked } = await pool.query(
            'SELECT FROM platform.ledger_entries',
          );
          assert.equal(booked.length, 0);
        });
        await t.test(
          'the older page has no undo: its ten are archived one by one',
          async () => {
            await assert.rejects(submit({ importAction: 'undo' }));
            assert.equal(await customers(), 10);
            for (const one of await world.list(
              `${NS}:query.${customer}_list`,
            )) {
              const done = await world.invoke(`${customer}_archive`, {
                recordId: one.recordId,
                expectedRevision: one.revision,
              });
              assert.equal(done.outcome, 'succeeded');
            }
            assert.equal(await customers(), 0);
          },
        );
      } finally {
        await app.close();
      }
    },
    LINEAGE_INSTALL_VOLUME,
  ),
);
