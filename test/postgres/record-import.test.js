"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-581 (estimate 77 s)
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importDefault(require("node:test"));
const node_crypto_1 = require("node:crypto");
const pg_1 = __importDefault(require("pg"));
const current_policy_js_1 = require("../../packages/postgres-provider/src/current-policy.js");
const request_deadline_js_1 = require("../../packages/runtime/src/request-deadline.js");
const module_runtime_interpreter_js_1 = require("../../packages/postgres-provider/src/module-runtime-interpreter.js");
const record_writer_transaction_js_1 = require("../../packages/postgres-provider/src/record-writer-transaction.js");
const date_time_field_js_1 = require("../../packages/canonical-model/src/date-time-field.js");
const request_runtime_view_js_1 = require("../../packages/runtime/src/request-runtime-view.js");
const request_context_js_1 = require("../../packages/postgres-provider/src/request-context.js");
const record_import_js_1 = require("../../packages/runtime/src/record-import.js");
const composition_root_js_1 = require("../../apps/api/src/composition-root.js");
const agent_world_js_1 = require("../agent/agent-world.js");
const postgres_js_1 = require("../helpers/postgres.js");
const record_import_fixture_js_1 = require("../helpers/record-import-fixture.js");
(0, node_test_1.default)('a scanned company job logs rehearsal through Create, reports the duplicate, and saves zero rows', { timeout: 1_200_000 }, async (t) => {
    let loseReply = false, lostReplies = 0;
    let raceQuery;
    let afterWriterRollback;
    const writers = new WeakSet();
    const finishers = new WeakSet();
    const query = pg_1.default.Client.prototype.query;
    t.mock.method(pg_1.default.Client.prototype, 'query', function (...args) {
        // Serving pools capture the query method when a connection is created.
        const racing = raceQuery?.(this, args);
        if (racing)
            return racing;
        const response = Reflect.apply(query, this, args);
        if (afterWriterRollback &&
            typeof args[0] === 'string' &&
            args[0].startsWith('SELECT platform.begin_record_writer_attempt('))
            writers.add(this);
        if (args[0] === 'ROLLBACK' &&
            writers.delete(this) &&
            afterWriterRollback) {
            const after = afterWriterRollback;
            afterWriterRollback = undefined;
            return response.then(async (result) => {
                await after();
                return result;
            });
        }
        if (loseReply &&
            typeof args[0] === 'string' &&
            args[0].startsWith('SELECT platform.finish_record_import('))
            finishers.add(this);
        if (args[0] !== 'COMMIT' || !finishers.delete(this))
            return response;
        return response.then(() => {
            loseReply = false;
            lostReplies++;
            throw new Error('Lost response after PostgreSQL committed the import');
        });
    });
    await (0, postgres_js_1.withEphemeralPostgres)('record-import', async ({ connection: c, pool }) => {
        const databaseUrl = `postgresql://${c.user}@${c.host}:${c.port}/${c.database}`;
        await pool.query("ALTER DATABASE postgres SET north_star.isolated_document_demo = 'on'");
        const app = await (0, composition_root_js_1.startComposedApplication)({
            databaseUrl,
            tenantSlug: 'import-fixture',
            port: 0,
            compiledApplication: (0, record_import_fixture_js_1.importApplication)(),
            documentDemoScanner: true,
        });
        const runtimePool = new pg_1.default.Pool({
            ...c,
            user: 'north_star_runtime',
            max: 1,
        });
        try {
            const world = (0, agent_world_js_1.worldOver)(app.runtime, 'record-import', databaseUrl, 'import-fixture');
            const service = app.runtime.recordImports;
            const id = (0, record_import_fixture_js_1.taskId)(record_import_fixture_js_1.customer);
            const submit = (form, target = id, company = agent_world_js_1.COMPANY) => app.runtime.entry.run({ headers: { cookie: 'northstar-demo-actor=manager' } }, (view) => service.submit(view, target, company, form, app.runtime.operationMediation.issueInvocation(view, 'UI')));
            const read = (jobId, target = id, company = agent_world_js_1.COMPANY) => app.runtime.entry.run({ headers: { cookie: 'northstar-demo-actor=manager' } }, (view) => service.read(view, target, company, jobId));
            const file = 'Customer Code,Trading Name\r\nC-001,"Apex, West"\r\nc-001,Apex Service\r\nC-003,North Works\r\n';
            const taskUrl = (local, company, job) => {
                const url = new URL('/', app.baseUrl);
                url.searchParams.set('surface', (0, record_import_fixture_js_1.taskId)(local));
                url.searchParams.set(agent_world_js_1.NS + ':parameter.' + local + '_list_legal_entity_scope', company);
                if (job)
                    url.searchParams.set('importJob', job);
                return url;
            };
            const browserHeaders = {
                cookie: 'northstar-demo-actor=manager',
                origin: app.baseUrl,
            };
            const ordinaryUrl = new URL('/', app.baseUrl);
            ordinaryUrl.searchParams.set('surface', agent_world_js_1.NS + ':surface.' + record_import_fixture_js_1.customer + '_list');
            const ordinaryPost = async (body) => {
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
            strict_1.default.notEqual(ordinary[0], 500);
            const otherMultipart = new FormData();
            otherMultipart.set('note', 'ordinary form');
            strict_1.default.deepEqual(await ordinaryPost(otherMultipart), ordinary);
            strict_1.default.deepEqual(await ordinaryPost(new URLSearchParams({ importAction: 'upload' })), ordinary);
            const upload = new FormData();
            upload.set('importAction', 'upload');
            upload.set('artifact', new Blob([file], { type: 'text/csv' }), 'customers.csv');
            const accepted = await fetch(taskUrl(record_import_fixture_js_1.customer, agent_world_js_1.COMPANY), {
                method: 'POST',
                headers: browserHeaders,
                body: upload,
                redirect: 'manual',
            });
            strict_1.default.equal(accepted.status, 303, await accepted.text());
            const mappingPage = new URL(accepted.headers.get('location'), app.baseUrl);
            const jobId = mappingPage.searchParams.get('importJob');
            const browserPage = await fetch(mappingPage, {
                headers: browserHeaders,
            });
            strict_1.default.equal(browserPage.status, 200);
            strict_1.default.match(await browserPage.text(), /Apex, West/u);
            const map = await read(jobId);
            strict_1.default.ok(map.stage === 'map');
            strict_1.default.deepEqual(map.columns.map((c) => [c.sample, c.choice]), [
                ['C-001', (0, record_import_fixture_js_1.field)(record_import_fixture_js_1.customer, 'customer_code')],
                ['Apex, West', (0, record_import_fixture_js_1.field)(record_import_fixture_js_1.customer, 'trading_name')],
            ]);
            await submit({
                importAction: 'rehearse',
                jobId,
                revision: '1',
                'column-1': (0, record_import_fixture_js_1.field)(record_import_fixture_js_1.customer, 'customer_code'),
                'column-2': (0, record_import_fixture_js_1.field)(record_import_fixture_js_1.customer, 'trading_name'),
            });
            const review = await read(jobId);
            strict_1.default.ok(review.stage === 'review');
            strict_1.default.deepEqual(review.rows.map((r) => [r.row, r.outcome, r.code]), [
                [1, 'ok', undefined],
                [2, 'refused', 'MODULE_UNIQUE_VIOLATION'],
                [3, 'ok', undefined],
            ]);
            strict_1.default.equal(review.rows[1].column, 1);
            strict_1.default.equal(review.terms, null);
            const log = await pool.query('SELECT outcome FROM platform.record_import_attempts WHERE job_id=$1', [jobId]);
            strict_1.default.deepEqual(log.rows, [{ outcome: 'refused' }]);
            strict_1.default.equal((await pool.query("SELECT invocation_id FROM platform.trust_action_invocations WHERE channel='IMPORT' AND outcome='SUCCEEDED'")).rowCount, 0);
            const confirmation = (terms) => ({
                importAction: 'confirm',
                ...Object.fromEntries(Object.entries(terms).map(([k, v]) => [k, String(v)])),
            });
            const correct = await submit({
                importAction: 'upload',
                artifact: Buffer.from(file.replace('c-001', 'C-002')).toString('base64'),
            });
            await submit({
                importAction: 'rehearse',
                ...correct,
                revision: '1',
                'column-1': (0, record_import_fixture_js_1.field)(record_import_fixture_js_1.customer, 'customer_code'),
                'column-2': (0, record_import_fixture_js_1.field)(record_import_fixture_js_1.customer, 'trading_name'),
            });
            const ready = await read(correct.jobId);
            strict_1.default.ok(ready.stage === 'review' && ready.terms);
            const confirm = confirmation(ready.terms);
            await strict_1.default.rejects(submit({ ...confirm, jobId }), /import.reviewChanged/);
            await strict_1.default.rejects(submit({ ...confirm, rowCount: '4' }), /import.reviewChanged/);
            loseReply = true;
            const saved = await fetch(taskUrl(record_import_fixture_js_1.customer, agent_world_js_1.COMPANY, correct.jobId), {
                method: 'POST',
                headers: browserHeaders,
                body: new URLSearchParams(confirm),
                redirect: 'manual',
            });
            strict_1.default.equal(saved.status, 303, await saved.text());
            strict_1.default.equal(lostReplies, 1, 'the receipt must be recovered after the database commit reply was lost');
            const receipt = await read(correct.jobId);
            strict_1.default.ok(receipt.stage === 'committed');
            strict_1.default.equal(receipt.records.length, 3);
            const sealed = await pool.query(`SELECT occ.record_id FROM platform.record_creation_occurrences occ
             JOIN platform.record_creation_batches b USING(tenant_id,environment_id,writer_xid,request_id,action_id)
             JOIN platform.trust_outbox o USING(tenant_id,environment_id,outbox_id,domain_event_id,request_id,action_id)
             JOIN platform.record_import_receipts r USING(tenant_id,environment_id)
             CROSS JOIN LATERAL jsonb_array_elements(r.row_links) l
             WHERE r.job_id=$1 AND occ.record_id=(l->>'recordId')::uuid AND o.invocation_id=(l->>'invocationId')::uuid
             ORDER BY (l->>'row')::integer`, [correct.jobId]);
            strict_1.default.deepEqual(sealed.rows.map((r) => r.record_id), receipt.records.map((r) => r.recordId));
            // Lose the successful HTTP response and submit the original terms again.
            strict_1.default.deepEqual(await submit(confirm), correct);
            strict_1.default.deepEqual(await read(correct.jobId), receipt);
            await strict_1.default.rejects(submit({
                importAction: 'rehearse',
                ...correct,
                revision: '1',
                'column-1': (0, record_import_fixture_js_1.field)(record_import_fixture_js_1.customer, 'trading_name'),
                'column-2': (0, record_import_fixture_js_1.field)(record_import_fixture_js_1.customer, 'customer_code'),
            }), /import.reviewChanged/);
            strict_1.default.equal((await pool.query("SELECT invocation_id FROM platform.trust_action_invocations WHERE channel='IMPORT' AND outcome='SUCCEEDED'")).rowCount, 3);
            strict_1.default.equal((await pool.query('SELECT receipt_id FROM platform.record_import_receipts WHERE job_id=$1', [correct.jobId])).rowCount, 1);
            const drift = await submit({
                importAction: 'upload',
                artifact: Buffer.from('Customer Code,Trading Name\nD-1,First\nD-2,Second\nD-3,Third').toString('base64'),
            });
            await submit({
                importAction: 'rehearse',
                ...drift,
                revision: '1',
                'column-1': (0, record_import_fixture_js_1.field)(record_import_fixture_js_1.customer, 'customer_code'),
                'column-2': (0, record_import_fixture_js_1.field)(record_import_fixture_js_1.customer, 'trading_name'),
            });
            const before = await read(drift.jobId);
            strict_1.default.ok(before.stage === 'review' && before.terms);
            await world.create(record_import_fixture_js_1.customer, {
                customer_code: 'D-3',
                trading_name: 'Entered after rehearsal',
            });
            await strict_1.default.rejects(submit(confirmation(before.terms)), {
                code: 'MODULE_UNIQUE_VIOLATION',
            });
            const blocked = await read(drift.jobId);
            strict_1.default.ok(blocked.stage === 'review' && !blocked.terms);
            strict_1.default.deepEqual(blocked.rows.map((r) => [r.row, r.column, r.code]), [[3, 1, 'MODULE_UNIQUE_VIOLATION']]);
            strict_1.default.equal((await world.list(agent_world_js_1.NS + ':query.' + record_import_fixture_js_1.customer + '_list')).length, 4, 'a late refusal left an earlier row committed');
            // An unrelated keyless type has no natural key to catch a replay.
            const delivery = (0, record_import_fixture_js_1.taskId)(record_import_fixture_js_1.keyless);
            // TIME-ZONE-DATA-1: Alberta no longer repeats 01:00-02:00 on
            // 2026-11-01 (IANA 2026c); Denver still does, at the same offsets.
            const localVisit = (civil, offset) => '"' +
                JSON.stringify({
                    schemaVersion: 'northstar.date-time-value/v1',
                    civil,
                    zone: 'America/Denver',
                    ...(offset === undefined ? {} : { offsetSeconds: offset }),
                }).replaceAll('"', '""') +
                '"';
            const source = 'Description,Destination,Arrival\nFirst,West,' +
                localVisit('2026-11-01T01:30', -25200) +
                '\nSecond,North,\nThird,West,\n';
            const artifact = Buffer.from(source).toString('base64');
            const reviewDelivery = async () => {
                const { jobId } = await submit({ importAction: 'upload', artifact }, delivery);
                await submit({
                    importAction: 'rehearse',
                    jobId,
                    revision: '1',
                    'column-1': (0, record_import_fixture_js_1.field)(record_import_fixture_js_1.keyless, 'description'),
                    'column-2': (0, record_import_fixture_js_1.field)(record_import_fixture_js_1.keyless, 'destination'),
                    'column-3': (0, record_import_fixture_js_1.field)(record_import_fixture_js_1.keyless, 'arrival'),
                }, delivery);
                const review = await read(jobId, delivery);
                strict_1.default.ok(review.stage === 'review' && review.terms, JSON.stringify(review));
                return { jobId, form: confirmation(review.terms) };
            };
            const first = await reviewDelivery();
            await submit(first.form, delivery);
            const firstReceipt = await read(first.jobId, delivery);
            strict_1.default.ok(firstReceipt.stage === 'committed');
            const written = await world.read(record_import_fixture_js_1.keyless, firstReceipt.records[0].recordId);
            const savedTime = date_time_field_js_1.SavedDateTimeSchema.parse(written.values[(0, record_import_fixture_js_1.field)(record_import_fixture_js_1.keyless, 'arrival')]);
            strict_1.default.equal(savedTime.instant, '2026-11-01T08:30:00.000Z');
            strict_1.default.equal(savedTime.offsetSeconds, -25200);
            const repeated = await reviewDelivery();
            const duplicate = await submit(repeated.form, delivery).catch((error) => error);
            const delivered = await world.list(agent_world_js_1.NS + ':query.' + record_import_fixture_js_1.keyless + '_list');
            strict_1.default.equal(delivered.length, 3, 'keyless re-upload saved six records');
            strict_1.default.ok(duplicate instanceof record_import_js_1.RecordImportRefusal);
            strict_1.default.equal(duplicate.code, 'import.alreadyCommitted');
            strict_1.default.equal(duplicate.receiptId, firstReceipt.receiptId);
            const invalid = { description: 'X-7', destination: 'X-7' };
            await strict_1.default.rejects(world.create(record_import_fixture_js_1.keyless, invalid), {
                code: 'MODULE_VALIDATION_REFUSED',
            });
            const bad = await submit({
                importAction: 'upload',
                artifact: Buffer.from('Description,Destination\nX-7,X-7').toString('base64'),
            }, delivery);
            await submit({
                importAction: 'rehearse',
                ...bad,
                revision: '1',
                'column-1': (0, record_import_fixture_js_1.field)(record_import_fixture_js_1.keyless, 'description'),
                'column-2': (0, record_import_fixture_js_1.field)(record_import_fixture_js_1.keyless, 'destination'),
            }, delivery);
            const checked = await read(bad.jobId, delivery);
            strict_1.default.ok(checked.stage === 'review');
            strict_1.default.equal(checked.rows[0]?.code, 'MODULE_VALIDATION_REFUSED', 'import skipped the interactive cross-field validation');
            strict_1.default.deepEqual(checked.rows[0]?.fieldAnchors, [
                (0, record_import_fixture_js_1.field)(record_import_fixture_js_1.keyless, 'destination'),
            ]);
            strict_1.default.equal(checked.terms, null);
            const ambiguous = await submit({
                importAction: 'upload',
                artifact: Buffer.from('Description,Destination,Arrival\nScheduled,North,' +
                    localVisit('2026-11-01T01:30')).toString('base64'),
            }, delivery);
            await submit({
                importAction: 'rehearse',
                ...ambiguous,
                revision: '1',
                'column-1': (0, record_import_fixture_js_1.field)(record_import_fixture_js_1.keyless, 'description'),
                'column-2': (0, record_import_fixture_js_1.field)(record_import_fixture_js_1.keyless, 'destination'),
                'column-3': (0, record_import_fixture_js_1.field)(record_import_fixture_js_1.keyless, 'arrival'),
            }, delivery);
            const dst = await read(ambiguous.jobId, delivery);
            strict_1.default.ok(dst.stage === 'review');
            strict_1.default.equal(dst.rows[0]?.code, 'MODULE_FIELD_VALUE_INVALID');
            strict_1.default.equal(dst.rows[0]?.reason, 'DATE_TIME_AMBIGUOUS');
            strict_1.default.equal(dst.terms, null);
            const south = (0, node_crypto_1.randomUUID)();
            strict_1.default.equal((await world.invoke('legal_entity_create', {
                recordId: south,
                values: {
                    [agent_world_js_1.NS + ':field.legal_entity_code']: 'SOUTH',
                    [agent_world_js_1.NS + ':field.legal_entity_name']: 'South',
                    [agent_world_js_1.NS + ':field.legal_entity_is_default']: false,
                    [agent_world_js_1.NS + ':field.legal_entity_status']: agent_world_js_1.NS + ':option.legal_entity_status_active',
                },
            })).outcome, 'succeeded');
            const sharedTask = (0, record_import_fixture_js_1.taskId)(record_import_fixture_js_1.shared);
            const sharedFile = Buffer.from('Description\nFirst\nSecond\nThird').toString('base64');
            const reviewShared = async (company) => {
                const job = await submit({ importAction: 'upload', artifact: sharedFile }, sharedTask, company);
                await submit({
                    importAction: 'rehearse',
                    ...job,
                    revision: '1',
                    'column-1': (0, record_import_fixture_js_1.field)(record_import_fixture_js_1.shared, 'description'),
                }, sharedTask, company);
                const review = await read(job.jobId, sharedTask, company);
                strict_1.default.ok(review.stage === 'review' && review.terms, JSON.stringify(review));
                return { ...job, form: confirmation(review.terms) };
            };
            const northShared = await reviewShared(agent_world_js_1.COMPANY);
            const ownership = await pool.query('SELECT shared FROM platform.record_import_jobs WHERE job_id=$1', [northShared.jobId]);
            strict_1.default.equal(ownership.rows[0].shared, true, 'reservation lost the released shared ownership');
            await submit(northShared.form, sharedTask, agent_world_js_1.COMPANY);
            const sharedReceipt = await read(northShared.jobId, sharedTask, agent_world_js_1.COMPANY);
            strict_1.default.ok(sharedReceipt.stage === 'committed');
            const southShared = await reviewShared(south);
            const secondCommit = await submit(southShared.form, sharedTask, south).catch((error) => error);
            const sharedCount = await app.runtime.entry.run({ headers: browserHeaders }, (view) => app.runtime.queryGateway.invoke(view, {
                schemaVersion: 'northstar.semantic-query-request/v1',
                queryId: agent_world_js_1.NS + ':query.' + record_import_fixture_js_1.shared + '_list',
                arguments: {},
            }));
            strict_1.default.equal(sharedCount.records.length, 3, 'shared re-upload across companies saved six records');
            strict_1.default.ok(secondCommit instanceof record_import_js_1.RecordImportRefusal);
            strict_1.default.equal(secondCommit.code, 'import.alreadyCommitted');
            strict_1.default.equal(secondCommit.receiptId, sharedReceipt.receiptId);
            const foreign = await submit({ importAction: 'upload', artifact }, delivery, south);
            // Direct serving-role read isolates the stored-company predicate from
            // the Task's explicit filter. This manager currently has both grants.
            await app.runtime.entry.run({ headers: { cookie: 'northstar-demo-actor=manager' } }, (view) => (0, request_context_js_1.withTrustedRequestTransaction)(runtimePool, (0, request_runtime_view_js_1.trustedContextForRequestRuntimeView)(view), async (client) => {
                await client.query("SELECT set_config('north_star.import_company',$1,true)", [agent_world_js_1.COMPANY]);
                const jobs = await client.query('SELECT job_id FROM platform.record_import_jobs WHERE job_id=ANY($1::uuid[])', [[first.jobId, foreign.jobId]]);
                strict_1.default.deepEqual(jobs.rows, [{ job_id: first.jobId }], 'another working company exposed a saved import job');
            }));
            const { tenantId, environmentId } = world.runtime.identity;
            const publicRefusal = async (job, company) => {
                const response = await fetch(taskUrl(record_import_fixture_js_1.keyless, company, job), {
                    headers: browserHeaders,
                    redirect: 'manual',
                });
                const body = Buffer.from(await response.arrayBuffer());
                strict_1.default.equal(response.status, 404, body.toString().slice(-600));
                return body;
            };
            const postRows = async (company) => {
                const file = new FormData();
                file.set('importAction', 'upload');
                file.set('artifact', new Blob(['Description,Destination\nScoped row,Depot'], {
                    type: 'text/csv',
                }), 'rows.csv');
                const response = await fetch(taskUrl(record_import_fixture_js_1.keyless, company), {
                    method: 'POST',
                    headers: browserHeaders,
                    body: file,
                    redirect: 'manual',
                });
                strict_1.default.equal(response.status, 404);
                return [response.status, Buffer.from(await response.arrayBuffer())];
            };
            const jobCount = async () => (await pool.query('SELECT count(*) FROM platform.record_import_jobs')).rows[0].count;
            // Tenant-wide memberships grant company scope even for an unknown UUID.
            // Exercise both the gateway and the HTTP response before narrowing that membership.
            const nonexistent = (0, node_crypto_1.randomUUID)();
            const beforeUnknown = await jobCount();
            await strict_1.default.rejects(submit({ importAction: 'upload', artifact }, sharedTask, nonexistent), { code: 'import.notFound' });
            const unknownUpload = await postRows(nonexistent);
            strict_1.default.equal(await jobCount(), beforeUnknown);
            // A serving login cannot set ownership directly. A permitted reservation
            // of a different digest with an existing artifact ID has no scanned source.
            const aliasId = (0, node_crypto_1.randomUUID)();
            await app.runtime.entry.run({ headers: browserHeaders }, (view) => (0, request_context_js_1.withTrustedRequestTransaction)(runtimePool, (0, request_runtime_view_js_1.trustedContextForRequestRuntimeView)(view), async (client) => {
                await client.query("SELECT set_config('north_star.import_company',$1,true)", [agent_world_js_1.COMPANY]);
                await client.query('SAVEPOINT malformed');
                await strict_1.default.rejects(client.query(`INSERT INTO platform.record_import_jobs
                (tenant_id,environment_id,company_id,principal_id,artifact_id,artifact_sha256,job_id,declaration_id,shared,release_id,release_root,activation_fence,record_ids)
                SELECT tenant_id,environment_id,company_id,principal_id,gen_random_uuid(),artifact_sha256,gen_random_uuid(),declaration_id,false,release_id,release_root,activation_fence,record_ids
                FROM platform.record_import_jobs WHERE job_id=$1`, [northShared.jobId]), { code: '42501' }, 'serving role inserted caller-supplied ownership');
                await client.query('ROLLBACK TO SAVEPOINT malformed');
                await client.query(`SELECT platform.reserve_record_import(company_id,$2,artifact_id,$3,declaration_id,release_id,release_root,activation_fence,record_ids)
                FROM platform.record_import_jobs WHERE job_id=$1`, [northShared.jobId, aliasId, '0'.repeat(64)]);
            }, 'read committed'));
            await strict_1.default.rejects(read(aliasId, sharedTask), { code: 'import.notFound' }, 'reservation loaded another digest');
            const narrowed = await pool.query('UPDATE platform.current_policy_memberships SET legal_entity_id=$3 WHERE (tenant_id,environment_id)=($1,$2) AND legal_entity_id IS NULL AND revoked_at IS NULL', [tenantId, environmentId, agent_world_js_1.COMPANY]);
            strict_1.default.ok(narrowed.rowCount);
            strict_1.default.equal((await read(first.jobId, delivery)).stage, 'committed');
            const unknown = await publicRefusal((0, node_crypto_1.randomUUID)(), agent_world_js_1.COMPANY);
            strict_1.default.deepEqual(await publicRefusal(foreign.jobId, agent_world_js_1.COMPANY), unknown);
            strict_1.default.deepEqual(await publicRefusal(foreign.jobId, south), unknown);
            const jobsBefore = await jobCount();
            strict_1.default.deepEqual(await postRows(south), unknownUpload);
            strict_1.default.deepEqual(await postRows((0, node_crypto_1.randomUUID)()), unknownUpload);
            strict_1.default.equal(await jobCount(), jobsBefore);
            const authorize = current_policy_js_1.PostgresCurrentPolicyGateway.prototype.authorize;
            const denyChild = t.mock.method(current_policy_js_1.PostgresCurrentPolicyGateway.prototype, 'authorize', async function (req) {
                const decision = await authorize.call(this, req);
                const input = req.decisionInput;
                return input &&
                    typeof input === 'object' &&
                    'kind' in input &&
                    input.kind === 'semanticOperationPolicyInput' &&
                    'input' in input
                    ? { ...decision, decision: 'DENY' }
                    : decision;
            });
            afterWriterRollback = () => pool
                .query('UPDATE platform.current_policy_epochs SET policy_version=policy_version+1 WHERE (tenant_id,environment_id)=($1,$2) RETURNING policy_version', [tenantId, environmentId])
                .then((result) => strict_1.default.equal(result.rowCount, 1));
            try {
                await strict_1.default.rejects(submit({
                    importAction: 'rehearse',
                    jobId: bad.jobId,
                    revision: '1',
                    'column-1': (0, record_import_fixture_js_1.field)(record_import_fixture_js_1.keyless, 'description'),
                    'column-2': (0, record_import_fixture_js_1.field)(record_import_fixture_js_1.keyless, 'destination'),
                }, delivery), { code: 'SEMANTIC_OPERATION_POLICY_DENIED' });
            }
            finally {
                denyChild.mock.restore();
            }
            strict_1.default.equal(afterWriterRollback, undefined, 'the policy epoch must change after writer rollback');
            const durable = await pool.query(`SELECT a.outcome,a.findings FROM platform.record_import_attempts a
            JOIN platform.record_import_jobs j ON (j.tenant_id,j.environment_id,j.latest_attempt)=(a.tenant_id,a.environment_id,a.attempt_id)
            WHERE j.job_id=$1`, [bad.jobId]);
            strict_1.default.equal(durable.rows[0].outcome, 'refused');
            strict_1.default.equal(durable.rows[0].findings[0].code, 'SEMANTIC_OPERATION_POLICY_DENIED');
            const denied = await read(bad.jobId, delivery);
            strict_1.default.ok(denied.stage === 'review');
            strict_1.default.deepEqual(denied.rows.map((r) => [r.row, r.code, r.fieldAnchors]), [[1, 'SEMANTIC_OPERATION_POLICY_DENIED', []]]);
            // Claim eleven attempts in a single statement's civil minute, through
            // the scheduler. Even an otherwise idle actor cannot get the eleventh.
            await app.runtime.entry.run({ headers: browserHeaders }, (view) => (0, request_context_js_1.withTrustedRequestTransaction)(runtimePool, (0, request_runtime_view_js_1.trustedContextForRequestRuntimeView)(view), async (client) => {
                await client.query("SELECT set_config('north_star.import_company',$1,true)", [agent_world_js_1.COMPANY]);
                const budget = await client.query("SELECT platform.claim_record_import_attempt($1,1,gen_random_uuid(),'rehearsal',$2) AS status FROM generate_series(1,11)", [
                    bad.jobId,
                    JSON.stringify([
                        (0, record_import_fixture_js_1.field)(record_import_fixture_js_1.keyless, 'description'),
                        (0, record_import_fixture_js_1.field)(record_import_fixture_js_1.keyless, 'destination'),
                    ]),
                ]);
                strict_1.default.equal(budget.rows.at(-1)?.status, 'import.rateLimited');
            }));
            strict_1.default.ok((await pool.query("SELECT 1 FROM platform.record_import_attempts WHERE job_id=$1 AND outcome='rateLimited'", [bad.jobId])).rowCount);
            // The runtime and scanner use independent logins. Racing for the
            // final place in one fixed minute must leave exactly one extra file.
            await pool.query("ALTER TABLE platform.record_import_jobs ALTER COLUMN uploaded_at SET DEFAULT '2099-01-01T01:00Z'");
            await pool.query(`INSERT INTO platform.record_import_jobs
              (tenant_id,environment_id,company_id,principal_id,job_id,artifact_id,declaration_id,shared,artifact_sha256,release_id,release_root,activation_fence,record_ids)
              SELECT tenant_id,environment_id,company_id,principal_id,gen_random_uuid(),gen_random_uuid(),declaration_id,shared,artifact_sha256,release_id,release_root,activation_fence,record_ids
              FROM platform.record_import_jobs, generate_series(1,9) WHERE job_id=$1`, [bad.jobId]);
            const artifacts = async () => (await pool.query('SELECT count(*)::int AS n FROM platform.record_import_artifacts')).rows[0].n;
            const beforeUpload = await artifacts();
            const jobsAtNine = await jobCount();
            // Both real database transactions have a snapshot before either reserves.
            const bothReady = Promise.withResolvers();
            let arrivals = 0;
            const guard = setTimeout(() => bothReady.reject(new Error('upload reservations did not overlap')), 10000);
            // Surface a timeout through a waiting upload, including when neither arrives.
            void bothReady.promise.catch(() => { });
            raceQuery = (client, args) => {
                const sql = args[0];
                if (typeof sql === 'string' && sql.startsWith('BEGIN')) {
                    return client
                        .query("SET default_transaction_isolation = 'repeatable read'")
                        .then(() => Reflect.apply(query, client, args));
                }
                if (typeof sql === 'string' &&
                    sql.startsWith('SELECT platform.reserve_record_import(')) {
                    return client
                        .query('SHOW default_transaction_isolation')
                        .then(async (setting) => {
                        strict_1.default.equal(setting.rows[0].default_transaction_isolation, 'repeatable read');
                        if (++arrivals === 2)
                            bothReady.resolve();
                        await bothReady.promise;
                        return Reflect.apply(query, client, args);
                    });
                }
                return undefined;
            };
            try {
                const lastUploads = await Promise.allSettled([1, 2].map(() => submit({ importAction: 'upload', artifact }, delivery)));
                strict_1.default.equal(arrivals, 2, lastUploads
                    .map((r) => r.status === 'fulfilled' ? 'saved' : String(r.reason))
                    .join(', '));
                strict_1.default.deepEqual(lastUploads
                    .map((r) => r.status === 'fulfilled'
                    ? 'saved'
                    : r.reason.code)
                    .sort(), ['import.rateLimited', 'saved'], 'racing reservations did not admit exactly the tenth upload');
                strict_1.default.equal(await artifacts(), beforeUpload + 1);
                strict_1.default.equal(await jobCount(), String(Number(jobsAtNine) + 1));
            }
            finally {
                raceQuery = undefined;
                clearTimeout(guard);
            }
            // Rehearsal checks deferred module constraints. Not a nested test: see
            // price-lists.test.ts.
            {
                await pool.query(`
              CREATE TABLE north_star_module.rehearsal_probe (
                value integer CONSTRAINT rehearsal_value_unique UNIQUE DEFERRABLE INITIALLY DEFERRED
              );
              GRANT INSERT ON north_star_module.rehearsal_probe TO north_star_module_runtime
            `);
                await app.runtime.entry.run({ headers: browserHeaders }, async (view) => {
                    let wroteBoth = false;
                    await strict_1.default.rejects((0, record_writer_transaction_js_1.rehearseRecordWrites)(runtimePool, (0, request_runtime_view_js_1.trustedContextForRequestRuntimeView)(view), (0, node_crypto_1.randomUUID)(), (client) => (0, module_runtime_interpreter_js_1.withModuleRuntimeRole)(client, async () => {
                        await client.query('INSERT INTO north_star_module.rehearsal_probe VALUES (1), (1)');
                        wroteBoth = true;
                    })), { code: '23505', constraint: 'rehearsal_value_unique' }, 'rehearsal missed the deferred module refusal');
                    strict_1.default.ok(wroteBoth, 'the constraint must be deferred during the write');
                });
            }
            // Abort the import while the host is between statements. A second
            // connection must obtain the same lock before the callback can exit.
            await app.runtime.entry.run({ headers: browserHeaders }, async (view) => {
                const acquired = Promise.withResolvers();
                const resume = Promise.withResolvers();
                const writer = request_deadline_js_1.requestDeadline.run(() => 500, () => (0, record_writer_transaction_js_1.rehearseRecordWrites)(runtimePool, (0, request_runtime_view_js_1.trustedContextForRequestRuntimeView)(view), (0, node_crypto_1.randomUUID)(), async (client) => {
                    await client.query('SELECT pg_advisory_xact_lock(617003)');
                    acquired.resolve();
                    await resume.promise;
                }));
                const stopped = strict_1.default.rejects(writer, { code: '57014' });
                try {
                    await Promise.race([acquired.promise, writer]);
                    await pool.query("BEGIN; SET LOCAL statement_timeout='3s'; SELECT pg_advisory_xact_lock(617003); COMMIT");
                }
                finally {
                    resume.resolve();
                    await stopped;
                }
            });
            const revoked = await pool.query('UPDATE platform.current_policy_permission_grants SET revoked_at=now() WHERE tenant_id=$1 AND environment_id=$2 AND resource_id=$3 AND revoked_at IS NULL', [tenantId, environmentId, delivery]);
            strict_1.default.ok(revoked.rowCount);
            strict_1.default.deepEqual(await publicRefusal(first.jobId, agent_world_js_1.COMPANY), unknown);
        }
        finally {
            await runtimePool.end();
            await app.close();
        }
    }, postgres_js_1.LINEAGE_INSTALL_VOLUME);
});
