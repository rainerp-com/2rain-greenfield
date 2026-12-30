"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-533 (estimate 254 s)
/**
 * PAUSE-RENT-1 beside FEE-28-1 and BILL-AT-CAP-1: time that is not charged, on
 * a rule that bills early once the 28-day price is reached, with percentages of
 * the time. 100/400/1,000 for a day, a week and 28 days, 12 % and 2 % on top,
 * worked out by hand in the design read.
 *
 * Hires and tools are a test case only (rule 17).
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importDefault(require("node:test"));
const hire_invoices_js_1 = require("../helpers/hire-invoices.js");
const pause_steps_js_1 = require("../helpers/pause-steps.js");
const rate_hires_js_1 = require("../helpers/rate-hires.js");
const TYPE = {
    local: 'custom_hires',
    label: 'Hires',
    tools: 'Tools',
    schedule: 'days28Reached',
    rule: 'Time rates',
    units: ['day', 'week', 'fourWeek'],
    prices: ['100', '400', '1000'],
    percentages: ['Waiver', 'Eco fee'],
    downTime: true,
};
const START = '2026-05-04T09:00';
const at = (days) => new Date(Date.parse('2026-05-04T15:00:00.000Z') + days * rate_hires_js_1.DAY).toISOString();
(0, node_test_1.default)('PAUSE-RENT-1: down time beside percentages and the 28-day price: once, and at the day it is reached', { timeout: 600_000 }, async (t) => {
    await (0, rate_hires_js_1.withHires)('pause-rent-percentages', [TYPE], false, async ({ hire, review, pool, world }) => {
        const steps = (0, pause_steps_js_1.pauseSteps)({ pool, world }, TYPE);
        const priced = await hire(TYPE, START, 40);
        const done = await priced.post((0, rate_hires_js_1.controls)((await review(priced, [...TYPE.prices, '12', '2'])).html, 'confirmationGrant'));
        strict_1.default.equal(done.status, 303, (0, rate_hires_js_1.words)(done.html));
        await (0, hire_invoices_js_1.publishedEarlier)({ pool });
        const cents = async (on) => (await on.lines())
            .map((line) => Number(line.cents))
            .sort((a, b) => a - b);
        await t.test('two days down: 15 charged days are 900.00 and wait; the 16th makes it 1,000.00, 120.00 and 20.00, once', async () => {
            const on = await hire(TYPE, START, 40);
            await on.out(null);
            await on.elapsed(17 * rate_hires_js_1.DAY);
            await steps.down(on, at(4), at(6));
            strict_1.default.match(await on.generate(), /are not due yet/u);
            strict_1.default.deepEqual(await cents(on), []);
            await on.elapsed(18 * rate_hires_js_1.DAY);
            const shown = await on.generate();
            strict_1.default.deepEqual(await cents(on), [2000, 12000, 100000]);
            const said = '2 days not charged: unit down (8 May, 09:00 to 10 May, 09:00).';
            strict_1.default.ok(shown.includes(said), shown.slice(-1500));
            const reasons = await on.reasons();
            strict_1.default.equal(reasons.filter((r) => String(r).includes(said)).length, 1, 'the time line alone says it');
            strict_1.default.ok(reasons.every((r) => String(r).length > 0));
            await on.elapsed(20 * rate_hires_js_1.DAY);
            strict_1.default.doesNotMatch(await on.generate(), /more than the time/u);
            strict_1.default.deepEqual(await cents(on), [2000, 12000, 100000]);
        });
        await t.test('entered after the bill: over on day 19 a credit of 228.00 is owed; going on to day 21, nothing', async () => {
            const on = await hire(TYPE, START, 40);
            await on.out(null);
            await on.elapsed(17 * rate_hires_js_1.DAY);
            await on.generate();
            strict_1.default.deepEqual(await cents(on), [2000, 12000, 100000]);
            await on.issue();
            await on.elapsed(19 * rate_hires_js_1.DAY);
            await steps.down(on, at(4), at(9));
            // 14 charged days, 800.00 and 14 % are 912.00, of 1,140.00.
            strict_1.default.match(await on.generate(), /Billed 228\.00 \(with its percentages\) more than the time costs so far, because some of it is not charged\. The next bills are smaller by it: do not credit it\./u);
            await on.elapsed(21 * rate_hires_js_1.DAY);
            // 16 charged days cost 1,000.00 again.
            strict_1.default.doesNotMatch(await on.generate(), /more than the time/u);
            strict_1.default.deepEqual(await cents(on), [2000, 12000, 100000]);
            await steps.step(on, 'return', { effectiveAt: at(19) });
            strict_1.default.match(await on.generate(), /Billed 228\.00 \(with its percentages\) more than the time costs, because some of it is not charged\. No later bill can take it off, so credit it\./u);
        });
    }, { onTestClock: true });
});
