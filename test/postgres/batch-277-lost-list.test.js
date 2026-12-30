"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-697 (estimate 420 s)
/**
 * BATCH-277: PICK-LIST-1 beside LOST-UNIT-2. A machine is lost while a later
 * order has booked it: nobody is sent to fetch it, and that order does not
 * vanish from the list, which says that another one must be chosen. Its line
 * books a machine of its own and has no name: it is called by its first words.
 */
require("../helpers/use-orders-design.js");
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importDefault(require("node:test"));
const batch_277_list_js_1 = require("../helpers/batch-277-list.js");
const lost_of_several_steps_js_1 = require("../helpers/lost-of-several-steps.js");
const lost_of_several_js_1 = require("../helpers/lost-of-several.js");
const lost_unit_world_js_1 = require("../helpers/lost-unit-world.js");
const proof_world_js_1 = require("../helpers/proof-world.js");
const several_units_steps_js_1 = require("../helpers/several-units-steps.js");
(0, node_test_1.default)('BATCH-277: a lost machine that a later order booked', { timeout: 900_000 }, async () => (0, proof_world_js_1.withProofWorld)('batch-277-lost-list', lost_of_several_steps_js_1.LOST_OF_SEVERAL, async (w) => {
    const now = () => w.clock(Date.now());
    const start = (0, lost_unit_world_js_1.at)(-3);
    const later = (0, lost_unit_world_js_1.at)(10);
    await now();
    const l = await (0, lost_of_several_js_1.lostOfSeveral)(w);
    const [p1] = l.pumps;
    await w.edit(several_units_steps_js_1.PUMP, p1, { replacement_price: '9400' });
    const first = await l.order(await w.party('Birk'));
    const early = await first.unit(start, (0, lost_unit_world_js_1.at)(3));
    await w.publish(several_units_steps_js_1.UNIT, early.line, several_units_steps_js_1.RULE, {
        day: '90',
        week: '630',
        fourWeek: '2520',
    });
    await first.move('agree');
    await early.move('agree');
    // Only the hold itself is made on that day: the clock goes on.
    await w.clock(start);
    await early.hold(p1);
    await early.confirm();
    await now();
    await early.out(new Date((0, proof_world_js_1.at)(start)).toISOString());
    await now();
    const second = await l.order(await w.party('Cedar'));
    const next = await second.unit(later, (0, lost_unit_world_js_1.at)(12));
    await second.move('agree');
    await next.move('agree');
    await next.hold(p1);
    await next.confirm();
    const list = await (0, batch_277_list_js_1.listOfLines)(w, later.slice(0, 10));
    const booked = [['Depot (DEPOT)', 'P-1', next.line, null]];
    strict_1.default.deepEqual(await list.units(), booked);
    await l.report(early.line, (0, lost_unit_world_js_1.at)(-1).slice(0, 10));
    const lost = [
        [null, 'The booked one is lost, choose another', next.line, 'lost'],
    ];
    for (const place of [null, l.depot, l.outAt])
        strict_1.default.deepEqual(await list.units(place), lost);
    const page = await list.page();
    strict_1.default.match(page, /The booked one is lost, choose another Unit 1/u);
    strict_1.default.doesNotMatch(page, /P-1|Nothing is to be taken/u);
    await l.undo(early.line);
    strict_1.default.deepEqual(await list.units(), booked);
}));
