"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-247 (estimate 397 s)
/**
 * EARLY-OUT-1 on PostgreSQL: contracted records whose unit goes out before the
 * agreed start, billed through the page's own Generate charges. A rule that
 * charges from the agreed start or from the hand-over bills the first 28 days
 * while the unit is still out; a rule without the choice refuses as before.
 *
 * Hires and tools are a test case only (rule 17).
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importDefault(require("node:test"));
const rate_hires_js_1 = require("../helpers/rate-hires.js");
const BASE = {
    ...rate_hires_js_1.FOUR,
    schedule: 'days28',
    contracted: true,
    exchange: true,
};
const TYPES = [
    {
        ...BASE,
        local: 'custom_hires',
        label: 'Hires',
        tools: 'Tools',
        rule: 'From agreed',
        earlyStart: 'agreedStart',
    },
    {
        ...BASE,
        local: 'custom_out_hires',
        label: 'Out hires',
        tools: 'Machines',
        rule: 'From hand over',
        earlyStart: 'handOver',
    },
    {
        ...BASE,
        local: 'custom_old_hires',
        label: 'Old hires',
        tools: 'Lifts',
        rule: 'As before',
    },
    {
        ...BASE,
        local: 'custom_day_hires',
        label: 'Day hires',
        tools: 'Pumps',
        rule: 'One price',
        units: ['day'],
        prices: ['100'],
        earlyStart: 'agreedStart',
    },
];
const [AGREED, OUT, OLD, ONE] = TYPES;
const START = '2026-05-04T09:00';
const SAID = 'Out since 4 May, 08:00, charged from the agreed 09:00.';
const SAID_OUT = 'Out since 4 May, 08:00, charged from then, before the agreed 09:00.';
const MONTH = 'monthly rate 1,000.00, cheaper than 4 x 400.00.';
(0, node_test_1.default)('EARLY-OUT-1: a unit that goes out before the agreed start is billed while it is out', { timeout: 1_800_000 }, async (t) => {
    await (0, rate_hires_js_1.withHires)('early-out', TYPES, false, async (world) => {
        const { pool, hire, review } = world;
        const cents = async (on) => (await on.lines()).map((line) => Number(line.cents));
        const publish = async (type, on, factor = 1) => {
            const shown = await review(on, type.prices.map((price) => String(Number(price) * factor)));
            const done = await on.post((0, rate_hires_js_1.controls)(shown.html, 'confirmationGrant'));
            strict_1.default.equal(done.status, 303, (0, rate_hires_js_1.words)(done.html));
        };
        const holders = [];
        for (const type of TYPES) {
            const on = await hire(type, START, 2);
            await publish(type, on);
            holders.push(on);
        }
        /** Contracted for 300 days, out an hour early and not back. */
        const early = async (type, late = -rate_hires_js_1.HOUR) => {
            const on = await hire(type, START, 300);
            await on.out(null, 300, late);
            return on;
        };
        for (const [name, type, reason, from, amount] of [
            [
                'from the agreed start',
                AGREED,
                `${SAID} 4 weeks, counted from the agreed start on 4 May, 09:00: ${MONTH}`,
                '2026-05-04 09:00 2026-06-01 09:00',
                100000,
            ],
            [
                'from the hand-over',
                OUT,
                `${SAID_OUT} 4 weeks, counted from the hand-over on 4 May, 08:00: ${MONTH}`,
                '2026-05-04 08:00 2026-06-01 08:00',
                100000,
            ],
            [
                'with one price, from the agreed start',
                ONE,
                SAID,
                '2026-05-04 09:00 2026-06-01 09:00',
                280000,
            ],
        ])
            await t.test(`still out after 28 days, charged ${name}: billed`, async () => {
                const on = await early(type);
                const page = (0, rate_hires_js_1.words)(await on.get());
                strict_1.default.ok(page.includes(reason), `the record does not say from when it is charged: ${page.slice(-2500)}`);
                const shown = await on.generate();
                strict_1.default.ok(shown.includes(from), shown.slice(-900));
                strict_1.default.ok(shown.includes(reason), shown.slice(-900));
                strict_1.default.deepEqual(await cents(on), [amount]);
                strict_1.default.deepEqual(await on.reasons(), [reason]);
            });
        await t.test('a rule without the choice refuses with the words it always had', async () => {
            const on = await early(OLD);
            strict_1.default.match(await on.refused(), /The booked unit was handed over on 4 May, 08:00, before this record starts \(4 May, 09:00\)\. Change its start to 4 May, 08:00, then generate charges again\./u);
            strict_1.default.deepEqual(await cents(on), []);
        });
        await t.test('back before the agreed start: three hours, or the reason there is nothing to charge and a way out that works', async () => {
            const billed = await hire(OUT, START, 5);
            await billed.out(3 * rate_hires_js_1.HOUR, 5, -5 * rate_hires_js_1.HOUR);
            await billed.generate();
            strict_1.default.deepEqual(await cents(billed), [7500]);
            const on = await hire(AGREED, START, 5);
            await on.out(3 * rate_hires_js_1.HOUR, 5, -5 * rate_hires_js_1.HOUR);
            strict_1.default.match(await on.refused(), /came back on 4 May, 07:00, before the agreed start \(4 May, 09:00\), and this rule charges from the agreed start, so there is no time to charge\. To charge the time it was out, change the start to 4 May, 04:00, then generate charges again\./u);
            strict_1.default.deepEqual(await cents(on), []);
            await on.startAt('2026-05-04T04:00');
            await on.generate();
            strict_1.default.deepEqual(await cents(on), [7500]);
        });
        await t.test('voided and billed again: the same bill', async () => {
            for (const type of [AGREED, OUT]) {
                const on = await early(type);
                await on.generate();
                await on.issue();
                await on.voidInvoice();
                await on.generate();
                strict_1.default.deepEqual(await cents(on), [100000, 100000]);
                const [first, second] = await on.reasons();
                strict_1.default.equal(second, first);
            }
        });
        await t.test('exchanged after a bill, then its first hand-over corrected: charged from the first unit out, as without the exchange', async () => {
            for (const type of [AGREED, OUT]) {
                const seen = [];
                for (const exchanged of [false, true]) {
                    const on = await hire(type, START, 300);
                    const back = await on.out(null, 300, -rate_hires_js_1.HOUR);
                    await on.generate();
                    await on.issue();
                    if (exchanged)
                        await back.exchange(40 * rate_hires_js_1.DAY);
                    // From 08:00 to 10:00: an hour late instead of an hour early.
                    await on.correct({ start: 2 * rate_hires_js_1.HOUR, first: true });
                    await on.generate();
                    seen.push({
                        cents: await cents(on),
                        reasons: await on.reasons(),
                    });
                }
                const [without, withExchange] = seen;
                strict_1.default.deepEqual(without.cents, [100000, 100000], type.rule);
                strict_1.default.deepEqual(withExchange, without, `an exchange moved the start: ${type.rule}`);
            }
        });
        await t.test('corrected across the agreed start after a bill, prices raised since: the billed prices stay and no time is billed twice', async () => {
            const cases = [];
            for (const type of [AGREED, OUT])
                for (const late of [-rate_hires_js_1.HOUR, rate_hires_js_1.HOUR]) {
                    const on = await early(type, late);
                    await on.generate();
                    strict_1.default.deepEqual(await cents(on), [100000], type.rule);
                    await on.issue();
                    cases.push([on, -2 * late, [100000]]);
                }
            await publish(AGREED, holders[0], 2);
            await publish(OUT, holders[1], 2);
            for (const [on, start, before] of cases) {
                await on.correct({ start });
                // The next 28 days close since: 56 days are 1 month, 3 weeks and
                // 4 days at the first prices, 1,800.00, or 2 months.
                await on.generate();
                const all = await cents(on);
                strict_1.default.equal(all[0], before[0]);
                strict_1.default.equal(all.reduce((sum, line) => sum + line, 0), 200000, `billed time was priced anew: ${all.join(' + ')}`);
            }
        });
        t.diagnostic(await (0, rate_hires_js_1.databaseSize)(pool));
    });
});
