"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-801 (estimate 265 s)
/**
 * FEE-AT-28-1 on PostgreSQL: an order with several units, billed together. A
 * fee of the order (30.00) goes with the first bill of any of its units, a fee
 * of each unit (12.00) with the first bill of that unit, each once. The daily
 * run puts them onto the draft of that day.
 *
 * Orders and pumps are a test case only (rule 17).
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importDefault(require("node:test"));
const index_js_1 = require("../../packages/customization/src/index.js");
const proof_hire_price_js_1 = require("../helpers/proof-hire-price.js");
const proof_world_js_1 = require("../helpers/proof-world.js");
const proof_names_js_1 = require("../helpers/proof-names.js");
const several_units_js_1 = require("../helpers/several-units.js");
const TRIP = 'Trip';
const CHECK = 'Check';
const fees = [
    {
        name: 'A fee of the order',
        draft: (authored) => (0, index_js_1.draftPriceRule)(authored, {
            record: (0, proof_names_js_1.entity)(several_units_js_1.ORDER),
            name: TRIP,
            unit: 'atStart',
            schedule: 'withTime',
            currency: 'CAD',
            customer: (0, proof_names_js_1.relation)(`${several_units_js_1.ORDER}_customer`),
            currencyField: (0, proof_names_js_1.field)(`${several_units_js_1.ORDER}_currency`),
            start: (0, proof_names_js_1.field)(`${several_units_js_1.ORDER}_from`),
            end: (0, proof_names_js_1.field)(`${several_units_js_1.ORDER}_until`),
            zone: proof_names_js_1.ZONE,
            invoice: { target: (0, proof_names_js_1.entity)(several_units_js_1.INVOICE) },
        }),
    },
    {
        name: 'A fee of each unit',
        draft: (authored) => {
            const { also: _also, ...unit } = (0, several_units_js_1.priceOf)({
                name: CHECK,
                unit: 'atStart',
                schedule: 'withTime',
                invoice: { target: (0, proof_names_js_1.entity)(several_units_js_1.INVOICE) },
            });
            void _also;
            return (0, index_js_1.draftPriceRule)(authored, unit);
        },
    },
];
const START = '2027-06-01T09:00';
(0, node_test_1.default)('FEE-AT-28-1: a fee of the order with the first unit billed, a fee of a unit with its own', { timeout: 1_200_000 }, async (t) => {
    await (0, proof_world_js_1.withProofWorld)('fee-with-time-units', [...several_units_js_1.OPEN_STEPS, ...fees], async (w) => {
        const s = await (0, several_units_js_1.openOrders)(w);
        const party = s.alder;
        /** Two units from 1 June, the order's own dates over before they are. */
        const ordered = async (start = START, until = (0, proof_hire_price_js_1.later)(START, 60)) => {
            const o = await s.order(party);
            await w.edit(several_units_js_1.ORDER, o.id, {
                from: (0, proof_world_js_1.when)(start),
                until: (0, proof_world_js_1.when)((0, proof_hire_price_js_1.later)(start, 5)),
            });
            const units = [
                await o.unit(start, until),
                await o.unit(start, until),
            ];
            return { id: o.id, units };
        };
        const charged = async (record) => (await w.charges(record, several_units_js_1.INVOICE)).map((c) => c.cents).sort();
        const all = async (of) => [
            await charged(of.id),
            await charged(of.units[0].line),
            await charged(of.units[1].line),
        ];
        await t.test('the hand-over of the unit it was billed with taken back: the fee leaves the draft too, and comes with the next unit', async () => {
            // Put right today, by the real clock: stock is not recorded backwards.
            const hour = (n) => (0, proof_hire_price_js_1.wall)(Date.now() + n * proof_world_js_1.HOUR);
            await w.clock(Date.now() - 2 * proof_world_js_1.HOUR);
            const o = await ordered(hour(-1), hour(240));
            await w.publish(several_units_js_1.UNIT, o.units[0].line, several_units_js_1.RULE, {
                day: '90',
                week: '360',
                fourWeek: '900',
            });
            await w.publish(several_units_js_1.UNIT, o.units[0].line, CHECK, { price: '12' });
            await w.publish(several_units_js_1.ORDER, o.id, TRIP, { price: '30' });
            for (const [k, unit] of o.units.entries())
                await s.goesOut(unit, `T-${String(k)}`);
            for (const unit of o.units) {
                await w.clock(Date.now());
                await unit.out();
            }
            await w.clock(Date.now());
            await o.units[0].back();
            strict_1.default.equal(await w.generate(several_units_js_1.ORDER, o.id), 'succeeded');
            strict_1.default.deepEqual(await all(o), [['3000'], ['1200', '9000'], []]);
            await w.clock(Date.now());
            await s.neverOut(o.units[0].line);
            await w.clock(Date.now());
            strict_1.default.equal(await w.generate(several_units_js_1.ORDER, o.id), 'succeeded');
            strict_1.default.deepEqual(await all(o), [[], [], []], 'the fee stands alone on a draft whose time was taken off');
            await w.clock(Date.now());
            await o.units[1].back();
            strict_1.default.equal(await w.generate(several_units_js_1.ORDER, o.id), 'succeeded');
            strict_1.default.deepEqual(await all(o), [['3000'], [], ['1200', '9000']]);
        });
        await w.clock('2027-05-31T09:00');
        const one = await ordered();
        for (const [k, unit] of one.units.entries()) {
            await unit.hold(s.pumps[k]);
            await unit.confirm();
        }
        await w.clock(START);
        for (const unit of one.units)
            await unit.out();
        await t.test('the dates of the order are over and its units are still out: nothing is billed for the fee alone', async () => {
            await w.clock((0, proof_hire_price_js_1.later)(START, 7));
            strict_1.default.match(await s.preview(one.id), /Nothing new to charge/u);
            const said = await s.soFar(several_units_js_1.ORDER, one.id, true);
            strict_1.default.ok(said.status === 'charge', JSON.stringify(said));
            strict_1.default.equal(said.unbilled, '0.00', 'the page says that the fee is due by itself');
            strict_1.default.equal(await w.generate(several_units_js_1.ORDER, one.id), 'succeeded');
            strict_1.default.deepEqual(await all(one), [[], [], []]);
        });
        await t.test('the first unit back: its 360.00 and 12.00, and 30.00 of the order, on one invoice', async () => {
            await one.units[0].back();
            await w.clock((0, proof_hire_price_js_1.later)(START, 8));
            const said = await s.soFar(several_units_js_1.ORDER, one.id, true);
            strict_1.default.ok(said.status === 'charge', JSON.stringify(said));
            strict_1.default.equal(said.unbilled, '402.00');
            strict_1.default.match(await s.preview(one.id), /Total CAD 402\.00/u);
            strict_1.default.equal(await w.generate(several_units_js_1.ORDER, one.id), 'succeeded');
            strict_1.default.deepEqual(await all(one), [['3000'], ['1200', '36000'], []]);
            const invoices = new Set([
                ...(await w.charges(one.id, several_units_js_1.INVOICE)),
                ...(await w.charges(one.units[0].line, several_units_js_1.INVOICE)),
            ].map((c) => c.invoice));
            strict_1.default.equal(invoices.size, 1);
        });
        await t.test('the second unit after 28 days: 900.00 and its own 12.00, the fee of the order not again', async () => {
            await w.clock((0, proof_hire_price_js_1.later)(START, 28));
            strict_1.default.equal(await w.generate(several_units_js_1.ORDER, one.id), 'succeeded');
            const three = [['3000'], ['1200', '36000'], ['1200', '90000']];
            strict_1.default.deepEqual(await all(one), three);
            await one.units[1].back();
            await w.clock((0, proof_world_js_1.at)((0, proof_hire_price_js_1.later)(START, 40)));
            strict_1.default.equal(await w.generate(several_units_js_1.ORDER, one.id), 'succeeded');
            strict_1.default.deepEqual(await all(one), three, 'a fee is billed twice');
        });
    });
});
