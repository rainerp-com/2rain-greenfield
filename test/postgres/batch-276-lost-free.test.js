"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-688 (estimate 200 s)
/**
 * BATCH-276, LOST-UNIT-2: a loss the company does not charge. The action adds no
 * line, so "Bill losses" finds nothing, and what it issues is the invoice its
 * charges made. By hand: out ten days ago at 09:00 and lost three days ago is a
 * week, 400.00, a started day, 100.00, and the delivery, 25.00: 525.00. The undo
 * finds that invoice by the charges alone and voids it.
 */
require("../helpers/use-orders-design.js");
const strict_1 = __importDefault(require("node:assert/strict"));
const node_crypto_1 = require("node:crypto");
const node_test_1 = __importDefault(require("node:test"));
const booking_edges_world_js_1 = require("../helpers/booking-edges-world.js");
const lost_beside_steps_js_1 = require("../helpers/lost-beside-steps.js");
const lost_unit_world_js_1 = require("../helpers/lost-unit-world.js");
const three_in_one_setup_js_1 = require("../helpers/three-in-one-setup.js");
const ORDER = three_in_one_setup_js_1.TYPES.rental;
const FREE = (0, booking_edges_world_js_1.op)(`${ORDER}_action_lost_at_no_charge`);
const BACK = (0, booking_edges_world_js_1.op)(`${ORDER}_action_undo_lost_at_no_charge`);
(0, node_test_1.default)('a loss that is not charged bills the rent alone, once, and its undo voids that invoice', { timeout: 900_000 }, async (t) => {
    const w = await (0, lost_unit_world_js_1.lostWorld)('batch-276-lost-free', {
        bare: true,
        steps: lost_beside_steps_js_1.LOST_FREE_STEPS,
    });
    t.after(() => w.admin.end());
    await w.receive(['9400']);
    const unit = await w.unit('F-1');
    const order = await w.out('Order 1', unit, 10);
    const entries = (await w.journal()).length;
    const lines = async () => (await w.journal()).slice(entries).map((entry) => entry.lines);
    const key = (0, node_crypto_1.randomUUID)();
    const reviewed = await w.review(FREE, order, w.lostOn(w.day(-3)));
    strict_1.default.ok(reviewed.grant, w.said(reviewed));
    strict_1.default.equal((await w.confirm(FREE, reviewed, key)).outcome, 'succeeded', 'the loss is not taken');
    const [bill, ...more] = await w.bills();
    strict_1.default.deepEqual(more, []);
    strict_1.default.equal(bill.state, 'open');
    // The week, the started day and the delivery; no line is of the unit.
    strict_1.default.deepEqual(bill.lines.map(({ amount }) => Number(amount)), [400, 100, 25]);
    strict_1.default.deepEqual(await lines(), [['1100 D 52500', '4000 C 52500']]);
    // The same press sent again is answered as it was: nothing is billed twice.
    strict_1.default.equal((await w.confirm(FREE, reviewed, key)).outcome, 'succeeded');
    strict_1.default.deepEqual((await w.bills()).map(({ id }) => id), [bill.id]);
    strict_1.default.equal((await lines()).length, 1);
    const back = await w.review(BACK, order);
    strict_1.default.ok(back.grant, w.said(back));
    strict_1.default.equal((await w.confirm(BACK, back)).outcome, 'succeeded');
    strict_1.default.deepEqual((await w.bills()).map(({ id, state }) => [id, state]), [[bill.id, 'void']]);
    strict_1.default.deepEqual(await lines(), [
        ['1100 D 52500', '4000 C 52500'],
        ['1100 C 52500', '4000 D 52500'],
    ]);
    strict_1.default.equal(await w.state(three_in_one_setup_js_1.TYPES.unit, unit), 'available');
    strict_1.default.equal((await w.booking(order)).state, 'inUse');
});
