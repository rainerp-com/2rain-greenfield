"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-417 (estimate 170 s)
/**
 * WAITING-STOCK-1 on PostgreSQL, in a business whose records hold stock when
 * they are opened: a put-back serves its own record first; another company's
 * record gets nothing of the same item at the same place; an item followed by
 * number is given to nobody by itself; and the arrival's page says for whom
 * what it brought is held, to a person who may read it.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_crypto_1 = require("node:crypto");
const node_test_1 = __importDefault(require("node:test"));
const pg_1 = require("pg");
const ordered_for_js_1 = require("../../apps/web/src/ordered-for.js");
const ordered_for_read_js_1 = require("../../packages/postgres-provider/src/ordered-for-read.js");
const request_context_js_1 = require("../../packages/postgres-provider/src/request-context.js");
const agent_world_js_1 = require("../agent/agent-world.js");
const postgres_js_1 = require("../helpers/postgres.js");
const part_for_record_designs_js_1 = require("../helpers/part-for-record-designs.js");
const part_for_record_world_js_1 = require("../helpers/part-for-record-world.js");
const stock_tracking_owner_js_1 = require("../helpers/stock-tracking-owner.js");
const waiting_stock_steps_js_1 = require("../helpers/waiting-stock-steps.js");
(0, node_test_1.default)('WAITING-STOCK-1: put back, two companies, numbers and the pages', { timeout: 900_000 }, async (t) => {
    await (0, postgres_js_1.withEphemeralPostgres)('waiting-stock-back', async ({ connection, pool }) => {
        const w = await (0, part_for_record_world_js_1.partForRecordWorld)((0, part_for_record_designs_js_1.withWaits)((0, part_for_record_designs_js_1.withOrderingFor)(true)), 'waiting-stock-back', connection, pool);
        const reader = new pg_1.Pool({
            ...connection,
            user: 'north_star_runtime',
            max: 4,
        });
        const { bring, held, take, putBack } = (0, waiting_stock_steps_js_1.waitingSteps)(w);
        const reads = (hidden) => (0, ordered_for_read_js_1.orderedForRead)({
            previewEligibility: (view, queryId, company) => queryId === hidden
                ? Promise.resolve('denied')
                : w.runtime.queryGateway.previewEligibility(view, queryId, company),
            invoke: (...asked) => w.runtime.queryGateway.invoke(...asked),
        }, reader);
        const as = (read) => w.runtime.entry.run(w.manager, (view) => (0, request_context_js_1.withReadSnapshot)(reader, () => read(view)));
        const from = (recordId, hidden) => as((view) => reads(hidden).forArrival(view, agent_world_js_1.COMPANY, {
            entityId: (0, part_for_record_designs_js_1.entity)(part_for_record_designs_js_1.ARRIVAL),
            recordId,
        }));
        try {
            await t.test('the pages name record, line and quantity', async () => {
                const seal = await w.item('SEAL');
                const k = await w.job('K', [[seal, '4']], true);
                const l = await w.job('L', [[seal, '4']], true);
                const arrived = await bring(seal, '6');
                strict_1.default.deepEqual(await held(k, l), [4, 2]);
                const hold = (job, name, quantity, ended = null) => ({
                    quantity,
                    unit: 'EA',
                    item: 'Sample SEAL',
                    record: {
                        entityId: (0, part_for_record_designs_js_1.entity)(part_for_record_designs_js_1.JOB),
                        recordId: job.recordId,
                        name,
                        lineNumber: 1,
                    },
                    ended,
                });
                strict_1.default.deepEqual(await from(arrived), {
                    status: 'ready',
                    letGo: false,
                    holds: [hold(k, 'K', '4'), hold(l, 'L', '2')],
                });
                strict_1.default.deepEqual(await from(arrived, `${part_for_record_designs_js_1.ns}query.reservation_list`), { status: 'withheld' }, 'a person who may not read reservations is told what is held');
                const supply = await as((view) => reads().forRecord(view, agent_world_js_1.COMPANY, {
                    entityId: (0, part_for_record_designs_js_1.entity)(part_for_record_designs_js_1.JOB),
                    recordId: l.recordId,
                }));
                strict_1.default.deepEqual((0, ordered_for_js_1.supplyWords)(supply).notes, [
                    'Line 1 · Sample SEAL: 2 EA here and held for this record. Nobody else can take it.',
                    'Line 1 · Sample SEAL: 2 EA still to order.',
                ]);
                // Opening K holds nothing more: it has its 4. Taken, the page of
                // the arrival still says for whom they were.
                await w.move(part_for_record_designs_js_1.JOB, k.recordId, 'open');
                strict_1.default.deepEqual(await held(k, l), [4, 2]);
                await take(k.recordId);
                const after = await from(arrived);
                strict_1.default.ok(after?.status === 'ready');
                strict_1.default.match(String(after.holds[0]?.ended), /^Taken on /u);
                strict_1.default.equal(after.holds[0]?.quantity, '4');
                const blind = await from(arrived, `${part_for_record_designs_js_1.ns}query.${part_for_record_designs_js_1.JOB}_lines_stock_slip_list`);
                strict_1.default.ok(blind?.status === 'ready');
                strict_1.default.equal(blind.holds[0]?.ended, 'Taken from stock', 'the name of a slip is told to a person who may not read slips');
            });
            await t.test('put back: its own record holds it again', async () => {
                const belt = await w.item('BELT');
                const old = await w.job('Older draft', [[belt, '1']], true);
                await bring(belt, '4');
                const opened = await w.job('Opened', [[belt, '3']]);
                strict_1.default.deepEqual(await held(old, opened), [1, 3]);
                const slip = await take(opened.recordId);
                const more = await w.job('Waits', [[belt, '2']], true);
                await putBack(slip);
                strict_1.default.deepEqual(await held(old, opened, more), [1, 3, 0], 'a record that holds lost what it put back to another');
            });
            await t.test('another company waits for the same item', async () => {
                const cap = await w.item('CAP');
                const theirs = await w.job('Company B', [[cap, '5']], true);
                const ours = await w.job('Company A', [[cap, '5']], true);
                const other = (0, node_crypto_1.randomUUID)();
                w.succeeded(await w.world.invoke('legal_entity_create', {
                    recordId: other,
                    relations: {},
                    values: {
                        [(0, part_for_record_designs_js_1.field)('legal_entity_name')]: 'Second company',
                        [(0, part_for_record_designs_js_1.field)('legal_entity_code')]: 'SECOND',
                        [(0, part_for_record_designs_js_1.field)('legal_entity_is_default')]: false,
                        [(0, part_for_record_designs_js_1.field)('legal_entity_status')]: `${part_for_record_designs_js_1.ns}option.legal_entity_status_active`,
                    },
                }));
                // Items and places are shared; the job is company B's from now on.
                const session = await pool.connect();
                try {
                    await session.query('SET session_replication_role = replica');
                    for (const [type, id] of [
                        [part_for_record_designs_js_1.JOB, theirs.recordId],
                        [`${part_for_record_designs_js_1.JOB}_lines`, theirs.lines[0]],
                    ])
                        strict_1.default.equal((await session.query(`UPDATE ${w.table((0, part_for_record_designs_js_1.entity)(type)).name} SET legal_entity_id=$2 WHERE record_id=$1`, [id, other])).rowCount, 1);
                }
                finally {
                    await session.query('RESET session_replication_role');
                    session.release();
                }
                await bring(cap, '3');
                strict_1.default.deepEqual(await held(theirs, ours), [0, 3], 'stock of one company was held for a record of another');
            });
            await t.test('an item followed by number', async () => {
                const [tenantId, environmentId] = w.scope;
                const scope = { tenantId, environmentId };
                await (0, stock_tracking_owner_js_1.switchStockTracking)(pool, scope, await (0, stock_tracking_owner_js_1.seatStaffAccount)(pool, scope, 'staff-owner'), agent_world_js_1.COMPANY);
                const lot = await w.item('LOT', {
                    tracking: `${part_for_record_designs_js_1.ns}option.item_tracking_batch`,
                });
                const j = await w.job('Waits for a lot', [[lot, '4']], true);
                const o = await w.order('Lots', [{ item: lot, quantity: '4' }]);
                const { recordId } = await w.world.create(part_for_record_designs_js_1.ARRIVAL, { name: 'Lot truck', currency: 'CAD', received_at: w.now() }, { source: o.recordId, location: w.main });
                await w.world.create(`${part_for_record_designs_js_1.ARRIVAL}_lines`, {
                    line_number: '1',
                    description: 'Entry',
                    arrived: '4',
                    unit: 'EA',
                    unit_cost: '3',
                    lot_or_serial: 'LOT-7',
                }, {
                    parent: recordId,
                    product: lot,
                    origin: o.lines[0],
                    stock_location: w.main,
                });
                await w.move(part_for_record_designs_js_1.ARRIVAL, recordId, 'mark_ready');
                await w.receive(recordId);
                strict_1.default.deepEqual(await held(j), [0], 'a numbered item was held though nobody chose its number');
                strict_1.default.equal(await from(recordId), null);
            });
        }
        finally {
            await reader.end();
            await w.runtime.close();
        }
    }, postgres_js_1.LINEAGE_INSTALL_VOLUME);
});
