// postgres-suite: postgres-13 (estimate 60 s)
import assert from 'node:assert/strict';
import test from 'node:test';
import { randomUUID } from 'node:crypto';
import pg from 'pg';
import { trustedContextForRequestRuntimeView } from '../../packages/runtime/src/request-runtime-view.js';
import { withTrustedRequestTransaction } from '../../packages/postgres-provider/src/request-context.js';
import { RecordImportRefusal } from '../../packages/runtime/src/record-import.js';
import { PostgresModuleRuntimeInterpreter } from '../../packages/postgres-provider/src/module-runtime-interpreter.js';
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
  keyless,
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
        const runtimePool = new pg.Pool({
          ...c,
          user: 'north_star_runtime',
          max: 1,
        });
        try {
          const world = worldOver(
            app.runtime,
            'record-import',
            databaseUrl,
            'import-fixture',
          );
          const service = app.runtime.recordImports!;
          const id = taskId(customer);
          const submit = (
            form: Record<string, string>,
            target = id,
            company: string = COMPANY,
          ) =>
            app.runtime.entry.run(
              { headers: { cookie: 'northstar-demo-actor=manager' } },
              (view) =>
                service.submit(
                  view,
                  target,
                  company,
                  form,
                  app.runtime.operationMediation.issueInvocation(view, 'UI'),
                ),
            );
          const read = (
            jobId: string,
            target = id,
            company: string = COMPANY,
          ) =>
            app.runtime.entry.run(
              { headers: { cookie: 'northstar-demo-actor=manager' } },
              (view) => service.read(view, target, company, jobId),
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
          const sealed = await pool.query(
            `SELECT occ.record_id FROM platform.record_creation_occurrences occ
             JOIN platform.record_creation_batches b USING(tenant_id,environment_id,writer_xid,request_id,action_id)
             JOIN platform.trust_outbox o USING(tenant_id,environment_id,outbox_id,domain_event_id,request_id,action_id)
             JOIN platform.record_import_receipts r USING(tenant_id,environment_id)
             CROSS JOIN LATERAL jsonb_array_elements(r.row_links) l
             WHERE r.job_id=$1 AND occ.record_id=(l->>'recordId')::uuid AND o.invocation_id=(l->>'invocationId')::uuid
             ORDER BY (l->>'row')::integer`,
            [correct.jobId],
          );
          assert.deepEqual(
            sealed.rows.map((r) => r.record_id),
            receipt.records.map((r) => r.recordId),
          );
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
          // An unrelated keyless type has no natural key to catch a replay.
          const delivery = taskId(keyless);
          const artifact = Buffer.from(
            'Description,Destination\nFirst,West\nSecond,North\nThird,West\n',
          ).toString('base64');
          const reviewDelivery = async () => {
            const { jobId } = await submit(
              { importAction: 'upload', artifact },
              delivery,
            );
            await submit(
              {
                importAction: 'rehearse',
                jobId,
                revision: '1',
                'column-1': field(keyless, 'description'),
                'column-2': field(keyless, 'destination'),
              },
              delivery,
            );
            const review = await read(jobId, delivery);
            assert.ok(
              review.stage === 'review' && review.terms,
              JSON.stringify(review),
            );
            return { jobId, form: confirmation(review.terms) };
          };
          const first = await reviewDelivery();
          await submit(first.form, delivery);
          const firstReceipt = await read(first.jobId, delivery);
          assert.ok(firstReceipt.stage === 'committed');
          const repeated = await reviewDelivery();
          const duplicate = await submit(repeated.form, delivery).catch(
            (error: unknown) => error,
          );
          const delivered = await world.list(
            NS + ':query.' + keyless + '_list',
          );
          assert.equal(
            delivered.length,
            3,
            'keyless re-upload saved six records',
          );
          assert.ok(duplicate instanceof RecordImportRefusal);
          assert.equal(duplicate.code, 'import.alreadyCommitted');
          assert.equal(duplicate.receiptId, firstReceipt.receiptId);

          const invalid = { description: 'X-7', destination: 'X-7' };
          await assert.rejects(world.create(keyless, invalid), {
            code: 'MODULE_VALIDATION_REFUSED',
          });
          const bad = await submit(
            {
              importAction: 'upload',
              artifact: Buffer.from(
                'Description,Destination\nX-7,X-7',
              ).toString('base64'),
            },
            delivery,
          );
          await submit(
            {
              importAction: 'rehearse',
              ...bad,
              revision: '1',
              'column-1': field(keyless, 'description'),
              'column-2': field(keyless, 'destination'),
            },
            delivery,
          );
          const checked = await read(bad.jobId, delivery);
          assert.ok(checked.stage === 'review');
          assert.equal(
            checked.rows[0]?.code,
            'MODULE_VALIDATION_REFUSED',
            'import skipped the interactive cross-field validation',
          );
          assert.deepEqual(checked.rows[0]?.fieldAnchors, [
            field(keyless, 'destination'),
          ]);
          assert.equal(checked.terms, null);

          const south = randomUUID();
          assert.equal(
            (
              await world.invoke('legal_entity_create', {
                recordId: south,
                values: {
                  [NS + ':field.legal_entity_code']: 'SOUTH',
                  [NS + ':field.legal_entity_name']: 'South',
                  [NS + ':field.legal_entity_is_default']: false,
                  [NS + ':field.legal_entity_status']:
                    NS + ':option.legal_entity_status_active',
                },
              })
            ).outcome,
            'succeeded',
          );
          const foreign = await submit(
            { importAction: 'upload', artifact },
            delivery,
            south,
          );
          // Direct serving-role read isolates the stored-company predicate from
          // the Task's explicit filter. This manager currently has both grants.
          await app.runtime.entry.run(
            { headers: { cookie: 'northstar-demo-actor=manager' } },
            (view) =>
              withTrustedRequestTransaction(
                runtimePool,
                trustedContextForRequestRuntimeView(view),
                async (client) => {
                  await client.query(
                    "SELECT set_config('north_star.import_company',$1,true)",
                    [COMPANY],
                  );
                  const jobs = await client.query(
                    'SELECT job_id FROM platform.record_import_jobs WHERE job_id=ANY($1::uuid[])',
                    [[first.jobId, foreign.jobId]],
                  );
                  assert.deepEqual(
                    jobs.rows,
                    [{ job_id: first.jobId }],
                    'another working company exposed a saved import job',
                  );
                },
              ),
          );
          const { tenantId, environmentId } = world.runtime.identity;
          const narrowed = await pool.query(
            'UPDATE platform.current_policy_memberships SET legal_entity_id=$3 WHERE (tenant_id,environment_id)=($1,$2) AND legal_entity_id IS NULL AND revoked_at IS NULL',
            [tenantId, environmentId, COMPANY],
          );
          assert.ok(narrowed.rowCount);
          const publicRefusal = async (job: string, company: string) => {
            const error = await read(job, delivery, company).catch(
              (cause: unknown) => cause,
            );
            assert.ok(error instanceof RecordImportRefusal);
            return Buffer.from(
              JSON.stringify({
                code: error.code,
                message: error.message,
                receiptId: error.receiptId,
              }),
            );
          };
          assert.ok((await read(first.jobId, delivery)).stage === 'committed');
          const unknown = await publicRefusal(randomUUID(), COMPANY);
          assert.deepEqual(
            await publicRefusal(foreign.jobId, COMPANY),
            unknown,
          );
          assert.deepEqual(await publicRefusal(foreign.jobId, south), unknown);
        } finally {
          await runtimePool.end();
          await app.close();
        }
      },
      LINEAGE_INSTALL_VOLUME,
    );
  },
);
