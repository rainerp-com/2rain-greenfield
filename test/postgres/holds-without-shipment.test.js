"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-317 (estimate 124 s)
/**
 * HOLDS-HOME-1 on PostgreSQL: a release without the sales module, so without a
 * shipment, a sales order and the link from a hold to its line. Goods are
 * still held, lowered, released, taken and counted for an owner's own records;
 * the check finds a falsified balance and the rebuild mends it.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importDefault(require("node:test"));
const promises_1 = require("node:timers/promises");
const pg_1 = __importDefault(require("pg"));
const fulfillment_js_1 = require("../../packages/postgres-provider/src/fulfillment.js");
const inventory_posting_error_js_1 = require("../../packages/postgres-provider/src/inventory-posting-error.js");
const reserved_unit_refusal_js_1 = require("../../packages/postgres-provider/src/reserved-unit-refusal.js");
const stock_numbers_read_js_1 = require("../../packages/postgres-provider/src/stock-numbers-read.js");
const agent_world_js_1 = require("../agent/agent-world.js");
const holds_world_js_1 = require("../helpers/holds-world.js");
const part_for_record_designs_js_1 = require("../helpers/part-for-record-designs.js");
const part_for_record_world_js_1 = require("../helpers/part-for-record-world.js");
const postgres_js_1 = require("../helpers/postgres.js");
const stock_tracking_owner_js_1 = require("../helpers/stock-tracking-owner.js");
const tracked_documents_js_1 = require("../helpers/tracked-documents.js");
const outcome = async (work) => {
    try {
        const done = await work;
        return done?.outcome ?? 'succeeded';
    }
    catch (error) {
        return `${String(error.code)}: ${String(error.message)}`;
    }
};
(0, node_test_1.default)('HOLDS-HOME-1: goods are held for a record in a release without a shipment', { timeout: 900_000 }, async (t) => {
    const authored = (0, part_for_record_designs_js_1.withOrderingFor)(true, (0, holds_world_js_1.withoutSales)());
    await (0, postgres_js_1.withEphemeralPostgres)('holds-without-shipment', async ({ connection, pool }) => {
        const w = await (0, part_for_record_world_js_1.partForRecordWorld)(authored, 'holds-without-shipment', connection, pool);
        /** `quantity` of a new item on the shelf, for nobody. */
        const shelf = async (sku, quantity) => {
            const item = await w.item(sku);
            const o = await w.order(`Shelf ${sku}`, [{ item, quantity }]);
            await w.receive(await w.arrival(`Truck ${sku}`, o.recordId, [
                { item, quantity, origin: o.lines[0], cost: '2' },
            ]));
            return item;
        };
        try {
            await t.test('the release has the holds and no shipment', () => {
                strict_1.default.equal((0, fulfillment_js_1.fulfillmentBinding)(w.storage), null);
                const holds = (0, fulfillment_js_1.stockHoldBinding)(w.storage);
                strict_1.default.ok(holds);
                strict_1.default.equal((0, fulfillment_js_1.holdOrderLineColumn)(holds), null);
                strict_1.default.ok(!w.storage.entities.some((e) => /:entity\.(?:shipment|sales_order)/u.test(e.entityId)));
            });
            await t.test('hold, take and cancel', async () => {
                const pump = await shelf('PUMP', '5');
                const a = await w.job('Job A', [[pump, '3']]);
                strict_1.default.deepEqual((await (0, holds_world_js_1.holdRows)(w, pool, a.lines[0])).map((h) => [
                    h.state,
                    h.quantity,
                    h.left,
                ]), [['active', '3', '3']]);
                // 5 are there and 3 are held: another job that needs 3 holds the 2
                // that are free, and waits for one (TAKEN-LINE-1: it can be ordered).
                const b = await w.job('Job B', [[pump, '3']]);
                strict_1.default.equal(await w.heldFor(b.lines[0]), 2, 'more is held than is free, or nothing of what is there');
                await w.move(part_for_record_designs_js_1.JOB, b.recordId, 'cancel');
                const c = await w.job('Job C', [[pump, '2']]);
                // Nothing is free now. A takes its own; C's stands.
                await w.confirmTake(await w.takeSlip(a.recordId));
                strict_1.default.deepEqual([await w.heldFor(a.lines[0]), await w.heldFor(c.lines[0])], [0, 2]);
                strict_1.default.deepEqual((await (0, holds_world_js_1.holdRows)(w, pool, a.lines[0])).map((h) => [
                    h.state,
                    h.left,
                ]), [['released', '0']]);
                // Cancel lets C's go: 2 are free again, and not 5.
                await w.move(part_for_record_designs_js_1.JOB, c.recordId, 'cancel');
                strict_1.default.equal(await w.heldFor(c.lines[0]), 0);
                await w.job('Job D', [[pump, '2']]);
                const e = await w.job('Job E', [[pump, '1']]);
                strict_1.default.equal(await w.heldFor(e.lines[0]), 0);
            });
            await t.test('what arrives is held; a lowered line gives up the rest', async () => {
                const seal = await w.item('SEAL');
                const j = await w.job('Lowered', [[seal, '6']], true);
                const o = await w.order('Order L', [
                    { item: seal, quantity: '6', for: j.lines[0] },
                ]);
                await w.receive(await w.arrival('Truck L', o.recordId, [
                    { item: seal, quantity: '6', origin: o.lines[0], cost: '2' },
                ]));
                strict_1.default.equal(await w.heldFor(j.lines[0]), 6);
                await w.setNeeded(j.lines[0], '2');
                strict_1.default.deepEqual((await (0, holds_world_js_1.holdRows)(w, pool, j.lines[0])).map((h) => [
                    h.state,
                    h.quantity,
                    h.left,
                ]), [['active', '2', '2']]);
                const other = await w.job('Takes the rest', [[seal, '4']]);
                strict_1.default.equal(await w.heldFor(other.lines[0]), 4);
            });
            await t.test('two connections hold the last piece, one gets it', async () => {
                const last = await shelf('LAST', '1');
                const jobs = [
                    await w.job('First', [[last, '1']], true),
                    await w.job('Second', [[last, '1']], true),
                ];
                // Neither writes its evidence, the last thing a press writes,
                // before both have come as far as they can.
                const blocker = await pool.connect();
                let presses = [];
                try {
                    await blocker.query('BEGIN');
                    await blocker.query('LOCK TABLE platform.trust_business_change_documents IN SHARE MODE');
                    presses = jobs.map((j) => outcome(w.move(part_for_record_designs_js_1.JOB, j.recordId, 'open').then(() => undefined)));
                    for (let i = 0;; i += 1) {
                        const { rows } = await pool.query(`SELECT 1 FROM pg_stat_activity
                      WHERE datname = current_database() AND wait_event_type = 'Lock'`);
                        if (rows.length >= 2)
                            break;
                        strict_1.default.ok(i < 400, 'the two presses did not meet');
                        await (0, promises_1.setTimeout)(25);
                    }
                }
                finally {
                    await blocker.query('COMMIT');
                    blocker.release();
                }
                const ended = await Promise.all(presses);
                const held = await Promise.all(jobs.map((j) => w.heldFor(j.lines[0])));
                // Both open: the one that came second waits for its piece.
                strict_1.default.deepEqual([...held.toSorted(), ...ended], [0, 1, 'succeeded', 'succeeded'], 'the last piece was held twice: ' + held.join(' | '));
            });
            await t.test('a unit that cannot leave names the hold in its way', async () => {
                const crane = await shelf('CRANE', '1');
                await w.job('Needs it', [[crane, '1']]);
                const refused = await w.runtime.entry.run(w.manager, (view) => (0, reserved_unit_refusal_js_1.reservedUnitRefusal)(w.runtime.queryGateway, view, { company: agent_world_js_1.COMPANY, phase: 'out' }, new inventory_posting_error_js_1.InventoryPostingError('FULFILLMENT_RESERVATION_SHORTAGE', 'short', { itemId: crane, locationId: w.main })));
                strict_1.default.match(refused.message, /its stock there is reserved for reservation Needs it\/1-1 /u);
            });
            await t.test('the check finds a falsified balance and the rebuild mends it', async () => {
                const belt = await shelf('BELT', '9');
                const j = await w.job('Checked', [[belt, '4']]);
                const [hold] = await (0, holds_world_js_1.holdRows)(w, pool, j.lines[0]);
                // This company has no older stock count to compare with, which the
                // check says of another arm; the holds are asked for here.
                const holdsOf = ({ findings }) => findings
                    .filter((f) => f.severity === 'discrepant')
                    .map((f) => [f.armId, f.code]);
                const clean = await (0, holds_world_js_1.checkStock)(w, connection);
                strict_1.default.deepEqual(holdsOf(clean), []);
                const arm = clean.arms.find((one) => one.armId === 'reservationCoverage');
                strict_1.default.ok(arm && arm.subjectIds.length > 0, 'the holds of a release without shipments were not checked');
                strict_1.default.ok(!clean.arms.some((one) => one.armId === 'salesOrderShipped'));
                const balance = w.table((0, part_for_record_designs_js_1.entity)('reservation_balance'));
                const left = balance.column((0, part_for_record_designs_js_1.field)('reservation_balance_remaining_quantity'));
                const falsified = await pool.query(`UPDATE ${balance.name} SET ${left} = 1
                  WHERE ${balance.link(`${part_for_record_designs_js_1.ns}relation.reservation_balance_reservation`)} = $1`, [hold.id]);
                strict_1.default.equal(falsified.rowCount, 1);
                const found = await (0, holds_world_js_1.checkStock)(w, connection);
                strict_1.default.equal(found.outcome, 'discrepant');
                strict_1.default.deepEqual(holdsOf(found), [['reservationCoverage', 'RESERVATION_COVERAGE_DIVERGED']], 'a falsified hold was not found');
                strict_1.default.ok((await (0, holds_world_js_1.rebuildHolds)(w, connection)) > 0, 'the rebuild wrote no hold');
                strict_1.default.equal((await (0, holds_world_js_1.holdRows)(w, pool, j.lines[0]))[0].left, '4', 'the rebuild did not mend the hold');
                const mended = await (0, holds_world_js_1.checkStock)(w, connection);
                strict_1.default.deepEqual(holdsOf(mended), []);
            });
            await t.test('a number that is held is not free to take', async () => {
                const { identity } = w.runtime;
                await (0, stock_tracking_owner_js_1.switchStockTracking)(pool, identity, await (0, stock_tracking_owner_js_1.seatStaffAccount)(pool, identity, 'staff-owner'), agent_world_js_1.COMPANY);
                const drill = await w.item('DRILL', {
                    tracking: `${part_for_record_designs_js_1.ns}option.item_tracking_unit`,
                });
                await (0, tracked_documents_js_1.comesIn)(w.world, drill, w.main, [
                    ['D-1', '1'],
                    ['D-2', '1'],
                ]);
                const reads = new pg_1.default.Pool({
                    ...connection,
                    user: 'north_star_runtime',
                    max: 2,
                });
                const free = async () => {
                    const read = await w.runtime.entry.run(w.manager, (view) => (0, stock_numbers_read_js_1.stockNumbersRead)(reads, w.runtime.queryGateway).onHand(view, {
                        company: agent_world_js_1.COMPANY,
                        itemId: drill,
                        locationId: w.main,
                    }));
                    strict_1.default.ok(read !== 'withheld');
                    return read.rows.map((row) => row.number);
                };
                try {
                    strict_1.default.deepEqual(await free(), ['D-1', 'D-2']);
                    // No move holds a number yet, so a live hold is made to name one.
                    const nut = await shelf('NUT', '1');
                    const j = await w.job('Numbered', [[nut, '1']]);
                    const hold = w.table((0, part_for_record_designs_js_1.entity)('reservation'));
                    await pool.query(`UPDATE ${hold.name} SET ${hold.column((0, part_for_record_designs_js_1.field)('reservation_item_id'))} = $2,
                        ${hold.column((0, part_for_record_designs_js_1.field)('reservation_tracking_number'))} = 'D-2'
                  WHERE ${hold.column((0, part_for_record_designs_js_1.field)('reservation_held_for_line'))} = $1`, [j.lines[0], drill]);
                    strict_1.default.deepEqual(await free(), ['D-1'], 'a held number reads as free');
                }
                finally {
                    await reads.end();
                }
            });
        }
        finally {
            await w.runtime.close();
        }
    }, postgres_js_1.LINEAGE_INSTALL_VOLUME);
});
