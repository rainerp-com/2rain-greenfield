"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-378 (estimate 317 s)
/**
 * BILL-AT-CAP-1, review B1, on PostgreSQL: hires handed over 0 to 22 days
 * after their agreed start and still out, billed through the record page's own
 * Generate charges. The first 28 days counted from the hand-over are billed
 * the hour their price is reached, not when the 28 days from the agreed start
 * end; then every next 28 days, and no bill in between.
 *
 * Hires and tools are a test case only (rule 17).
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importDefault(require("node:test"));
const hire_invoices_js_1 = require("../helpers/hire-invoices.js");
const rate_hires_js_1 = require("../helpers/rate-hires.js");
const PRICES = ['25', '100', '400', '1000'];
const HIRES = {
    local: 'custom_hires',
    label: 'Hires',
    tools: 'Tools',
    schedule: 'days28Reached',
    rule: 'Time rates',
    units: ['hour', 'day', 'week', 'fourWeek'],
    prices: PRICES,
};
const AGREED = '2026-05-04T10:00';
const FIRST = [15 * rate_hires_js_1.DAY + 4 * rate_hires_js_1.HOUR, 100000];
const SECOND = [43 * rate_hires_js_1.DAY + 4 * rate_hires_js_1.HOUR, 100000];
(0, node_test_1.default)('BILL-AT-CAP-1: a late hand-over is billed when its own 28 days reach their price', { timeout: 1_800_000 }, async (t) => {
    await (0, rate_hires_js_1.withHires)('bill-at-cap-late', [HIRES], false, async ({ pool, hire, review }) => {
        const priced = await hire(HIRES, AGREED, 2);
        const shown = await review(priced, PRICES);
        const done = await priced.post((0, rate_hires_js_1.controls)(shown.html, 'confirmationGrant'));
        strict_1.default.equal(done.status, 303, (0, rate_hires_js_1.words)(done.html));
        await (0, hire_invoices_js_1.publishedEarlier)({ pool });
        // Hours after the hand-over, and the cents each press adds.
        for (const [late, bills] of [
            [0, [FIRST, SECOND]],
            [12, [FIRST, SECOND]],
            [13, [[14 * rate_hires_js_1.DAY + 4 * rate_hires_js_1.HOUR, 90000], [FIRST[0], 10000], SECOND]],
            [19, [[8 * rate_hires_js_1.DAY + 4 * rate_hires_js_1.HOUR, 60000], [FIRST[0], 40000], SECOND]],
            [22, [[3 * rate_hires_js_1.DAY + 4 * rate_hires_js_1.HOUR, 40000], [FIRST[0], 60000], SECOND]],
        ])
            await t.test(`handed over ${String(late)} days late`, async () => {
                const on = await hire(HIRES, AGREED, 90);
                await on.out(null, 90, late * rate_hires_js_1.DAY);
                const cents = async () => (await on.lines()).map((line) => Number(line.cents));
                const billed = [];
                for (const [moment, amount] of bills) {
                    await on.elapsed(late * rate_hires_js_1.DAY + moment - rate_hires_js_1.HOUR);
                    strict_1.default.match(await on.generate(), /Nothing new to charge\./u);
                    strict_1.default.deepEqual(await cents(), billed, 'billed too soon');
                    await on.elapsed(late * rate_hires_js_1.DAY + moment);
                    await on.generate();
                    billed.push(amount);
                    strict_1.default.deepEqual(await cents(), billed, 'a reached price waits for the agreed period to end');
                    strict_1.default.match(await on.generate(), /Nothing new to charge\./u);
                }
                strict_1.default.deepEqual(await cents(), billed, 'a press bills it again');
                if (late === 19) {
                    strict_1.default.deepEqual((await on.lines()).map((line) => line.days), [28, 19, 28]);
                    strict_1.default.deepEqual((await on.reasons()).slice(0, 2), [
                        'Whole 28 days, 4 May to 1 Jun: the price of all of it was reached on 31 May. 9 days, counted from the hand-over on 23 May, 10:00: weekly rate 400.00 + 2 x daily rate 100.00, cheaper than 9 x 100.00.',
                        'Whole 19 days, 1 Jun to 20 Jun: the 28-day price was reached on 7 Jun. 4 weeks, counted from the hand-over on 23 May, 10:00: 4-week rate 1,000.00. 600.00 of it is billed already.',
                    ]);
                }
            });
        t.diagnostic(await (0, rate_hires_js_1.databaseSize)(pool));
    }, { onTestClock: true });
});
