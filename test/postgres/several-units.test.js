"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-158 (estimate 470 s)
/**
 * SEVERAL-UNITS-1 on PostgreSQL: one order with a line for each unit, in one
 * world: the units, their money, and the locks two writers of it take.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importDefault(require("node:test"));
const proof_hire_stock_js_1 = require("../helpers/proof-hire-stock.js");
const proof_world_js_1 = require("../helpers/proof-world.js");
const several_units_js_1 = require("../helpers/several-units.js");
const several_units_locks_js_1 = require("../helpers/several-units-locks.js");
const several_units_money_js_1 = require("../helpers/several-units-money.js");
(0, node_test_1.default)('one order, a unit on each line', { timeout: 900_000 }, async (t) => {
    await (0, proof_world_js_1.withProofWorld)('several-units', [...several_units_js_1.UNIT_STEPS, several_units_js_1.price], async (w) => {
        const s = await (0, several_units_js_1.severalUnits)(w);
        const [p1, p2, p3] = s.pumps;
        const alder = await w.party('Alder');
        const one = await s.order(alder);
        const a = await one.unit('2027-06-01T09:00', '2027-06-04T09:00');
        const b = await one.unit('2027-06-01T09:00', '2027-06-06T09:00');
        await t.test('two units of one order are booked, each its own', async () => {
            await w.clock('2027-05-31T09:00');
            await one.move('agree');
            for (const [unit, pump] of [
                [a, p1],
                [b, p2],
            ]) {
                await unit.move('agree');
                await unit.hold(pump);
                await unit.confirm();
            }
            strict_1.default.equal(await s.pieces(), '3/0');
        });
        await t.test('out together, one back early, the other stays', async () => {
            await w.clock('2027-06-01T09:00');
            await a.out();
            await b.out();
            strict_1.default.equal(await s.pieces(), '1/2');
            await w.clock('2027-06-04T09:00');
            await a.back();
            strict_1.default.equal(await s.pieces(), '2/1');
        });
        await t.test('the other is exchanged on its own line', async () => {
            await b.exchange(p3);
            strict_1.default.equal(await s.pieces(), '2/1');
        });
        await t.test('the order cannot close while one unit is out', async () => {
            strict_1.default.match(await (0, proof_hire_stock_js_1.refusal)(one.move('close')), /MODULE_MOVE_BOOKINGS_OPEN .*open booking: Pump \(in use\)/u);
            strict_1.default.equal(await w.state(several_units_js_1.ORDER, one.id), 'agreed');
            await w.clock('2027-06-06T09:00');
            await b.back();
            strict_1.default.equal(await s.pieces(), '3/0');
            await one.move('close');
            strict_1.default.equal(await w.state(several_units_js_1.ORDER, one.id), 'closed');
        });
        await t.test('the money of two units', (own) => (0, several_units_money_js_1.unitMoney)(own, w));
        await t.test('two writers of one order', (own) => (0, several_units_locks_js_1.unitLocks)(own, w));
    });
});
