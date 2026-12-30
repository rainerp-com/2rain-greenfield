"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-715 (estimate 510 s)
/**
 * BATCH-277: KIND-COUNT-1 beside MOVE-IN-BOOKS-1 and PICK-LIST-1, where some of
 * a kind are asked for and nobody said which. Goods of the same item on the
 * list of the day say that Take may be refused; a transfer is refused with that
 * reason; and a machine that is given to another shop leaves nobody refused,
 * but the hire that is now short is named. Machines are a test case only.
 */
require("../helpers/use-orders-design.js");
const strict_1 = __importDefault(require("node:assert/strict"));
const node_crypto_1 = require("node:crypto");
const node_test_1 = __importDefault(require("node:test"));
const agent_world_js_1 = require("../agent/agent-world.js");
const batch_277_kind_steps_js_1 = require("../helpers/batch-277-kind-steps.js");
const daily_stock_world_js_1 = require("../helpers/daily-stock-world.js");
const kind_count_steps_js_1 = require("../helpers/kind-count-steps.js");
const kind_count_world_js_1 = require("../helpers/kind-count-world.js");
const lost_of_several_steps_js_1 = require("../helpers/lost-of-several-steps.js");
const proof_world_js_1 = require("../helpers/proof-world.js");
const several_units_steps_js_1 = require("../helpers/several-units-steps.js");
const manager = { headers: { cookie: 'northstar-demo-actor=manager' } };
(0, node_test_1.default)('BATCH-277: asked for by kind, the goods on the list and a transfer', { timeout: 900_000 }, (t) => (0, proof_world_js_1.withProofWorld)('batch-277-kind-places', batch_277_kind_steps_js_1.LOST_AND_MOVED, async (w) => {
    const y = await (0, kind_count_world_js_1.kindYard)(w);
    const { runtime } = w.app;
    const { tenantId, environmentId } = runtime.identity;
    const scope = { tenantId, environmentId };
    await (0, daily_stock_world_js_1.openDailyStock)(w.pool, scope, ['pickList']);
    await (0, daily_stock_world_js_1.managerIsOwner)({ app: w.app }, w.pool, scope);
    const { dailyStock } = runtime;
    const as = (work) => runtime.entry.run(manager, (view) => work(view));
    strict_1.default.equal(await as((view) => dailyStock.setPart(view, {
        company: agent_world_js_1.COMPANY,
        part: 'pickList',
        itemId: null,
        on: true,
    })), null);
    strict_1.default.equal(await as((view) => dailyStock.sheet.setSource(view, agent_world_js_1.COMPANY, {
        entityId: (0, proof_world_js_1.entity)(several_units_steps_js_1.ORDER),
        stages: [`${proof_world_js_1.N}state.${several_units_steps_js_1.ORDER}_agreed`],
        dayField: null,
        unitPlaces: {},
    }, true)), null);
    /** Goods on the list of the day: [what, how many, how many there]. */
    const goods = async () => {
        const read = await as((view) => dailyStock.sheet.sheet(view, agent_world_js_1.COMPANY, {
            from: kind_count_world_js_1.FROM.slice(0, 10),
            to: kind_count_world_js_1.FROM.slice(0, 10),
            undated: true,
        }));
        strict_1.default.ok(!('withheld' in read), JSON.stringify(read));
        return read.groups.flatMap((group) => group.items.map((item) => [item.what, item.needed, item.there]));
    };
    const sale = await y.order(await w.party('Sale'));
    await w.create(lost_of_several_steps_js_1.LOSS, {
        line_number: '1',
        what: 'One pump',
        quantity: '1',
        unit: 'EA',
        charge: '10',
    }, { parent: sale.id, product: y.item, location: y.depot });
    await sale.move('agree');
    const alder = await y.lineOf('Alder');
    await t.test('the list of the day says so at the item', async () => {
        const [[before, needed, there]] = (await goods());
        strict_1.default.doesNotMatch(before, /asked for by kind/u);
        strict_1.default.deepEqual([needed, there], ['1', '3']);
        strict_1.default.equal(await alder.asks.hold('3'), 'succeeded');
        strict_1.default.equal(await alder.asks.confirm(), 'succeeded');
        strict_1.default.deepEqual(await goods(), [
            [
                `${before}, some are asked for by kind, so Take may be refused`,
                '1',
                '3',
            ],
        ]);
    });
    await t.test('a transfer is refused, and says why', async () => {
        const said = await y.slip('1');
        strict_1.default.match(said, /asks for things of this kind without saying which ones/u);
        strict_1.default.equal(await y.pieces(), '3/0');
        strict_1.default.equal(await y.short(y.kind), null);
    });
}));
(0, node_test_1.default)('BATCH-277: a machine given to another shop, and who is short', { timeout: 900_000 }, () => (0, proof_world_js_1.withProofWorld)('batch-277-kind-shops', [...batch_277_kind_steps_js_1.LOST_AND_MOVED, ...kind_count_steps_js_1.SHOPS], async (w) => {
    const y = await (0, kind_count_world_js_1.kindYard)(w);
    const [p1, p2] = y.pumps;
    for (const pump of y.pumps)
        await w.edit(several_units_steps_js_1.PUMP, pump, { shop: 'North' });
    const alder = await y.lineOf('Alder', kind_count_world_js_1.FROM, kind_count_world_js_1.TO, 'North');
    strict_1.default.equal(await alder.asks.hold('2'), 'succeeded');
    strict_1.default.equal(await alder.asks.confirm(), 'succeeded');
    // One is free: it goes to the South in the books, then on its record.
    strict_1.default.equal(await y.free(kind_count_world_js_1.FROM, kind_count_world_js_1.TO, undefined, alder.unit.line), 1);
    const yard = await w.create('location', {
        code: 'SOUTH',
        name: 'South yard',
        type: `${proof_world_js_1.N}option.warehouse`,
    });
    await transfer(w, y, yard);
    const south = async (pump) => {
        strict_1.default.equal(await (0, batch_277_kind_steps_js_1.keptElsewhere)(w, pump, yard), 'succeeded');
        await w.edit(several_units_steps_js_1.PUMP, pump, { shop: 'South' });
    };
    await south(p2);
    strict_1.default.equal(await y.short(y.kind), null);
    // A second one, which the hire needs. Its stock stays: refused for it.
    strict_1.default.match(await y.slip('1'), /asks for things of this kind without saying which ones/u);
    strict_1.default.match(await (0, batch_277_kind_steps_js_1.keptElsewhere)(w, p1, yard), /Its stock still stands at the old place/u);
    // Its shop alone is a word on its record: made, and the hire is named.
    await w.edit(several_units_steps_js_1.PUMP, p1, { shop: 'South' });
    strict_1.default.deepEqual((await y.short(y.kind))?.lines.map((one) => [
        one.by.recordId,
        one.missing,
    ]), [[alder.unit.line, 1]]);
}));
/** One piece from the depot to another yard. */
async function transfer(w, y, to) {
    const recordId = (0, node_crypto_1.randomUUID)();
    const stamp = new Date().toISOString();
    await w.world.create('inventory_transaction', {
        actor_id: 'batch-277',
        recorded_at: stamp,
        source_id: recordId,
        source_type: 'inventoryTransaction',
        state: `${proof_world_js_1.N}option.inventory_transaction_state_draft`,
        effective_at: stamp,
        reason_code: 'MOVE',
        reason_narrative: 'To the South',
        type: `${proof_world_js_1.N}option.inventory_transaction_type_transfer`,
    }, {}, recordId);
    await w.world.create('inventory_transaction_line', {
        from_location_id: y.depot,
        to_location_id: to,
        item_id: y.item,
        line_number: '1',
        quantity: '1',
        unit_id: 'EA',
    }, { transaction: recordId });
    await w.press('inventory_transaction_post', {
        recordId,
        expectedRevision: await w.revision('inventory_transaction', recordId),
    });
}
