"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-262 (estimate 93 s)
/**
 * G16-LINKED-READS-S2 on PostgreSQL: a line's stored value reads a number of
 * its own header (quantity required = quantity per x header quantity), and a
 * header write re-derives every live line in the same transaction. Each
 * assertion names the check whose removal reds it
 * (test/evidence/G16-LINKED-READS-S2.expected-red.json).
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_crypto_1 = require("node:crypto");
const node_test_1 = __importDefault(require("node:test"));
const pg_1 = __importDefault(require("pg"));
const storage_js_1 = require("../../packages/compiler/src/storage.js");
const move_approval_service_js_1 = require("../../packages/postgres-provider/src/move-approval-service.js");
const request_context_js_1 = require("../../packages/runtime/src/request-context.js");
const agent_world_js_1 = require("../agent/agent-world.js");
const customization_fixture_js_1 = require("../helpers/customization-fixture.js");
const line_totals_fixture_js_1 = require("../helpers/line-totals-fixture.js");
const linked_reads_s2_fixture_js_1 = require("../helpers/linked-reads-s2-fixture.js");
const postgres_js_1 = require("../helpers/postgres.js");
const canonical = (value) => typeof value === 'string'
    ? value.replace(/(\.\d*?)0+$/u, '$1').replace(/\.$/u, '')
    : value;
const table = (entityId) => `north_star_module.${(0, storage_js_1.physicalNameFor)('table', entityId)}`;
const column = (fieldId) => (0, storage_js_1.physicalNameFor)('column', fieldId);
const parentColumn = (0, storage_js_1.physicalNameFor)('column', `${linked_reads_s2_fixture_js_1.PARENT}/target-record-id`);
(0, node_test_1.default)('G16-S2: a line value reads its header under the header lock, in its company, and every live line is re-derived whole when the header changes', { timeout: 900_000 }, async (t) => {
    await (0, postgres_js_1.withEphemeralPostgres)('g16-linked-reads-s2', async ({ connection, pool }) => {
        const databaseUrl = `postgresql://${String(connection.user)}@${String(connection.host)}:${String(connection.port)}/${String(connection.database)}`;
        const { authored, permissionBindings } = (0, linked_reads_s2_fixture_js_1.linkedReadsWithWriters)();
        const runtime = await (0, customization_fixture_js_1.startRuntime)(databaseUrl, 'g16-linked-reads-s2', {
            compiledApplication: (0, line_totals_fixture_js_1.rentalApplication)(authored, permissionBindings),
        });
        const runtimePool = new pg_1.default.Pool({
            ...connection,
            max: 4,
            user: 'north_star_runtime',
        });
        try {
            const world = (0, agent_world_js_1.worldOver)(runtime, String(connection.database));
            const outcomeOf = async (run) => {
                try {
                    return await run();
                }
                catch (error) {
                    return { code: error.code };
                }
            };
            const header = async (quantity, legalEntityId = agent_world_js_1.COMPANY) => {
                const result = await world.invoke('custom_rental_contract_create', {
                    recordId: (0, node_crypto_1.randomUUID)(),
                    legalEntityId,
                    values: {
                        [(0, line_totals_fixture_js_1.h)('name')]: 'Work order',
                        [(0, line_totals_fixture_js_1.h)('currency')]: 'USD',
                        ...(quantity === null ? {} : { [linked_reads_s2_fixture_js_1.QUANTITY]: quantity }),
                    },
                });
                strict_1.default.equal(result.outcome, 'succeeded', JSON.stringify(result));
                return result.readBack;
            };
            let number = 0;
            const line = (headerId, per, legalEntityId = agent_world_js_1.COMPANY) => world.invoke('custom_rental_contract_lines_create', {
                recordId: (0, node_crypto_1.randomUUID)(),
                legalEntityId,
                values: {
                    [(0, line_totals_fixture_js_1.l)('line_number')]: String(++number),
                    [(0, line_totals_fixture_js_1.l)('item')]: 'Steel',
                    [linked_reads_s2_fixture_js_1.QUANTITY_PER]: per,
                },
                relations: { [linked_reads_s2_fixture_js_1.PARENT]: headerId },
            });
            const addLine = async (headerId, per) => {
                const result = await line(headerId, per);
                strict_1.default.equal(result.outcome, 'succeeded', JSON.stringify(result));
                return result.readBack;
            };
            const lineRow = async (recordId) => {
                const row = await pool.query(`SELECT ${column(linked_reads_s2_fixture_js_1.REQUIRED)}::text AS required,
                      ${column(linked_reads_s2_fixture_js_1.PLANNED_REQUIRED)}::text AS planned,
                      revision
                 FROM ${table(linked_reads_s2_fixture_js_1.LINES)} WHERE record_id = $1`, [recordId]);
                return {
                    required: canonical(row.rows[0]?.required ?? null),
                    planned: canonical(row.rows[0]?.planned ?? null),
                    revision: Number(row.rows[0]?.revision),
                };
            };
            const editHeader = async (recordId, patch) => {
                const current = await world.read('custom_rental_contract', recordId);
                return world.invoke('custom_rental_contract_update', {
                    recordId,
                    expectedRevision: current.revision,
                    patch,
                });
            };
            // C1 / amendment 5: three lines read the header quantity and its
            // derived planned value; one header edit moves all of them.
            const order = await header('10');
            const lines = [
                await addLine(order.recordId, '1'),
                await addLine(order.recordId, '2'),
                await addLine(order.recordId, '0.5'),
            ];
            strict_1.default.deepEqual(await Promise.all(lines.map((entry) => lineRow(entry.recordId))), [
                { required: '10', planned: '20', revision: 1 },
                { required: '20', planned: '40', revision: 1 },
                { required: '5', planned: '10', revision: 1 },
            ]);
            await t.test('C1: a header edit re-derives every live line in the same commit', async () => {
                const edited = await editHeader(order.recordId, {
                    [linked_reads_s2_fixture_js_1.QUANTITY]: '4',
                });
                strict_1.default.equal(edited.outcome, 'succeeded', JSON.stringify(edited));
                strict_1.default.deepEqual((await Promise.all(lines.map((entry) => lineRow(entry.recordId)))).map(({ required, revision }) => [required, revision]), [
                    ['4', 2],
                    ['8', 2],
                    ['2', 2],
                ], 'a header edit left its lines stale');
            });
            await t.test('amendment 5: a line reading a header derived value gets the new one', async () => {
                strict_1.default.deepEqual((await Promise.all(lines.map((entry) => lineRow(entry.recordId)))).map(({ planned }) => planned), ['8', '16', '4'], 'a line read the header derived value before the header re-derived it');
            });
            await t.test('amendment 10: each re-derived line rides on the header change document', async () => {
                const documents = await pool.query(`SELECT changes::text AS changes
                 FROM platform.trust_business_change_documents
                WHERE changes::text LIKE $1`, [`%line.${lines[0].recordId}%`]);
                strict_1.default.equal(documents.rowCount, 1, 'no audit row for a re-derived line');
            });
            await t.test('amendment 9: an empty header value leaves the value absent; the line write is accepted', async () => {
                const empty = await header(null);
                const written = await addLine(empty.recordId, '3');
                strict_1.default.deepEqual(await lineRow(written.recordId), {
                    required: null,
                    planned: null,
                    revision: 1,
                });
            });
            await t.test('C2: one line refusing refuses the header edit whole; nothing changes', async () => {
                const target = await header('1');
                const small = await addLine(target.recordId, '1');
                const large = await addLine(target.recordId, '99999999');
                const refused = await outcomeOf(() => editHeader(target.recordId, { [linked_reads_s2_fixture_js_1.QUANTITY]: '1000000000' }));
                strict_1.default.deepEqual(refused, { code: 'MODULE_DERIVED_VALUE_OVERFLOW' }, 'a header edit committed past a line that refused');
                strict_1.default.deepEqual(await lineRow(small.recordId), {
                    required: '1',
                    planned: '2',
                    revision: 1,
                });
                strict_1.default.deepEqual((await lineRow(large.recordId)).required, '99999999');
                const stored = await world.read('custom_rental_contract', target.recordId);
                strict_1.default.equal(canonical(stored.values[linked_reads_s2_fixture_js_1.QUANTITY]), '1');
            });
            await t.test('I3 and restore: an archived line keeps its value; restored, it re-reads its header', async () => {
                const target = await header('2');
                const kept = await addLine(target.recordId, '3');
                const archived = await world.invoke('custom_rental_contract_lines_archive', { recordId: kept.recordId, expectedRevision: kept.revision });
                strict_1.default.equal(archived.outcome, 'succeeded', JSON.stringify(archived));
                const edited = await editHeader(target.recordId, {
                    [linked_reads_s2_fixture_js_1.QUANTITY]: '5',
                });
                strict_1.default.equal(edited.outcome, 'succeeded', JSON.stringify(edited));
                strict_1.default.equal((await lineRow(kept.recordId)).required, '6');
                const restored = await world.invoke('custom_rental_contract_lines_restore', {
                    recordId: kept.recordId,
                    expectedRevision: (await lineRow(kept.recordId)).revision,
                });
                strict_1.default.equal(restored.outcome, 'succeeded', JSON.stringify(restored));
                strict_1.default.equal((await lineRow(kept.recordId)).required, '15', 'a restored line kept the value its header no longer gives');
            });
            await t.test('amendment 2: a line held by another writer refuses the header edit by name, never a wait', async () => {
                const target = await header('3');
                const held = await addLine(target.recordId, '1');
                const other = await pool.connect();
                try {
                    await other.query('BEGIN');
                    await other.query(`SELECT 1 FROM ${table(linked_reads_s2_fixture_js_1.LINES)} WHERE record_id = $1 FOR NO KEY UPDATE`, [held.recordId]);
                    const started = Date.now();
                    const attempt = outcomeOf(() => editHeader(target.recordId, { [linked_reads_s2_fixture_js_1.QUANTITY]: '9' }));
                    const settled = await Promise.race([
                        attempt.then(() => true),
                        new Promise((done) => setTimeout(() => done(false), 5_000)),
                    ]);
                    await other.query('ROLLBACK');
                    strict_1.default.deepEqual(await attempt, { code: 'MODULE_HEADER_LINES_BUSY' }, 'a header edit waited on a held line instead of refusing');
                    strict_1.default.ok(settled && Date.now() - started < 5_000);
                }
                finally {
                    other.release();
                }
                strict_1.default.equal((await lineRow(held.recordId)).required, '3');
            });
            await t.test('amendment 1: a line created while the header changes reads the committed new value', async () => {
                const target = await header('2');
                const other = await pool.connect();
                let created;
                try {
                    await other.query('BEGIN');
                    await other.query(`UPDATE ${table(linked_reads_s2_fixture_js_1.CONTRACT)} SET ${column(linked_reads_s2_fixture_js_1.QUANTITY)} = 7 WHERE record_id = $1`, [target.recordId]);
                    const pending = line(target.recordId, '1');
                    // Wait until the line write blocks on the header row, or ends.
                    let waited = false;
                    let ended = false;
                    void pending.then(() => (ended = true), () => (ended = true));
                    for (let tries = 0; tries < 100 && !waited && !ended; tries++) {
                        const blocked = await pool.query(`SELECT count(*)::int AS n FROM pg_stat_activity
                    WHERE wait_event_type = 'Lock' AND datname = current_database()`);
                        waited = Number(blocked.rows[0]?.n) > 0;
                        if (!waited)
                            await new Promise((done) => setTimeout(done, 50));
                    }
                    await other.query('COMMIT');
                    created = await pending;
                }
                finally {
                    other.release();
                }
                strict_1.default.equal(created?.outcome, 'succeeded', JSON.stringify(created));
                strict_1.default.equal((await lineRow(created.readBack.recordId)).required, '7', 'a line created during a header write stored the old header value');
            });
            await t.test("amendment 7: a line never reads another company's header; it refuses by name", async () => {
                const second = (0, node_crypto_1.randomUUID)();
                const company = await world.invoke('legal_entity_create', {
                    recordId: second,
                    values: {
                        [`${line_totals_fixture_js_1.NS}:field.legal_entity_code`]: 'G16S2-B',
                        [`${line_totals_fixture_js_1.NS}:field.legal_entity_name`]: 'Second company',
                        [`${line_totals_fixture_js_1.NS}:field.legal_entity_is_default`]: false,
                        [`${line_totals_fixture_js_1.NS}:field.legal_entity_status`]: `${line_totals_fixture_js_1.NS}:option.legal_entity_status_active`,
                    },
                });
                strict_1.default.equal(company.outcome, 'succeeded', JSON.stringify(company));
                const foreign = await header('50', second);
                const crossed = await outcomeOf(() => line(foreign.recordId, '1'));
                strict_1.default.deepEqual(crossed, { code: 'MODULE_DERIVED_HEADER_NOT_FOUND' }, "a line create read another company's header");
                const rows = await pool.query(`SELECT count(*)::int AS n FROM ${table(linked_reads_s2_fixture_js_1.LINES)}
                WHERE ${parentColumn} = $1`, [foreign.recordId]);
                strict_1.default.equal(rows.rows[0]?.n, 0);
            });
            // Fix round (finding 3): the header's other two writers. The
            // manager requests and decides (requesterMayDecide).
            const approvals = new move_approval_service_js_1.PostgresMoveApprovalService(runtimePool);
            const asManager = (run) => runtime.entry.run({ headers: { cookie: 'northstar-demo-actor=manager' } }, run);
            const contextOf = (view) => new request_context_js_1.AuthenticatedRequestEntryAdapter(async () => ({
                tenantId: view.tenantId,
                environmentId: view.environmentId,
                principalId: view.principalId,
            })).enter({});
            const release = `${line_totals_fixture_js_1.NS}:operation.custom_rental_contract_action_release`;
            const releaseWith = async (recordId, quantity) => {
                const current = await world.read('custom_rental_contract', recordId);
                const args = { [linked_reads_s2_fixture_js_1.QUANTITY]: quantity };
                const approvalId = await asManager(async (view) => approvals.request(view, await contextOf(view), {
                    operationId: release,
                    recordId,
                    expectedRevision: current.revision,
                    arguments: args,
                }));
                strict_1.default.equal(await asManager(async (view) => approvals.decide(view, await contextOf(view), {
                    operationId: release,
                    recordId,
                    approvalId,
                    decision: 'APPROVED',
                    arguments: args,
                })), 'decided');
                const moved = await world.invoke('custom_rental_contract_action_release', {
                    recordId,
                    expectedRevision: current.revision,
                    arguments: args,
                });
                strict_1.default.equal(moved.outcome, 'succeeded', JSON.stringify(moved));
            };
            await t.test('fix round 3: a move with a patch re-derives every live line in the same commit', async () => {
                const target = await header('2');
                const moved = [
                    await addLine(target.recordId, '1'),
                    await addLine(target.recordId, '3'),
                ];
                await releaseWith(target.recordId, '6');
                strict_1.default.deepEqual((await Promise.all(moved.map((entry) => lineRow(entry.recordId)))).map(({ required, revision }) => [required, revision]), [
                    ['6', 2],
                    ['18', 2],
                ], 'a move with a patch left its lines stale');
            });
            // BATCH-262: an approved change never writes a header with lines. The
            // compiler refuses that shape with its sentence ("What was approved,
            // posted, signed or decided is never edited afterwards, so ..."), and
            // no owner gets there another way (unit test, BATCH-262). So a header
            // is edited in its first stage, and no longer after it.
            await t.test('fix round 2, item 4: a header edit in its first stage re-derives every live line in the same commit; after it neither moves', async () => {
                const target = await header('2');
                const changed = [
                    await addLine(target.recordId, '1'),
                    await addLine(target.recordId, '3'),
                ];
                const now = async () => ({
                    header: canonical((await world.read('custom_rental_contract', target.recordId))
                        .values[linked_reads_s2_fixture_js_1.QUANTITY]),
                    lines: (await Promise.all(changed.map((entry) => lineRow(entry.recordId)))).map(({ required, planned }) => [required, planned]),
                });
                const edited = {
                    header: '5',
                    lines: [
                        ['5', '10'],
                        ['15', '30'],
                    ],
                };
                const direct = await editHeader(target.recordId, {
                    [linked_reads_s2_fixture_js_1.QUANTITY]: '5',
                });
                strict_1.default.equal(direct.outcome, 'succeeded', JSON.stringify(direct));
                strict_1.default.deepEqual(await now(), edited, 'an edit of the header in its first stage left its lines stale');
                await releaseWith(target.recordId, '5');
                const later = await outcomeOf(() => editHeader(target.recordId, { [linked_reads_s2_fixture_js_1.QUANTITY]: '9' }));
                strict_1.default.notEqual(later.outcome, 'succeeded', JSON.stringify(later));
                strict_1.default.deepEqual(await now(), edited, 'a released header was edited');
            });
            await t.test('amendment 8: at the line maximum, one header edit re-derives every line inside its lock', async () => {
                const target = await header('1');
                const first = await addLine(target.recordId, '1');
                // 999 more live lines, copied from the first one under SQL.
                const columns = (await pool.query(`SELECT column_name FROM information_schema.columns
                  WHERE table_schema = 'north_star_module' AND table_name = $1
                    AND is_generated = 'NEVER'`, [(0, storage_js_1.physicalNameFor)('table', linked_reads_s2_fixture_js_1.LINES)])).rows.map((row) => row.column_name);
                const lineNumber = column((0, line_totals_fixture_js_1.l)('line_number'));
                const copied = columns
                    .map((name) => name === 'record_id'
                    ? 'gen_random_uuid()'
                    : name === lineNumber
                        ? `(1000 + g)`
                        : `"${name}"`)
                    .join(', ');
                await pool.query(`INSERT INTO ${table(linked_reads_s2_fixture_js_1.LINES)} (${columns.map((name) => `"${name}"`).join(', ')})
               SELECT ${copied} FROM ${table(linked_reads_s2_fixture_js_1.LINES)}, generate_series(1, 999) AS g
                WHERE record_id = $1`, [first.recordId]);
                const over = await outcomeOf(() => line(target.recordId, '1'));
                strict_1.default.deepEqual(over, { code: 'MODULE_LINE_MAXIMUM_EXCEEDED' });
                const started = Date.now();
                const edited = await editHeader(target.recordId, {
                    [linked_reads_s2_fixture_js_1.QUANTITY]: '3',
                });
                const elapsed = Date.now() - started;
                strict_1.default.equal(edited.outcome, 'succeeded', JSON.stringify(edited));
                const moved = await pool.query(`SELECT count(*)::int AS n FROM ${table(linked_reads_s2_fixture_js_1.LINES)}
                WHERE ${parentColumn} = $1 AND ${column(linked_reads_s2_fixture_js_1.REQUIRED)} = 3`, [target.recordId]);
                strict_1.default.equal(moved.rows[0]?.n, 1_000);
                t.diagnostic(`re-derived 1000 lines in ${String(elapsed)} ms`);
            });
        }
        finally {
            await runtimePool.end();
            await runtime.close();
        }
    });
});
