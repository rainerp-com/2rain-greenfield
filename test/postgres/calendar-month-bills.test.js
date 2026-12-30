"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-360 (estimate 327 s)
/**
 * FORM-GAPS-1 on PostgreSQL: price rules as the owner's form drafts them,
 * billed by calendar month through the record page's own Generate charges,
 * for the time between hand-over and return. The clock is the test's.
 *
 * Hires and rooms are a test case only (rule 17).
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importDefault(require("node:test"));
const hire_invoices_js_1 = require("../helpers/hire-invoices.js");
const rate_hires_js_1 = require("../helpers/rate-hires.js");
const CARD = {
    local: 'custom_hires',
    label: 'Hires',
    tools: 'Tools',
    schedule: 'calendarMonth',
    rule: 'Time rates',
    units: ['day', 'week', 'fourWeek'],
    prices: ['90', '330', '840'],
};
const RENT = {
    local: 'custom_lets',
    label: 'Lets',
    tools: 'Rooms',
    schedule: 'calendarMonth',
    rule: 'Rent',
    units: ['month'],
    prices: ['1000'],
};
(0, node_test_1.default)('FORM-GAPS-1: a rule billed by calendar month bills each month once, and together the whole time', { timeout: 1_800_000 }, async (t) => {
    await (0, rate_hires_js_1.withHires)('calendar-month-bills', [CARD, RENT], false, async ({ pool, hire, review }) => {
        for (const type of [CARD, RENT]) {
            const on = await hire(type, '2026-05-04T10:00', 2);
            const shown = await review(on, type.prices, undefined, '2024-01-01');
            const done = await on.post((0, rate_hires_js_1.controls)(shown.html, 'confirmationGrant'));
            strict_1.default.equal(done.status, 303, (0, rate_hires_js_1.words)(done.html));
        }
        await (0, hire_invoices_js_1.publishedEarlier)({ pool }, '2024-01-01');
        /** Out from a wall-clock time for so long; every bill in cents. */
        const billed = async (type, from, length) => {
            const on = await hire(type, from, 90);
            await on.out(length);
            await on.elapsed(length + 40 * rate_hires_js_1.DAY);
            let presses = 0;
            while (!/Nothing new to charge\./u.test(await on.generate()))
                strict_1.default.ok(++presses < 6, 'every press bills something');
            const lines = (await on.lines()).map(({ cents }) => Number(cents));
            await on.generate();
            strict_1.default.deepEqual((await on.lines()).map(({ cents }) => Number(cents)), lines, 'a second press bills the same month again');
            return lines;
        };
        await t.test('out 20 June, back 12 July: 660.00 and 180.00', async () => strict_1.default.deepEqual(await billed(CARD, '2026-06-20T09:00', 22 * rate_hires_js_1.DAY), [66000, 18000], 'June and July are not billed as their own months'));
        await t.test('31 January and one month, in a plain and in a leap year', async () => {
            // PRICE-DAYS-1: one day of January, and February by its days.
            strict_1.default.deepEqual(await billed(RENT, '2026-01-31T09:00', 28 * rate_hires_js_1.DAY), [3226, 96428]);
            strict_1.default.deepEqual(await billed(RENT, '2026-01-31T09:00', 28 * rate_hires_js_1.DAY + rate_hires_js_1.HOUR), [3226, 100000]);
            strict_1.default.deepEqual(await billed(RENT, '2024-01-31T09:00', 29 * rate_hires_js_1.DAY), [3226, 96552]);
            strict_1.default.deepEqual(await billed(CARD, '2024-01-31T09:00', 29 * rate_hires_js_1.DAY), [9000, 84000]);
        });
        await t.test('a whole February, and a stop in the middle', async () => {
            strict_1.default.deepEqual(await billed(CARD, '2026-02-01T00:00', 28 * rate_hires_js_1.DAY), [84000]);
            strict_1.default.deepEqual(await billed(CARD, '2024-02-01T00:00', 29 * rate_hires_js_1.DAY), [93000]);
            // Until 16 March, across the clock change of 8 March.
            strict_1.default.deepEqual(await billed(RENT, '2026-01-01T00:00', 74 * rate_hires_js_1.DAY - rate_hires_js_1.HOUR), [100000, 100000, 48387]);
        });
        await t.test('still out: nothing before the month ends, then that month alone', async () => {
            const on = await hire(CARD, '2026-06-20T09:00', 60);
            await on.out(null);
            await on.elapsed(10 * rate_hires_js_1.DAY);
            strict_1.default.match(await on.generate(), /Nothing new to charge\./u);
            strict_1.default.deepEqual(await on.lines(), [], 'billed before the month ended');
            await on.elapsed(12 * rate_hires_js_1.DAY);
            await on.generate();
            strict_1.default.deepEqual((await on.lines()).map(({ cents }) => cents), ['66000']);
        });
        t.diagnostic(await (0, rate_hires_js_1.databaseSize)(pool));
    }, { onTestClock: true });
});
