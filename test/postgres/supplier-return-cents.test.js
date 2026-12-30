"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-485 (estimate 206 s)
require("../helpers/use-orders-design.js");
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importDefault(require("node:test"));
const pg_1 = __importDefault(require("pg"));
const goods_receipt_js_1 = require("../../packages/postgres-provider/src/goods-receipt.js");
const semantic_query_gateway_js_1 = require("../../packages/runtime/src/semantic-query-gateway.js");
const agent_world_js_1 = require("../agent/agent-world.js");
const governed_storage_target_js_1 = require("../helpers/governed-storage-target.js");
const unit_stock_costs_js_1 = require("../helpers/unit-stock-costs.js");
const unit_stock_fixture_js_1 = require("../helpers/unit-stock-fixture.js");
const unit_stock_world_js_1 = require("../helpers/unit-stock-world.js");
const ns = 'northstar.app';
(0, node_test_1.default)('SUPPLIER-RETURN-1: with stored costs, goods sent back one at a time leave no cent behind', { timeout: 600_000 }, async () => {
    const { release, take, back } = (0, unit_stock_fixture_js_1.costedUnitStock)();
    await (0, agent_world_js_1.withAgentWorlds)('supplier-return-cents', async (worlds) => {
        const world = await worlds.fresh('return-cents', release);
        const admin = new pg_1.default.Pool({ connectionString: world.databaseUrl });
        try {
            const u = await (0, unit_stock_world_js_1.unitStockWorld)(world, admin);
            const supplier = (await admin.query(`SELECT record_id::text AS id FROM ${u.table('party')} LIMIT 1`)).rows[0].id;
            const costed = (0, unit_stock_costs_js_1.costedStockWork)({ world, admin, supplier, take, back });
            const yard = await u.location('Yard');
            const { movement: movements } = (0, goods_receipt_js_1.receiptBinding)(await (0, governed_storage_target_js_1.governedStorageTarget)());
            // One slip with a stored cost: from here values are read in cents.
            const used = await costed.newItem();
            await costed.receive(used, yard);
            await costed.takeOut(used, yard, '2');
            const buy = async (item, quantity, cost) => {
                const order = await world.create('purchase_order', {
                    supplier_party_id: supplier,
                    order_date: new Date().toISOString(),
                    expected_date: null,
                    currency: 'CAD',
                    notes: null,
                });
                const line = await world.create('purchase_order_line', {
                    line_number: '1',
                    item_id: item,
                    ordered_quantity: quantity,
                    unit_price: cost,
                }, { order: order.recordId });
                await world.invoke('purchase_order_release', {
                    recordId: order.recordId,
                    expectedRevision: order.revision,
                });
                const document = async (kind, stated, from) => {
                    const receipt = await world.create('goods_receipt', {
                        state: `${ns}:option.goods_receipt_state_draft`,
                        kind: `${ns}:option.goods_receipt_kind_${kind}`,
                        effective_at: new Date().toISOString(),
                        location_id: yard,
                        reason_code: kind.toUpperCase(),
                        reason_narrative: 'Cents proof',
                    }, {
                        order: order.recordId,
                        ...(from ? { supersedes: from.receipt } : {}),
                    });
                    await world.create('goods_receipt_line', {
                        line_number: '1',
                        item_id: item,
                        quantity: stated,
                        unit_id: 'EA',
                        cost_status: `${ns}:option.goods_receipt_line_cost_status_known`,
                        unit_cost: cost,
                        currency: 'CAD',
                        reversal_of_movement_id: from?.movement ?? null,
                    }, { receipt: receipt.recordId, order_line: line.recordId });
                    await world.invoke(kind === 'initial'
                        ? 'goods_receipt_post'
                        : 'goods_receipt_return', {
                        recordId: receipt.recordId,
                        expectedRevision: receipt.revision,
                    });
                    return receipt.recordId;
                };
                const receipt = await document('initial', quantity);
                const movement = (await admin.query(`SELECT record_id::text AS id FROM ${u.table('inventory_movement')} WHERE ${(0, goods_receipt_js_1.quoteReceiptIdentifier)((0, goods_receipt_js_1.receiptColumn)(movements, 'inventory_movement_source_id'))}=$1`, [receipt])).rows[0].id;
                return () => document('supplier_return', '-1', { receipt, movement });
            };
            const value = async (item) => {
                const read = await world.runtime.entry.run({ headers: { cookie: 'northstar-demo-actor=manager' } }, (view) => {
                    const query = (0, semantic_query_gateway_js_1.registeredSemanticQueryFromPinnedView)(view, `${ns}:query.inventory_value_get`);
                    return world.runtime.queryGateway.invoke(view, {
                        schemaVersion: semantic_query_gateway_js_1.SEMANTIC_QUERY_REQUEST_VERSION,
                        queryId: query.queryId,
                        arguments: {
                            recordId: item,
                            includeArchived: false,
                            [query.legalEntityScope.operand.parameterId]: agent_world_js_1.COMPANY,
                        },
                    });
                });
                const { values } = read.records[0];
                return ['on_hand', 'inventory_value'].map((name) => values[`${ns}:metric.${name}`]);
            };
            const [alone, beside] = [
                await costed.newItem(),
                await costed.newItem(),
            ];
            const oneBack = await buy(alone, '3', '3.3333');
            strict_1.default.deepEqual(await value(alone), ['3', 'CAD 10.00']);
            for (let n = 0; n < 3; n++)
                await oneBack();
            strict_1.default.deepEqual(await value(alone), ['0', '0.00'], 'a cent stayed on goods that all went back');
            await buy(beside, '5', '4');
            const besideBack = await buy(beside, '3', '3.3333');
            for (let n = 0; n < 3; n++)
                await besideBack();
            strict_1.default.deepEqual(await value(beside), ['5', 'CAD 20.00'], 'a cent stayed on goods that all went back');
        }
        finally {
            await admin.end();
            await world.close();
        }
    });
});
