"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-528 (estimate 257 s)
/**
 * BATCH-264, asked by the review of LEDGER-ENTRIES-2: its undo of a press with
 * two entries, after a REAL merge of the part that was sold into another one.
 * In a file of its own, so no control of `mirror-undo.test.ts` changes.
 */
require("../helpers/use-orders-design.js");
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importDefault(require("node:test"));
const agent_world_js_1 = require("../agent/agent-world.js");
const mirror_undo_world_js_1 = require("../helpers/mirror-undo-world.js");
(0, node_test_1.default)('the part was merged into another one after the sale, by a person: one press undoes both entries and puts the goods into the part that stayed', async () => {
    const s = await (0, mirror_undo_world_js_1.mirrorUndoWorld)('mirror-undo-merged', true);
    const old = await s.buyOne('UNIT-OLD');
    const id = await s.sell('U12', old);
    // A merge waits until the job is closed.
    strict_1.default.equal(await s
        .press('work_order', 'action_close', id, {})
        .then(() => 'done', String), 'done');
    const kept = await s.master('item', {
        [`${agent_world_js_1.NS}:field.item_sku`]: 'UNIT-NEW',
        [`${agent_world_js_1.NS}:field.item_name`]: 'Unit that stays',
    });
    const stock = async () => (await s.admin.query(`SELECT coalesce(sum(m.quantity_delta),0)::float8 AS units, coalesce(sum(k.minor_delta),0)::float8 AS cents
           FROM unnest($1::uuid[]) WITH ORDINALITY one(item,n)
           LEFT JOIN platform.inventory_movement_facts m ON m.item_id=one.item
           LEFT JOIN platform.inventory_cost_components k USING (tenant_id,environment_id,company_id,movement_id)
          GROUP BY one.n ORDER BY one.n`, [[old, kept]])).rows;
    const none = { units: 0, cents: 0 };
    strict_1.default.deepEqual(await stock(), [none, none]);
    await s.mergeParts(old, kept);
    const sold = await s.journal();
    const undo = await s.prepare('U12', id);
    strict_1.default.equal(await s.undoBoth(undo, {
        locks: (client, scope, one) => s.lock(client, scope, one, [old, kept]),
    }), 'done');
    const made = await s.lastMade();
    strict_1.default.deepEqual((await s.journal())
        .slice(sold.length)
        .map(({ reason, day, lines }) => [reason, day, lines]), [
        ['openItem.void', made, ['1100 C 1130000', '4000 D 1130000']],
        ['stock.shipmentMirror', made, ['1200 D 940000', '5000 C 940000']],
    ]);
    strict_1.default.deepEqual(await stock(), [none, { units: 1, cents: 940000 }], 'the goods came back into the part that was merged away');
    strict_1.default.deepEqual([
        await s.stateOf('invoice', undo.invoice),
        await s.stateOf('work_order_lines_stock_return', undo.back),
    ], ['void', 'returned']);
});
