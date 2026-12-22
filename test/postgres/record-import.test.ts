// postgres-suite: postgres-122 (estimate 98 s)
import assert from 'node:assert/strict';
import test from 'node:test';
import { randomUUID } from 'node:crypto';
import pg from 'pg';
import { PostgresCurrentPolicyGateway } from '../../packages/postgres-provider/src/current-policy.js';
import { requestDeadline } from '../../packages/runtime/src/request-deadline.js';
import { withModuleRuntimeRole } from '../../packages/postgres-provider/src/module-runtime-interpreter.js';
import { rehearseRecordWrites } from '../../packages/postgres-provider/src/record-writer-transaction.js';
import { SavedDateTimeSchema } from '../../packages/canonical-model/src/date-time-field.js';
import { trustedContextForRequestRuntimeView } from '../../packages/runtime/src/request-runtime-view.js';
import { withTrustedRequestTransaction } from '../../packages/postgres-provider/src/request-context.js';
import { RecordImportRefusal } from '../../packages/runtime/src/record-import.js';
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
  shared,
  taskId,
} from '../helpers/record-import-fixture.js';

test(
  'a scanned company job logs rehearsal through Create, reports the duplicate, and saves zero rows',
  { timeout: 1_200_000 },
  async (t) => {
    let loseReply = false,
      lostReplies = 0;
    let raceQuery:
      | ((client: pg.Client, args: unknown[]) => Promise<unknown> | undefined)
      | undefined;
    let afterWriterRollback: (() => Promise<unknown>) | undefined;
    const writers = new WeakSet<pg.Client>();
    const finishers = new WeakSet<pg.Client>();
    const query = pg.Client.prototype.query;
    t.mock.method(
      pg.Client.prototype,
      'query',
      function (this: pg.Client, ...args: unknown[]) {
        // Serving pools capture the query method when a connection is created.
        const racing = raceQuery?.(this, args);
        if (racing) return racing;
        const response = Reflect.apply(query, this, args);
        if (
          afterWriterRollback &&
          typeof args[0] === 'string' &&
          args[0].startsWith('SELECT platform.begin_record_writer_attempt(')
        )
          writers.add(this);
        if (
          args[0] === 'ROLLBACK' &&
          writers.delete(this) &&
          afterWriterRollback
        ) {
          const after = afterWriterRollback;
          afterWriterRollback = undefined;
          return (response as Promise<unknown>).then(async (result) => {
            await after();
            return result;
          });
        }
        if (
          loseReply &&
          typeof args[0] === 'string' &&
          args[0].startsWith('SELECT platform.finish_record_import(')
        )
          finishers.add(this);
        if (args[0] !== 'COMMIT' || !finishers.delete(this)) return response;
        return (response as Promise<unknown>).then(() => {
          loseReply = false;
          lostReplies++;
          throw new Error(
            'Lost response after PostgreSQL committed the import',
          );
        });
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
          const taskUrl = (local: string, company: string, job?: string) => {
            const url = new URL('/', app.baseUrl);
            url.searchParams.set('surface', taskId(local));
            url.searchParams.set(
              NS + ':parameter.' + local + '_list_legal_entity_scope',
              company,
            );
            if (job) url.searchParams.set('importJob', job);
            return url;
          };
          const browserHeaders = {
            cookie: 'northstar-demo-actor=manager',
            origin: app.baseUrl,
          };
          const ordinaryUrl = new URL('/', app.baseUrl);
          ordinaryUrl.searchParams.set(
            'surface',
            NS + ':surface.' + customer + '_list',
          );
          const ordinaryPost = async (body: FormData | URLSearchParams) => {
            const response = await fetch(ordinaryUrl, {
              method: 'POST',
              headers: { cookie: browserHeaders.cookie },
              body,
              redirect: 'manual',
            });
            return [
              response.status,
              (await response.text()).match(/data-diagnostic-code="[^"]+"/gu),
            ];
          };
          const ordinary = await ordinaryPost(new URLSearchParams());
          assert.notEqual(ordinary[0], 500);
          const otherMultipart = new FormData();
          otherMultipart.set('note', 'ordinary form');
          assert.deepEqual(await ordinaryPost(otherMultipart), ordinary);
          assert.deepEqual(
            await ordinaryPost(new URLSearchParams({ importAction: 'upload' })),
            ordinary,
          );
          const upload = new FormData();
          upload.set('importAction', 'upload');
          upload.set(
            'artifact',
            new Blob([file], { type: 'text/csv' }),
            'customers.csv',
          );
          const accepted = await fetch(taskUrl(customer, COMPANY), {
            method: 'POST',
            headers: browserHeaders,
            body: upload,
            redirect: 'manual',
          });
          assert.equal(accepted.status, 303, await accepted.text());
          const mappingPage = new URL(
            accepted.headers.get('location')!,
            app.baseUrl,
          );
          const jobId = mappingPage.searchParams.get('importJob')!;
          const browserPage = await fetch(mappingPage, {
            headers: browserHeaders,
          });
          assert.equal(browserPage.status, 200);
          assert.match(await browserPage.text(), /Apex, West/u);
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
          loseReply = true;
          const saved = await fetch(taskUrl(customer, COMPANY, correct.jobId), {
            method: 'POST',
            headers: browserHeaders,
            body: new URLSearchParams(confirm),
            redirect: 'manual',
          });
          assert.equal(saved.status, 303, await saved.text());
          assert.equal(
            lostReplies,
            1,
            'the receipt must be recovered after the database commit reply was lost',
          );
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
          const drift = await submit({
            importAction: 'upload',
            artifact: Buffer.from(
              'Customer Code,Trading Name\nD-1,First\nD-2,Second\nD-3,Third',
            ).toString('base64'),
          });
          await submit({
            importAction: 'rehearse',
            ...drift,
            revision: '1',
            'column-1': field(customer, 'customer_code'),
            'column-2': field(customer, 'trading_name'),
          });
          const before = await read(drift.jobId);
          assert.ok(before.stage === 'review' && before.terms);
          await world.create(customer, {
            customer_code: 'D-3',
            trading_name: 'Entered after rehearsal',
          });
          await assert.rejects(submit(confirmation(before.terms)), {
            code: 'MODULE_UNIQUE_VIOLATION',
          });
          const blocked = await read(drift.jobId);
          assert.ok(blocked.stage === 'review' && !blocked.terms);
          assert.deepEqual(
            blocked.rows.map((r) => [r.row, r.column, r.code]),
            [[3, 1, 'MODULE_UNIQUE_VIOLATION']],
          );
          assert.equal(
            (await world.list(NS + ':query.' + customer + '_list')).length,
            4,
            'a late refusal left an earlier row committed',
          );
          // An unrelated keyless type has no natural key to catch a replay.
          const delivery = taskId(keyless);
          // TIME-ZONE-DATA-1: Alberta no longer repeats 01:00-02:00 on
          // 2026-11-01 (IANA 2026c); Denver still does, at the same offsets.
          const localVisit = (civil: string, offset?: number) =>
            '"' +
            JSON.stringify({
              schemaVersion: 'northstar.date-time-value/v1',
              civil,
              zone: 'America/Denver',
              ...(offset === undefined ? {} : { offsetSeconds: offset }),
            }).replaceAll('"', '""') +
            '"';
          const source =
            'Description,Destination,Arrival\nFirst,West,' +
            localVisit('2026-11-01T01:30', -25200) +
            '\nSecond,North,\nThird,West,\n';
          const artifact = Buffer.from(source).toString('base64');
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
                'column-3': field(keyless, 'arrival'),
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
          const written = await world.read(
            keyless,
            firstReceipt.records[0]!.recordId,
          );
          const savedTime = SavedDateTimeSchema.parse(
            written.values[field(keyless, 'arrival')],
          );
          assert.equal(savedTime.instant, '2026-11-01T08:30:00.000Z');
          assert.equal(savedTime.offsetSeconds, -25200);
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

          const ambiguous = await submit(
            {
              importAction: 'upload',
              artifact: Buffer.from(
                'Description,Destination,Arrival\nScheduled,North,' +
                  localVisit('2026-11-01T01:30'),
              ).toString('base64'),
            },
            delivery,
          );
          await submit(
            {
              importAction: 'rehearse',
              ...ambiguous,
              revision: '1',
              'column-1': field(keyless, 'description'),
              'column-2': field(keyless, 'destination'),
              'column-3': field(keyless, 'arrival'),
            },
            delivery,
          );
          const dst = await read(ambiguous.jobId, delivery);
          assert.ok(dst.stage === 'review');
          assert.equal(dst.rows[0]?.code, 'MODULE_FIELD_VALUE_INVALID');
          assert.equal(dst.rows[0]?.reason, 'DATE_TIME_AMBIGUOUS');
          assert.equal(dst.terms, null);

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
          const sharedTask = taskId(shared);
          const sharedFile = Buffer.from(
            'Description\nFirst\nSecond\nThird',
          ).toString('base64');
          const reviewShared = async (company: string) => {
            const job = await submit(
              { importAction: 'upload', artifact: sharedFile },
              sharedTask,
              company,
            );
            await submit(
              {
                importAction: 'rehearse',
                ...job,
                revision: '1',
                'column-1': field(shared, 'description'),
              },
              sharedTask,
              company,
            );
            const review = await read(job.jobId, sharedTask, company);
            assert.ok(
              review.stage === 'review' && review.terms,
              JSON.stringify(review),
            );
            return { ...job, form: confirmation(review.terms) };
          };
          const northShared = await reviewShared(COMPANY);
          const ownership = await pool.query(
            'SELECT shared FROM platform.record_import_jobs WHERE job_id=$1',
            [northShared.jobId],
          );
          assert.equal(
            ownership.rows[0].shared,
            true,
            'reservation lost the released shared ownership',
          );
          await submit(northShared.form, sharedTask, COMPANY);
          const sharedReceipt = await read(
            northShared.jobId,
            sharedTask,
            COMPANY,
          );
          assert.ok(sharedReceipt.stage === 'committed');
          const southShared = await reviewShared(south);
          const secondCommit = await submit(
            southShared.form,
            sharedTask,
            south,
          ).catch((error: unknown) => error);
          const sharedCount = await app.runtime.entry.run(
            { headers: browserHeaders },
            (view) =>
              app.runtime.queryGateway.invoke(view, {
                schemaVersion: 'northstar.semantic-query-request/v1',
                queryId: NS + ':query.' + shared + '_list',
                arguments: {},
              }),
          );
          assert.equal(
            sharedCount.records.length,
            3,
            'shared re-upload across companies saved six records',
          );
          assert.ok(secondCommit instanceof RecordImportRefusal);
          assert.equal(secondCommit.code, 'import.alreadyCommitted');
          assert.equal(secondCommit.receiptId, sharedReceipt.receiptId);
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
          const publicRefusal = async (job: string, company: string) => {
            const response = await fetch(taskUrl(keyless, company, job), {
              headers: browserHeaders,
              redirect: 'manual',
            });
            const body = Buffer.from(await response.arrayBuffer());
            assert.equal(response.status, 404, body.toString().slice(-600));
            return body;
          };
          const postRows = async (company: string) => {
            const file = new FormData();
            file.set('importAction', 'upload');
            file.set(
              'artifact',
              new Blob(['Description,Destination\nScoped row,Depot'], {
                type: 'text/csv',
              }),
              'rows.csv',
            );
            const response = await fetch(taskUrl(keyless, company), {
              method: 'POST',
              headers: browserHeaders,
              body: file,
              redirect: 'manual',
            });
            assert.equal(response.status, 404);
            return [response.status, Buffer.from(await response.arrayBuffer())];
          };
          const jobCount = async () =>
            (
              await pool.query(
                'SELECT count(*) FROM platform.record_import_jobs',
              )
            ).rows[0].count;
          // Tenant-wide memberships grant company scope even for an unknown UUID.
          // Exercise both the gateway and the HTTP response before narrowing that membership.
          const nonexistent = randomUUID();
          const beforeUnknown = await jobCount();
          await assert.rejects(
            submit(
              { importAction: 'upload', artifact },
              sharedTask,
              nonexistent,
            ),
            { code: 'import.notFound' },
          );
          const unknownUpload = await postRows(nonexistent);
          assert.equal(await jobCount(), beforeUnknown);

          // A serving login cannot set ownership directly. A permitted reservation
          // of a different digest with an existing artifact ID has no scanned source.
          const aliasId = randomUUID();
          await app.runtime.entry.run({ headers: browserHeaders }, (view) =>
            withTrustedRequestTransaction(
              runtimePool,
              trustedContextForRequestRuntimeView(view),
              async (client) => {
                await client.query(
                  "SELECT set_config('north_star.import_company',$1,true)",
                  [COMPANY],
                );
                await client.query('SAVEPOINT malformed');
                await assert.rejects(
                  client.query(
                    `INSERT INTO platform.record_import_jobs
                (tenant_id,environment_id,company_id,principal_id,artifact_id,artifact_sha256,job_id,declaration_id,shared,release_id,release_root,activation_fence,record_ids)
                SELECT tenant_id,environment_id,company_id,principal_id,gen_random_uuid(),artifact_sha256,gen_random_uuid(),declaration_id,false,release_id,release_root,activation_fence,record_ids
                FROM platform.record_import_jobs WHERE job_id=$1`,
                    [northShared.jobId],
                  ),
                  { code: '42501' },
                  'serving role inserted caller-supplied ownership',
                );
                await client.query('ROLLBACK TO SAVEPOINT malformed');
                await client.query(
                  `SELECT platform.reserve_record_import(company_id,$2,artifact_id,$3,declaration_id,release_id,release_root,activation_fence,record_ids)
                FROM platform.record_import_jobs WHERE job_id=$1`,
                  [northShared.jobId, aliasId, '0'.repeat(64)],
                );
              },
              'read committed',
            ),
          );
          await assert.rejects(
            read(aliasId, sharedTask),
            { code: 'import.notFound' },
            'reservation loaded another digest',
          );
          const narrowed = await pool.query(
            'UPDATE platform.current_policy_memberships SET legal_entity_id=$3 WHERE (tenant_id,environment_id)=($1,$2) AND legal_entity_id IS NULL AND revoked_at IS NULL',
            [tenantId, environmentId, COMPANY],
          );
          assert.ok(narrowed.rowCount);
          assert.equal((await read(first.jobId, delivery)).stage, 'committed');
          const unknown = await publicRefusal(randomUUID(), COMPANY);
          assert.deepEqual(
            await publicRefusal(foreign.jobId, COMPANY),
            unknown,
          );
          assert.deepEqual(await publicRefusal(foreign.jobId, south), unknown);
          const jobsBefore = await jobCount();
          assert.deepEqual(await postRows(south), unknownUpload);
          assert.deepEqual(await postRows(randomUUID()), unknownUpload);
          assert.equal(await jobCount(), jobsBefore);
          const authorize = PostgresCurrentPolicyGateway.prototype.authorize;
          const denyChild = t.mock.method(
            PostgresCurrentPolicyGateway.prototype,
            'authorize',
            async function (
              this: PostgresCurrentPolicyGateway,
              req: Parameters<typeof authorize>[0],
            ) {
              const decision = await authorize.call(this, req);
              const input = req.decisionInput;
              return input &&
                typeof input === 'object' &&
                'kind' in input &&
                input.kind === 'semanticOperationPolicyInput' &&
                'input' in input
                ? { ...decision, decision: 'DENY' as const }
                : decision;
            },
          );
          afterWriterRollback = () =>
            pool
              .query(
                'UPDATE platform.current_policy_epochs SET policy_version=policy_version+1 WHERE (tenant_id,environment_id)=($1,$2) RETURNING policy_version',
                [tenantId, environmentId],
              )
              .then((result) => assert.equal(result.rowCount, 1));
          try {
            await assert.rejects(
              submit(
                {
                  importAction: 'rehearse',
                  jobId: bad.jobId,
                  revision: '1',
                  'column-1': field(keyless, 'description'),
                  'column-2': field(keyless, 'destination'),
                },
                delivery,
              ),
              { code: 'SEMANTIC_OPERATION_POLICY_DENIED' },
            );
          } finally {
            denyChild.mock.restore();
          }
          assert.equal(
            afterWriterRollback,
            undefined,
            'the policy epoch must change after writer rollback',
          );
          const durable = await pool.query(
            `SELECT a.outcome,a.findings FROM platform.record_import_attempts a
            JOIN platform.record_import_jobs j ON (j.tenant_id,j.environment_id,j.latest_attempt)=(a.tenant_id,a.environment_id,a.attempt_id)
            WHERE j.job_id=$1`,
            [bad.jobId],
          );
          assert.equal(durable.rows[0].outcome, 'refused');
          assert.equal(
            durable.rows[0].findings[0].code,
            'SEMANTIC_OPERATION_POLICY_DENIED',
          );
          const denied = await read(bad.jobId, delivery);
          assert.ok(denied.stage === 'review');
          assert.deepEqual(
            denied.rows.map((r) => [r.row, r.code, r.fieldAnchors]),
            [[1, 'SEMANTIC_OPERATION_POLICY_DENIED', []]],
          );
          // Claim eleven attempts in a single statement's civil minute, through
          // the scheduler. Even an otherwise idle actor cannot get the eleventh.
          await app.runtime.entry.run({ headers: browserHeaders }, (view) =>
            withTrustedRequestTransaction(
              runtimePool,
              trustedContextForRequestRuntimeView(view),
              async (client) => {
                await client.query(
                  "SELECT set_config('north_star.import_company',$1,true)",
                  [COMPANY],
                );
                const budget = await client.query(
                  "SELECT platform.claim_record_import_attempt($1,1,gen_random_uuid(),'rehearsal',$2) AS status FROM generate_series(1,11)",
                  [
                    bad.jobId,
                    JSON.stringify([
                      field(keyless, 'description'),
                      field(keyless, 'destination'),
                    ]),
                  ],
                );
                assert.equal(budget.rows.at(-1)?.status, 'import.rateLimited');
              },
            ),
          );
          assert.ok(
            (
              await pool.query(
                "SELECT 1 FROM platform.record_import_attempts WHERE job_id=$1 AND outcome='rateLimited'",
                [bad.jobId],
              )
            ).rowCount,
          );
          // The runtime and scanner use independent logins. Racing for the
          // final place in one fixed minute must leave exactly one extra file.
          await pool.query(
            "ALTER TABLE platform.record_import_jobs ALTER COLUMN uploaded_at SET DEFAULT '2099-01-01T01:00Z'",
          );
          await pool.query(
            `INSERT INTO platform.record_import_jobs
              (tenant_id,environment_id,company_id,principal_id,job_id,artifact_id,declaration_id,shared,artifact_sha256,release_id,release_root,activation_fence,record_ids)
              SELECT tenant_id,environment_id,company_id,principal_id,gen_random_uuid(),gen_random_uuid(),declaration_id,shared,artifact_sha256,release_id,release_root,activation_fence,record_ids
              FROM platform.record_import_jobs, generate_series(1,9) WHERE job_id=$1`,
            [bad.jobId],
          );
          const artifacts = async () =>
            (
              await pool.query(
                'SELECT count(*)::int AS n FROM platform.record_import_artifacts',
              )
            ).rows[0].n as number;
          const beforeUpload = await artifacts();
          const jobsAtNine = await jobCount();
          // Both real database transactions have a snapshot before either reserves.
          const bothReady = Promise.withResolvers<void>();
          let arrivals = 0;
          const guard = setTimeout(
            () =>
              bothReady.reject(
                new Error('upload reservations did not overlap'),
              ),
            10000,
          );
          // Surface a timeout through a waiting upload, including when neither arrives.
          void bothReady.promise.catch(() => {});
          raceQuery = (client, args) => {
            const sql = args[0];
            if (typeof sql === 'string' && sql.startsWith('BEGIN')) {
              return client
                .query("SET default_transaction_isolation = 'repeatable read'")
                .then(() => Reflect.apply(query, client, args));
            }
            if (
              typeof sql === 'string' &&
              sql.startsWith('SELECT platform.reserve_record_import(')
            ) {
              return client
                .query('SHOW default_transaction_isolation')
                .then(async (setting) => {
                  assert.equal(
                    setting.rows[0].default_transaction_isolation,
                    'repeatable read',
                  );
                  if (++arrivals === 2) bothReady.resolve();
                  await bothReady.promise;
                  return Reflect.apply(query, client, args);
                });
            }
            return undefined;
          };
          try {
            const lastUploads = await Promise.allSettled(
              [1, 2].map(() =>
                submit({ importAction: 'upload', artifact }, delivery),
              ),
            );
            assert.equal(
              arrivals,
              2,
              lastUploads
                .map((r) =>
                  r.status === 'fulfilled' ? 'saved' : String(r.reason),
                )
                .join(', '),
            );
            assert.deepEqual(
              lastUploads
                .map((r) =>
                  r.status === 'fulfilled'
                    ? 'saved'
                    : (r.reason as RecordImportRefusal).code,
                )
                .sort(),
              ['import.rateLimited', 'saved'],
              'racing reservations did not admit exactly the tenth upload',
            );
            assert.equal(await artifacts(), beforeUpload + 1);
            assert.equal(await jobCount(), String(Number(jobsAtNine) + 1));
          } finally {
            raceQuery = undefined;
            clearTimeout(guard);
          }

          await t.test(
            'rehearsal checks deferred module constraints',
            async () => {
              await pool.query(`
              CREATE TABLE north_star_module.rehearsal_probe (
                value integer CONSTRAINT rehearsal_value_unique UNIQUE DEFERRABLE INITIALLY DEFERRED
              );
              GRANT INSERT ON north_star_module.rehearsal_probe TO north_star_module_runtime
            `);
              await app.runtime.entry.run(
                { headers: browserHeaders },
                async (view) => {
                  let wroteBoth = false;
                  await assert.rejects(
                    rehearseRecordWrites(
                      runtimePool,
                      trustedContextForRequestRuntimeView(view),
                      randomUUID(),
                      (client) =>
                        withModuleRuntimeRole(client, async () => {
                          await client.query(
                            'INSERT INTO north_star_module.rehearsal_probe VALUES (1), (1)',
                          );
                          wroteBoth = true;
                        }),
                    ),
                    { code: '23505', constraint: 'rehearsal_value_unique' },
                    'rehearsal missed the deferred module refusal',
                  );
                  assert.ok(
                    wroteBoth,
                    'the constraint must be deferred during the write',
                  );
                },
              );
            },
          );

          // Abort the import while the host is between statements. A second
          // connection must obtain the same lock before the callback can exit.
          await app.runtime.entry.run(
            { headers: browserHeaders },
            async (view) => {
              const acquired = Promise.withResolvers<void>();
              const resume = Promise.withResolvers<void>();
              const writer = requestDeadline.run(
                () => 500,
                () =>
                  rehearseRecordWrites(
                    runtimePool,
                    trustedContextForRequestRuntimeView(view),
                    randomUUID(),
                    async (client) => {
                      await client.query(
                        'SELECT pg_advisory_xact_lock(617003)',
                      );
                      acquired.resolve();
                      await resume.promise;
                    },
                  ),
              );
              const stopped = assert.rejects(writer, { code: '57014' });
              try {
                await Promise.race([acquired.promise, writer]);
                await pool.query(
                  "BEGIN; SET LOCAL statement_timeout='3s'; SELECT pg_advisory_xact_lock(617003); COMMIT",
                );
              } finally {
                resume.resolve();
                await stopped;
              }
            },
          );
          const revoked = await pool.query(
            'UPDATE platform.current_policy_permission_grants SET revoked_at=now() WHERE tenant_id=$1 AND environment_id=$2 AND resource_id=$3 AND revoked_at IS NULL',
            [tenantId, environmentId, delivery],
          );
          assert.ok(revoked.rowCount);
          assert.deepEqual(await publicRefusal(first.jobId, COMPANY), unknown);
        } finally {
          await runtimePool.end();
          await app.close();
        }
      },
      LINEAGE_INSTALL_VOLUME,
    );
  },
);
