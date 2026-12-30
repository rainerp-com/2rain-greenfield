"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-296 (estimate 366 s)
/**
 * RATE-CARD-1 on PostgreSQL: a record type and a price rule with hourly,
 * daily, weekly and monthly prices, drafted as the owner's two forms draft
 * them, priced on the record's page, billed for the time between hand-over
 * and return, and explained by the rates the engine used. Every figure is
 * exact; each assertion message names the silent harm it stands against.
 *
 * These rules are priced month by month from the agreed start, as the ones
 * approved before RATE-START-1 are; rate-start.test.ts has the one stretch.
 *
 * Hires and tools are a test case only (rule 17).
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importDefault(require("node:test"));
const rate_hires_js_1 = require("../helpers/rate-hires.js");
/** Billed once at the end, and every seven days; both on the time out. Then
 * two sets without a month price: at the end, and every 28 days. */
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
        units: ['day', 'week'],
        prices: ['100', '400'],
    },
    {
        local: 'custom_period_hires',
        label: 'Period hires',
        tools: 'Pumps',
        schedule: 'days28',
        rule: 'Four weeks',
        units: ['day', 'week', 'fourWeek'],
        prices: ['100', '400', '900'],
    },
];
const [AT_END, WEEKLY, WEEKS, PERIODS] = TYPES;
(0, node_test_1.default)('RATE-CARD-1: hourly, daily, weekly and monthly prices in one rule: the cheapest is charged, once, and the reason is the engine’s own', { timeout: 1_800_000 }, async (t) => {
    await (0, rate_hires_js_1.withHires)('rate-card', TYPES, true, async (world) => {
        const { pool, hire, customer, review, tables, billed } = world;
        const first = await hire(AT_END, '2026-04-01T09:00', 2);
        const firstLong = await hire(WEEKLY, '2026-04-01T09:00', 2);
        const firstWeeks = await hire(WEEKS, '2026-04-01T09:00', 2);
        const firstPeriods = await hire(PERIODS, '2026-04-01T09:00', 2);
        await t.test('all prices are entered, shown and published together; a missing one is refused, a useless one is a warning', async () => {
            const missing = await review(first, ['25', '100', '', '1000']);
            strict_1.default.equal(missing.status, 422);
            strict_1.default.match((0, rate_hires_js_1.words)(missing.html), /Enter the price per week/u);
            const useless = await review(first, ['25', '100', '800', '1000']);
            strict_1.default.equal(useless.status, 200);
            strict_1.default.match((0, rate_hires_js_1.words)(useless.html), /Check the week price: it is never used/u);
            strict_1.default.deepEqual(await tables(), [], 'a review published');
            for (const on of [first, firstLong]) {
                const shown = await review(on, rate_hires_js_1.RATES);
                strict_1.default.match((0, rate_hires_js_1.words)(shown.html), /Publish CAD 25\.00 per hour, CAD 100\.00 per day, CAD 400\.00 per week, CAD 1000\.00 per month for/u);
                strict_1.default.match((0, rate_hires_js_1.words)(shown.html), /3 weeks: monthly rate 1,000\.00, cheaper than 3 x 400\.00\./u);
                const done = await on.post((0, rate_hires_js_1.controls)(shown.html, 'confirmationGrant'));
                strict_1.default.equal(done.status, 303, (0, rate_hires_js_1.words)(done.html));
            }
            const set = {
                hour: '25',
                day: '100',
                week: '400',
                month: '1000',
            };
            strict_1.default.deepEqual(await tables(), [set, set], 'a price of the set was dropped at publishing');
            strict_1.default.match((0, rate_hires_js_1.words)(await first.get(true)), /2026-01-01 CAD 25\.00 per hour, CAD 100\.00 per day, CAD 400\.00 per week, CAD 1000\.00 per month/u);
        });
        await t.test('the sets without a month price are published', async () => {
            for (const [on, type] of [
                [firstWeeks, WEEKS],
                [firstPeriods, PERIODS],
            ]) {
                const shown = await review(on, type.prices);
                const done = await on.post((0, rate_hires_js_1.controls)(shown.html, 'confirmationGrant'));
                strict_1.default.equal(done.status, 303, (0, rate_hires_js_1.words)(done.html));
            }
        });
        for (const [name, starts, agreed, length, cents, reason] of [
            [
                'six hours on one day: the day price',
                '2026-04-01T09:00',
                1,
                6 * rate_hires_js_1.HOUR,
                '10000',
                '6 hours: daily rate 100.00, cheaper than 6 x 25.00.',
            ],
            [
                'five days: the week price',
                '2026-04-01T09:00',
                5,
                5 * rate_hires_js_1.DAY,
                '40000',
                '5 days: weekly rate 400.00, cheaper than 5 x 100.00.',
            ],
            [
                'three weeks billed at the end: the month price',
                '2026-04-01T09:00',
                21,
                21 * rate_hires_js_1.DAY,
                '100000',
                '3 weeks: monthly rate 1,000.00, cheaper than 3 x 400.00.',
            ],
            [
                '38 days from a month of 31: a month and a week',
                '2026-05-04T09:00',
                38,
                38 * rate_hires_js_1.DAY,
                '140000',
                '1 month: monthly rate 1,000.00, cheaper than 4 x 400.00 + 3 x 100.00; then 1 week: weekly rate 400.00, cheaper than 7 x 100.00.',
            ],
            [
                'agreed for three weeks, back after two days: two days',
                '2026-04-01T09:00',
                21,
                2 * rate_hires_js_1.DAY,
                '20000',
                '2 days: 2 x daily rate 100.00, cheaper than 48 x 25.00.',
            ],
            [
                'agreed for two days, back after nine: the time it was out',
                '2026-04-01T09:00',
                2,
                9 * rate_hires_js_1.DAY,
                '60000',
                '9 days: weekly rate 400.00 + 2 x daily rate 100.00, cheaper than 9 x 100.00.',
            ],
        ])
            await t.test(name, async () => {
                const on = await hire(AT_END, starts, agreed);
                await on.out(length);
                await billed(on, cents, reason);
                strict_1.default.match(await on.generate(), /Nothing new to charge\./u);
            });
        await t.test('three weeks billed every seven days: 400, 400, then 200, and the last bill says why', async () => {
            const on = await hire(WEEKLY, '2026-04-01T09:00', 21);
            await on.out(21 * rate_hires_js_1.DAY);
            const told = [
                '1 week: weekly rate 400.00, cheaper than 7 x 100.00.',
                '2 weeks: 2 x weekly rate 400.00, cheaper than 14 x 100.00. 400.00 of it is billed already.',
                '3 weeks: monthly rate 1,000.00, cheaper than 3 x 400.00. The monthly rate took over: 800.00 is billed already, so this bill is 200.00 instead of 400.00.',
            ];
            // Before any bill the page speaks of bills to come, never of
            // money that is billed; after the first one, of both.
            const page = async () => (0, rate_hires_js_1.words)(await on.get());
            const before = await page();
            strict_1.default.ok(before.includes([
                told[0],
                '2 weeks: 2 x weekly rate 400.00, cheaper than 14 x 100.00. 400.00 of it will be on the bills before this one.',
                '3 weeks: monthly rate 1,000.00, cheaper than 3 x 400.00. The monthly rate takes over: 800.00 will be on the bills before this one, so this bill will be 200.00 instead of 400.00.',
            ].join(' ')), `the page calls money billed that no invoice holds: ${before.slice(-2500)}`);
            strict_1.default.doesNotMatch(before, /billed already/u, 'the page calls money billed that no invoice holds');
            for (const [k, reason] of told.entries()) {
                const shown = await on.generate();
                strict_1.default.ok(shown.includes(reason), shown.slice(-900));
                if (k === 0)
                    strict_1.default.ok((await page()).includes('400.00 is billed already and 400.00 will be on the bills before this one, so this bill will be 200.00 instead of 400.00.'), (await page()).slice(-2500));
            }
            strict_1.default.deepEqual((await on.lines()).map((l) => l.cents), ['40000', '40000', '20000'], 'a week was billed at the week price after the month price was reached');
            strict_1.default.deepEqual(await on.reasons(), told);
            strict_1.default.match(await on.generate(), /Nothing new to charge\./u);
            strict_1.default.equal((await on.lines()).length, 3);
        });
        for (const [days, second] of [
            [
                9,
                [
                    '20000',
                    '9 days: weekly rate 400.00 + 2 x daily rate 100.00, cheaper than 9 x 100.00. 400.00 of it is billed already.',
                ],
            ],
            [
                10,
                [
                    '30000',
                    '10 days: weekly rate 400.00 + 3 x daily rate 100.00, cheaper than 10 x 100.00. 400.00 of it is billed already.',
                ],
            ],
        ])
            await t.test(`billed every seven days, back after ${String(days)} days: the week took nothing over`, async () => {
                const on = await hire(WEEKLY, '2026-04-01T09:00', 21);
                await on.out(days * rate_hires_js_1.DAY);
                await on.generate();
                await on.generate();
                strict_1.default.deepEqual((await on.lines()).map((l) => l.cents), ['40000', second[0]]);
                strict_1.default.deepEqual(await on.reasons(), [
                    '1 week: weekly rate 400.00, cheaper than 7 x 100.00.',
                    second[1],
                ]);
            });
        for (const [type, days, bills, last] of [
            [
                WEEKS,
                35,
                ['200000'],
                '4 weeks: 4 x weekly rate 400.00, cheaper than 28 x 100.00; then 1 week: weekly rate 400.00, cheaper than 7 x 100.00.',
            ],
            [
                PERIODS,
                30,
                ['90000', '20000'],
                '4 weeks: 4-week rate 900.00, cheaper than 4 x 400.00; then 2 days: 2 x daily rate 100.00. 900.00 of it is billed already.',
            ],
            [
                PERIODS,
                56,
                ['90000', '90000'],
                '4 weeks: 4-week rate 900.00, cheaper than 4 x 400.00; then 4 weeks: 4-week rate 900.00, cheaper than 4 x 400.00. 900.00 of it is billed already.',
            ],
        ])
            await t.test(`${type.rule}, out ${String(days)} days: no week is cut at the end of a month`, async () => {
                const on = await hire(type, '2026-05-04T09:00', days);
                await on.out(days * rate_hires_js_1.DAY);
                for (let k = 0; k < bills.length; k++)
                    await on.generate();
                strict_1.default.deepEqual((await on.lines()).map((l) => l.cents), bills, 'a cheaper combination of the prices exists');
                strict_1.default.equal((await on.reasons()).at(-1), last);
                strict_1.default.match(await on.generate(), /Nothing new to charge\./u);
            });
        await t.test('handed over 19 days after the agreed start: the month still ends as agreed, and the bill shows both parts', async () => {
            const on = await hire(AT_END, '2026-04-01T09:00', 60);
            await on.out(21 * rate_hires_js_1.DAY, 60, 19 * rate_hires_js_1.DAY);
            await billed(on, '150000', '11 days: 2 x weekly rate 400.00, cheaper than 11 x 100.00; then 10 days: weekly rate 400.00 + 3 x daily rate 100.00, cheaper than 10 x 100.00.');
        });
        await t.test('a customer’s own set of prices is used whole, for that customer only', async () => {
            const own = await customer('Own prices');
            const on = await hire(AT_END, '2026-04-01T09:00', 21, own);
            const shown = await review(on, ['20', '80', '300', '700'], 'own');
            strict_1.default.match((0, rate_hires_js_1.words)(shown.html), /With these prices: 3 weeks: monthly rate 700\.00, cheaper than 3 x 300\.00\./u);
            const done = await on.post((0, rate_hires_js_1.controls)(shown.html, 'confirmationGrant'));
            strict_1.default.equal(done.status, 303, (0, rate_hires_js_1.words)(done.html));
            await on.out(21 * rate_hires_js_1.DAY);
            await billed(on, '70000', '3 weeks: monthly rate 700.00, cheaper than 3 x 300.00.');
            const other = await hire(AT_END, '2026-04-01T09:00', 21);
            await other.out(21 * rate_hires_js_1.DAY);
            await billed(other, '100000', '3 weeks: monthly rate 1,000.00, cheaper than 3 x 400.00.');
        });
        await t.test('two units on one record: each at the cheapest price, once', async () => {
            const on = await hire(rate_hires_js_1.UNITS, '2026-04-01T09:00', 21);
            const shown = await review(on, rate_hires_js_1.RATES);
            strict_1.default.match((0, rate_hires_js_1.words)(shown.html), /CAD 25\.00 per unit, per hour, CAD 100\.00 per unit, per day/u);
            await on.post((0, rate_hires_js_1.controls)(shown.html, 'confirmationGrant'));
            await billed(on, '200000', 'For each of 2 units, 3 weeks: monthly rate 1,000.00, cheaper than 3 x 400.00.');
            strict_1.default.match(await on.generate(), /Nothing new to charge\./u);
        });
        t.diagnostic(await (0, rate_hires_js_1.databaseSize)(pool));
    });
});
