"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-473 (estimate 278 s)
/**
 * RATE-START-1 on PostgreSQL: the price rule as the owner's form drafts it by
 * default, one stretch priced from the hand-over. The owner's three examples
 * of a late hand-over cost what the same time costs on time, billed once and
 * billed every seven days, through the page's own Generate charges.
 *
 * Hires and tools are a test case only (rule 17).
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importDefault(require("node:test"));
const rate_hires_js_1 = require("../helpers/rate-hires.js");
const DAY_WEEK = { units: ['day', 'week'], prices: ['100', '400'] };
const TYPES = [
    {
        local: 'custom_hires',
        label: 'Hires',
        tools: 'Tools',
        schedule: 'end',
        rule: 'Time rates',
        ...rate_hires_js_1.FOUR,
    },
    {
        local: 'custom_long_hires',
        label: 'Long hires',
        tools: 'Machines',
        schedule: 'days7',
        rule: 'Weekly billing',
        ...rate_hires_js_1.FOUR,
    },
    {
        local: 'custom_week_hires',
        label: 'Week hires',
        tools: 'Lifts',
        schedule: 'end',
        rule: 'Day and week',
        ...DAY_WEEK,
    },
    {
        local: 'custom_part_hires',
        label: 'Part hires',
        tools: 'Pumps',
        schedule: 'days7',
        rule: 'Weekly parts',
        ...DAY_WEEK,
    },
];
const [FOUR_ONCE, FOUR_WEEKLY, WEEK_ONCE, WEEK_WEEKLY] = TYPES;
const AGREED = '2026-05-04T09:00';
(0, node_test_1.default)('RATE-START-1: the cheapest combination counts from the hand-over, billed once or every week', { timeout: 1_800_000 }, async (t) => {
    await (0, rate_hires_js_1.withHires)('rate-start', TYPES, false, async (world) => {
        const { pool, hire, review, billed } = world;
        for (const type of TYPES) {
            const on = await hire(type, AGREED, 2);
            const shown = await review(on, type.prices);
            const done = await on.post((0, rate_hires_js_1.controls)(shown.html, 'confirmationGrant'));
            strict_1.default.equal(done.status, 303, (0, rate_hires_js_1.words)(done.html));
        }
        for (const [name, once, weekly, late, out, cents, reason] of [
            [
                'an hour late, then five weeks at day 100 and week 400',
                WEEK_ONCE,
                WEEK_WEEKLY,
                rate_hires_js_1.HOUR,
                35 * rate_hires_js_1.DAY,
                200000,
                '5 weeks, counted from the hand-over on 4 May, 10:00: 5 x weekly rate 400.00, cheaper than 35 x 100.00.',
            ],
            [
                'three days late, then 31 days at the four prices',
                FOUR_ONCE,
                FOUR_WEEKLY,
                3 * rate_hires_js_1.DAY,
                31 * rate_hires_js_1.DAY,
                100000,
                '1 month, counted from the hand-over on 7 May, 09:00: monthly rate 1,000.00, cheaper than 4 x 400.00 + 3 x 100.00.',
            ],
            [
                '19 days late, then three weeks at the four prices',
                FOUR_ONCE,
                FOUR_WEEKLY,
                19 * rate_hires_js_1.DAY,
                21 * rate_hires_js_1.DAY,
                100000,
                '3 weeks, counted from the hand-over on 23 May, 09:00: monthly rate 1,000.00, cheaper than 3 x 400.00.',
            ],
        ]) {
            await t.test(`${name}: billed once`, async () => {
                const on = await hire(once, AGREED, 60);
                await on.out(out, 60, late);
                await billed(on, String(cents), reason);
                strict_1.default.match(await on.generate(), /Nothing new to charge\./u);
            });
            await t.test(`${name}: billed every seven days`, async () => {
                const on = await hire(weekly, AGREED, 60);
                await on.out(out, 60, late);
                // One press closes one week; the weeks before the hand-over bill
                // nothing.
                let presses = 0;
                for (let quiet = 0; quiet < 3 && presses < 14; presses++)
                    quiet = /Nothing new to charge\./u.test(await on.generate())
                        ? quiet + 1
                        : 0;
                const lines = (await on.lines()).map((l) => Number(l.cents));
                t.diagnostic(`${name}: ${lines.join(' + ')}, ${String(presses)} presses`);
                strict_1.default.ok(lines.length > 2);
                strict_1.default.ok(lines.every((line) => line > 0));
                strict_1.default.equal(lines.reduce((sum, line) => sum + line, 0), cents, 'the weekly bills do not add up to the cheapest combination');
                for (const said of await on.reasons())
                    strict_1.default.match(String(said), /, counted from the hand-over on \d+ May, /u);
            });
        }
        await t.test('handed over at the agreed time in a short month: a week, two days and a month', async () => {
            const on = await hire(FOUR_ONCE, '2026-02-20T09:00', 60);
            // 39 days, one of them an hour short: the clocks change.
            await on.out(39 * rate_hires_js_1.DAY - rate_hires_js_1.HOUR);
            await billed(on, '160000', '39 days, counted from the hand-over on 20 Feb, 09:00: monthly rate 1,000.00 + weekly rate 400.00 + 2 x daily rate 100.00, cheaper than 6 x 400.00.');
        });
        t.diagnostic(await (0, rate_hires_js_1.databaseSize)(pool));
    });
});
