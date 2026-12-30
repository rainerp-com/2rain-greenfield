"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-97 (estimate 561 s)
/**
 * REPEAT-BILL-1 on PostgreSQL, 250.00 a month from January to June with something
 * changed on the way: another price list, a price of the customer's own, another
 * end. What was invoiced never changes, all six amounts are written out, and a
 * renewed draft never reads as a person's.
 *
 * Units are a test case only (rule 17).
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importDefault(require("node:test"));
const hire_invoices_js_1 = require("../helpers/hire-invoices.js");
const prepared_bills_js_1 = require("../helpers/prepared-bills.js");
const rate_hires_js_1 = require("../helpers/rate-hires.js");
const HIRES = {
    local: 'custom_hires',
    label: 'Hires',
    tools: 'Tools',
    schedule: 'month',
    rule: 'Time rates',
    units: ['month'],
    prices: ['250'],
};
const since = (day) => Date.parse(day) - Date.parse('2026-01-01') + 10 * rate_hires_js_1.HOUR;
/** 1 January to the end of June; the clocks move in between. */
const HALF_YEAR = 181 - 1 / 24;
const month = (k, cents) => [
    `2026-0${String(k)}-01`,
    `2026-0${String(k + 1)}-01`,
    cents,
];
(0, node_test_1.default)('REPEAT-BILL-1: a change counts from the first period that is not invoiced', { timeout: 1_800_000 }, async (t) => {
    await (0, rate_hires_js_1.withHires)('prepared-bills-changes', [HIRES], false, async ({ app, pool, world, hire, review, customer }) => {
        const books = await (0, hire_invoices_js_1.hireInvoices)({ app, pool, world });
        const publish = async (on, price, kind, from) => {
            const shown = await review(on, [price], kind, from);
            const done = await on.post((0, rate_hires_js_1.controls)(shown.html, 'confirmationGrant'));
            strict_1.default.equal(done.status, 303);
        };
        await publish(await hire(rate_hires_js_1.UNITS, '2026-01-01T00:00', 2), '250');
        await (0, hire_invoices_js_1.publishedEarlier)({ pool });
        const p = await (0, prepared_bills_js_1.preparing)({ app, pool });
        try {
            const ann = await p.owner();
            const { scheduleId } = await p.setUp(ann, rate_hires_js_1.UNITS.local);
            const cents = async (record) => (await p.standing(record)).map((l) => [l.from, l.to, l.cents]);
            const ends = await hire(rate_hires_js_1.UNITS, '2026-01-01T00:00', HALF_YEAR);
            await ends.elapsed(since('2026-04-01'));
            await p.run(scheduleId);
            for (const line of await p.standing(ends.recordId))
                await books.issue(line, '2026-04-01', '250');
            await t.test('the end moves to 10 May after March: April and the May that had begun, then nothing', async () => {
                await ends.extend(129.5);
                for (const day of ['2026-05-01', '2026-06-01', '2026-07-01']) {
                    await ends.elapsed(since(day));
                    await p.run(scheduleId);
                }
                const lines = await p.standing(ends.recordId);
                strict_1.default.deepEqual(lines.map((l) => l.cents), ['25000', '25000', '25000', '25000', '25000']);
            });
            const own = await hire(rate_hires_js_1.UNITS, '2026-01-01T00:00', HALF_YEAR, await customer('Own price'));
            const other = await hire(rate_hires_js_1.UNITS, '2026-01-01T00:00', HALF_YEAR);
            await own.elapsed(since('2026-04-01'));
            await p.run(scheduleId);
            for (const on of [own, other])
                for (const line of await p.standing(on.recordId))
                    await books.issue(line, '2026-04-01', '250');
            // From April on: 300.00 on the base list, 275.00 for one customer.
            await publish(other, '300', undefined, '2026-04-01');
            await publish(own, '275', 'own', '2026-04-01');
            await (0, hire_invoices_js_1.publishedEarlier)({ pool });
            await t.test('the customer’s own new price: 250.00 three times, 275.00 three times, by the run alone', async () => {
                for (const day of ['2026-05-01', '2026-06-01', '2026-07-01']) {
                    await own.elapsed(since(day));
                    await p.run(scheduleId);
                }
                strict_1.default.deepEqual(await cents(own.recordId), [
                    month(1, '25000'),
                    month(2, '25000'),
                    month(3, '25000'),
                    month(4, '27500'),
                    month(5, '27500'),
                    month(6, '27500'),
                ]);
            });
            await t.test('a new price list waits for a person on that record, then the run goes on by it', async () => {
                // April was prepared at 250.00 before the list was changed.
                const fresh = await hire(rate_hires_js_1.UNITS, '2026-01-01T00:00', HALF_YEAR);
                await fresh.elapsed(since('2026-05-01'));
                await p.run(scheduleId);
                strict_1.default.deepEqual(await cents(fresh.recordId), [1, 2, 3].map((k) => month(k, '25000')), 'a new price list reaches a running record by itself');
                await p.run(scheduleId);
                const said = (await p.itemsOf(scheduleId, fresh.recordId)).at(-1);
                strict_1.default.match(said.reason, /Another price list applies now .* generate its charges there/u);
                for (const line of await p.standing(fresh.recordId))
                    await books.issue(line, '2026-05-01', '250');
                await fresh.generate();
                for (const day of ['2026-06-01', '2026-07-01']) {
                    await fresh.elapsed(since(day));
                    await p.run(scheduleId);
                }
                strict_1.default.deepEqual(await cents(fresh.recordId), [
                    month(1, '25000'),
                    month(2, '25000'),
                    month(3, '25000'),
                    month(4, '30000'),
                    month(5, '30000'),
                    month(6, '30000'),
                ]);
            });
            await t.test('two renewals in a row, then the next period: a renewed draft is not a person’s', async () => {
                const on = await hire(rate_hires_js_1.UNITS, '2026-01-01T00:00', HALF_YEAR, await customer('Renewed'));
                await on.elapsed(since('2026-02-01'));
                await p.run(scheduleId);
                const [first] = await p.standing(on.recordId);
                for (const days of [150, 170]) {
                    await on.extend(days);
                    await p.run(scheduleId);
                    const [now, ...more] = await p.standing(on.recordId);
                    strict_1.default.equal(more.length, 0);
                    strict_1.default.equal(now.invoice, first.invoice);
                    strict_1.default.notEqual(now.line, first.line, 'it was not renewed');
                }
                await on.elapsed(since('2026-03-01'));
                await p.run(scheduleId);
                strict_1.default.deepEqual(await cents(on.recordId), [
                    month(1, '25000'),
                    month(2, '25000'),
                ]);
            });
            await t.test('a voided invoice, billed again on purpose: the run goes on after it', async () => {
                const on = await hire(rate_hires_js_1.UNITS, '2026-01-01T00:00', HALF_YEAR, await customer('Voided'));
                await on.elapsed(since('2026-02-01'));
                await p.run(scheduleId);
                const [line] = await p.standing(on.recordId);
                await books.issue(line, '2026-02-01', '250');
                await books.voidInvoice(line.invoice);
                await p.run(scheduleId);
                strict_1.default.deepEqual(await cents(on.recordId), []);
                await on.generate();
                await on.elapsed(since('2026-03-01'));
                await p.run(scheduleId);
                strict_1.default.deepEqual(await cents(on.recordId), [
                    month(1, '25000'),
                    month(2, '25000'),
                ]);
            });
        }
        finally {
            await p.close();
        }
    }, {
        onTestClock: true,
        unitRates: { unit: 'eachMonth', also: [], schedule: 'month' },
        prepared: [rate_hires_js_1.UNITS.local],
    });
});
