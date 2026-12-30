"use strict";
var __createBinding = (this && this.__createBinding) || (Object.create ? (function(o, m, k, k2) {
    if (k2 === undefined) k2 = k;
    var desc = Object.getOwnPropertyDescriptor(m, k);
    if (!desc || ("get" in desc ? !m.__esModule : desc.writable || desc.configurable)) {
      desc = { enumerable: true, get: function() { return m[k]; } };
    }
    Object.defineProperty(o, k2, desc);
}) : (function(o, m, k, k2) {
    if (k2 === undefined) k2 = k;
    o[k2] = m[k];
}));
var __setModuleDefault = (this && this.__setModuleDefault) || (Object.create ? (function(o, v) {
    Object.defineProperty(o, "default", { enumerable: true, value: v });
}) : function(o, v) {
    o["default"] = v;
});
var __importStar = (this && this.__importStar) || (function () {
    var ownKeys = function(o) {
        ownKeys = Object.getOwnPropertyNames || function (o) {
            var ar = [];
            for (var k in o) if (Object.prototype.hasOwnProperty.call(o, k)) ar[ar.length] = k;
            return ar;
        };
        return ownKeys(o);
    };
    return function (mod) {
        if (mod && mod.__esModule) return mod;
        var result = {};
        if (mod != null) for (var k = ownKeys(mod), i = 0; i < k.length; i++) if (k[i] !== "default") __createBinding(result, mod, k[i]);
        __setModuleDefault(result, mod);
        return result;
    };
})();
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-358 (estimate 329 s)
/**
 * GREEN-TAG-1: the returned-unit company with its units in stock, as its
 * owner designed it, without a browser. A return whose check is refused takes
 * its stock movement back with it; the assistant names the movement before the
 * yes; and it asks for no second connection while it holds one.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_crypto_1 = require("node:crypto");
const node_test_1 = __importStar(require("node:test"));
const booking_edges_world_js_1 = require("../helpers/booking-edges-world.js");
const returned_unit_setup_js_1 = require("../helpers/returned-unit-setup.js");
const pool_of_one_js_1 = require("../helpers/pool-of-one.js");
const returned_unit_stocked_js_1 = require("../helpers/returned-unit-stocked.js");
const returned_unit_world_js_1 = require("../helpers/returned-unit-world.js");
let opened;
const shared = () => (opened ??= (0, returned_unit_world_js_1.returnedUnitWorld)('returned-unit-stock', (0, booking_edges_world_js_1.edgesRelease)([], undefined, undefined, (0, returned_unit_setup_js_1.composeReturnedUnit)())));
(0, node_test_1.after)(async () => {
    await (await opened)?.world.close().catch(() => undefined);
});
/** A stocked unit of a kind with two questions, out with a customer. */
const out = async (code, from = 10) => (0, returned_unit_stocked_js_1.stockedRental)(await shared(), code, from);
(0, node_test_1.default)('a return whose check is refused leaves the unit out, in the booking and in stock', async () => {
    const { w, make, unit, name, stock, away, later, rental, booking } = await out('K1');
    const { CHECK, TYPES } = w;
    for (const permission of [
        `${CHECK}_create`,
        `${CHECK}_lines_create`,
        `${CHECK}_action_start_check`,
    ]) {
        const refused = await w.without(permission, () => later(() => w.press(rental, 'return', booking)).then(() => 'recorded', (error) => error.message));
        strict_1.default.match(refused, /^Return Fleet unit was not recorded, because /u);
        strict_1.default.deepEqual(await stock(), away, 'the stock came back although the return was refused');
        strict_1.default.equal(await w.state(TYPES.unit, unit), 'available');
        strict_1.default.equal((await w.named(CHECK, name)).length, 0);
    }
    strict_1.default.ok((await later(() => w.press(rental, 'return', booking))).opened);
    strict_1.default.deepEqual(await stock(), { [make.place]: 1 });
});
(0, node_test_1.default)('the assistant names what moves in stock before the yes, and moves it once', async () => {
    const { w, make, unit, name, stock, later, rental } = await out('K2');
    const { CHECK, TYPES } = w;
    const plan = await w.asked(TYPES.rental, rental, (0, booking_edges_world_js_1.op)(`${TYPES.rental}_unit_return`));
    strict_1.default.match(plan.shown[0]?.steps[0]?.effect ?? JSON.stringify(plan.plan), /^returns Loader K2; 1 EA of Item SKU-K2 moves from Place OUT-K2 to Place IN-K2 in stock\. The same confirmation also opens one unit checks record, with its lines\./u);
    const done = await later(plan.run);
    strict_1.default.equal(done.steps[0].outcome, 'succeeded', JSON.stringify(done));
    await plan.run();
    strict_1.default.deepEqual(await stock(), { [make.place]: 1 });
    strict_1.default.equal(await w.state(TYPES.unit, unit), 'in_repair');
    strict_1.default.equal((await w.named(CHECK, name)).length, 1);
});
(0, node_test_1.default)('a return with a stated time asks for no second connection, alone or six at once', async () => {
    const hires = [];
    for (const code of ['P1', 'P2', 'P3', 'P4', 'P5', 'P6', 'P7'])
        // Handed over at this moment, by the real clock.
        hires.push(await out(code, -5));
    const stated = new Date().toISOString();
    const { w } = hires[0];
    const back = async ({ rental, booking }) => {
        const { revision } = await w.world.read(w.TYPES.rental, rental);
        return () => w.press(rental, 'return', booking, (0, node_crypto_1.randomUUID)(), revision, stated);
    };
    const presses = [];
    for (const hire of hires)
        presses.push(await back(hire));
    const [alone, ...others] = presses;
    const first = await (0, pool_of_one_js_1.onPoolOfOne)('Return with a stated time', alone);
    strict_1.default.ok(first.opened);
    const six = await (0, pool_of_one_js_1.pressedTogether)('six returns at one moment', () => others.map((press) => press()));
    strict_1.default.equal(new Set(six.map((one) => one.opened)).size, 6);
    for (const { make, unit, name, stock } of hires) {
        strict_1.default.deepEqual(await stock(), { [make.place]: 1 });
        strict_1.default.equal(await w.state(w.TYPES.unit, unit), 'in_repair');
        strict_1.default.equal((await w.named(w.CHECK, name)).length, 1);
    }
});
