"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-508 (estimate 220 s)
/**
 * HISTORY-1, review B2 on PostgreSQL: a stock posting is one row with what was
 * done, the person and the time, from the change document it left. It is never
 * told as a stage the record does not have, nor as something nobody recorded.
 */
require("../helpers/use-orders-design.js");
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importDefault(require("node:test"));
const agent_world_js_1 = require("../agent/agent-world.js");
const arrange_js_1 = require("../agent/arrange.js");
const change_history_postings_world_js_1 = require("../helpers/change-history-postings-world.js");
const change_history_world_js_1 = require("../helpers/change-history-world.js");
const { buyer: ANNA, manager: BEN } = change_history_world_js_1.PEOPLE;
const now = () => new Date().toISOString();
(0, node_test_1.default)('a stock posting is told once, by what was done and by whom', async (t) => {
    await (0, change_history_postings_world_js_1.withPostingsWorld)(async ({ world, units, told, step }) => {
        const { notebook, calgary, cascade, lethbridge } = (0, arrange_js_1.ids)();
        const newest = async (local) => {
            const rows = await world.list(`${agent_world_js_1.NS}:query.${local}_list`);
            strict_1.default.equal(rows.length, 1, `one ${local}`);
            return rows[0].recordId;
        };
        await t.test('a stocked unit with stages, handed over and returned', async () => {
            const stocked = await units.stockedUnit();
            await step('custom_equipment', 'action_send_to_repair', stocked.unit);
            await step('custom_equipment', 'action_back_in_service', stocked.unit);
            const visit = await units.confirmedVisit(stocked.unit);
            const out = await visit.handOver();
            await visit.giveBack(out.revision);
            strict_1.default.deepEqual(await told(change_history_postings_world_js_1.UNIT, stocked.unit), {
                cells: [
                    [BEN, 'Returned', '', ''],
                    [BEN, 'Handed over', '', ''],
                    [BEN, 'State', 'In repair', 'Available'],
                    [BEN, 'State', 'Available', 'In repair'],
                    [BEN, 'Created', '', ''],
                ],
                notes: [],
            });
        });
        await t.test('a goods receipt', async () => {
            const order = await (0, arrange_js_1.purchaseOrder)(world, cascade, [
                { item: notebook, quantity: '5', price: '3' },
            ]);
            const receipt = await world.create('goods_receipt', {
                state: `${agent_world_js_1.NS}:option.goods_receipt_state_draft`,
                kind: `${agent_world_js_1.NS}:option.goods_receipt_kind_initial`,
                effective_at: now(),
                location_id: calgary,
                reason_code: 'RECEIVE',
                reason_narrative: 'Arranged',
            }, { order: order.recordId });
            await world.create('goods_receipt_line', {
                line_number: '1',
                item_id: notebook,
                quantity: '5',
                unit_id: 'EA',
                cost_status: `${agent_world_js_1.NS}:option.goods_receipt_line_cost_status_absent`,
                unit_cost: null,
                currency: null,
                reversal_of_movement_id: null,
            }, { receipt: receipt.recordId, order_line: order.lines[0] });
            await step('goods_receipt', 'post', receipt.recordId, 'buyer');
            const { cells, notes } = await told(`${agent_world_js_1.NS}:entity.goods_receipt`, receipt.recordId);
            strict_1.default.deepEqual(cells, [
                [ANNA, 'Posted', '', ''],
                [BEN, 'Receipt line no. 1: added', '', ''],
                [BEN, 'Created', '', ''],
            ]);
            strict_1.default.deepEqual(notes, []);
        });
        await t.test('a shipment', async () => {
            const order = await (0, arrange_js_1.salesOrder)(world, lethbridge, [
                { item: notebook, quantity: '2', price: '20' },
            ]);
            await (0, arrange_js_1.ship)(world, order, notebook, '2', calgary);
            const { cells, notes } = await told(`${agent_world_js_1.NS}:entity.shipment`, await newest('shipment'));
            strict_1.default.deepEqual(cells, [
                [BEN, 'Posted', '', ''],
                [BEN, 'Shipment line no. 1: added', '', ''],
                [BEN, 'Created', '', ''],
            ]);
            strict_1.default.deepEqual(notes, []);
        });
        await t.test('a stock adjustment', async () => {
            const place = await units.location('Shelf');
            await (0, arrange_js_1.openingStock)(world, notebook, place, '3');
            const rows = await world.list(`${agent_world_js_1.NS}:query.inventory_transaction_list`);
            const own = [];
            for (const { recordId } of rows)
                own.push(await told(`${agent_world_js_1.NS}:entity.inventory_transaction`, recordId));
            const adjusted = own.filter(({ cells }) => cells.length === 3);
            strict_1.default.ok(adjusted.length > 0, JSON.stringify(own));
            for (const { cells, notes } of adjusted) {
                strict_1.default.deepEqual(cells[0], [BEN, 'Posted', '', '']);
                strict_1.default.deepEqual(cells[2], [BEN, 'Created', '', '']);
                strict_1.default.deepEqual(notes, []);
            }
        });
        await t.test('a stock count', async () => {
            const place = await units.location('Counted shelf');
            await (0, arrange_js_1.openingStock)(world, notebook, place, '4');
            const option = (name) => `${agent_world_js_1.NS}:option.stock_count_${name}`;
            const { recordId } = await world.create('stock_count', {
                state: option('state_draft'),
                kind: option('kind_initial'),
                counted_at: now(),
                location_id: place,
                count_type: option('count_type_cycle'),
                counting_mode: option('counting_mode_open'),
                reason_code: 'CYCLE',
                reason_narrative: 'Counted',
            });
            await step('stock_count', 'start', recordId);
            const [line] = await world.list(`${agent_world_js_1.NS}:query.stock_count_line_list`, {
                parentScope: {
                    recordId,
                    relationId: `${agent_world_js_1.NS}:relation.stock_count_line_session`,
                },
            });
            await world.invoke('stock_count_line_update', {
                recordId: line.recordId,
                expectedRevision: line.revision,
                patch: { [`${agent_world_js_1.NS}:field.stock_count_line_physical_quantity`]: '3' },
            });
            await step('stock_count', 'review', recordId);
            await step('stock_count', 'post', recordId, 'buyer');
            const { cells, notes } = await told(`${agent_world_js_1.NS}:entity.stock_count`, recordId);
            strict_1.default.deepEqual(cells[0], [ANNA, 'Posted', '', ''], JSON.stringify(cells));
            strict_1.default.ok(!cells.some(([who]) => who === 'Not recorded'), JSON.stringify(cells));
            strict_1.default.deepEqual(cells.filter(([, what]) => what === 'Count state'), [
                [BEN, 'Count state', 'counting', 'reviewed'],
                [BEN, 'Count state', 'draft', 'counting'],
            ]);
            strict_1.default.deepEqual(notes, []);
        });
    });
});
