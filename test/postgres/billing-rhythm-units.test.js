"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-612 (estimate 400 s)
/**
 * RHYTHM-CUSTOMER-1 on PostgreSQL: the units of one order, and the daily run.
 * Each unit is billed as it says itself, else as its order, else as the
 * customer: 90.00 a day, 630.00 a week, 2,520.00 for 28 days.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importDefault(require("node:test"));
const index_js_1 = require("../../packages/customization/src/index.js");
const prepared_bills_js_1 = require("../helpers/prepared-bills.js");
const proof_world_js_1 = require("../helpers/proof-world.js");
const rhythm_hires_js_1 = require("../helpers/rhythm-hires.js");
const several_units_js_1 = require("../helpers/several-units.js");
const STEPS = [
    ...several_units_js_1.OPEN_STEPS.slice(0, -1),
    {
        name: 'The price rule of a unit follows the customer',
        draft: (authored) => (0, index_js_1.draftPriceRule)(authored, (0, several_units_js_1.priceOf)({ schedule: 'days28', prepared: true, rhythm: {} })),
    },
];
const [START, END] = ['2027-06-01T00:00', '2027-08-01T00:00'];
(0, node_test_1.default)('one order, one rhythm', { timeout: 1_200_000 }, async (t) => {
    await (0, proof_world_js_1.withProofWorld)('billing-rhythm-units', STEPS, async (w) => {
        const s = await (0, several_units_js_1.openOrders)(w);
        await (0, rhythm_hires_js_1.historyOnTheClock)(w);
        await w.clock('2027-05-01T09:00');
        await (0, rhythm_hires_js_1.says)(w, 'party', s.alder, { day: 31 });
        let priced = false;
        const out = async (units) => {
            await w.clock('2027-05-20T09:00');
            const o = await s.ordered(...Array.from({ length: units }, () => [START, END]));
            if (!priced)
                await s.prices(o.units[0].line);
            priced = true;
            await w.clock(START);
            for (const unit of o.units)
                await unit.out();
            return o;
        };
        const cents = (o) => Promise.all(o.units.map((unit) => s.cents(unit.line)));
        await t.test('two units by the month, on one draft each time', async () => {
            const o = await out(2);
            await w.clock('2027-06-29T00:00');
            strict_1.default.equal(await s.generate(o.id), 'succeeded');
            strict_1.default.deepEqual(await cents(o), [[], []]);
            await w.clock('2027-07-01T00:00');
            strict_1.default.equal(await s.generate(o.id), 'succeeded');
            strict_1.default.deepEqual(await cents(o), [['270000'], ['270000']]);
            strict_1.default.equal((await s.invoicesOf(...o.units.map((unit) => unit.line))).length, 1);
            // The order says otherwise while that is a draft: it is made again.
            await (0, rhythm_hires_js_1.says)(w, several_units_js_1.ORDER, o.id, { days: 28 });
            strict_1.default.equal(await s.generate(o.id), 'succeeded');
            strict_1.default.deepEqual(await cents(o), [['252000'], ['252000']]);
        });
        await t.test('the order says otherwise, and one unit otherwise still', async () => {
            const o = await out(2);
            await (0, rhythm_hires_js_1.says)(w, several_units_js_1.ORDER, o.id, { days: 28 });
            await (0, rhythm_hires_js_1.says)(w, several_units_js_1.UNIT, o.units[1].line, { days: 7 });
            await w.clock('2027-06-08T00:00');
            strict_1.default.equal(await s.generate(o.id), 'succeeded');
            strict_1.default.deepEqual(await cents(o), [[], ['63000']]);
            // One press bills one period of each: three more weeks of the second.
            await w.clock('2027-06-29T00:00');
            for (let press = 0; press < 3; press++)
                strict_1.default.equal(await s.generate(o.id), 'succeeded');
            const now = await cents(o);
            strict_1.default.deepEqual(now[0], ['252000']);
            strict_1.default.equal(now[1].reduce((sum, one) => sum + Number(one), 0), 252000);
        });
        await t.test('the daily run asks the same', async () => {
            const o = await out(1);
            const p = await (0, prepared_bills_js_1.preparing)(w);
            try {
                const { scheduleId } = await p.setUp(await p.owner(), several_units_js_1.ORDER);
                await w.clock('2027-06-29T12:00');
                await p.run(scheduleId);
                strict_1.default.deepEqual(await cents(o), [[]]);
                await w.clock('2027-07-01T12:00');
                await p.run(scheduleId);
                strict_1.default.deepEqual(await cents(o), [['270000']], JSON.stringify(await p.itemsOf(scheduleId, o.id)));
            }
            finally {
                await p.close();
            }
        });
    });
});
