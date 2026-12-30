"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-534 (estimate 253 s)
/**
 * RATE-START-1, review round 1, on PostgreSQL: once a bill of a hire is
 * issued, a corrected hand-over counts the time anew at the prices that were
 * billed, never at prices published since. A draft or a voided bill holds
 * nothing. The prices page and the confirmations say of each rule when a new
 * price reaches time that is already charged.
 *
 * Hires and tools are a test case only (rule 17).
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importDefault(require("node:test"));
const rate_hires_js_1 = require("../helpers/rate-hires.js");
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
        local: 'custom_month_hires',
        label: 'Month hires',
        tools: 'Machines',
        schedule: 'end',
        rule: 'Month by month',
        eachPeriod: true,
        ...rate_hires_js_1.FOUR,
    },
    {
        local: 'custom_week_hires',
        label: 'Week hires',
        tools: 'Lifts',
        schedule: 'end',
        rule: 'Week rate',
        units: ['week'],
        prices: ['400'],
    },
];
const [STRETCH, MONTHS, ONE] = TYPES;
const AGREED = '2026-05-04T09:00';
const TEN_MINUTES = 10 * 60_000;
const KEEPS = 'Time that began before that day keeps the prices it started with until it ends, and so does time already billed under this form of the rule. Time that begins on or after that day gets the new price.';
const EACH_MONTH = 'Time that opened before that day keeps the earlier price until its next pricing period opens: each month.';
(0, node_test_1.default)('RATE-START-1: a corrected hand-over keeps the prices that were billed', { timeout: 1_800_000 }, async (t) => {
    await (0, rate_hires_js_1.withHires)('rate-start-corrections', TYPES, false, async (world) => {
        const { pool, hire, review } = world;
        const cents = async (on) => (await on.lines()).map((line) => Number(line.cents));
        /** New prices for everyone, as the page reviews and publishes them. */
        const publish = async (type, on, factor, from) => {
            const shown = await review(on, type.prices.map((price) => String(Number(price) * factor)), undefined, from);
            const said = (0, rate_hires_js_1.words)(shown.html);
            const [own, other] = type === STRETCH ? [KEEPS, EACH_MONTH] : [EACH_MONTH, KEEPS];
            strict_1.default.ok(said.includes(own), `${type.rule}: ${said.slice(-900)}`);
            strict_1.default.ok(!said.includes(other), `${type.rule}: ${said.slice(-900)}`);
            const done = await on.post((0, rate_hires_js_1.controls)(shown.html, 'confirmationGrant'));
            strict_1.default.equal(done.status, 303, (0, rate_hires_js_1.words)(done.html));
        };
        /** Out an hour late for three weeks, billed, and issued if asked. */
        const billed = async (type, amount, issue) => {
            const on = await hire(type, AGREED, 60);
            await on.out(21 * rate_hires_js_1.DAY, 60, rate_hires_js_1.HOUR);
            await on.generate();
            strict_1.default.deepEqual(await cents(on), [amount]);
            if (issue)
                await on.issue();
            return on;
        };
        const holders = [];
        for (const type of TYPES) {
            const on = await hire(type, AGREED, 2);
            await publish(type, on, 1, '2026-01-01');
            holders.push(on);
        }
        await t.test('the prices page says of each rule when a new price reaches time already charged', async () => {
            for (const [k, type] of TYPES.entries()) {
                const page = (0, rate_hires_js_1.words)(await holders[k].get(true));
                strict_1.default.equal(page.includes(KEEPS), type === STRETCH, type.rule);
                strict_1.default.equal(page.includes(EACH_MONTH), type !== STRETCH, type.rule);
            }
            const own = await review(holders[0], STRETCH.prices, 'own');
            strict_1.default.ok((0, rate_hires_js_1.words)(own.html).includes(KEEPS), (0, rate_hires_js_1.words)(own.html));
        });
        const later = await billed(STRETCH, 100000, true);
        const earlier = await billed(STRETCH, 100000, true);
        const drafted = await billed(STRETCH, 100000, false);
        const voided = await billed(STRETCH, 100000, true);
        await voided.voidInvoice();
        const months = await billed(MONTHS, 100000, true);
        const one = await billed(ONE, 120000, true);
        // Twice the prices, published after the bills, from a day before.
        for (const [k, type] of TYPES.entries())
            await publish(type, holders[k], 2, '2026-05-01');
        for (const [name, on, start] of [
            ['ten minutes later', later, TEN_MINUTES],
            ['ten minutes earlier', earlier, -TEN_MINUTES],
            ['ten minutes later, month by month', months, TEN_MINUTES],
            ['ten minutes later, one price', one, TEN_MINUTES],
        ])
            await t.test(`issued, then handed over ${name}: nothing more`, async () => {
                const before = await cents(on);
                await on.correct({ start });
                strict_1.default.match((0, rate_hires_js_1.words)(await on.get()), /Not yet billed CAD 0\.00/u, 'the page asks for the billed time again at the new prices');
                strict_1.default.match(await on.generate(), /Nothing new to charge\./u, 'a corrected hand-over charged the billed time again');
                strict_1.default.deepEqual(await cents(on), before);
            });
        await t.test('more time after the correction is charged at the prices that were billed', async () => {
            await earlier.correct({ end: 17 * rate_hires_js_1.DAY });
            const shown = await earlier.generate();
            strict_1.default.ok(shown.includes('counted from the hand-over on 4 May, 09:50'));
            strict_1.default.deepEqual(await cents(earlier), [100000, 42500], 'the added time was not charged at the prices of the bill before it');
        });
        for (const [name, on] of [
            ['a draft only', drafted],
            ['a voided bill', voided],
        ])
            await t.test(`${name}: the prices of the corrected day`, async () => {
                await on.correct({ start: TEN_MINUTES });
                await on.generate();
                // Both lines begin at the agreed start.
                strict_1.default.deepEqual((await cents(on)).sort((a, b) => a - b), [100000, 200000], 'a bill that does not count held its prices');
            });
        await t.test('lower prices since, and a hand-over days later: still nothing to credit', async () => {
            await publish(STRETCH, holders[0], 0.5, '2026-05-02');
            await later.correct({ start: 2 * rate_hires_js_1.DAY });
            strict_1.default.match(await later.generate(), /Nothing new to charge\./u);
            strict_1.default.deepEqual(await cents(later), [100000]);
        });
        t.diagnostic(await (0, rate_hires_js_1.databaseSize)(pool));
    });
});
