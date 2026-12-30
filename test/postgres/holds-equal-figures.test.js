"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-348 (estimate 148 s)
/**
 * HOLDS-HOME-1 on PostgreSQL: a company that uses the built-in orders beside
 * its own reads every figure as before. One history with both kinds of order;
 * each row below was worked out by hand, and this file passes unchanged on the
 * code before the packet (packet/BATCH-261), which is what "as before" means.
 */
require("../helpers/use-orders-design.js");
const strict_1 = __importDefault(require("node:assert/strict"));
const node_crypto_1 = require("node:crypto");
const node_test_1 = __importDefault(require("node:test"));
const pg_1 = __importDefault(require("pg"));
const line_stock_hold_js_1 = require("../../packages/postgres-provider/src/line-stock-hold.js");
const stock_numbers_read_js_1 = require("../../packages/postgres-provider/src/stock-numbers-read.js");
const arrange_js_1 = require("../agent/arrange.js");
const agent_world_js_1 = require("../agent/agent-world.js");
const part_for_record_designs_js_1 = require("../helpers/part-for-record-designs.js");
const part_for_record_world_js_1 = require("../helpers/part-for-record-world.js");
const postgres_js_1 = require("../helpers/postgres.js");
const stock_tracking_owner_js_1 = require("../helpers/stock-tracking-owner.js");
const tracked_documents_js_1 = require("../helpers/tracked-documents.js");
(0, node_test_1.default)('HOLDS-HOME-1: free stock is the same figure, row by row, beside the built-in orders', { timeout: 900_000 }, async () => {
    const authored = (0, part_for_record_designs_js_1.withOrderingFor)(true);
    await (0, postgres_js_1.withEphemeralPostgres)('holds-equal-figures', async ({ connection, pool }) => {
        const w = await (0, part_for_record_world_js_1.partForRecordWorld)(authored, 'holds-equal-figures', connection, pool);
        const reads = new pg_1.default.Pool({
            ...connection,
            user: 'north_star_runtime',
            max: 2,
        });
        try {
            const { identity } = w.runtime;
            w.succeeded(await w.world.invoke('party_role_create', {
                recordId: (0, node_crypto_1.randomUUID)(),
                values: {
                    [`${part_for_record_designs_js_1.ns}field.party_role_kind`]: `${part_for_record_designs_js_1.ns}option.customer`,
                    [`${part_for_record_designs_js_1.ns}field.party_role_status`]: `${part_for_record_designs_js_1.ns}option.active`,
                },
                relations: { [`${part_for_record_designs_js_1.ns}relation.party_role_party`]: w.customer },
            }));
            const comes = async (item, quantity) => {
                const o = await w.order(`Order ${(0, node_crypto_1.randomUUID)().slice(0, 8)}`, [
                    { item, quantity },
                ]);
                await w.receive(await w.arrival('Truck', o.recordId, [
                    { item, quantity, origin: o.lines[0], cost: '2' },
                ]));
                await w.move(part_for_record_designs_js_1.ORDER, o.recordId, 'close');
            };
            const shelf = async (sku, quantity) => {
                const item = await w.item(sku);
                await comes(item, quantity);
                return item;
            };
            const press = async (name, recordId) => w.succeeded(await w.world.invoke(name, {
                recordId,
                expectedRevision: (await w.world.read('reservation', recordId))
                    .revision,
            }));
            /** A sales order's own reservation, as its Task makes one. */
            const reserve = async (item, quantity, number) => {
                const sale = await (0, arrange_js_1.salesOrder)(w.world, w.customer, [
                    { item, quantity, price: '25.00' },
                ]);
                const { recordId } = await w.world.create('reservation', {
                    item_id: item,
                    location_id: w.main,
                    number: `RSV-${(0, node_crypto_1.randomUUID)().slice(0, 8)}`,
                    quantity,
                    reason: 'Arranged',
                    state: `${part_for_record_designs_js_1.ns}option.reservation_state_draft`,
                    unit_id: 'EA',
                    ...(number && { tracking_number: number }),
                }, { order_line: sale.lines[0] });
                await press('reservation_reserve', recordId);
                return { sale, recordId };
            };
            // Both kinds hold: 10 came, a job holds 3, an order 4 and ships 1.
            const both = await shelf('BOTH', '10');
            await w.job('Holds 3', [[both, '3']]);
            const sold = await reserve(both, '4');
            await (0, arrange_js_1.shipReserved)(w.world, sold.sale, sold.recordId, both, '1', w.main);
            // Taken: 8 came, the job holds 5 and takes them.
            const taken = await shelf('TAKEN', '8');
            const took = await w.job('Takes 5', [[taken, '5']]);
            await w.confirmTake(await w.takeSlip(took.recordId));
            // Let go: 6 came; a cancelled job's 2 and an order's 3 are free again.
            const freed = await shelf('FREED', '6');
            const off = await w.job('Cancelled', [[freed, '2']]);
            await w.move(part_for_record_designs_js_1.JOB, off.recordId, 'cancel');
            await press('reservation_release', (await reserve(freed, '3')).recordId);
            // Merged: 4 of the duplicate join 5; a job then holds 6 of the 9.
            const [old, kept] = [
                await shelf('OLD', '4'),
                await shelf('KEPT', '5'),
            ];
            const pair = {
                entityId: (0, part_for_record_designs_js_1.entity)('item'),
                duplicateId: old,
                keepId: kept,
            };
            const seen = await w.runtime.entry.run(w.manager, (view) => w.runtime.recordMerges.preview(view, pair));
            strict_1.default.ok(seen.kind === 'preview' && seen.confirmation, JSON.stringify(seen));
            const merged = await w.runtime.entry.run(w.manager, (view) => w.runtime.recordMerges.confirm(view, {
                ...pair,
                ...seen.confirmation,
                requestKey: (0, node_crypto_1.randomUUID)(),
            }));
            strict_1.default.equal(merged.kind, 'merged', JSON.stringify(merged));
            await w.job('Holds 6', [[kept, '6']]);
            // Numbered: three units, one reserved by its number.
            await (0, stock_tracking_owner_js_1.switchStockTracking)(pool, identity, await (0, stock_tracking_owner_js_1.seatStaffAccount)(pool, identity, 'staff-owner'), agent_world_js_1.COMPANY);
            const drill = await w.item('DRILL', {
                tracking: `${part_for_record_designs_js_1.ns}option.item_tracking_unit`,
            });
            await (0, tracked_documents_js_1.comesIn)(w.world, drill, w.main, [
                ['D-1', '1'],
                ['D-2', '1'],
                ['D-3', '1'],
            ]);
            await reserve(drill, '1', 'D-2');
            const items = { both, taken, freed, old, kept, drill };
            const client = await pool.connect();
            const free = await (0, line_stock_hold_js_1.freeOnShelves)(client, w.storage, identity, agent_world_js_1.COMPANY, Object.values(items).map((item) => ({ item, location: w.main }))).finally(() => client.release());
            strict_1.default.deepEqual(Object.entries(items).map(([name, item]) => [
                name,
                free.get((0, line_stock_hold_js_1.lineStockHoldIdentityKey)(item, w.main)),
            ]), [
                ['both', '3'], // 9 there, 3 held for the job, 3 for the order
                ['taken', '3'],
                ['freed', '6'],
                ['old', '0'],
                ['kept', '3'],
                ['drill', '2'],
            ], 'a free figure changed beside the built-in orders');
            // A move that holds counts the same: of one more than is free it holds
            // what is free (TAKEN-LINE-1), and nothing after that.
            for (const [item, left] of [
                [both, 3],
                [kept, 3],
            ]) {
                const over = await w.job('One too many', [
                    [item, String(left + 1)],
                    [item, '1'],
                ]);
                strict_1.default.deepEqual([
                    await w.heldFor(over.lines[0]),
                    await w.heldFor(over.lines[1]),
                ], [left, 0], 'a move holds another figure than is free');
            }
            const numbers = await w.runtime.entry.run(w.manager, (view) => (0, stock_numbers_read_js_1.stockNumbersRead)(reads, w.runtime.queryGateway).onHand(view, {
                company: agent_world_js_1.COMPANY,
                itemId: drill,
                locationId: w.main,
                asked: ['D-2'],
            }));
            strict_1.default.ok(numbers !== 'withheld');
            strict_1.default.deepEqual([numbers.total, numbers.rows.map((r) => [r.number, r.free])], [
                2,
                [
                    ['D-1', '1'],
                    ['D-3', '1'],
                    ['D-2', '0'],
                ],
            ]);
        }
        finally {
            await reads.end();
            await w.runtime.close();
        }
    }, postgres_js_1.LINEAGE_INSTALL_VOLUME);
});
