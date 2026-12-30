"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-385 (estimate 314 s)
/**
 * BATCH-257, RETURN-PART-2 joined with LOT-SERIAL-2: five serials went out on
 * one order line, so the slip has five lines of one item. The form names each
 * by its serial, and only the one that was put back is in stock again.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importDefault(require("node:test"));
const take_quantities_js_1 = require("../../apps/web/src/take-quantities.js");
const line_stock_position_read_js_1 = require("../../packages/postgres-provider/src/line-stock-position-read.js");
const agent_world_js_1 = require("../agent/agent-world.js");
const line_stock_world_js_1 = require("../helpers/line-stock-world.js");
const postgres_js_1 = require("../helpers/postgres.js");
const put_back_steps_js_1 = require("../helpers/put-back-steps.js");
const stock_tracking_owner_js_1 = require("../helpers/stock-tracking-owner.js");
const tracked_documents_js_1 = require("../helpers/tracked-documents.js");
const SERIALS = ['S-1', 'S-2', 'S-3', 'S-4', 'S-5'];
const PUT_BACK = 'custom_repair_order_lines_stock_draft_put_back';
(0, node_test_1.default)('BATCH-257: five serials out, S-3 put back', { timeout: 600_000 }, async () => {
    await (0, postgres_js_1.withEphemeralPostgres)('put-back-numbered', async ({ connection, pool }) => {
        const w = await (0, line_stock_world_js_1.prepareLineStockWorld)(connection, pool, 'put-back-numbered', { member: { partReturns: true } });
        try {
            const scope = {
                tenantId: w.app.runtime.identity.tenantId,
                environmentId: w.app.runtime.identity.environmentId,
            };
            await (0, stock_tracking_owner_js_1.switchStockTracking)(pool, scope, await (0, stock_tracking_owner_js_1.seatStaffAccount)(pool, scope, 'staff-owner'), agent_world_js_1.COMPANY);
            const drill = await (0, tracked_documents_js_1.itemsOf)(w)('unit', 'DRILL');
            await (0, tracked_documents_js_1.comesIn)(w.world, drill, w.van, SERIALS.map((serial) => [serial, '1']));
            const order = await w.order('FIVE', [
                { description: 'Drills', qty: '5', item: drill },
            ]);
            const line = order.lineIds[0];
            w.succeeded(await w.world.invoke(line_stock_world_js_1.TAKE, {
                recordId: order.recordId,
                quantities: SERIALS.map((trackingNumber) => ({
                    lineId: line,
                    quantity: '1',
                    trackingNumber,
                })),
            }));
            const [slip] = await w.slips(order.recordId);
            w.succeeded(await w.post(await w.review(slip.id)));
            strict_1.default.deepEqual(await (0, tracked_documents_js_1.ledger)(pool, drill, w.van), {});
            const { queryGateway } = w.app.runtime;
            const read = {
                lineStockPosition: (0, line_stock_position_read_js_1.lineStockPositionRead)(queryGateway),
                slipStockPosition: (0, line_stock_position_read_js_1.slipStockPositionRead)(queryGateway),
            };
            const record = { entityId: line_stock_world_js_1.SLIP, recordId: slip.id };
            const offered = await w.app.runtime.entry.run(line_stock_world_js_1.MANAGER, (view) => (0, take_quantities_js_1.offerTakeQuantities)(view, read, {
                description: 'Put back',
                inputs: [],
                steps: [
                    { operation: { targetId: `${line_stock_world_js_1.NS}operation.${PUT_BACK}` } },
                ],
            }, agent_world_js_1.COMPANY, record, () => Promise.resolve([])));
            const labels = (offered?.action.inputs ?? [])
                .filter(({ inputId }) => inputId.startsWith('take-quantity.'))
                .map(({ label }) => label);
            strict_1.default.deepEqual(labels.map((label) => /number (S-\d)/u.exec(label)?.[1]), SERIALS, 'the boxes of five serials cannot be told apart: ' +
                labels.join(' | '));
            const figures = await w.app.runtime.entry.run(line_stock_world_js_1.MANAGER, (view) => read.slipStockPosition(view, agent_world_js_1.COMPANY, record));
            strict_1.default.ok(figures?.status === 'ready');
            const third = figures.lines.find(({ trackingNumber }) => trackingNumber === 'S-3');
            const putBack = (part) => w.world.invoke(PUT_BACK, {
                recordId: slip.id,
                quantities: [{ lineId: third.lineId, ...part }],
                sendAgain: false,
            });
            strict_1.default.match(await (0, tracked_documents_js_1.refused)(putBack({ quantity: '0.5' })), /serial S-3 is one piece/u);
            strict_1.default.match(await (0, tracked_documents_js_1.refused)(putBack({ quantity: '1', trackingNumber: 'S-4' })), /took S-3, not S-4/u);
            const { confirmBack, order: position } = await (0, put_back_steps_js_1.putBackSteps)(w);
            await confirmBack(w.succeeded(await putBack({ quantity: '1' })).recordId);
            strict_1.default.deepEqual(await (0, tracked_documents_js_1.ledger)(pool, drill, w.van), { 'S-3': '1' }, 'another serial than the one put back is in stock');
            // Ordered, taken, put back, not sent again, still owed.
            strict_1.default.deepEqual(await position(order.recordId, line), [
                '5',
                '5',
                '1',
                '1',
                '0',
            ]);
        }
        finally {
            await w.close();
        }
    }, postgres_js_1.LINEAGE_INSTALL_VOLUME);
});
