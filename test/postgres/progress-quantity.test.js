"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-448 (estimate 182 s)
const strict_1 = __importDefault(require("node:assert/strict"));
const node_crypto_1 = require("node:crypto");
const node_test_1 = __importDefault(require("node:test"));
const promises_1 = require("node:timers/promises");
const composed_application_runtime_js_1 = require("../../packages/postgres-provider/src/composed-application-runtime.js");
const progress_remaining_js_1 = require("../../packages/postgres-provider/src/progress-remaining.js");
const semantic_query_gateway_js_1 = require("../../packages/runtime/src/semantic-query-gateway.js");
const storage_js_1 = require("../../packages/compiler/src/storage.js");
const index_js_1 = require("../../packages/customization/src/index.js");
const agent_world_js_1 = require("../agent/agent-world.js");
const customization_fixture_js_1 = require("../helpers/customization-fixture.js");
const line_totals_fixture_js_1 = require("../helpers/line-totals-fixture.js");
const postgres_js_1 = require("../helpers/postgres.js");
const progress_quantity_js_1 = require("../fixtures/progress-quantity.js");
const sourceType = 'custom_repair_approval', ticket = 'custom_work_ticket', visit = 'custom_service_visit';
const id = (kind, local) => 'northstar.app:' + kind + '.' + local;
const table = (local) => 'north_star_module.' + (0, storage_js_1.physicalNameFor)('table', id('entity', local));
const field = (local) => id('field', local);
const relation = (local) => id('relation', local);
const errorBody = async (promise) => promise.then(() => null, (err) => JSON.stringify({
    code: err.code,
    message: err.message,
    subjectId: err.subjectId,
    details: err.details,
}));
(0, node_test_1.default)('declared progress through the generic operation gateway', { timeout: 900_000 }, async (t) => {
    await (0, postgres_js_1.withEphemeralPostgres)('progress-quantity', async ({ connection: c, pool }) => {
        const authored = (0, progress_quantity_js_1.progressFixture)();
        const databaseUrl = `postgresql://${c.user}@${c.host}:${c.port}/${c.database}`;
        const initial = (0, line_totals_fixture_js_1.rentalApplication)(authored, (0, index_js_1.customPermissionBindings)(authored));
        const runtime = await (0, customization_fixture_js_1.startRuntime)(databaseUrl, 'progress-quantity', {
            compiledApplication: initial,
        });
        try {
            const world = (0, agent_world_js_1.worldOver)(runtime, String(c.database));
            const create = async (type, values, relations = {}, company = agent_world_js_1.COMPANY) => {
                const recordId = (0, node_crypto_1.randomUUID)();
                const result = await world.invoke(type + '_create', {
                    recordId,
                    legalEntityId: company,
                    values,
                    relations,
                });
                strict_1.default.equal(result.outcome, 'succeeded', JSON.stringify(result));
                return recordId;
            };
            const createCompany = async (code) => {
                const recordId = (0, node_crypto_1.randomUUID)();
                const created = await world.invoke('legal_entity_create', {
                    recordId,
                    values: {
                        [field('legal_entity_code')]: code,
                        [field('legal_entity_name')]: code,
                        [field('legal_entity_status')]: id('option', 'legal_entity_status_active'),
                        [field('legal_entity_is_default')]: false,
                    },
                });
                strict_1.default.equal(created.outcome, 'succeeded', JSON.stringify(created));
                return recordId;
            };
            const header = (type, company = agent_world_js_1.COMPANY) => create(type, { [field(type + '_name')]: (0, node_crypto_1.randomUUID)() }, {}, company);
            const line = (type, parent, qty, unit, authority, company = agent_world_js_1.COMPANY) => create(type + '_lines', {
                [field(type + '_lines_line_number')]: '1',
                [field(type + '_lines_hours')]: qty,
                [field(type + '_lines_unit')]: unit,
            }, {
                [relation(type + '_lines_parent')]: parent,
                ...(authority && {
                    [relation(type + '_lines_authority')]: authority,
                }),
            }, company);
            const source = async (cap = '10', company = agent_world_js_1.COMPANY) => line(sourceType, await header(sourceType, company), cap, 'hours', undefined, company);
            const draft = async (src, qty, unit = 'hours', type = ticket, company = agent_world_js_1.COMPANY) => {
                const recordId = await header(type, company);
                const lineId = await line(type, recordId, qty, unit, src, company);
                return { type, recordId, lineId };
            };
            const move = (d, action = 'issue', expectedRevision = 1, idempotencyKey = (0, node_crypto_1.randomUUID)(), channel = 'UI') => world.invoke(d.type + '_action_' + action, { recordId: d.recordId, expectedRevision }, { idempotencyKey, channel });
            const net = async (src) => Number((await pool.query('SELECT coalesce(sum(quantity),0)::text AS used FROM platform.progress_allocations WHERE source_line_id=$1', [src])).rows[0].used);
            const state = async (d) => (await pool.query(`SELECT revision FROM ${table(d.type)} WHERE record_id=$1`, [d.recordId])).rows[0].revision;
            const queryId = id('query', sourceType + '_remaining');
            const manager = {
                headers: { cookie: 'northstar-demo-actor=manager' },
            };
            const read = (recordId, company = agent_world_js_1.COMPANY, serving = runtime) => serving.entry.run(manager, (view) => serving.queryGateway.invoke(view, {
                schemaVersion: 'northstar.semantic-query-request/v1',
                queryId,
                arguments: {
                    recordId,
                    [id('parameter', sourceType + '_remaining_legal_entity_scope')]: company,
                },
            }));
            const pin = await runtime.entry.run(manager, async (view) => ({
                tenant: view.tenantId,
                environment: view.environmentId,
                actor: view.principalId,
                release: view.release.releaseId,
                fence: view.pointer.fence,
            }));
            const withoutReadGrant = async (type, check) => {
                const permission = id('permission', type + '_read');
                const revoked = await pool.query('UPDATE platform.current_policy_permission_grants SET revoked_at=now() WHERE tenant_id=$1 AND environment_id=$2 AND permission_id=$3 AND revoked_at IS NULL RETURNING role_id', [pin.tenant, pin.environment, permission]);
                try {
                    strict_1.default.ok(revoked.rowCount, permission);
                    await check();
                }
                finally {
                    await pool.query('UPDATE platform.current_policy_permission_grants SET revoked_at=NULL WHERE tenant_id=$1 AND environment_id=$2 AND permission_id=$3 AND role_id=ANY($4::uuid[])', [
                        pin.tenant,
                        pin.environment,
                        permission,
                        revoked.rows.map((r) => r.role_id),
                    ]);
                }
            };
            // Exercise the callable definer independently of gateway filtering.
            const sqlRead = async (recordId, company = agent_world_js_1.COMPANY, probe) => {
                const conn = await pool.connect();
                try {
                    await conn.query('BEGIN');
                    if (probe?.revoke) {
                        const revoked = await conn.query('UPDATE platform.current_policy_permission_grants SET revoked_at=now() WHERE tenant_id=$1 AND environment_id=$2 AND permission_id=$3 AND revoked_at IS NULL', [pin.tenant, pin.environment, probe.revoke]);
                        strict_1.default.ok(revoked.rowCount, probe.revoke);
                    }
                    await conn.query('SET LOCAL ROLE north_star_runtime');
                    await conn.query("SELECT set_config('north_star.tenant_id',$1,true),set_config('north_star.environment_id',$2,true),set_config('north_star.principal_id',$3,true)", [pin.tenant, pin.environment, pin.actor]);
                    const { release, fence } = probe?.releasePin ?? pin;
                    const answer = (await conn.query('SELECT platform.progress_remaining($1,$2,$3,$4,$5) AS answer', [release, fence, queryId, company, recordId])).rows[0].answer;
                    if (probe?.afterRead) {
                        await conn.query('RESET ROLE');
                        await probe.afterRead(conn);
                    }
                    return answer;
                }
                finally {
                    await conn.query('ROLLBACK');
                    conn.release();
                }
            };
            await t.test('stage the exact signed balance through the declared reader', async () => {
                const parent = await header(sourceType);
                const src = await line(sourceType, parent, '6.25', 'hours');
                const d = await draft(src, '4.25');
                const check = async (consumed, remaining) => {
                    const result = await read(src);
                    strict_1.default.equal(result.outcome, 'exact');
                    strict_1.default.deepEqual(result.records[0]?.values[field(sourceType + '_remaining')], {
                        measureId: authored.progressMeasures[0].id,
                        sourceLineId: src,
                        sourceParentId: parent,
                        unit: 'hours',
                        cap: '6.25',
                        consumed,
                        remaining,
                    });
                };
                await check('0', '6.25');
                await move(d);
                await check('4.25', '2');
                await move(await draft(src, '2', 'hours', visit));
                await check('6.25', '0');
                await move(d, 'reopen', 2);
                await check('2', '4.25');
            });
            await t.test('withhold the whole staging row for every missing read grant', async () => {
                const src = await source(), d = await draft(src, '4');
                await move(d);
                const unknown = await read((0, node_crypto_1.randomUUID)());
                strict_1.default.equal(unknown.outcome, 'not-found');
                strict_1.default.deepEqual(unknown.records, []);
                for (const type of [
                    ticket + '_lines',
                    visit + '_lines',
                    ticket,
                    visit,
                    sourceType,
                    sourceType + '_lines',
                ]) {
                    await withoutReadGrant(type, async () => {
                        strict_1.default.equal(await sqlRead(src), null, 'unreadable consumption produced a staging row');
                        strict_1.default.equal(JSON.stringify(await read(src)), JSON.stringify(unknown));
                    });
                }
                strict_1.default.equal((await sqlRead(src))?.remaining, '6');
            });
            await t.test('scope staging to the requested and stored company with one unavailable body', async () => {
                const south = await createCompany('STAGEB');
                const foreign = await source('7', south), missing = (0, node_crypto_1.randomUUID)();
                strict_1.default.equal((await sqlRead(foreign, south))?.remaining, '7');
                const denied = await sqlRead(foreign);
                strict_1.default.equal(denied?.remaining, undefined, 'a different company returned a progress row');
                strict_1.default.equal(JSON.stringify(denied), JSON.stringify(await sqlRead(missing)), 'foreign and unknown SQL bodies differed');
                strict_1.default.equal(JSON.stringify(await read(foreign)), JSON.stringify(await read(missing)), 'foreign and unknown gateway bodies differed');
                const scoped = await pool.query('UPDATE platform.current_policy_memberships SET legal_entity_id=$4 WHERE (tenant_id,environment_id,principal_id)=($1,$2,$3) AND revoked_at IS NULL AND legal_entity_id IS NULL RETURNING membership_id', [pin.tenant, pin.environment, pin.actor, agent_world_js_1.COMPANY]);
                try {
                    strict_1.default.ok(scoped.rowCount);
                    strict_1.default.equal(await sqlRead(foreign, south), null, 'read grants in company A admitted company B');
                    strict_1.default.equal(JSON.stringify(await read(foreign, south)), JSON.stringify(await read(missing)));
                }
                finally {
                    await pool.query('UPDATE platform.current_policy_memberships SET legal_entity_id=NULL WHERE membership_id=ANY($1::uuid[])', [scoped.rows.map((r) => r.membership_id)]);
                }
            });
            await t.test('direct progress reads require both runtime grants', async () => {
                const src = await source();
                strict_1.default.equal((await sqlRead(src))?.remaining, '10');
                for (const permission of [
                    'semantic-query-boundary',
                    'legal-entity-read-scope',
                ]) {
                    strict_1.default.equal(await sqlRead(src, agent_world_js_1.COMPANY, {
                        revoke: 'northstar.runtime:permission.' + permission,
                    }), null, 'a missing runtime grant admitted a staging row: ' +
                        permission);
                }
            });
            await t.test('denied contributor grants never open either source table', async () => {
                const src = await source();
                const sourceLocks = (expected) => async (conn) => {
                    const locks = await conn.query("SELECT DISTINCT relation FROM pg_locks WHERE pid=pg_backend_pid() AND mode='AccessShareLock' AND granted AND relation IN ($1::regclass,$2::regclass)", [table(sourceType), table(sourceType + '_lines')]);
                    strict_1.default.equal(locks.rowCount, expected, 'source or parent access differed from the grant decision');
                };
                await sqlRead(src, agent_world_js_1.COMPANY, { afterRead: sourceLocks(2) });
                for (const record of [src, (0, node_crypto_1.randomUUID)()]) {
                    await sqlRead(record, agent_world_js_1.COMPANY, {
                        revoke: id('permission', visit + '_lines_read'),
                        afterRead: sourceLocks(0),
                    });
                }
            });
            await t.test('a cap edit between the two reads withholds the stale staging row', async () => {
                const src = await source();
                await move(await draft(src, '4'));
                const first = await read(src);
                strict_1.default.equal(first.outcome, 'exact');
                const revision = first.records[0].revision;
                const edit = await world.invoke(sourceType + '_lines_update', {
                    recordId: src,
                    expectedRevision: revision,
                    patch: { [field(sourceType + '_lines_hours')]: '8' },
                });
                strict_1.default.equal(edit.outcome, 'succeeded');
                const readerPool = (0, composed_application_runtime_js_1.rolePool)(databaseUrl, 'north_star_runtime', 1);
                try {
                    const staged = await runtime.entry.run(manager, (view) => {
                        const definition = (0, semantic_query_gateway_js_1.registeredQueryFromPinnedView)(view, queryId);
                        return (0, progress_remaining_js_1.progressRemainingReadModel)(readerPool)({
                            view,
                            definition,
                            gateway: runtime.queryGateway,
                            result: first,
                            arguments: {
                                recordId: src,
                                [definition.legalEntityScope.operand.parameterId]: agent_world_js_1.COMPANY,
                            },
                        });
                    });
                    strict_1.default.deepEqual(staged, await read((0, node_crypto_1.randomUUID)()));
                    const fresh = await read(src);
                    strict_1.default.equal(fresh.records[0]?.revision, revision + 1);
                    strict_1.default.equal((fresh.records[0]?.values[field(sourceType + '_remaining')]).remaining, '4');
                }
                finally {
                    await readerPool.end();
                }
            });
            await t.test('an unknown company and a missing line share the progress refusal', async () => {
                const missing = (0, node_crypto_1.randomUUID)();
                const expected = await read(missing);
                strict_1.default.equal(expected.outcome, 'not-found');
                const observed = await read(missing, (0, node_crypto_1.randomUUID)()).catch((error) => ({ message: error.message }));
                strict_1.default.equal(JSON.stringify(observed), JSON.stringify(expected), 'unknown company changed the progress refusal body');
            });
            await t.test('missing quantities and units withhold the proposal', async () => {
                for (const values of [
                    { [field(sourceType + '_lines_hours')]: '7' },
                    { [field(sourceType + '_lines_unit')]: 'hours' },
                ]) {
                    const src = await create(sourceType + '_lines', {
                        ...values,
                        [field(sourceType + '_lines_line_number')]: '1',
                    }, {
                        [relation(sourceType + '_lines_parent')]: await header(sourceType),
                    });
                    const result = await read(src);
                    strict_1.default.equal(result.outcome, 'not-found');
                    strict_1.default.deepEqual(result.records, []);
                }
            });
            await t.test('archiving a source parent cannot strand consumed lines', async () => {
                const parent = await header(sourceType);
                const src = await line(sourceType, parent, '6', 'hours');
                const d = await draft(src, '4');
                await move(d);
                const archive = () => world.invoke(sourceType + '_archive', {
                    recordId: parent,
                    expectedRevision: 1,
                });
                strict_1.default.match((await errorBody(archive())) ?? '', /PROGRESS_SOURCE_FLOOR|MODULE_ARCHIVE_RESTRICTED/u);
                // Isolate the allocation floor from the independent active-child restriction.
                await pool.query(`UPDATE ${table(sourceType + '_lines')} SET archived_at=now() WHERE record_id=$1`, [src]);
                strict_1.default.match((await errorBody(archive())) ?? '', /PROGRESS_SOURCE_FLOOR/u, 'archive stranded a consumed source parent');
                strict_1.default.equal(Number(await state({ type: sourceType, recordId: parent })), 1);
                await pool.query(`UPDATE ${table(sourceType + '_lines')} SET archived_at=NULL WHERE record_id=$1`, [src]);
                await move(d, 'reopen', 2);
                await world.invoke(ticket + '_lines_archive', {
                    recordId: d.lineId,
                    expectedRevision: 1,
                });
                await world.invoke(sourceType + '_lines_archive', {
                    recordId: src,
                    expectedRevision: 1,
                });
                strict_1.default.equal((await archive()).outcome, 'succeeded');
                strict_1.default.equal(await net(src), 0);
            });
            await t.test('originals and compensations survive replay and reissue', async () => {
                const src = await source(), d = await draft(src, '4'), key = (0, node_crypto_1.randomUUID)();
                const first = await move(d, 'issue', 1, key);
                strict_1.default.equal(10 - (await net(src)), 6);
                strict_1.default.deepEqual((await move(d, 'issue', 1, key)).trust, first.trust);
                strict_1.default.ok(await errorBody(move(d, 'issue', 2)));
                const patch = { [field(ticket + '_lines_hours')]: '3' };
                strict_1.default.ok(await errorBody(world.invoke(ticket + '_lines_update', {
                    recordId: d.lineId,
                    expectedRevision: 1,
                    patch,
                })));
                strict_1.default.ok(await errorBody(world.invoke(ticket + '_lines_archive', {
                    recordId: d.lineId,
                    expectedRevision: 1,
                })));
                strict_1.default.ok(await errorBody(line(ticket, d.recordId, '1', 'hours', src)));
                await move(d, 'reopen', 2);
                strict_1.default.equal(10 - (await net(src)), 10);
                strict_1.default.ok(await errorBody(move(d, 'reopen', 3)));
                strict_1.default.equal(await net(src), 0);
                await move(d, 'issue', 3);
                strict_1.default.equal(await net(src), 4);
                const full = await draft(src, '6');
                strict_1.default.equal(await errorBody(move(full)), null, 'compensated units were still counted');
                strict_1.default.equal(await net(src), 10);
            });
            await t.test('an empty or over-cap batch rolls back the entire transition', async () => {
                const d = { type: ticket, recordId: await header(ticket) };
                strict_1.default.match((await errorBody(move(d))) ?? '', /PROGRESS_LINES_REQUIRED/u);
                const src = await source();
                await line(ticket, d.recordId, '6', 'hours', src);
                await create(ticket + '_lines', {
                    [field(ticket + '_lines_line_number')]: '2',
                    [field(ticket + '_lines_hours')]: '4.01',
                    [field(ticket + '_lines_unit')]: 'hours',
                }, {
                    [relation(ticket + '_lines_parent')]: d.recordId,
                    [relation(ticket + '_lines_authority')]: src,
                });
                strict_1.default.match((await errorBody(move(d))) ?? '', /PROGRESS_QUANTITY_EXCEEDED/u);
                strict_1.default.equal(Number(await state(d)), 1);
                strict_1.default.equal(await net(src), 0);
            });
            await t.test('two target types spend the same measure', async () => {
                const src = await source();
                await move(await draft(src, '8'));
                const second = await draft(src, '3', 'hours', visit);
                strict_1.default.match((await errorBody(move(second, 'issue', 1, (0, node_crypto_1.randomUUID)(), 'AGENT'))) ?? '', /PROGRESS_QUANTITY_EXCEEDED/u, 'another link spent the same capacity again');
                strict_1.default.equal(Number(await state(second)), 1);
                strict_1.default.equal(await net(src), 8);
            });
            await t.test('consumption and capacity require identical stored units', async () => {
                const src = await source();
                strict_1.default.match((await errorBody(move(await draft(src, '4', 'days')))) ?? '', /PROGRESS_UNIT_MISMATCH/u, 'a different unit consumed the source');
                strict_1.default.equal(await net(src), 0);
            });
            await t.test('source edits preserve all live consumption', async () => {
                const src = await source(), d = await draft(src, '4');
                await move(d);
                const edit = (local, value, expectedRevision = 1) => world.invoke(sourceType + '_lines_update', {
                    recordId: src,
                    expectedRevision,
                    patch: { [field(sourceType + '_lines_' + local)]: value },
                });
                strict_1.default.match((await errorBody(edit('hours', '3'))) ?? '', /PROGRESS_SOURCE_FLOOR/u, 'a cap below live consumption was written');
                strict_1.default.match((await errorBody(edit('unit', 'days'))) ?? '', /PROGRESS_SOURCE_FLOOR/u);
                strict_1.default.match((await errorBody(world.invoke(sourceType + '_lines_archive', {
                    recordId: src,
                    expectedRevision: 1,
                }))) ?? '', /PROGRESS_SOURCE_FLOOR/u);
                strict_1.default.equal((await edit('hours', '4')).outcome, 'succeeded');
                await move(d, 'reopen', 2);
                strict_1.default.equal((await edit('unit', 'days', 2)).outcome, 'succeeded');
            });
            await t.test('a foreign source and an unknown source give identical refusals', async () => {
                const south = (0, node_crypto_1.randomUUID)();
                await world.invoke('legal_entity_create', {
                    recordId: south,
                    values: {
                        [field('legal_entity_code')]: 'PROGRESSB',
                        [field('legal_entity_name')]: 'Second company',
                        [field('legal_entity_status')]: id('option', 'legal_entity_status_active'),
                        [field('legal_entity_is_default')]: false,
                    },
                });
                const src = await source(), foreign = await source('10', south), d = await draft(src, '1');
                // Isolate the definer from the independent same-company FK on staging.
                const admin = await pool.connect();
                try {
                    await admin.query('SET session_replication_role=replica');
                    const stagedUnknown = await errorBody(line(ticket, d.recordId, '1', 'hours', (0, node_crypto_1.randomUUID)()));
                    strict_1.default.match(stagedUnknown ?? '', /MODULE_RELATION_TARGET_NOT_FOUND/u);
                    strict_1.default.equal(await errorBody(line(ticket, d.recordId, '1', 'hours', foreign)), stagedUnknown);
                    const setSource = (value) => admin.query(`UPDATE ${table(ticket + '_lines')} SET ${(0, storage_js_1.physicalNameFor)('column', relation(ticket + '_lines_authority') + '/target-record-id')}=$2 WHERE record_id=$1`, [d.lineId, value]);
                    await setSource((0, node_crypto_1.randomUUID)());
                    const missing = await errorBody(move(d));
                    strict_1.default.match(missing ?? '', /PROGRESS_ENDPOINT_UNAVAILABLE/u);
                    await setSource(foreign);
                    strict_1.default.equal(await errorBody(move(d)), missing, 'foreign progress source was distinguishable from unknown');
                    strict_1.default.equal(Number(await state(d)), 1);
                    strict_1.default.equal(await net(foreign), 0);
                }
                finally {
                    await admin.query('RESET session_replication_role');
                    admin.release();
                }
            });
            await t.test('a receipt without a moved header cannot allocate', async () => {
                const src = await source(), d = await draft(src, '1');
                // Undo the move after occurrence recording but before the SQL guard.
                const stateColumn = (0, storage_js_1.physicalNameFor)('column', id('derived_state_field', 'machine.' + ticket));
                const original = (await pool.query(`SELECT ${stateColumn} AS state FROM ${table(ticket)} WHERE record_id=$1`, [d.recordId])).rows[0].state;
                await pool.query(`CREATE FUNCTION public.progress_test_unmove() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER AS $$ BEGIN
          UPDATE ${table(ticket)} SET ${stateColumn}=TG_ARGV[1] WHERE record_id=TG_ARGV[0]::uuid; RETURN NEW; END $$`);
                try {
                    await pool.query(`CREATE TRIGGER progress_test_unmove AFTER INSERT ON platform.semantic_operation_receipts FOR EACH ROW WHEN (NEW.action_id='${id('operation', ticket + '_action_issue')}') EXECUTE FUNCTION public.progress_test_unmove('${d.recordId}','${original}')`);
                    strict_1.default.match((await errorBody(move(d))) ?? '', /PROGRESS_HEADER_UNPROVEN/u, 'a header outside its counted state allocated quantity');
                    strict_1.default.equal(await net(src), 0);
                }
                finally {
                    await pool.query('DROP TRIGGER IF EXISTS progress_test_unmove ON platform.semantic_operation_receipts');
                    await pool.query('DROP FUNCTION public.progress_test_unmove()');
                }
            });
            await t.test('a held issue serializes two tickets for the last units', async () => {
                const src = await source('2'), left = await draft(src, '2'), right = await draft(src, '2');
                const hold = await pool.connect();
                const waitsFor = async (blocker) => {
                    const deadline = performance.now() + 15_000;
                    do {
                        const row = (await pool.query('SELECT pid FROM pg_stat_activity WHERE $1=ANY(pg_blocking_pids(pid)) LIMIT 1', [blocker])).rows[0];
                        if (row)
                            return row.pid;
                        await (0, promises_1.setTimeout)(25);
                    } while (performance.now() < deadline);
                    throw new Error('second transaction did not block on the first issue');
                };
                const key = 317851;
                const pending = [];
                try {
                    await pool.query(`CREATE FUNCTION public.progress_test_hold() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN
            PERFORM pg_advisory_xact_lock(${key}); RETURN NEW; END $$`);
                    await pool.query(`CREATE TRIGGER progress_test_hold BEFORE INSERT ON platform.progress_allocations FOR EACH ROW WHEN (NEW.target_header_id='${left.recordId}') EXECUTE FUNCTION public.progress_test_hold()`);
                    const pid = Number((await hold.query('SELECT pg_advisory_lock($1),pg_backend_pid() AS pid', [key])).rows[0].pid);
                    pending.push(errorBody(move(left)));
                    const firstPid = await waitsFor(pid);
                    pending.push(errorBody(move(right)));
                    await waitsFor(firstPid);
                    // A concurrent direct source edit must also wait, independently of
                    // the parent lock that serializes the two transitions.
                    await strict_1.default.rejects(pool.query(`SELECT record_id FROM ${table(sourceType + '_lines')} WHERE record_id=$1 FOR NO KEY UPDATE NOWAIT`, [src]), { code: '55P03' }, 'the issue did not hold its source line lock');
                    await hold.query('SELECT pg_advisory_unlock($1)', [key]);
                    strict_1.default.equal(await pending[0], null);
                    strict_1.default.match((await pending[1]) ?? '', /PROGRESS_QUANTITY_EXCEEDED/u);
                    strict_1.default.equal(Number(await state(right)), 1);
                    strict_1.default.equal(await net(src), 2);
                    strict_1.default.equal(Number((await pool.query("SELECT count(*) FROM platform.semantic_operation_receipts WHERE mutation_result->>'recordId'=$1 AND action_id=$2", [
                        right.recordId,
                        id('operation', ticket + '_action_issue'),
                    ])).rows[0].count), 0);
                }
                finally {
                    await hold.query('SELECT pg_advisory_unlock_all()');
                    hold.release();
                    await Promise.allSettled(pending);
                    await pool.query('DROP TRIGGER IF EXISTS progress_test_hold ON platform.progress_allocations');
                    await pool.query('DROP FUNCTION IF EXISTS public.progress_test_hold()');
                }
            });
            const dropped = await source(), repointed = await source(), empty = await source(), undone = await source();
            await move(await draft(dropped, '4'));
            await move(await draft(repointed, '4', 'hours', visit));
            const cancelled = await draft(undone, '4', 'hours', visit);
            await move(cancelled);
            await move(cancelled, 'reopen', 2);
            const noVisits = await createCompany('NOVISIT');
            const reversedVisit = await createCompany('UNDOVISIT');
            const untouched = [
                { company: noVisits, src: await source('10', noVisits) },
                { company: reversedVisit, src: await source('10', reversedVisit) },
            ];
            const elsewhere = await source('10', reversedVisit);
            const reversed = await draft(elsewhere, '4', 'hours', visit, reversedVisit);
            strict_1.default.equal((await move(reversed)).outcome, 'succeeded');
            strict_1.default.equal(await net(elsewhere), 4);
            strict_1.default.equal((await move(reversed, 'reopen', 2)).outcome, 'succeeded');
            strict_1.default.equal(await net(elsewhere), 0);
            // Drop the visit contributor but reuse its link ID for tickets.
            const next = structuredClone(authored);
            const [ticketLink, visitLink] = next.progressLinks;
            next.progressLinks = [{ ...ticketLink, id: visitLink.id }];
            const reader = next.queries.find((q) => q.queryId === queryId);
            delete reader.readModel.queries[visitLink.targetHeaderType];
            delete reader.readModel.queries[visitLink.targetLineType];
            // The replacement ticket link keeps its header type but changes its read grant.
            const oldTicketRead = id('permission', ticket + '_read');
            const newTicketRead = id('permission', ticket + '_replacement_read');
            const oldPermission = next.permissions.find((p) => p.permissionId === oldTicketRead);
            strict_1.default.ok(oldPermission);
            next.permissions.push({
                ...oldPermission,
                permissionId: newTicketRead,
            });
            const ticketGet = next.queries.find((q) => q.queryId ===
                reader.readModel.queries[ticketLink.targetHeaderType].targetId);
            ticketGet.permission = {
                ...ticketGet.permission,
                targetId: newTicketRead,
            };
            const successor = (0, line_totals_fixture_js_1.rentalApplication)(next, (0, index_js_1.customPermissionBindings)(next), (0, composed_application_runtime_js_1.parseCompiledApplication)(initial).application);
            const advanced = await (0, customization_fixture_js_1.startRuntime)(databaseUrl, 'progress-quantity', {
                compiledApplication: {
                    schemaVersion: 'northstar.web:compiled-application-release/v2',
                    bootstrap: initial.bootstrap,
                    applications: [initial.application, successor.application],
                },
            });
            try {
                strict_1.default.notEqual(advanced.activeReleaseId, pin.release, JSON.stringify(advanced.customizationUpgrade));
                const unavailable = await read((0, node_crypto_1.randomUUID)(), agent_world_js_1.COMPANY, advanced);
                strict_1.default.equal(unavailable.outcome, 'not-found');
                await t.test('live consumption requires its posting-release binding in the current reader', async () => {
                    for (const src of [repointed, dropped])
                        strict_1.default.deepEqual(await read(src, agent_world_js_1.COMPANY, advanced), unavailable, 'unmatched historical consumption produced a staging row');
                    for (const src of [empty, undone]) {
                        const released = await read(src, agent_world_js_1.COMPANY, advanced);
                        strict_1.default.equal(released.outcome, 'exact');
                        strict_1.default.equal((released.records[0]?.values[field(sourceType + '_remaining')]).remaining, '10');
                    }
                    for (const type of [visit, visit + '_lines']) {
                        await withoutReadGrant(type, async () => {
                            for (const src of [repointed, empty, undone]) {
                                strict_1.default.equal(JSON.stringify(await read(src, agent_world_js_1.COMPANY, advanced)), JSON.stringify(unavailable), 'missing historical contributor grant revealed allocation state: ' +
                                    type);
                            }
                        });
                    }
                });
                await t.test('activated visit grants protect untouched sources in both posting histories', async () => {
                    const releasePin = await advanced.entry.run(manager, async (view) => ({
                        release: view.release.releaseId,
                        fence: view.pointer.fence,
                    }));
                    for (const { src, company } of untouched)
                        strict_1.default.equal((await read(src, company, advanced)).outcome, 'exact');
                    for (const type of [visit, visit + '_lines']) {
                        await withoutReadGrant(type, async () => {
                            for (const { src, company } of untouched) {
                                strict_1.default.equal(JSON.stringify(await read(src, company, advanced)), JSON.stringify(unavailable), 'an untouched source revealed company posting history');
                                strict_1.default.equal(await sqlRead(src, company, {
                                    releasePin,
                                    afterRead: async (conn) => {
                                        const locks = await conn.query("SELECT FROM pg_locks WHERE pid=pg_backend_pid() AND granted AND relation='platform.progress_allocations'::regclass");
                                        strict_1.default.equal(locks.rowCount, 0, 'grant refusal read allocation history');
                                    },
                                }), null);
                            }
                        });
                    }
                });
                await t.test('replacement read permission still requires the historical permission for the same type', async () => {
                    strict_1.default.equal((await read(empty, agent_world_js_1.COMPANY, advanced)).outcome, 'exact');
                    await withoutReadGrant(ticket, async () => {
                        for (const src of [empty, dropped, undone]) {
                            strict_1.default.equal(JSON.stringify(await read(src, agent_world_js_1.COMPANY, advanced)), JSON.stringify(unavailable), 'the new grant alone admitted a historical contributor');
                        }
                    });
                    strict_1.default.equal((await read(empty, agent_world_js_1.COMPANY, advanced)).outcome, 'exact');
                });
            }
            finally {
                await advanced.close();
            }
        }
        finally {
            await runtime.close();
        }
    }, postgres_js_1.LINEAGE_INSTALL_VOLUME);
});
