"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-76 (estimate 600 s)
/**
 * SEVERAL-UNITS-1, slice 2b on PostgreSQL: sixty units on one order. The page,
 * the preview, the list, the press and the daily run all bill it whole, each
 * within a bound; what each took is printed.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importDefault(require("node:test"));
const prepared_bills_js_1 = require("../helpers/prepared-bills.js");
const proof_hire_price_js_1 = require("../helpers/proof-hire-price.js");
const proof_world_js_1 = require("../helpers/proof-world.js");
const several_units_js_1 = require("../helpers/several-units.js");
const UNITS = 60;
const START = '2027-06-01T09:00';
(0, node_test_1.default)('sixty units on one order', { timeout: 1_500_000 }, async (t) => {
    await (0, proof_world_js_1.withProofWorld)('several-units-sixty', several_units_js_1.OPEN_STEPS, async (w) => {
        const o = await (0, several_units_js_1.openOrders)(w);
        await w.clock('2027-05-31T09:00');
        const one = await o.ordered(...Array.from({ length: UNITS }, () => [START, (0, proof_hire_price_js_1.later)(START, 80)]));
        await o.prices(one.units[0].line);
        await w.clock(START);
        for (const unit of one.units)
            await unit.out();
        await w.clock((0, proof_hire_price_js_1.later)(START, 28));
        /** Sixty times 2,520.00. */
        const WHOLE = '151200.00';
        const timed = async (what, most, run) => {
            const from = performance.now();
            const done = await run();
            const took = performance.now() - from;
            t.diagnostic(`${what}: ${(took / 1000).toFixed(1)} s`);
            strict_1.default.ok(took < most, `${what} took ${String(took)} ms`);
            return done;
        };
        await t.test('the figure on the page and on the list', async () => {
            for (const due of [false, true]) {
                const charge = await timed(due ? 'list' : 'page', 60_000, () => o.soFar(several_units_js_1.ORDER, one.id, due));
                strict_1.default.ok(charge.status === 'charge', JSON.stringify(charge));
                strict_1.default.equal(charge.unbilled, WHOLE);
            }
            strict_1.default.match(await timed('order page', 60_000, () => w.page(several_units_js_1.ORDER, one.id)), /Not yet billed CAD 151,?200\.00.*Unit 1, M-11: .*Unit 2, M-12: .*Unit 10, M-110: /su);
        });
        await t.test('the preview', async () => {
            const shown = await timed('preview', 60_000, () => o.preview(one.id));
            strict_1.default.match(shown, /Total CAD 151,?200\.00/u);
            strict_1.default.equal(shown.split('\n').length, UNITS + 1);
        });
        await t.test('the daily run, then a person', async () => {
            const p = await (0, prepared_bills_js_1.preparing)(w);
            try {
                const { scheduleId } = await p.setUp(await p.owner(), several_units_js_1.ORDER);
                await timed('daily run', 120_000, () => p.run(scheduleId));
                const invoices = await o.invoicesOf(...one.units.map((u) => u.line));
                strict_1.default.equal(invoices.length, 1, JSON.stringify(await p.itemsOf(scheduleId, one.id)));
                strict_1.default.equal((await w.linesOf(several_units_js_1.INVOICE, invoices[0])).length, UNITS);
            }
            finally {
                await p.close();
            }
            await w.clock((0, proof_hire_price_js_1.later)(START, 56));
            strict_1.default.equal(await timed('press', 60_000, () => o.generate(one.id)), 'succeeded');
            const [first] = await o.invoicesOf(one.units[0].line);
            strict_1.default.equal((await w.linesOf(several_units_js_1.INVOICE, first)).length > 0, true);
            strict_1.default.equal(await timed('issue', 60_000, () => w.issue(several_units_js_1.INVOICE, first, (0, proof_hire_price_js_1.later)(START, 56).slice(0, 10))), 'succeeded');
        });
    });
});
