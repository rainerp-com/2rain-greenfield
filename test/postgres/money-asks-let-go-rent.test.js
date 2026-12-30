"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-45 (estimate 700 s)
/**
 * MONEY-ASKS-1 on PostgreSQL: rent after "do not bill it again". At 30.00 for
 * each started day 7 days are 210.00 and 9 days 270.00. Rent billed ahead:
 * 1,000.00 and a waiver of 120.00 for 28 days, back after 10.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importDefault(require("node:test"));
const credit_ahead_world_js_1 = require("../helpers/credit-ahead-world.js");
const hire_corrections_js_1 = require("../helpers/hire-corrections.js");
const hire_invoices_js_1 = require("../helpers/hire-invoices.js");
const let_go_js_1 = require("../helpers/let-go.js");
const pause_steps_js_1 = require("../helpers/pause-steps.js");
const rate_hires_js_1 = require("../helpers/rate-hires.js");
const ready_to_bill_js_1 = require("../helpers/ready-to-bill.js");
const HIRES = {
    local: 'custom_hires',
    label: 'Hires',
    tools: 'Tools',
    schedule: 'end',
    rule: 'Day rate',
    units: ['day'],
    prices: ['30'],
    corrections: true,
};
const AGREED = '2026-05-04T10:00';
(0, node_test_1.default)('rent corrected after "do not bill it again"', { timeout: 900_000 }, () => (0, rate_hires_js_1.withHires)('money-asks-let-go-rent', [HIRES], false, async (hires) => {
    const { app, pool, world, hire, customer } = hires;
    const first = await hire(HIRES, AGREED, 2);
    const priced = await first.post({
        ...(0, rate_hires_js_1.controls)(await first.get(true), 'name="priceAmount0"', `name="pricePlan" value="${HIRES.rule}"`),
        priceAmount0: '30',
        priceFrom: '2026-01-01',
    });
    strict_1.default.equal((await first.post((0, rate_hires_js_1.controls)(priced.html, 'confirmationGrant'))).status, 303);
    await (0, hire_invoices_js_1.publishedEarlier)({ pool });
    const books = await (0, hire_invoices_js_1.hireInvoices)({ app, pool, world });
    const ready = (0, ready_to_bill_js_1.readyPages)({ app, pool }, HIRES.local);
    /** Out for 7 days, back, 210.00 issued, and that is let go. */
    const waived = async (name) => {
        const on = await hire(HIRES, AGREED, 90, await customer(name));
        await on.out(7 * rate_hires_js_1.DAY);
        await on.elapsed(12 * rate_hires_js_1.DAY);
        await on.generate();
        const [line] = await ready.standing(on);
        strict_1.default.equal(line.cents, '21000');
        await books.issue(line, '2026-05-12', '210');
        await (0, let_go_js_1.letGo)(world, hire_invoices_js_1.HIRE_INVOICE, line.invoice);
        return { on, line: line };
    };
    const cents = async (on) => (await on.lines()).map((l) => l.cents).sort();
    const back = async (on, when) => (0, hire_corrections_js_1.done)((await (0, hire_corrections_js_1.put)(on, 'back', when)).press());
    // Two days more: 60.00, and never the 210.00 again.
    const { on, line } = await waived('Longer');
    (0, hire_corrections_js_1.says)((await on.prepare()).shown, 'Nothing new to charge.');
    await back(on, '2026-05-13T10:00');
    await on.generate();
    strict_1.default.deepEqual(await cents(on), ['21000', '6000']);
    const second = (await ready.standing(on)).find((l) => l.cents === '6000');
    await books.issue(second, '2026-05-14', '60');
    // Corrected with no change of price: nothing is to bill by hand.
    await back(on, '2026-05-13T09:00');
    const { shown } = await on.prepare();
    strict_1.default.doesNotMatch(shown, /by hand/u, 'waived rent is asked by hand');
    (0, hire_corrections_js_1.says)(shown, 'Nothing new to charge.');
    strict_1.default.doesNotMatch((0, rate_hires_js_1.words)(await on.get()), /by hand/u);
    // One day less: 30.00 of the invoice that stands, not of the other.
    const less = await (0, hire_corrections_js_1.put)(on, 'back', '2026-05-12T10:00');
    (0, hire_corrections_js_1.says)(less.shown, 'CAD 210.00 of the cost is not to be billed', 'That is CAD 30.00 too much');
    strict_1.default.match(less.shown, let_go_js_1.NOTHING_TO_CREDIT);
    // Four days: the 60.00 that is invoiced, and nothing of the 210.00.
    (0, hire_corrections_js_1.says)((await (0, hire_corrections_js_1.put)(on, 'back', '2026-05-08T10:00')).shown, 'That is CAD 60.00 too much');
    await (0, let_go_js_1.billAgain)(world, hire_invoices_js_1.HIRE_INVOICE, line.invoice);
    await on.generate();
    strict_1.default.deepEqual(await cents(on), ['21000', '21000', '6000']);
    (0, hire_corrections_js_1.says)((await on.prepare()).shown, 'Nothing new to charge.');
    // A later start inside the waived week, with the week after it invoiced:
    // 11 days are 330.00, 4 of them (120.00) waived and 210.00 invoiced.
    const later = await waived('Later start');
    await later.on.elapsed(15 * rate_hires_js_1.DAY);
    await back(later.on, '2026-05-18T10:00');
    await later.on.generate();
    const week2 = (await ready.standing(later.on)).find((l) => l.line !== later.line.line);
    strict_1.default.equal(week2.cents, '21000');
    await books.issue(week2, '2026-05-18', '210');
    const moved = await (0, hire_corrections_js_1.put)(later.on, 'handOver', '2026-05-07T10:00');
    (0, hire_corrections_js_1.says)(moved.shown, 'CAD 120.00 of the cost is not to be billed');
    await (0, hire_corrections_js_1.done)(moved.press());
    strict_1.default.doesNotMatch((0, rate_hires_js_1.words)(await later.on.get()), /too much|give a credit|by hand/u, 'waived days are taken off the invoice that stands');
    (0, hire_corrections_js_1.says)((await later.on.prepare()).shown, 'Nothing new to charge.');
    // Shorter, and nothing else was invoiced: no credit is asked for.
    const short = await waived('Shorter');
    await back(short.on, '2026-05-09T10:00');
    const page = (0, rate_hires_js_1.words)(await short.on.get());
    strict_1.default.doesNotMatch(page, /give a credit|credit it/iu);
    await (0, let_go_js_1.billAgain)(world, hire_invoices_js_1.HIRE_INVOICE, short.line.invoice);
    await short.on.generate();
    strict_1.default.deepEqual(await cents(short.on), ['15000', '21000']);
}, { onTestClock: true }));
(0, node_test_1.default)('rent billed ahead, let go, and back early', { timeout: 900_000 }, () => (0, credit_ahead_world_js_1.withAheadHires)('money-asks-let-go-ahead', credit_ahead_world_js_1.AHEAD, async (w) => {
    const on = await w.late(credit_ahead_world_js_1.AHEAD, 10);
    strict_1.default.match((0, rate_hires_js_1.words)(await on.get()), /Billed 336\.00 ahead/u);
    await (0, let_go_js_1.letGo)(w.hires.world, hire_invoices_js_1.HIRE_INVOICE, on.invoice);
    const page = (0, rate_hires_js_1.words)(await on.get());
    strict_1.default.doesNotMatch(page, /Billed [\d.,]+ ahead/u, 'waived rent is given back');
    strict_1.default.match(page, let_go_js_1.NOTHING_TO_CREDIT);
    strict_1.default.equal((await w.seen(on)).preparedId, undefined);
    await (0, let_go_js_1.billAgain)(w.hires.world, hire_invoices_js_1.HIRE_INVOICE, on.invoice);
    await on.generate();
    const made = (await on.lines()).filter((l) => l.invoice !== on.invoice);
    strict_1.default.deepEqual(made.map((l) => l.cents).sort(), ['70000', '8400']);
}));
const WEEKS = {
    local: 'custom_machine_hires',
    label: 'Machine hires',
    tools: 'Machines',
    schedule: 'days7',
    rule: 'Daily',
    units: ['day'],
    prices: ['30'],
    downTime: true,
};
const START = '2026-05-04T09:00';
(0, node_test_1.default)('down time inside a week that was let go is given back on no bill and no credit', { timeout: 900_000 }, () => (0, rate_hires_js_1.withHires)('money-asks-let-go-down', [WEEKS], false, async (hires) => {
    const { app, pool, world, hire, customer, review } = hires;
    const first = await hire(WEEKS, START, 14);
    const priced = await first.post((0, rate_hires_js_1.controls)((await review(first, WEEKS.prices)).html, 'confirmationGrant'));
    strict_1.default.equal(priced.status, 303);
    await (0, hire_invoices_js_1.publishedEarlier)({ pool });
    const books = await (0, hire_invoices_js_1.hireInvoices)({ app, pool, world });
    const ready = (0, ready_to_bill_js_1.readyPages)({ app, pool }, WEEKS.local);
    const steps = (0, pause_steps_js_1.pauseSteps)({ pool, world }, WEEKS);
    const at = (days) => new Date(Date.parse('2026-05-04T15:00:00.000Z') + days * rate_hires_js_1.DAY).toISOString();
    const cents = async (on) => (await on.lines()).map((line) => line.cents);
    /** Week 1 is 7 x 30.00 = 210.00, issued, and that is let go. */
    const waived = async (name) => {
        const on = await hire(WEEKS, START, 14, await customer(name));
        await on.out(null);
        await on.elapsed(7 * rate_hires_js_1.DAY + rate_hires_js_1.HOUR);
        await on.generate();
        const [line] = await ready.standing(on);
        await books.issue(line, '2026-05-11', '210');
        await (0, let_go_js_1.letGo)(world, hire_invoices_js_1.HIRE_INVOICE, line.invoice);
        return { on, line: line };
    };
    const GIVEN_BACK = /smaller by it|too much|more than the time|credit it/u;
    // It goes on: days 3 and 4 were down, and week 2 costs all of 210.00.
    const { on, line } = await waived('Goes on');
    await on.elapsed(8 * rate_hires_js_1.DAY);
    await steps.down(on, at(2), at(4));
    strict_1.default.doesNotMatch((0, rate_hires_js_1.words)(await on.get()), GIVEN_BACK);
    await on.elapsed(14 * rate_hires_js_1.DAY + rate_hires_js_1.HOUR);
    const shown = await on.generate();
    strict_1.default.doesNotMatch(shown, GIVEN_BACK);
    strict_1.default.deepEqual(await cents(on), ['21000', '21000'], 'waived days came off a bill that is paid');
    // Billed after all: the 5 days of week 1 that count are 150.00, once;
    // weeks 2 and 3 are 210.00 each, so 19 days are 570.00 in all.
    await (0, let_go_js_1.billAgain)(world, hire_invoices_js_1.HIRE_INVOICE, line.invoice);
    await on.elapsed(21 * rate_hires_js_1.DAY);
    await on.move('return');
    await on.elapsed(21 * rate_hires_js_1.DAY + rate_hires_js_1.HOUR);
    for (let week = 1; week <= 3; week += 1)
        await on.generate();
    strict_1.default.deepEqual((await ready.standing(on)).map((l) => l.cents).sort(), ['15000', '21000', '21000']);
    (0, hire_corrections_js_1.says)((await on.prepare()).shown, 'Nothing new to charge.');
    // Week 2 is invoiced already, and then a day of it was down too. Bill 3
    // is 18 days, 540.00, less 150.00 and 210.00; bill 4 is a whole week.
    // The same where no day of week 1 was down: 210.00 is waived.
    const weekly = async (name, down) => {
        const { on, line } = await waived(name);
        /** The bill of that week, made on its last day and issued. */
        const week = async (of, cents, why = name) => {
            await on.elapsed(of * 7 * rate_hires_js_1.DAY + rate_hires_js_1.HOUR);
            await on.generate();
            const made = (await on.lines()).at(-1);
            strict_1.default.equal(made.cents, cents, why);
            const dated = new Date(Date.UTC(2026, 4, 4 + of * 7));
            await books.issue(made, dated.toISOString().slice(0, 10), String(Number(cents) / 100));
            return made;
        };
        const second = await week(2, '21000');
        if (down)
            await steps.down(on, at(2), at(4));
        strict_1.default.doesNotMatch((0, rate_hires_js_1.words)(await on.get()), GIVEN_BACK, 'waived days are asked back from the invoice that stands');
        await steps.down(on, at(9), at(10));
        await week(3, '18000');
        await week(4, '21000', 'the waived days came off the bill after next');
        strict_1.default.doesNotMatch((0, rate_hires_js_1.words)(await on.get()), /cannot be worked out/u);
        return { on, line, second };
    };
    await weekly('No day down in week 1', false);
    const { on: both, second } = await weekly('Both weeks', true);
    // FIXTURE: a bill printed for days of the waived week and of the next.
    // Nobody can tell what is left, so nothing is drafted, in words.
    const client = await pool.connect();
    try {
        await client.query('SET session_replication_role = replica');
        await client.query('UPDATE platform.billing_charge_lines SET period_start=$2, covers=NULL WHERE line_id=$1', [second.line, at(5)]);
    }
    finally {
        await client.query('RESET session_replication_role');
        client.release();
    }
    await both.elapsed(35 * rate_hires_js_1.DAY + rate_hires_js_1.HOUR);
    const before = (await cents(both)).length;
    strict_1.default.match(await both.generate(), /What is left to bill cannot be worked out, so nothing is drafted/u);
    strict_1.default.equal((await cents(both)).length, before, 'something was drafted although nobody can tell what is left');
    // What is surely too much is still said: 13 days are 390.00, and the
    // three bills that stand are 600.00.
    await steps.down(both, at(14), at(34));
    strict_1.default.match((0, rate_hires_js_1.words)(await both.get()), /Billed 210\.00 more than the time costs so far/u, 'too much on the bills that stand is hidden');
}, { onTestClock: true }));
