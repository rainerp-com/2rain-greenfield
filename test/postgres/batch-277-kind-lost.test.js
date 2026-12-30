"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-714 (estimate 400 s)
/**
 * BATCH-277: KIND-COUNT-1 beside LOST-UNIT-2 and MOVE-IN-BOOKS-1. One of the
 * kind that was reported lost is not free, whatever days are asked, and is
 * again once that is taken back. One that was moved to the other yard counts
 * there as soon as its record says so. Machines are a test case only.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_crypto_1 = require("node:crypto");
const node_test_1 = __importDefault(require("node:test"));
const batch_277_kind_steps_js_1 = require("../helpers/batch-277-kind-steps.js");
const kind_count_world_js_1 = require("../helpers/kind-count-world.js");
const lost_of_several_js_1 = require("../helpers/lost-of-several.js");
const lost_unit_world_js_1 = require("../helpers/lost-unit-world.js");
const several_units_steps_js_1 = require("../helpers/several-units-steps.js");
const proof_world_js_1 = require("../helpers/proof-world.js");
(0, node_test_1.default)('BATCH-277: a lost one of the kind, and one at the other yard', {
    timeout: 900_000,
}, async (t) => (0, proof_world_js_1.withProofWorld)('batch-277-kind-lost', batch_277_kind_steps_js_1.LOST_AND_MOVED, async (w) => {
    const day = (days) => (0, lost_unit_world_js_1.at)(days).slice(0, 10);
    const now = () => w.clock(Date.now());
    const start = (0, lost_unit_world_js_1.at)(-3);
    // The pumps join their kind on that day; a hold is never older than that.
    await w.clock(start);
    const y = await (0, kind_count_world_js_1.kindYard)(w, '', {
        since: new Date(Date.now() - 6 * 86_400_000).toISOString(),
    });
    const [p1, p2] = y.pumps;
    const l = await (0, lost_of_several_js_1.lostOfSeveral)(w, '-B');
    const later = [(0, lost_unit_world_js_1.at)(30), (0, lost_unit_world_js_1.at)(32)];
    const free = () => y.free(...later);
    strict_1.default.equal(await free(), 3);
    await w.edit(several_units_steps_js_1.PUMP, p1, { replacement_price: '9400' });
    // The price of a day is published on a line that is not agreed yet.
    const draft = await (await y.order(await w.party('Ash'))).unit(start, (0, lost_unit_world_js_1.at)(3));
    await w.publish(several_units_steps_js_1.UNIT, draft.line, several_units_steps_js_1.RULE, {
        day: '90',
        week: '630',
        fourWeek: '2520',
    });
    const alder = await y.lineOf('Alder', start, (0, lost_unit_world_js_1.at)(3));
    await alder.order.move('agree');
    // Only the hold itself is made on that day: the clock goes on.
    await w.clock(start);
    await alder.unit.hold(p1);
    await alder.unit.confirm();
    await now();
    await alder.unit.out(new Date((0, proof_world_js_1.at)(start)).toISOString());
    await now();
    strict_1.default.equal(await y.pieces(), '2/1');
    strict_1.default.equal(await free(), 3, 'one that is out is back by then');
    const birk = await y.lineOf('Birk', ...later);
    await t.test('lost: two are free, and three are refused', async () => {
        await l.report(alder.unit.line, day(-1));
        strict_1.default.equal(await y.pieces(), '2/0');
        strict_1.default.equal(await free(), 2);
        strict_1.default.match(await birk.asks.hold('3', ...later), /booking\.classCapacityTaken/u);
        strict_1.default.equal(await birk.asks.hold('2', ...later), 'succeeded');
        strict_1.default.equal(await free(), 0);
        strict_1.default.equal(await y.short(y.kind), null, 'both are there');
        await strict_1.default.notEqual(await birk.asks.choose(p1), 'succeeded');
        strict_1.default.equal(await birk.asks.cancel(), 'succeeded');
        strict_1.default.equal(await free(), 2);
    });
    await t.test('taken back: three are free again', async () => {
        await l.undo(alder.unit.line);
        await now();
        strict_1.default.equal(await y.pieces(), '2/1');
        strict_1.default.equal(await free(), 3);
    });
    await t.test('moved to the other yard: it counts there', async () => {
        const yard = await w.create('location', {
            code: 'YARD2',
            name: 'Second yard',
            type: `${proof_world_js_1.N}option.warehouse`,
        });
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
            reason_narrative: 'To the second yard',
            type: `${proof_world_js_1.N}option.inventory_transaction_type_transfer`,
        }, {}, recordId);
        await w.world.create('inventory_transaction_line', {
            from_location_id: y.depot,
            to_location_id: yard,
            item_id: y.item,
            line_number: '1',
            quantity: '1',
            unit_id: 'EA',
        }, { transaction: recordId });
        await w.press('inventory_transaction_post', {
            recordId,
            expectedRevision: await w.revision('inventory_transaction', recordId),
        });
        // P-2 and P-3 are still written down at the depot, where one piece lies.
        strict_1.default.equal(await free(), 2);
        strict_1.default.equal(await (0, batch_277_kind_steps_js_1.keptElsewhere)(w, p2, yard), 'succeeded');
        strict_1.default.equal(await free(), 3);
        strict_1.default.equal(await birk.asks.hold('3', ...later), 'succeeded');
        strict_1.default.equal(await birk.asks.confirm(), 'succeeded');
        strict_1.default.equal(await y.short(y.kind), null);
        // The one at the second yard can be the one they get.
        strict_1.default.equal(await birk.asks.choose(p2), 'succeeded');
        strict_1.default.equal(await free(), 0);
    });
}));
