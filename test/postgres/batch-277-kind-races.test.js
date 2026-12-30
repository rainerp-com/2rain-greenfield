"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-716 (estimate 340 s)
/**
 * BATCH-277: KIND-COUNT-1 beside LOST-UNIT-2, the one order of locks. A list of
 * steps that ends or takes back the use of one machine takes the row of its
 * kind before it holds any stock, as the hand-over of another machine of that
 * kind does by its own button. Both let go at the same moment: nobody is ended
 * by the database, and each is done once. Machines are a test case only.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importDefault(require("node:test"));
const batch_277_kind_steps_js_1 = require("../helpers/batch-277-kind-steps.js");
const billing_drafts_world_js_1 = require("../helpers/billing-drafts-world.js");
const kind_count_world_js_1 = require("../helpers/kind-count-world.js");
const lost_of_several_js_1 = require("../helpers/lost-of-several.js");
const lost_of_several_steps_js_1 = require("../helpers/lost-of-several-steps.js");
const lost_unit_world_js_1 = require("../helpers/lost-unit-world.js");
const proof_world_js_1 = require("../helpers/proof-world.js");
const several_units_steps_js_1 = require("../helpers/several-units-steps.js");
(0, node_test_1.default)('BATCH-277: a list beside a button, on two machines of one kind', { timeout: 900_000 }, (t) => (0, proof_world_js_1.withProofWorld)('batch-277-kind-races', batch_277_kind_steps_js_1.LOST_AND_MOVED, async (w) => {
    const start = (0, lost_unit_world_js_1.at)(-3);
    const now = () => w.clock(Date.now());
    await w.clock(start);
    const y = await (0, kind_count_world_js_1.kindYard)(w, '', {
        since: new Date(Date.now() - 6 * 86_400_000).toISOString(),
    });
    const [p1] = y.pumps;
    const l = await (0, lost_of_several_js_1.lostOfSeveral)(w, '-B');
    // Of the same kind and another item: no key of its stock is shared, so
    // only the kind's row brings the two in one order.
    const other = l.pumps[0];
    strict_1.default.equal(await y.belongs('add', y.kind, other), 'succeeded');
    await w.edit(several_units_steps_js_1.PUMP, p1, { replacement_price: '9400' });
    const draft = await (await y.order(await w.party('Ash'))).unit(start, (0, lost_unit_world_js_1.at)(3));
    await w.publish(several_units_steps_js_1.UNIT, draft.line, several_units_steps_js_1.RULE, {
        day: '90',
        week: '630',
        fourWeek: '2520',
    });
    await w.clock(start);
    const alder = await y.lineOf('Alder', start, (0, lost_unit_world_js_1.at)(3));
    const birk = await y.lineOf('Birk', start, (0, lost_unit_world_js_1.at)(3));
    for (const [one, pump] of [
        [alder, p1],
        [birk, other],
    ]) {
        await one.order.move('agree');
        await one.unit.hold(pump);
        await one.unit.confirm();
    }
    await now();
    await alder.unit.out(new Date((0, proof_world_js_1.at)(start)).toISOString());
    await now();
    strict_1.default.equal(await y.pieces(), '2/1');
    const button = (step) => () => (0, billing_drafts_world_js_1.outcome)(y.handOver(birk.unit.line, step));
    await t.test('one reported lost, another handed over', async () => {
        const reviewed = await l.review(lost_of_several_steps_js_1.REPORT, alder.unit.line, l.lostOn((0, lost_unit_world_js_1.at)(-1).slice(0, 10)));
        strict_1.default.ok(reviewed.grant, l.said(reviewed));
        const before = await (0, lost_of_several_js_1.deadlocks)(w);
        const said = await (0, kind_count_world_js_1.atOnce)(w, y.kind, [
            button('start'),
            () => (0, billing_drafts_world_js_1.outcome)(l.confirm(lost_of_several_steps_js_1.REPORT, reviewed)),
        ]);
        strict_1.default.deepEqual(said, ['succeeded', 'succeeded']);
        strict_1.default.equal(await (0, lost_of_several_js_1.deadlocks)(w), before);
        strict_1.default.equal(await w.state(several_units_steps_js_1.UNIT, alder.unit.line), 'lost');
        strict_1.default.equal((await y.live(birk.unit.line, several_units_steps_js_1.SLOT))?.state, 'inUse');
        // One is out and one is gone.
        strict_1.default.deepEqual([await y.pieces(), await l.pieces()], ['2/0', '19/1']);
        strict_1.default.equal(await y.free((0, lost_unit_world_js_1.at)(30), (0, lost_unit_world_js_1.at)(32)), 3);
    });
    await t.test('the loss taken back, the other brought back', async () => {
        await now();
        const reviewed = await l.review(lost_of_several_steps_js_1.UNDO, alder.unit.line);
        strict_1.default.ok(reviewed.grant, l.said(reviewed));
        const before = await (0, lost_of_several_js_1.deadlocks)(w);
        const said = await (0, kind_count_world_js_1.atOnce)(w, y.kind, [
            button('return'),
            () => (0, billing_drafts_world_js_1.outcome)(l.confirm(lost_of_several_steps_js_1.UNDO, reviewed)),
        ]);
        strict_1.default.deepEqual(said, ['succeeded', 'succeeded']);
        strict_1.default.equal(await (0, lost_of_several_js_1.deadlocks)(w), before);
        strict_1.default.equal(await w.state(several_units_steps_js_1.UNIT, alder.unit.line), 'agreed');
        strict_1.default.equal(await y.live(birk.unit.line, several_units_steps_js_1.SLOT), undefined);
        strict_1.default.deepEqual([await y.pieces(), await l.pieces()], ['2/1', '20/0']);
        strict_1.default.equal(await y.free((0, lost_unit_world_js_1.at)(30), (0, lost_unit_world_js_1.at)(32)), 4);
    });
    await t.test('all are asked for, then one is lost: who is short', async () => {
        await now();
        const later = [(0, lost_unit_world_js_1.at)(30), (0, lost_unit_world_js_1.at)(32)];
        const cedar = await y.lineOf('Cedar', ...later);
        strict_1.default.equal(await cedar.asks.hold('4', ...later), 'succeeded');
        strict_1.default.equal(await cedar.asks.confirm(), 'succeeded');
        strict_1.default.equal(await y.short(y.kind), null);
        // It is gone, whoever asked for it: the loss is never refused.
        await l.report(alder.unit.line, (0, lost_unit_world_js_1.at)(-1).slice(0, 10));
        strict_1.default.deepEqual((await y.short(y.kind))?.lines.map((one) => [
            one.by.recordId,
            one.asked,
            one.missing,
        ]), [[cedar.unit.line, 4, 1]]);
        await l.undo(alder.unit.line);
        await now();
        strict_1.default.equal(await y.short(y.kind), null);
    });
}));
