"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-466 (estimate 192 s)
/**
 * MAKE-STOCK-1: a finished unit goes into the company's own fleet by the unit
 * record that exists already ("Bookings that move stock"): the record carries
 * the serial number as its name and points at the item. The unit is handed over
 * and comes back at the cost it was made for; nothing is posted, and nothing is
 * decided about a fixed asset. While it is out, its finish is not undone.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importDefault(require("node:test"));
const index_js_1 = require("../../packages/customization/src/index.js");
const agent_world_js_1 = require("../agent/agent-world.js");
const finish_world_js_1 = require("../helpers/finish-world.js");
const part_for_record_designs_js_1 = require("../helpers/part-for-record-designs.js");
const postgres_js_1 = require("../helpers/postgres.js");
const stock_tracking_owner_js_1 = require("../helpers/stock-tracking-owner.js");
const unit_stock_world_js_1 = require("../helpers/unit-stock-world.js");
const EVEN = [{ difference: '0', first: null }];
(0, node_test_1.default)('MAKE-STOCK-1: a finished unit goes into the own fleet with its serial and cost', { timeout: 900_000 }, async () => {
    await (0, postgres_js_1.withEphemeralPostgres)('stock-finish-fleet', async ({ connection, pool }) => {
        const base = (0, finish_world_js_1.finishBase)();
        const making = (0, part_for_record_designs_js_1.changed)(base, (0, finish_world_js_1.finishChange)(base));
        const booking = (0, index_js_1.draftStockedBooking)(making, 'Visit', {
            record: 'Equipment',
            itemLink: 'Stock item',
            homeLink: 'Available at',
            outLink: 'Out at',
        });
        strict_1.default.ok(booking);
        const w = await (0, finish_world_js_1.finishWorld)('stock-finish-fleet', connection, pool, (0, part_for_record_designs_js_1.changed)(making, booking));
        try {
            const [tenantId, environmentId] = w.scope;
            const scope = { tenantId, environmentId };
            await (0, stock_tracking_owner_js_1.switchStockTracking)(pool, scope, await (0, stock_tracking_owner_js_1.seatStaffAccount)(pool, scope, 'staff-owner'), agent_world_js_1.COMPANY);
            const set = await w.item('SET');
            const frame = await w.item('FRAME', {
                tracking: `${part_for_record_designs_js_1.ns}option.item_tracking_unit`,
            });
            await w.shelf([[set, '5', '80']]);
            const made = async (name, serial) => {
                const job = await w.making(name, frame, '1', [[set, '1']]);
                await w.take(job.recordId);
                await w.outsideBill(job.recordId, '45');
                const finish = await w.finished(job.recordId, frame, '1', {
                    serial,
                });
                await w.putIn(finish);
                return finish;
            };
            const finish = await made('Job 1', 'SN-1');
            strict_1.default.deepEqual(await w.held(frame), ['1', '125.00']);
            const u = await (0, unit_stock_world_js_1.unitStockWorld)(w.world, pool, {
                role: 'equipment',
                values: {},
            });
            const out = await w.place('OUT');
            const { recordId: unit } = await w.world.create('custom_equipment', { name: 'SN-1' }, { stock_item: frame, available_at: w.main, out_at: out });
            const books = await w.ledger();
            const visit = await u.confirmedVisit(unit);
            const gone = await visit.handOver();
            strict_1.default.deepEqual([await u.onHand(w.main, frame), await u.onHand(out, frame)], [0, 1]);
            strict_1.default.deepEqual(await w.held(frame), ['1', '125.00']);
            strict_1.default.deepEqual(await w.ledger(), books, 'a hand-over posted');
            // The serial number is not on the shelf it was put on.
            await strict_1.default.rejects(w.undone(finish, '1').then(w.takeOut), /Goods of this item were moved to another place after these were finished/u);
            strict_1.default.deepEqual(await w.held(frame), ['1', '125.00']);
            await visit.giveBack(gone.revision);
            await w.takeOut(await w.undone(finish, '1'));
            strict_1.default.deepEqual(await w.held(frame), ['0', '0.00']);
            strict_1.default.deepEqual(await w.reconciled(), EVEN);
        }
        finally {
            await w.runtime.close();
        }
    }, postgres_js_1.LINEAGE_INSTALL_VOLUME);
});
