// postgres-suite: postgres-13 (estimate 60 s)
import assert from 'node:assert/strict';
import test from 'node:test';
import { PostgresModuleRuntimeInterpreter } from '../../packages/postgres-provider/src/module-runtime-interpreter.js';
import { startComposedApplication } from '../../apps/api/src/composition-root.js';
import { COMPANY } from '../agent/agent-world.js';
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

test(
  'a scanned company job logs rehearsal through Create, reports the duplicate, and saves zero rows',
  { timeout: 1_200_000 },
  async (t) => {
    // A public Task refusal deliberately withholds provider internals. Record
    // unexpected press faults in the isolated test's diagnostics.
    const press = PostgresModuleRuntimeInterpreter.prototype;
    const execute = press.execute;
    t.mock.method(
      press,
      'execute',
      async function (
        this: PostgresModuleRuntimeInterpreter,
        request: Parameters<typeof execute>[0],
      ) {
        try {
          return await execute.call(this, request);
        } catch (error) {
          if (request.channel === 'IMPORT' && error instanceof Error)
            t.diagnostic(error.stack ?? error.message);
          throw error;
        }
      },
    );
    await withEphemeralPostgres(
      'record-import',
      async ({ connection: c, pool }) => {
        const databaseUrl = `postgresql://${c.user}@${c.host}:${c.port}/${c.database}`;
        await pool.query(
          "ALTER DATABASE postgres SET north_star.isolated_document_demo = 'on'",
        );
        const app = await startComposedApplication({
          databaseUrl,
          tenantSlug: 'import-fixture',
          port: 0,
          compiledApplication: importApplication(),
          documentDemoScanner: true,
        });
        try {
          const service = app.runtime.recordImports!;
          const id = taskId(customer);
          const submit = (form: Record<string, string>) =>
            app.runtime.entry.run(
              { headers: { cookie: 'northstar-demo-actor=manager' } },
              (view) =>
                service.submit(
                  view,
                  id,
                  COMPANY,
                  form,
                  app.runtime.operationMediation.issueInvocation(view, 'UI'),
                ),
            );
          const read = (jobId: string) =>
            app.runtime.entry.run(
              { headers: { cookie: 'northstar-demo-actor=manager' } },
              (view) => service.read(view, id, COMPANY, jobId),
            );
          const file =
            'Customer Code,Trading Name\r\nC-001,"Apex, West"\r\nc-001,Apex Service\r\nC-003,North Works\r\n';
          const { jobId } = await submit({
            importAction: 'upload',
            artifact: Buffer.from(file).toString('base64'),
          });
          const map = await read(jobId);
          assert.ok(map.stage === 'map');
          assert.deepEqual(
            map.columns.map((c) => [c.sample, c.choice]),
            [
              ['C-001', field(customer, 'customer_code')],
              ['Apex, West', field(customer, 'trading_name')],
            ],
          );
          await submit({
            importAction: 'rehearse',
            jobId,
            revision: '1',
            'column-1': field(customer, 'customer_code'),
            'column-2': field(customer, 'trading_name'),
          });
          const review = await read(jobId);
          assert.ok(review.stage === 'review');
          assert.deepEqual(
            review.rows.map((r) => [r.row, r.outcome, r.code]),
            [
              [1, 'ok', undefined],
              [2, 'refused', 'MODULE_UNIQUE_VIOLATION'],
              [3, 'ok', undefined],
            ],
          );
          assert.equal(review.rows[1]!.column, 1);
          assert.equal(review.terms, null);
          const log = await pool.query(
            'SELECT outcome FROM platform.record_import_attempts WHERE job_id=$1',
            [jobId],
          );
          assert.deepEqual(log.rows, [{ outcome: 'refused' }]);
          assert.equal(
            (
              await pool.query(
                "SELECT invocation_id FROM platform.trust_action_invocations WHERE channel='IMPORT' AND outcome='SUCCEEDED'",
              )
            ).rowCount,
            0,
          );
          const confirmation = (terms: object) => ({
            importAction: 'confirm',
            ...Object.fromEntries(
              Object.entries(terms).map(([k, v]) => [k, String(v)]),
            ),
          });
          const correct = await submit({
            importAction: 'upload',
            artifact: Buffer.from(file.replace('c-001', 'C-002')).toString(
              'base64',
            ),
          });
          await submit({
            importAction: 'rehearse',
            ...correct,
            revision: '1',
            'column-1': field(customer, 'customer_code'),
            'column-2': field(customer, 'trading_name'),
          });
          const ready = await read(correct.jobId);
          assert.ok(ready.stage === 'review' && ready.terms);
          const confirm = confirmation(ready.terms);
          await assert.rejects(
            submit({ ...confirm, jobId }),
            /import.reviewChanged/,
          );
          await assert.rejects(
            submit({ ...confirm, rowCount: '4' }),
            /import.reviewChanged/,
          );
          await submit(confirm);
          const receipt = await read(correct.jobId);
          assert.ok(receipt.stage === 'committed');
          assert.equal(receipt.records.length, 3);
          // Lose the successful HTTP response and submit the original terms again.
          assert.deepEqual(await submit(confirm), correct);
          assert.deepEqual(await read(correct.jobId), receipt);
          await assert.rejects(
            submit({
              importAction: 'rehearse',
              ...correct,
              revision: '1',
              'column-1': field(customer, 'trading_name'),
              'column-2': field(customer, 'customer_code'),
            }),
            /import.reviewChanged/,
          );
          assert.equal(
            (
              await pool.query(
                "SELECT invocation_id FROM platform.trust_action_invocations WHERE channel='IMPORT' AND outcome='SUCCEEDED'",
              )
            ).rowCount,
            3,
          );
          assert.equal(
            (
              await pool.query(
                'SELECT receipt_id FROM platform.record_import_receipts WHERE job_id=$1',
                [correct.jobId],
              )
            ).rowCount,
            1,
          );
        } finally {
          await app.close();
        }
      },
      LINEAGE_INSTALL_VOLUME,
    );
  },
);
