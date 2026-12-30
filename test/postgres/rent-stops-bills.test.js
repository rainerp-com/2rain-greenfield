"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-776 (estimate 200 s)
/**
 * RENT-STOPS-1 on PostgreSQL: a stop or a collection that is entered, moved or
 * taken back after a bill was issued. The invoice stands as it is; the next
 * bill has the rest, or a credit does, and the page says which. 30.00 a day,
 * billed every 28 days, worked out by hand. Day n is n days after the hand-over
 * on 1 June 2026, 09:00.
 *
 * Hires and machines are a test case only (rule 17).
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importDefault(require("node:test"));
const hire_invoices_js_1 = require("../helpers/hire-invoices.js");
const pause_steps_js_1 = require("../helpers/pause-steps.js");
const rate_hires_js_1 = require("../helpers/rate-hires.js");
const ready_to_bill_js_1 = require("../helpers/ready-to-bill.js");
const TYPE = {
    local: 'custom_hires',
    label: 'Hires',
    tools: 'Pumps',
    schedule: 'days28',
    rule: 'Daily',
    units: ['day'],
    prices: ['30'],
    downTime: true,
    chargeStop: true,
    moments: true,
};
const START = '2026-06-01T09:00';
const at = (days) => new Date(Date.parse('2026-06-01T15:00:00.000Z') + days * rate_hires_js_1.DAY).toISOString();
const STOP = 'operatorRequested';
/** 17:00 of a day, 8 hours after the hour it went out. */
const EVENING = 8 / 24;
(0, node_test_1.default)('RENT-STOPS-1: a moment entered after a bill', { timeout: 600_000 }, async (t) => {
    await (0, rate_hires_js_1.withHires)('rent-stops-bills', [TYPE], false, async ({ app, pool, world, hire, customer, review }) => {
        const priced = await hire(TYPE, START, 60);
        const done = await priced.post((0, rate_hires_js_1.controls)((await review(priced, TYPE.prices)).html, 'confirmationGrant'));
        strict_1.default.equal(done.status, 303, (0, rate_hires_js_1.words)(done.html));
        await (0, hire_invoices_js_1.publishedEarlier)({ pool });
        const books = await (0, hire_invoices_js_1.hireInvoices)({ app, pool, world });
        const ready = (0, ready_to_bill_js_1.readyPages)({ app, pool }, TYPE.local);
        const { step, stop, collect, correctMoment } = (0, pause_steps_js_1.pauseSteps)({ pool, world }, TYPE);
        const cents = async (on) => (await on.lines()).map((line) => line.cents);
        const out = async (party) => {
            const on = await hire(TYPE, START, 60, party);
            await on.out(null);
            return on;
        };
        const back = async (on, day) => {
            await on.elapsed(day * rate_hires_js_1.DAY);
            await step(on, 'return');
            await on.elapsed(day * rate_hires_js_1.DAY + rate_hires_js_1.HOUR);
        };
        await t.test('840.00 issued, stopped on day 25: 60.00 too much, told right while it is out and once it is fetched', async () => {
            const party = await customer('Billed ahead of the call');
            const on = await out(party);
            await on.elapsed(28 * rate_hires_js_1.DAY + rate_hires_js_1.HOUR);
            await on.generate();
            strict_1.default.deepEqual(await cents(on), ['84000']);
            const [line] = await ready.standing(on);
            await books.issue(line, '2026-06-29', '840');
            await stop(on, at(25 + EVENING));
            // While it is out it may be charged again, so a bill settles it.
            strict_1.default.match(await on.generate(), /Billed 60\.00 more than the time costs so far, .*?do not credit it\./u);
            await on.elapsed(29 * rate_hires_js_1.DAY);
            await collect(on);
            // Nothing is charged after it, so no later bill comes.
            const owed = /Billed 60\.00 more than the time costs, .*?No later bill can take it off, so credit it\./u;
            strict_1.default.match(await on.generate(), owed);
            strict_1.default.match((0, rate_hires_js_1.words)(await on.get()), owed);
            await back(on, 30);
            strict_1.default.match(await on.generate(), owed);
            strict_1.default.deepEqual(await cents(on), ['84000']);
            await (await books.credit(party, line, '60', '2026-07-01')).issue();
            const settled = await on.generate();
            strict_1.default.doesNotMatch(settled, /credit it|more than the time/u);
            // It was called on day 28 in truth: 29 days, 870.00. 30.00 is on
            // the next bill, and the 60.00 credited is billed by hand: 90.00.
            await correctMoment(on, STOP, at(28 + EVENING));
            const next = await on.generate();
            strict_1.default.match(next, /60\.00 of the earlier bills was credited, and no later bill counts a credit\./u);
            strict_1.default.deepEqual(await cents(on), ['84000', '3000']);
        });
        await t.test('the last bill is issued at 240.00, then the stop is taken back: 30.00 more', async () => {
            const on = await out(await customer('Home already'));
            await on.elapsed(8 * rate_hires_js_1.DAY);
            await stop(on);
            await on.elapsed(9 * rate_hires_js_1.DAY);
            await collect(on);
            await back(on, 10);
            await on.generate();
            const [line] = await ready.standing(on);
            await books.issue(line, '2026-06-11', '240');
            await correctMoment(on, STOP);
            await on.generate();
            strict_1.default.deepEqual((await cents(on)).sort(), ['24000', '3000']);
            strict_1.default.match(await on.generate(), /Nothing new to charge\./u);
        });
        await t.test('stopped, billed after 28 days, charged again, and stopped once more: each day once', async () => {
            const on = await out(await customer('Twice'));
            await on.elapsed(20 * rate_hires_js_1.DAY);
            await stop(on);
            await on.elapsed(24 * rate_hires_js_1.DAY);
            await step(on, 'charge_go_on');
            await on.elapsed(28 * rate_hires_js_1.DAY + rate_hires_js_1.HOUR);
            await on.generate();
            // 28 days less 4.
            strict_1.default.deepEqual(await cents(on), ['72000']);
            const [line] = await ready.standing(on);
            await books.issue(line, '2026-06-29', '720');
            await on.elapsed(31 * rate_hires_js_1.DAY);
            await stop(on);
            await on.elapsed(33 * rate_hires_js_1.DAY);
            await collect(on);
            await back(on, 35);
            await on.generate();
            // 31 days less 4 are 810.00.
            strict_1.default.deepEqual((await cents(on)).sort(), ['72000', '9000'].sort());
        });
    }, { onTestClock: true, credits: true });
});
