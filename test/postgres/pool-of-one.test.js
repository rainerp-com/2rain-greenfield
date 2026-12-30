"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-584 (estimate 120 s)
/**
 * GENERATE-POOL-1: the shared stock and money actions, each pressed while the
 * runtime login has one connection. An action that asked for a second one
 * while its own transaction is open would stand still here; with as many
 * people as the pool has connections it would stand still for all of them.
 */
require("../helpers/use-orders-design.js");
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importDefault(require("node:test"));
const agent_world_js_1 = require("../agent/agent-world.js");
const arrange_js_1 = require("../agent/arrange.js");
const pool_of_one_js_1 = require("../helpers/pool-of-one.js");
(0, node_test_1.default)('stock and money actions take one connection at a time', { timeout: 900_000 }, async (t) => {
    await (0, agent_world_js_1.withAgentWorlds)('pool-of-one', async (worlds) => {
        const world = await worlds.fresh('actions');
        const { notebook, calgary, cascade, lethbridge } = (0, arrange_js_1.ids)();
        const lines = [{ item: notebook, quantity: '4', price: '12.5' }];
        try {
            await t.test('posting stock', async () => {
                await (0, pool_of_one_js_1.onPoolOfOne)('posting stock', () => (0, arrange_js_1.openingStock)(world, notebook, calgary, '20'));
                strict_1.default.equal(await (0, arrange_js_1.onHand)(world, notebook, calgary), 20);
            });
            await t.test('ordering, reserving and shipping', async () => {
                await (0, pool_of_one_js_1.onPoolOfOne)('placing a purchase order', () => (0, arrange_js_1.purchaseOrder)(world, cascade, lines));
                const order = await (0, pool_of_one_js_1.onPoolOfOne)('confirming a sales order', () => (0, arrange_js_1.salesOrder)(world, lethbridge, lines));
                await (0, pool_of_one_js_1.onPoolOfOne)('reserving and shipping', () => (0, arrange_js_1.ship)(world, order, notebook, '4', calgary));
                strict_1.default.equal(await (0, arrange_js_1.onHand)(world, notebook, calgary), 16);
                const posted = await (0, pool_of_one_js_1.onPoolOfOne)('posting an invoice', () => (0, arrange_js_1.invoice)(world, order.recordId));
                strict_1.default.equal(posted.total, '50');
                await (0, pool_of_one_js_1.onPoolOfOne)('posting a payment', () => (0, arrange_js_1.pay)(world, posted.recordId, posted.total));
            });
        }
        finally {
            await world.close();
        }
    });
});
