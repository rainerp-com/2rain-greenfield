"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-852 (estimate 300 s)
// BULK-1: one change to many records, on the real database and the real
// operation gateway: a type the product ships and types a company made.
const strict_1 = __importDefault(require("node:assert/strict"));
const node_crypto_1 = require("node:crypto");
const node_test_1 = __importDefault(require("node:test"));
const date_time_field_js_1 = require("../../packages/canonical-model/src/date-time-field.js");
const bulk_jobs_js_1 = require("../../packages/postgres-provider/src/bulk-jobs.js");
const composed_application_runtime_js_1 = require("../../packages/postgres-provider/src/composed-application-runtime.js");
const record_writer_transaction_js_1 = require("../../packages/postgres-provider/src/record-writer-transaction.js");
const request_runtime_view_js_1 = require("../../packages/runtime/src/request-runtime-view.js");
const semantic_operation_gateway_js_1 = require("../../packages/runtime/src/semantic-operation-gateway.js");
const index_js_1 = require("../../packages/runtime/src/list-behavior/index.js");
const agent_world_js_1 = require("../agent/agent-world.js");
const bulk_fixture_js_1 = require("../helpers/bulk-fixture.js");
const role_reads_fixture_js_1 = require("../helpers/role-reads-fixture.js");
const role_reads_world_js_1 = require("../helpers/role-reads-world.js");
const view_condition_fixture_js_1 = require("../helpers/view-condition-fixture.js");
const of = (kind, local) => `${agent_world_js_1.NS}:${kind}.${local}`;
const own = (fieldId) => ({ kind: 'field', fieldId });
const literal = (value) => ({ kind: 'decimalLiteral', value });
const worked = (operator, fieldId, by) => ({
    work: {
        kind: 'arithmetic',
        operator,
        left: own(fieldId),
        right: literal(by),
    },
});
/** Types whose records every company shares. */
const OF_ALL = new Set(['item']);
class Killed extends Error {
    name = 'Killed';
}
(0, node_test_1.default)('one change to many records', async (t) => {
    const w = await (0, role_reads_world_js_1.roleReadsWorldOf)('bulk-jobs', (0, bulk_fixture_js_1.bulkRelease)());
    const { runtime } = w.world;
    const bulkJobs = runtime.bulkJobs;
    const { ana, ben } = w;
    const describe = (type, search, change, more = {}, company = agent_world_js_1.COMPANY) => ({
        operationId: of('operation', `${type}_update`),
        queryId: of('query', `${type}_list`),
        list: {
            ...(OF_ALL.has(type)
                ? {}
                : { [of('parameter', `${type}_list_legal_entity_scope`)]: company }),
            list: { search },
        },
        change,
        ...more,
    });
    const prepare = (who, described, company = agent_world_js_1.COMPANY) => w.run(who.actor, (view) => bulkJobs.prepare(view, company, described));
    const begin = (who, jobId, key = (0, node_crypto_1.randomUUID)(), deed = null) => w.run(who.actor, (view) => bulkJobs.begin(view, agent_world_js_1.COMPANY, jobId, key, deed));
    /** What an AI says of a job it begins. */
    const deedOn = (type, more = {}) => ({
        kinds: ['createUpdate'],
        recordTypeIds: [of('entity', type)],
        amount: null,
        byPerson: false,
        ...more,
    });
    /** One right of this person goes, for everything they do from now on. */
    const without = async (who, permission) => {
        const set = (at) => w.admin.query(`UPDATE platform.current_policy_permission_grants g SET revoked_at = ${at}
           FROM platform.current_policy_memberships m
          WHERE (g.tenant_id, g.environment_id, g.role_id) = (m.tenant_id, m.environment_id, m.role_id)
            AND (g.tenant_id, g.environment_id, m.principal_id, g.permission_id) = ($1, $2, $3, $4)`, [w.tenant, w.environment, who.principal, permission]);
        const { rowCount } = await set('clock_timestamp()');
        strict_1.default.ok(rowCount, permission);
        return () => set('NULL');
    };
    const look = (jobId, who = ana) => w.run(who.actor, (view) => bulkJobs.look(view, agent_world_js_1.COMPANY, jobId));
    const advance = (jobId, milliseconds = 60_000, who = ana, engine = bulkJobs) => w.run(who.actor, (view) => engine.advance(view, agent_world_js_1.COMPANY, jobId, milliseconds));
    const records = (jobId, states, who = ana) => w.run(who.actor, (view) => bulkJobs.records(view, agent_world_js_1.COMPANY, jobId, states, 0, 1000));
    const tally = ({ state, total, done, skipped, failed }) => ({
        state,
        total,
        done,
        skipped,
        failed,
    });
    /** Many records of a type, through the writer that imports use. */
    const many = async (type, count, values, company = agent_world_js_1.COMPANY, links = () => ({})) => {
        const ids = Array.from({ length: count }, () => (0, node_crypto_1.randomUUID)());
        const some = (from) => w.run(ana.actor, (view) => (0, record_writer_transaction_js_1.commitRecordWrites)(runtimePool, (0, request_runtime_view_js_1.trustedContextForRequestRuntimeView)(view), (0, node_crypto_1.randomUUID)(), async () => {
            for (const [at, recordId] of ids.slice(from, from + 100).entries())
                await (0, record_writer_transaction_js_1.withRecordWriterChildRequest)(view, (child) => runtime.operationGateway.invoke(child, {
                    schemaVersion: semantic_operation_gateway_js_1.SEMANTIC_OPERATION_REQUEST_VERSION,
                    operationId: of('operation', `${type}_create`),
                    input: {
                        recordId,
                        ...(OF_ALL.has(type) ? {} : { legalEntityId: company }),
                        values: Object.fromEntries(Object.entries(values(from + at)).map(([k, v]) => [
                            of('field', `${type}_${k}`),
                            v,
                        ])),
                        relations: Object.fromEntries(Object.entries(links(from + at)).map(([k, v]) => [
                            of('relation', `${type}_${k}`),
                            v,
                        ])),
                    },
                    idempotencyKey: (0, node_crypto_1.randomUUID)(),
                    confirmationGrant: null,
                }, runtime.operationMediation.issueInvocation(child, 'UI')), 'once');
        }, { statementMs: 30_000, lockMs: 5_000, totalMs: 120_000 }));
        const next = { from: 0 };
        await Promise.all([1, 2, 3].map(async () => {
            while (next.from < count)
                await some((next.from += 100) - 100);
        }));
        return ids;
    };
    /** Every record of a type that is found by a text, by its id. */
    const all = async (type, search, company = agent_world_js_1.COMPANY) => {
        const found = new Map();
        let cursor = null;
        do {
            const page = await w.ask(ana, `${type}_list`, {
                ...(OF_ALL.has(type)
                    ? {}
                    : {
                        [of('parameter', `${type}_list_legal_entity_scope`)]: company,
                    }),
                includeArchived: false,
                list: {
                    cursor,
                    matchMode: 'substring',
                    pageSize: 100,
                    relationLabels: [],
                    schemaVersion: index_js_1.SHARED_LIST_QUERY_VERSION,
                    search,
                    sort: [],
                },
            });
            for (const one of page.records)
                found.set(one.recordId, one);
            cursor = page.listCoverage?.nextCursor ?? null;
        } while (cursor !== null);
        return found;
    };
    // The pool that the gateways write on: what shares a transaction shares it.
    const runtimePool = bulkJobs['pool'];
    /** The process dies at one word it says to the database: before the database
     * heard it, or after it was done and before the answer. From then on nothing
     * of it says a word, neither the engine nor the gateways; `end` is the next
     * process, with connections of its own. */
    const mortal = (dies, answered) => {
        const life = { said: 0, dead: false, last: '', marked: false };
        const own = runtimePool.connect;
        const connect = own.bind(runtimePool);
        const clients = new Set();
        const cut = (client) => client.connection.stream.destroy();
        runtimePool.connect = (async () => {
            if (life.dead)
                throw new Killed();
            const client = await connect();
            if (clients.has(client))
                return client;
            clients.add(client);
            const query = client.query.bind(client);
            const die = () => {
                life.dead = true;
                cut(client);
                throw new Killed();
            };
            client.query = (async (...input) => {
                if (life.dead)
                    throw new Killed();
                life.said += 1;
                const [text] = input;
                life.last = typeof text === 'string' ? text : text.text;
                const mine = await dies(life.said, life.last, life.marked);
                if (life.last.includes('bulk_job_mark'))
                    life.marked = true;
                if (mine && !answered)
                    die();
                const answer = await query(...input);
                if (mine)
                    die();
                return answer;
            });
            return client;
        });
        return {
            life,
            end: async () => {
                for (const client of clients)
                    cut(client);
                runtimePool.connect = own;
                // The server notices that they are gone, and lets go of their locks.
                await new Promise((done) => setTimeout(done, 200));
            },
        };
    };
    try {
        await t.test('both doors leave the same behind: record, history, events, keys', async () => {
            const tables = (await w.admin.query(`SELECT format('%I.%I', n.nspname, c.relname) AS name FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
              WHERE c.relkind IN ('r','p') AND NOT c.relispartition AND n.nspname NOT IN ('pg_catalog','information_schema')
                AND n.nspname NOT LIKE 'pg_%' AND c.relname NOT IN ('bulk_jobs','bulk_job_records') ORDER BY 1`)).rows.map(({ name }) => name);
            /** Every row that names the record, without what differs by nature. */
            const traces = async (recordId) => {
                const found = [];
                for (const name of tables) {
                    const { rows } = await w.admin.query(`SELECT to_jsonb(x)::text AS row FROM ${name} x WHERE to_jsonb(x)::text LIKE $1`, [`%${recordId}%`]);
                    for (const { row } of rows)
                        found.push(`${name} ${row
                            .replaceAll(recordId, 'RECORD')
                            .replace(/[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}/gu, (id) => [agent_world_js_1.COMPANY, ana.principal, w.tenant, w.environment].indexOf(id) >= 0
                            ? id
                            : 'ID')
                            .replace(/\b[0-9a-f]{64}\b/gu, 'DIGEST')
                            .replace(/\d{4}-\d\d-\d\d[T ]\d\d:\d\d:\d\d(?:\.\d+)?(?:Z|[+-]\d\d(?::\d\d)?)?/gu, 'TIME')
                            .replace(/"(?:position|sequence|[a-z]+_order|[a-z_]*_xid|xid)": ?"?\d+"?/gu, 'NUMBER')
                            .replace(/twin(?: [ab]|-[01]|[ab01])/giu, 'Twin')}`);
                }
                return found.sort();
            };
            const counts = async () => {
                const found = {};
                for (const name of tables)
                    found[name] = Number((await w.admin.query(`SELECT count(*) AS n FROM ${name}`)).rows[0]
                        .n);
                return found;
            };
            const grown = (before, after) => Object.fromEntries(Object.keys(after).flatMap((name) => after[name] === before[name]
                ? []
                : [[name, after[name] - before[name]]]));
            // The history says of each record whether a person did it or an AI.
            for (const [type, values, price, channel, deed] of [
                [view_condition_fixture_js_1.BILL, { name: 'Twin', left: '10', hours: '2' }, view_condition_fixture_js_1.LEFT, 'UI', null],
                [
                    'item',
                    { name: 'Twin', base_unit: 'EA', price_cad: '10' },
                    of('field', 'item_price_cad'),
                    'AGENT',
                    deedOn('item'),
                ],
            ]) {
                const [a, b] = await many(type, 2, (index) => ({
                    ...values,
                    name: `Twin ${'AB'[index]}`,
                    ...(type === 'item' ? { sku: `TWIN-${String(index)}` } : {}),
                }));
                const start = await counts();
                await w.run(ana.actor, (view) => runtime.operationGateway.invoke(view, {
                    schemaVersion: semantic_operation_gateway_js_1.SEMANTIC_OPERATION_REQUEST_VERSION,
                    operationId: of('operation', `${type}_update`),
                    input: {
                        recordId: a,
                        expectedRevision: 1,
                        patch: { [price]: '10.5' },
                    },
                    idempotencyKey: (0, node_crypto_1.randomUUID)(),
                    confirmationGrant: null,
                }, runtime.operationMediation.issueInvocation(view, channel)));
                const between = await counts();
                const { job, examples } = await prepare(ana, describe(type, 'Twin B', {
                    [price]: worked('multiply', price, '1.05'),
                }));
                strict_1.default.equal(job.together, true);
                strict_1.default.deepEqual(examples.map(({ recordId, before, after }) => ({
                    recordId,
                    before: Number(before[price]),
                    after,
                })), [
                    {
                        recordId: b,
                        before: 10,
                        after: { [price]: '10.5' },
                    },
                ]);
                await begin(ana, job.jobId, (0, node_crypto_1.randomUUID)(), deed);
                strict_1.default.deepEqual(tally(await advance(job.jobId)), {
                    state: 'done',
                    total: 1,
                    done: 1,
                    skipped: 0,
                    failed: 0,
                });
                const end = await counts();
                // The writer's own note that this transaction was kept: one for
                // each transaction, whatever is in it.
                const { 'platform.record_writer_attempts': kept, ...batch } = grown(between, end);
                strict_1.default.equal(kept, 1);
                strict_1.default.deepEqual(batch, grown(start, between), type);
                const [left, right] = [await traces(a), await traces(b)];
                strict_1.default.ok(left.length >= 4, 'the ordinary door leaves traces');
                strict_1.default.deepEqual(right.map((row) => row.replaceAll('TWIN-1', 'TWIN-0')), left, type);
            }
        });
        await t.test('three thousand parts, five percent up', async (step) => {
            const price = of('field', 'item_price_cad');
            const count = Number(process.env.BULK_RECORDS ?? 3000);
            await many('item', count, (index) => ({
                name: `Bolt ${String(index)}`,
                sku: `BULK-${String(index)}`,
                base_unit: 'EA',
                // Every hundredth has no price.
                ...(index % 100 === 0 ? {} : { price_cad: String(10 + (index % 90)) }),
            }));
            const empty = Math.ceil(count / 100);
            const before = await all('item', 'BULK-');
            let from = performance.now();
            const { job, left, examples } = await prepare(ana, describe('item', 'BULK-', {
                [price]: worked('multiply', price, '1.05'),
            }));
            const looked = performance.now() - from;
            strict_1.default.equal(examples.length, 5);
            strict_1.default.deepEqual(left, [
                { state: 'skipped', why: bulk_jobs_js_1.BULK_SAYS.empty, count: empty },
            ]);
            await begin(ana, job.jobId);
            from = performance.now();
            const done = await advance(job.jobId, 600_000);
            const ran = performance.now() - from;
            step.diagnostic(`${String(count)} records: preview ${(looked / 1000).toFixed(1)} s, changes ${(ran / 1000).toFixed(1)} s, ${(ran / (count - empty)).toFixed(1)} ms each`);
            strict_1.default.deepEqual(tally(done), {
                state: 'done',
                total: count,
                done: count - empty,
                skipped: empty,
                failed: 0,
            });
            const after = await all('item', 'BULK-');
            for (const [recordId, { revision, values }] of after) {
                const was = before.get(recordId).values[price];
                strict_1.default.equal(revision, was == null ? 1 : 2);
                if (was != null)
                    strict_1.default.equal(Number(values[price]), Math.round(Number(was) * 105) / 100);
            }
        });
        await t.test('killed at every kind of moment, nothing twice', async () => {
            const ids = await many(view_condition_fixture_js_1.BILL, 160, (index) => ({
                name: `Kill ${String(index)}`,
                left: '100',
            }));
            const { job } = await prepare(ana, describe(view_condition_fixture_js_1.BILL, 'Kill ', { [view_condition_fixture_js_1.LEFT]: worked('add', view_condition_fixture_js_1.LEFT, '1') }));
            await begin(ana, job.jobId);
            const nth = (n) => (said) => said === n;
            const commit = (_, text, marked) => marked && /^\s*COMMIT/iu.test(text);
            const mark = (_, text) => text.includes('bulk_job_mark');
            for (const [name, dies, answered] of [
                ['at once', nth(2), false],
                [
                    'records were taken',
                    (_, text) => text.includes('bulk_job_take'),
                    true,
                ],
                ['in the first changes', nth(60), false],
                ['in the middle', nth(400), true],
                ['before they are marked', mark, false],
                ['after they are marked', mark, true],
                ['before they are kept', commit, false],
                ['kept, without an answer', commit, true],
            ]) {
                const before = (await look(job.jobId)).done;
                const { life, end } = mortal(dies, answered);
                await strict_1.default.rejects(advance(job.jobId, 60_000), name);
                strict_1.default.ok(life.dead, `it died: ${name}`);
                await end();
                const { done } = await look(job.jobId);
                const now = [...(await all(view_condition_fixture_js_1.BILL, 'Kill ')).values()];
                strict_1.default.equal(now.filter(({ revision }) => revision === 2).length, done, `changed and counted are one: ${name}`);
                strict_1.default.equal(done > before, name.startsWith('kept'), name);
            }
            let last = await advance(job.jobId, 600_000);
            // What a dead process had sent by itself is asked again after its time.
            for (let tries = 0; last.state === 'running' && tries < 3; tries += 1) {
                await w.admin.query(`UPDATE platform.bulk_job_records SET held_until = clock_timestamp() - interval '1 second' WHERE job_id = $1 AND state = 'begun'`, [job.jobId]);
                last = await advance(job.jobId, 600_000);
            }
            strict_1.default.deepEqual(tally(last), {
                state: 'done',
                total: 160,
                done: 160,
                skipped: 0,
                failed: 0,
            });
            const now = await all(view_condition_fixture_js_1.BILL, 'Kill ');
            strict_1.default.equal(now.size, ids.length);
            for (const { revision, values } of now.values())
                strict_1.default.deepEqual([revision, Number(values[view_condition_fixture_js_1.LEFT])], [2, 101]);
            // The same yes again, as after a lost answer, and one more turn.
            strict_1.default.equal((await advance(job.jobId)).done, 160);
        });
        await t.test('one by one: a status, killed before, between and after', async (step) => {
            await many(role_reads_fixture_js_1.JOB, 12, (index) => ({
                name: `Move ${String(index)}`,
                value: '5',
            }));
            const described = {
                ...describe(role_reads_fixture_js_1.JOB, 'Move ', {}),
                operationId: of('operation', `${role_reads_fixture_js_1.JOB}_action_finish`),
            };
            const { job } = await prepare(ana, described);
            strict_1.default.equal(job.together, false);
            await begin(ana, job.jobId);
            for (const [at, when] of [
                [1, 'before'],
                [2, 'after'],
                [5, 'after'],
            ]) {
                let calls = 0;
                let dead = false;
                const pool = (0, composed_application_runtime_js_1.rolePool)(w.world.databaseUrl, 'north_star_runtime', 2);
                const connect = pool.connect.bind(pool);
                pool.connect = (() => dead ? Promise.reject(new Killed()) : connect());
                const gateway = new Proxy(runtime.operationGateway, {
                    get(target, name) {
                        const value = Reflect.get(target, name, target);
                        if (typeof value !== 'function')
                            return value;
                        if (name !== 'invoke')
                            return value.bind(target);
                        return async (...input) => {
                            calls += 1;
                            const mine = calls === at;
                            if (dead)
                                throw new Killed();
                            if (mine && when === 'before') {
                                dead = true;
                                throw new Killed();
                            }
                            const answer = await target.invoke(...input);
                            if (mine)
                                dead = true;
                            if (dead)
                                throw new Killed();
                            return answer;
                        };
                    },
                });
                const engine = new bulk_jobs_js_1.BulkJobs(pool, gateway, runtime.queryGateway, runtime.operationMediation, (work) => work(), () => Promise.reject(new Killed()), () => Promise.resolve([]));
                await strict_1.default.rejects(advance(job.jobId, 60_000, ana, engine));
                await pool.end();
                // Nobody takes what may still be under way.
                strict_1.default.equal((await advance(job.jobId, 0)).state, 'running');
                await w.admin.query(`UPDATE platform.bulk_job_records SET held_until = clock_timestamp() - interval '1 second' WHERE job_id = $1 AND state = 'begun'`, [job.jobId]);
            }
            strict_1.default.deepEqual(tally(await advance(job.jobId)), {
                state: 'done',
                total: 12,
                done: 12,
                skipped: 0,
                failed: 0,
            });
            for (const { revision } of (await all(role_reads_fixture_js_1.JOB, 'Move ')).values())
                strict_1.default.equal(revision, 2);
            // Once more: each is finished already, and that is said beforehand.
            const again = await prepare(ana, described);
            strict_1.default.deepEqual([again.job.total, again.job.skipped, again.left[0]?.why], [12, 12, bulk_jobs_js_1.BULK_SAYS.notInState]);
            await many(role_reads_fixture_js_1.JOB, 100, (index) => ({
                name: `Pace ${String(index)}`,
                value: '5',
            }));
            const pace = await prepare(ana, {
                ...described,
                ...{ list: describe(role_reads_fixture_js_1.JOB, 'Pace ', {}).list },
            });
            await begin(ana, pace.job.jobId);
            const from = performance.now();
            strict_1.default.equal((await advance(pace.job.jobId)).done, 100);
            step.diagnostic(`100 records one by one: ${((performance.now() - from) / 100).toFixed(1)} ms each`);
        });
        await t.test('two jobs over the same records, both at once', async () => {
            await many(view_condition_fixture_js_1.BILL, 120, (index) => ({
                name: `Both ${String(index)}`,
                left: '100',
                hours: '1',
            }));
            const [up, set] = await Promise.all([
                prepare(ana, describe(view_condition_fixture_js_1.BILL, 'Both ', { [view_condition_fixture_js_1.LEFT]: worked('multiply', view_condition_fixture_js_1.LEFT, '2') })),
                prepare(ana, describe(view_condition_fixture_js_1.BILL, 'Both ', { [view_condition_fixture_js_1.HOURS]: { set: '7' } })),
            ]);
            await Promise.all([begin(ana, up.job.jobId), begin(ana, set.job.jobId)]);
            const [first, second] = await Promise.all([
                advance(up.job.jobId),
                advance(set.job.jobId),
                advance(up.job.jobId),
                advance(set.job.jobId),
            ]);
            void first;
            void second;
            const ends = [await look(up.job.jobId), await look(set.job.jobId)];
            strict_1.default.deepEqual(ends.map(({ state, failed }) => [state, failed]), [
                ['done', 0],
                ['done', 0],
            ]);
            strict_1.default.equal(ends[0].done + ends[1].done, 120, 'each by one of them');
            strict_1.default.equal(ends[0].skipped + ends[1].skipped, 120);
            for (const { revision, values } of (await all(view_condition_fixture_js_1.BILL, 'Both ')).values()) {
                strict_1.default.equal(revision, 2);
                strict_1.default.ok((Number(values[view_condition_fixture_js_1.LEFT]) === 200 && Number(values[view_condition_fixture_js_1.HOURS]) === 1) ||
                    (Number(values[view_condition_fixture_js_1.LEFT]) === 100 && Number(values[view_condition_fixture_js_1.HOURS]) === 7), JSON.stringify(values));
            }
            const [why] = await w.run(ana.actor, (view) => bulkJobs.reasons(view, agent_world_js_1.COMPANY, ends.find(({ skipped }) => skipped > 0).jobId));
            strict_1.default.equal(why.why, bulk_jobs_js_1.BULK_SAYS.changed);
        });
        await t.test('one that cannot does not stop the others', async () => {
            const ids = await many(view_condition_fixture_js_1.BILL, 60, (index) => ({
                name: `Odd ${String(index)}`,
                note: `was ${String(index)}`,
            }));
            const { job } = await prepare(ana, describe(view_condition_fixture_js_1.BILL, 'Odd ', { [view_condition_fixture_js_1.NOTE]: { set: 'checked' } }));
            await w.act(ana, view_condition_fixture_js_1.BILL, 'update', ids[3], { patch: { [view_condition_fixture_js_1.NOTE]: 'mine' } });
            await w.act(ana, view_condition_fixture_js_1.BILL, 'archive', ids[4]);
            await begin(ana, job.jobId);
            const end = await advance(job.jobId);
            strict_1.default.deepEqual([end.state, end.done, end.skipped + end.failed], ['done', 58, 2]);
            const left = await records(job.jobId, ['skipped', 'failed']);
            strict_1.default.deepEqual(new Set(left.map(({ recordId }) => recordId)), new Set([ids[3], ids[4]]));
            strict_1.default.equal((await w.get(ana, view_condition_fixture_js_1.BILL, ids[3])).values[view_condition_fixture_js_1.NOTE], 'mine');
        });
        await t.test('pause, go on and stop', async () => {
            // More than two turns take, however fast the machine is.
            await many(view_condition_fixture_js_1.BILL, 250, (index) => ({ name: `Stop ${String(index)}` }));
            const { job } = await prepare(ana, describe(view_condition_fixture_js_1.BILL, 'Stop ', { [view_condition_fixture_js_1.NOTE]: { set: 'x' } }));
            const turn = (what) => w.run(ana.actor, (view) => bulkJobs.turn(view, agent_world_js_1.COMPANY, job.jobId, what));
            const changed = async () => [...(await all(view_condition_fixture_js_1.BILL, 'Stop ')).values()].filter(({ revision }) => revision > 1).length;
            strict_1.default.equal(await changed(), 0, 'a preview changes nothing');
            strict_1.default.equal((await advance(job.jobId)).state, 'shown');
            const key = (0, node_crypto_1.randomUUID)();
            await begin(ana, job.jobId, key);
            const some = await advance(job.jobId, 0);
            strict_1.default.ok(some.done > 0 && some.done < 250, 'one piece');
            strict_1.default.equal((await turn('pause')).state, 'paused');
            strict_1.default.equal((await advance(job.jobId)).done, some.done);
            // The same yes a second time does not wake it.
            strict_1.default.equal((await begin(ana, job.jobId, key)).state, 'paused');
            await strict_1.default.rejects(begin(ana, job.jobId), /cannot do that now/u);
            await turn('goOn');
            const more = await advance(job.jobId, 0);
            strict_1.default.ok(more.done > some.done && more.done < 250);
            const end = await turn('stop');
            strict_1.default.deepEqual([end.state, end.done], ['stopped', more.done]);
            strict_1.default.equal((await turn('goOn')).state, 'stopped', 'a stop is a stop');
            strict_1.default.equal((await advance(job.jobId)).done, more.done);
            strict_1.default.equal(await changed(), more.done);
        });
        await t.test('put back, but not what somebody changed since', async () => {
            const ids = await many(view_condition_fixture_js_1.BILL, 80, (index) => ({
                name: `Undo ${String(index)}`,
                left: String(100 + index),
                ...(index % 2 === 0 ? { note: 'old' } : {}),
            }));
            const { job } = await prepare(ana, describe(view_condition_fixture_js_1.BILL, 'Undo ', {
                [view_condition_fixture_js_1.LEFT]: worked('multiply', view_condition_fixture_js_1.LEFT, '1.1'),
                [view_condition_fixture_js_1.NOTE]: { set: 'raised' },
            }));
            const undo = () => w.run(ana.actor, (view) => bulkJobs.undo(view, agent_world_js_1.COMPANY, job.jobId));
            await strict_1.default.rejects(undo(), /cannot do that now/u);
            await begin(ana, job.jobId);
            await advance(job.jobId);
            await w.act(ana, view_condition_fixture_js_1.BILL, 'update', ids[7], { patch: { [view_condition_fixture_js_1.LEFT]: '1' } });
            const back = await undo();
            strict_1.default.equal(back.job.undoOf, job.jobId);
            await begin(ana, back.job.jobId);
            const undone = await advance(back.job.jobId);
            const reasons = await w.run(ana.actor, (view) => bulkJobs.reasons(view, agent_world_js_1.COMPANY, back.job.jobId));
            strict_1.default.deepEqual(reasons, [
                { state: 'skipped', why: bulk_jobs_js_1.BULK_SAYS.changed, count: 1 },
            ]);
            strict_1.default.deepEqual(tally(undone), {
                state: 'done',
                total: 80,
                done: 79,
                skipped: 1,
                failed: 0,
            });
            const [kept] = await records(back.job.jobId, ['skipped']);
            strict_1.default.deepEqual([kept.recordId, kept.why], [ids[7], bulk_jobs_js_1.BULK_SAYS.changed]);
            const now = await all(view_condition_fixture_js_1.BILL, 'Undo ');
            for (const [index, id] of ids.entries())
                strict_1.default.deepEqual([
                    Number(now.get(id).values[view_condition_fixture_js_1.LEFT]),
                    now.get(id).values[view_condition_fixture_js_1.NOTE] ?? null,
                ], index === 7
                    ? [1, 'raised']
                    : [100 + index, index % 2 === 0 ? 'old' : null]);
            // It is put back: not once more.
            const twice = await undo();
            await strict_1.default.rejects(begin(ana, twice.job.jobId), /being put back already/u);
        });
        await t.test('a right that goes while it runs', async () => {
            await many(view_condition_fixture_js_1.BILL, 160, (index) => ({ name: `Right ${String(index)}` }));
            const { job } = await prepare(ben, describe(view_condition_fixture_js_1.BILL, 'Right ', { [view_condition_fixture_js_1.NOTE]: { set: 'x' } }));
            await begin(ben, job.jobId);
            const some = await advance(job.jobId, 0, ben);
            strict_1.default.ok(some.done > 0 && some.done < 160);
            const restore = await without(ben, of('permission', `${view_condition_fixture_js_1.BILL}_update`));
            const halted = await advance(job.jobId, 60_000, ben);
            strict_1.default.deepEqual([halted.state, halted.why, halted.done], ['paused', 'noRight', some.done]);
            strict_1.default.ok(halted.failed < 60, 'it does not try them all');
            strict_1.default.equal([...(await all(view_condition_fixture_js_1.BILL, 'Right ')).values()].filter(({ revision }) => revision > 1).length, some.done);
            await restore();
            await w.run(ben.actor, (view) => bulkJobs.turn(view, agent_world_js_1.COMPANY, job.jobId, 'goOn'));
            const end = await advance(job.jobId, 60_000, ben);
            strict_1.default.deepEqual([end.state, end.done, end.failed], ['done', 160 - halted.failed, halted.failed]);
        });
        await t.test('a right that goes between two records of a piece', async () => {
            await many(view_condition_fixture_js_1.BILL, 40, (index) => ({ name: `Between ${String(index)}` }));
            const { job } = await prepare(ben, describe(view_condition_fixture_js_1.BILL, 'Between ', { [view_condition_fixture_js_1.NOTE]: { set: 'x' } }));
            await begin(ben, job.jobId);
            let writes = 0;
            let restore;
            // Nothing dies here: somebody else takes the right away after the fifth
            // record was written, in the middle of the transaction.
            const { end } = mortal(async (_, text) => {
                if (/^\s*UPDATE north_star_module/u.test(text) && (writes += 1) === 6)
                    restore = await without(ben, of('permission', `${view_condition_fixture_js_1.BILL}_update`));
                return false;
            }, false);
            const halted = await advance(job.jobId, 60_000, ben).finally(end);
            const changed = [...(await all(view_condition_fixture_js_1.BILL, 'Between ')).values()].filter(({ revision }) => revision > 1).length;
            await restore();
            strict_1.default.deepEqual([halted.state, halted.why], ['paused', 'noRight']);
            // The sixth had been decided; the seventh already asks again.
            strict_1.default.deepEqual([halted.done, changed], [6, 6]);
        });
        await t.test('a limit set on the AI while it runs', async () => {
            await many(view_condition_fixture_js_1.BILL, 130, (index) => ({ name: `Limit ${String(index)}` }));
            const limits = await w.run(ana.actor, (view) => Promise.resolve(runtime.agentRuns.limitsOf(view, agent_world_js_1.COMPANY)));
            const start = async (deed) => {
                const { job } = await prepare(ana, describe(view_condition_fixture_js_1.BILL, 'Limit ', { [view_condition_fixture_js_1.NOTE]: { set: (0, node_crypto_1.randomUUID)() } }));
                await begin(ana, job.jobId, (0, node_crypto_1.randomUUID)(), deed);
                const some = await advance(job.jobId, 0);
                strict_1.default.ok(some.done > 0 && some.done < 130);
                return some;
            };
            for (const [how, deed, goesOn] of [
                ['ask', deedOn(view_condition_fixture_js_1.BILL), false],
                ['ask', deedOn(view_condition_fixture_js_1.BILL, { byPerson: true }), true],
                ['never', deedOn(view_condition_fixture_js_1.BILL, { byPerson: true }), false],
                // A limit is for the AI: what a person began goes on.
                ['never', null, true],
                // All records together are one amount: 60 times 100 is above 5,000.
                [
                    'above',
                    deedOn(view_condition_fixture_js_1.BILL, { amount: { currency: 'CAD', total: '6000' } }),
                    false,
                ],
                [
                    'above',
                    deedOn(view_condition_fixture_js_1.BILL, { amount: { currency: 'CAD', total: '5000' } }),
                    true,
                ],
                // A yes answers no limit with an amount that was set after it.
                [
                    'above',
                    deedOn(view_condition_fixture_js_1.BILL, {
                        amount: { currency: 'CAD', total: '6000' },
                        byPerson: true,
                    }),
                    false,
                ],
            ]) {
                const some = await start(deed);
                const limitId = await limits.add({
                    limitId: (0, node_crypto_1.randomUUID)(),
                    kinds: ['bulk'],
                    recordTypeIds: [of('entity', view_condition_fixture_js_1.BILL)],
                    how: how === 'above' ? 'ask' : how,
                    when: 'always',
                    above: how === 'above' ? { currency: 'CAD', amount: 500000n } : null,
                });
                const now = await advance(some.jobId);
                await limits.lift(limitId);
                strict_1.default.deepEqual([now.state, now.why, now.done], goesOn ? ['done', null, 130] : ['paused', 'limit', some.done], `${how} ${JSON.stringify(deed)}`);
                if (goesOn)
                    continue;
                const goOn = () => w.run(ana.actor, (view) => bulkJobs.turn(view, agent_world_js_1.COMPANY, some.jobId, 'goOn'));
                if (how === 'never') {
                    // Going on after a pause asks again, and so does the engine of
                    // another process that takes the job up after a restart.
                    const again = await limits.add({
                        limitId: (0, node_crypto_1.randomUUID)(),
                        kinds: 'all',
                        recordTypeIds: 'all',
                        how,
                        when: 'always',
                        above: null,
                    });
                    const next = new bulk_jobs_js_1.BulkJobs(runtimePool, runtime.operationGateway, runtime.queryGateway, runtime.operationMediation, (work) => work(), () => Promise.resolve(null), () => limits.list());
                    for (const engine of [bulkJobs, next]) {
                        await goOn();
                        const still = await advance(some.jobId, 60_000, ana, engine);
                        strict_1.default.deepEqual([still.state, still.why, still.done], ['paused', 'limit', some.done]);
                    }
                    await limits.lift(again);
                }
                await goOn();
                strict_1.default.equal((await advance(some.jobId)).done, 130);
            }
        });
        await t.test('what it moves is added up, and looked at again', async () => {
            const ids = await many(bulk_fixture_js_1.CLAIM, 4, (index) => ({
                name: `Claim ${String(index)}`,
            }));
            const part = async (index, amount, at = '1') => strict_1.default.equal((await w.invokeAs(ana, `${bulk_fixture_js_1.CLAIM}_lines_create`, {
                recordId: (0, node_crypto_1.randomUUID)(),
                legalEntityId: agent_world_js_1.COMPANY,
                values: {
                    [of('field', `${bulk_fixture_js_1.CLAIM}_lines_line_number`)]: at,
                    [of('field', `${bulk_fixture_js_1.CLAIM}_lines_amount`)]: amount,
                },
                relations: {
                    [of('relation', `${bulk_fixture_js_1.CLAIM}_lines_parent`)]: ids[index],
                },
            })).outcome, 'succeeded');
            for (const [index, amount] of ['1200.5', '900', '2000', '100'].entries())
                await part(index, amount);
            const { job, amounts } = await prepare(ana, {
                ...describe(bulk_fixture_js_1.CLAIM, 'Claim ', {}),
                operationId: of('operation', `${bulk_fixture_js_1.CLAIM}_action_agree`),
            });
            strict_1.default.deepEqual(amounts, { CAD: '4200.5' });
            strict_1.default.equal(job.together, false);
            // A line of the last one comes between the preview and its turn.
            await part(3, '800', '2');
            await begin(ana, job.jobId);
            const end = await advance(job.jobId);
            // Nobody approved those above 1,000: they stay, and say why.
            strict_1.default.deepEqual([end.done, end.failed, end.skipped], [1, 2, 1]);
            const [why] = await records(job.jobId, ['failed']);
            strict_1.default.match(why.why, /approv/iu);
            const [left] = await records(job.jobId, ['skipped']);
            strict_1.default.deepEqual([left.recordId, left.why], [ids[3], bulk_jobs_js_1.BULK_SAYS.changed]);
        });
        await t.test('every kind of field: set, taken over, put back', async () => {
            const moment = (civil, zone) => ({
                schemaVersion: date_time_field_js_1.DATE_TIME_VALUE_VERSION,
                civil,
                ...(zone ? { zone } : {}),
            });
            const wood = of('option', `${bulk_fixture_js_1.BOX}_kind_wood`);
            const steel = of('option', `${bulk_fixture_js_1.BOX}_kind_steel`);
            const ids = await many(bulk_fixture_js_1.BOX, 3, (index) => ({
                name: `Box ${String(index)}`,
                ...(index === 2
                    ? {}
                    : {
                        count: '7',
                        weight: '2.5',
                        size: '1.125',
                        price: '10',
                        kept: true,
                        kind: wood,
                        day: '2026-01-31',
                        at: moment('2026-03-01T09:30', 'America/Edmonton'),
                        opens: moment('2026-03-02T08:00'),
                    }),
            }));
            const before = await all(bulk_fixture_js_1.BOX, 'Box ');
            const shift = (from, unit, by) => ({
                work: { kind: 'shift', unit, from: own(from), amount: literal(by) },
            });
            const { job, left } = await prepare(ana, describe(bulk_fixture_js_1.BOX, 'Box ', {
                [(0, bulk_fixture_js_1.boxField)('name')]: { set: 'Crate' },
                [(0, bulk_fixture_js_1.boxField)('count')]: worked('multiply', (0, bulk_fixture_js_1.boxField)('count'), '1.5'),
                [(0, bulk_fixture_js_1.boxField)('weight')]: { work: own((0, bulk_fixture_js_1.boxField)('size')) },
                [(0, bulk_fixture_js_1.boxField)('size')]: worked('add', (0, bulk_fixture_js_1.boxField)('size'), '0.0004'),
                [(0, bulk_fixture_js_1.boxField)('price')]: worked('multiply', (0, bulk_fixture_js_1.boxField)('price'), '1.0333'),
                [(0, bulk_fixture_js_1.boxField)('kept')]: { set: false },
                [(0, bulk_fixture_js_1.boxField)('kind')]: { set: steel },
                [(0, bulk_fixture_js_1.boxField)('day')]: shift((0, bulk_fixture_js_1.boxField)('day'), 'days', '28'),
                [bulk_fixture_js_1.BOX_AT]: shift(bulk_fixture_js_1.BOX_AT, 'days', '7'),
                [bulk_fixture_js_1.BOX_OPENS]: { work: own(bulk_fixture_js_1.BOX_AT) },
            }));
            strict_1.default.deepEqual(left, [
                { state: 'skipped', why: bulk_jobs_js_1.BULK_SAYS.empty, count: 1 },
            ]);
            await begin(ana, job.jobId);
            const end = await advance(job.jobId);
            strict_1.default.deepEqual([end.done, end.failed], [2, 0], JSON.stringify(await records(job.jobId, ['failed'])));
            const { values } = (await w.get(ana, bulk_fixture_js_1.BOX, ids[0]));
            const civil = (id) => values[id].civil;
            strict_1.default.deepEqual([
                values[(0, bulk_fixture_js_1.boxField)('name')],
                ...['count', 'weight', 'size', 'price'].map((one) => Number(values[(0, bulk_fixture_js_1.boxField)(one)])),
                values[(0, bulk_fixture_js_1.boxField)('kept')],
                values[(0, bulk_fixture_js_1.boxField)('kind')],
                String(values[(0, bulk_fixture_js_1.boxField)('day')]).slice(0, 10),
                civil(bulk_fixture_js_1.BOX_AT).slice(0, 16),
                civil(bulk_fixture_js_1.BOX_OPENS).slice(0, 16),
            ], 
            // Rounded once to the places of the field: 10.5 is 11 whole ones.
            [
                'Crate',
                ...[11, 1.13, 1.125, 10.33],
                false,
                steel,
                '2026-02-28',
                '2026-03-08T09:30',
                '2026-03-01T09:30',
            ]);
            const back = await w.run(ana.actor, (view) => bulkJobs.undo(view, agent_world_js_1.COMPANY, job.jobId));
            await begin(ana, back.job.jobId);
            const undone = await advance(back.job.jobId);
            strict_1.default.deepEqual([undone.done, undone.failed], [2, 0], JSON.stringify(await records(back.job.jobId, ['failed'])));
            const now = await all(bulk_fixture_js_1.BOX, 'Box ');
            for (const id of ids)
                strict_1.default.deepEqual(now.get(id).values, before.get(id).values);
        });
        await t.test('only what this person sees, in this company', async () => {
            // A technician has their own jobs alone, and is not told of the others.
            await many(role_reads_fixture_js_1.JOB, 20, (index) => ({ name: `Seen ${String(index)}`, value: '5' }), agent_world_js_1.COMPANY, (index) => ({
                technician: index < 7 ? ben.worker : ana.worker,
            }));
            const value = of('field', `${role_reads_fixture_js_1.JOB}_value`);
            const described = describe(role_reads_fixture_js_1.JOB, 'Seen ', { [value]: { set: '6' } });
            const his = await prepare(ben, described);
            strict_1.default.equal(his.job.total, 7);
            await begin(ben, his.job.jobId);
            strict_1.default.equal((await advance(his.job.jobId, 60_000, ben)).done, 7);
            strict_1.default.equal([...(await all(role_reads_fixture_js_1.JOB, 'Seen ')).values()].filter(({ values }) => Number(values[value]) === 6).length, 7);
            // Nobody has another's job, whatever they may do.
            for (const ask of [
                () => look(his.job.jobId),
                () => advance(his.job.jobId),
                () => records(his.job.jobId, ['done']),
            ])
                await strict_1.default.rejects(ask(), /not there, or not yours/u);
            // A hidden amount is neither shown nor worked out.
            await many(view_condition_fixture_js_1.BILL, 3, (index) => ({
                name: `Hidden ${String(index)}`,
                left: '10',
            }));
            const said = await w.said(prepare(ben, describe(view_condition_fixture_js_1.BILL, 'Hidden ', { [view_condition_fixture_js_1.LEFT]: worked('multiply', view_condition_fixture_js_1.LEFT, '2') })).then((preview) => {
                strict_1.default.doesNotMatch(JSON.stringify(preview), /"10"|"20"/u);
                strict_1.default.equal(preview.job.skipped, 3);
            }));
            strict_1.default.ok(said === 'succeeded' || !said.includes('10'), said);
            // The same words in two companies.
            const mine = await many(view_condition_fixture_js_1.BILL, 5, (index) => ({
                name: `Firm ${String(index)}`,
            }));
            const theirs = await many(view_condition_fixture_js_1.BILL, 5, (index) => ({ name: `Firm ${String(index)}` }), w.companyB);
            const words = { [view_condition_fixture_js_1.NOTE]: { set: 'ours' } };
            const { job } = await prepare(ana, describe(view_condition_fixture_js_1.BILL, 'Firm ', words));
            strict_1.default.equal(job.total, 5);
            await begin(ana, job.jobId);
            await advance(job.jobId);
            const other = await all(view_condition_fixture_js_1.BILL, 'Firm ', w.companyB);
            strict_1.default.deepEqual([...other.keys()].sort(), [...theirs].sort());
            for (const { revision } of other.values())
                strict_1.default.equal(revision, 1);
            await strict_1.default.rejects(prepare(ana, describe(view_condition_fixture_js_1.BILL, 'Firm ', words, {}, w.companyB)), /another company/u);
            // Ticked rows: one of another company is not one of the list.
            const ticked = await prepare(ana, describe(view_condition_fixture_js_1.BILL, '', { [view_condition_fixture_js_1.NOTE]: { set: 'again' } }, { recordIds: [mine[0], mine[1], theirs[0]] }));
            strict_1.default.equal(ticked.job.total, 2);
            // A list that its address keeps to certain records, with and without
            // ticked rows.
            const kept = describe(view_condition_fixture_js_1.BILL, '', { [view_condition_fixture_js_1.NOTE]: { set: 'kept' } });
            const narrowed = {
                ...kept,
                list: {
                    ...kept.list,
                    list: { search: '', recordIds: [mine[1], mine[2], mine[3]] },
                },
            };
            strict_1.default.equal((await prepare(ana, narrowed)).job.total, 3);
            const both = { ...narrowed, recordIds: [mine[0], mine[1]] };
            strict_1.default.equal((await prepare(ana, both)).job.total, 1);
        });
        await t.test('the filters of a list, and what is no job', async () => {
            await many(view_condition_fixture_js_1.BILL, 6, (index) => ({
                name: `Late ${String(index)}`,
                due: index < 4 ? '2026-01-05' : '2026-09-05',
            }));
            const { job } = await prepare(ana, {
                ...describe(view_condition_fixture_js_1.BILL, '', {
                    [view_condition_fixture_js_1.DUE]: {
                        work: {
                            kind: 'shift',
                            unit: 'days',
                            from: own(view_condition_fixture_js_1.DUE),
                            amount: literal('30'),
                        },
                    },
                }),
                list: {
                    [of('parameter', `${view_condition_fixture_js_1.BILL}_list_legal_entity_scope`)]: agent_world_js_1.COMPANY,
                    list: {
                        search: 'Late ',
                        conditions: {
                            where: {
                                kind: 'comparison',
                                schemaVersion: 'v6',
                                operator: 'lessThan',
                                left: {
                                    kind: 'field',
                                    schemaVersion: 'v6',
                                    fieldId: view_condition_fixture_js_1.DUE,
                                    select: 'value',
                                },
                                right: {
                                    kind: 'literal',
                                    schemaVersion: 'v6',
                                    scalar: { kind: 'date', value: '2026-06-30' },
                                },
                            },
                        },
                    },
                },
            });
            strict_1.default.equal(job.total, 4);
            await begin(ana, job.jobId);
            strict_1.default.equal((await advance(job.jobId)).done, 4);
            strict_1.default.deepEqual([...(await all(view_condition_fixture_js_1.BILL, 'Late ')).values()]
                .map(({ values }) => JSON.stringify(values[view_condition_fixture_js_1.DUE]).slice(1, 11))
                .sort(), [
                ...Array(4).fill('2026-02-04'),
                ...Array(2).fill('2026-09-05'),
            ]);
            for (const [described, words] of [
                [describe(view_condition_fixture_js_1.BILL, '', {}), /Nothing is said/u],
                [
                    describe(view_condition_fixture_js_1.BILL, '', { [view_condition_fixture_js_1.NOTE]: worked('multiply', view_condition_fixture_js_1.NOTE, '2') }),
                    /cannot be worked out/u,
                ],
                [
                    describe(view_condition_fixture_js_1.BILL, '', { [(0, view_condition_fixture_js_1.fieldOf)(view_condition_fixture_js_1.BILL, 'name')]: { set: null } }),
                    /cannot be empty/u,
                ],
                [
                    {
                        ...describe(view_condition_fixture_js_1.BILL, '', { [view_condition_fixture_js_1.NOTE]: { set: 'x' } }),
                        queryId: of('query', 'item_list'),
                    },
                    /does not show the records/u,
                ],
                [
                    {
                        ...describe(view_condition_fixture_js_1.BILL, '', { [view_condition_fixture_js_1.NOTE]: { set: 'x' } }),
                        operationId: of('operation', `${view_condition_fixture_js_1.BILL}_create`),
                    },
                    /not one that changes records/u,
                ],
            ])
                await strict_1.default.rejects(prepare(ana, described), words);
        });
    }
    finally {
        await w.close();
    }
});
