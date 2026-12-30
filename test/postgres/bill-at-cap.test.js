"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-323 (estimate 351 s)
/**
 * BILL-AT-CAP-1 on PostgreSQL: a price rule as the owner's form drafts it,
 * with hour, day, week and 4-week prices, billed at least every 28 days and
 * as soon as the 28-day price is reached, through the record page's own
 * Generate charges. Bookings and charge reviews read one clock of the test,
 * so a hire is billed while it is still out.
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
    exchange: true,
};
const AGREED = '2026-05-04T10:00';
const REACHED = 15 * rate_hires_js_1.DAY + 4 * rate_hires_js_1.HOUR;
const WHY = 'Whole 28 days, 4 May to 1 Jun: the 28-day price was reached on 19 May. 4 weeks, counted from the hand-over on 4 May, 10:00: 4-week rate 1,000.00, cheaper than 4 x 400.00.';
(0, node_test_1.default)('BILL-AT-CAP-1: the whole 28 days are billed once, from the moment their price is reached', { timeout: 1_800_000 }, async (t) => {
    await (0, rate_hires_js_1.withHires)('bill-at-cap', [HIRES], false, async ({ app, pool, world, hire, review }) => {
        for (const type of [HIRES, rate_hires_js_1.UNITS]) {
            const on = await hire(type, AGREED, 2);
            const shown = await review(on, PRICES);
            const done = await on.post((0, rate_hires_js_1.controls)(shown.html, 'confirmationGrant'));
            strict_1.default.equal(done.status, 303, (0, rate_hires_js_1.words)(done.html));
        }
        await (0, hire_invoices_js_1.publishedEarlier)({ pool });
        /** The lines that stand: a draft made anew takes its old one off. */
        const standing = async (on) => {
            const { rows } = await pool.query('SELECT line_id::text AS line FROM platform.open_item_supplied_lines WHERE released_at IS NULL');
            const live = new Set(rows.map((row) => row.line));
            return (await on.lines()).filter(({ line }) => live.has(line));
        };
        const cents = async (on) => (await standing(on)).map((l) => [l.cents, l.days]);
        /** Pressed until nothing is due: one press drafts one period. */
        const bill = async (on) => {
            let presses = 0;
            while (!/Nothing new to charge\./u.test(await on.generate()))
                strict_1.default.ok(++presses < 5, 'every press bills something');
            const after = await cents(on);
            await on.generate();
            strict_1.default.deepEqual(await cents(on), after, 'a second press bills more');
            return after;
        };
        /** One hire out since the agreed start, billed at day 15, 4 hours. */
        const billedEarly = async () => {
            const on = await hire(HIRES, AGREED, 60);
            const back = await on.out(null);
            await on.elapsed(REACHED);
            strict_1.default.deepEqual(await bill(on), [['100000', 28]]);
            return { on, back };
        };
        await t.test('15 days and 3 hours: nothing, and the page says from when; 15 days and 4 hours: 1,000.00', async () => {
            const on = await hire(HIRES, AGREED, 60);
            await on.out(null);
            await on.elapsed(15 * rate_hires_js_1.DAY + 3 * rate_hires_js_1.HOUR);
            const waits = 'The whole 28 days, 4 May to 1 Jun, are not due yet: more time can still cost more. If it goes on, their price is reached on 19 May, 13:00 and they can be billed from then; at the latest on 1 Jun, 10:00.';
            strict_1.default.ok((0, rate_hires_js_1.words)(await on.get()).includes(waits));
            const early = await on.generate();
            strict_1.default.match(early, /Nothing new to charge\./u);
            strict_1.default.ok(early.includes(waits), early.slice(-900));
            strict_1.default.deepEqual(await cents(on), [], 'the early bill is made too soon');
            await on.elapsed(REACHED);
            const page = (0, rate_hires_js_1.words)(await on.get());
            strict_1.default.ok(page.includes(WHY), page.slice(-2500));
            strict_1.default.ok((await on.generate()).includes(WHY));
            strict_1.default.deepEqual(await cents(on), [['100000', 28]]);
            strict_1.default.deepEqual(await on.reasons(), [WHY]);
            // The end of the period itself brings nothing more.
            await on.elapsed(28 * rate_hires_js_1.DAY + rate_hires_js_1.HOUR);
            strict_1.default.deepEqual(await bill(on), [['100000', 28]], 'the period is billed again at its end');
        });
        await t.test('back on day 20: nothing more, nothing back', async () => {
            const { on, back } = await billedEarly();
            await back(20 * rate_hires_js_1.DAY);
            await on.elapsed(40 * rate_hires_js_1.DAY);
            const lines = await bill(on);
            strict_1.default.deepEqual(lines.map(([amount]) => amount), ['100000']);
        });
        await t.test('back on day 30: two days of the next period', async () => {
            const { on, back } = await billedEarly();
            await back(30 * rate_hires_js_1.DAY);
            await on.elapsed(40 * rate_hires_js_1.DAY);
            strict_1.default.deepEqual(await bill(on), [
                ['100000', 28],
                ['20000', 2],
            ]);
        });
        await t.test('exchanged twice before the price is reached and once after: the same single bill', async () => {
            const on = await hire(HIRES, AGREED, 60);
            const back = await on.out(null);
            await back.exchange(3 * rate_hires_js_1.DAY + 5 * rate_hires_js_1.HOUR);
            await back.exchange(10 * rate_hires_js_1.DAY);
            // An hour short of it, nothing: the exchanges started no new time.
            await on.elapsed(15 * rate_hires_js_1.DAY + 3 * rate_hires_js_1.HOUR);
            strict_1.default.match(await on.generate(), /Nothing new to charge\./u);
            await on.elapsed(REACHED);
            strict_1.default.ok((0, rate_hires_js_1.words)(await on.get()).includes(WHY));
            strict_1.default.deepEqual(await bill(on), [['100000', 28]], 'an exchange cut the stretch that reaches the price');
            await back.exchange(20 * rate_hires_js_1.DAY);
            await back(30 * rate_hires_js_1.DAY);
            await on.elapsed(40 * rate_hires_js_1.DAY);
            strict_1.default.deepEqual(await bill(on), [
                ['100000', 28],
                ['20000', 2],
            ]);
        });
        await t.test('two units for an agreed time, billed early, then extended', async () => {
            const on = await hire(rate_hires_js_1.UNITS, AGREED, 21);
            await on.elapsed(REACHED);
            // Three weeks agreed: their price is the 28-day price already.
            strict_1.default.deepEqual(await bill(on), [['200000', 21]]);
            await on.extend(30);
            await on.elapsed(18 * rate_hires_js_1.DAY);
            const extended = await bill(on);
            strict_1.default.equal(extended.reduce((sum, [amount]) => sum + Number(amount), 0), 200000);
            await on.elapsed(31 * rate_hires_js_1.DAY);
            strict_1.default.equal((await bill(on)).reduce((sum, [a]) => sum + Number(a), 0), 240000);
        });
        await t.test('two people press at once: one bill', async () => {
            const on = await hire(HIRES, AGREED, 60);
            await on.out(null);
            await on.elapsed(REACHED);
            const both = [await on.prepare(), await on.prepare()];
            const said = await Promise.all(both.map(({ press }) => press()));
            strict_1.default.ok(said.some((page) => /Generate charges: done/u.test(page)));
            strict_1.default.deepEqual(await cents(on), [['100000', 28]], 'two people pressing at once bill the period twice');
        });
        await t.test('issued on day 15 of the 28, voided, billed once more', async () => {
            const { on } = await billedEarly();
            const books = await (0, hire_invoices_js_1.hireInvoices)({ app, pool, world });
            const [line] = await on.lines();
            const { invoice } = line;
            // Dated 12 days before the period ends: nothing in it is unearned.
            await books.issue(line, '2026-05-19', '1000');
            strict_1.default.match(await on.generate(), /Nothing new to charge\./u);
            await books.voidInvoice(invoice);
            strict_1.default.deepEqual(await bill(on), [['100000', 28]]);
            const invoices = (await on.lines()).map((l) => l.invoice);
            strict_1.default.equal(new Set(invoices).size, 2);
        });
        t.diagnostic(await (0, rate_hires_js_1.databaseSize)(pool));
    }, {
        onTestClock: true,
        unitRates: {
            schedule: 'days28Reached',
            unit: 'hour',
            also: ['day', 'week', 'fourWeek'],
        },
    });
});
