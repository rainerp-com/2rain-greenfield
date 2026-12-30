"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-537 (estimate 251 s)
/**
 * HIRE-CORRECT-1, slice 2: what a hand-over or return put right on the page does
 * to the bill. Worked out by hand at 30.00 for each started day: 7 days are
 * 210.00, 5 days 150.00 and 10 days 300.00. The page is read as a person reads
 * it; the clock is the test's.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importDefault(require("node:test"));
const hire_corrections_js_1 = require("../helpers/hire-corrections.js");
const hire_invoices_js_1 = require("../helpers/hire-invoices.js");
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
(0, node_test_1.default)('the bill of a hire whose hand-over or return is put right', { timeout: 1_200_000 }, async (t) => {
    await (0, rate_hires_js_1.withHires)('hire-corrections-bills', [HIRES], false, async (hires) => {
        const { app, pool, world, hire, customer } = hires;
        const first = await hire(HIRES, AGREED, 2);
        const form = (0, rate_hires_js_1.controls)(await first.get(true), 'name="priceAmount0"', `name="pricePlan" value="${HIRES.rule}"`);
        const priced = await first.post({
            ...form,
            priceAmount0: '30',
            priceFrom: '2026-01-01',
        });
        strict_1.default.equal((await first.post((0, rate_hires_js_1.controls)(priced.html, 'confirmationGrant'))).status, 303, (0, rate_hires_js_1.words)(priced.html));
        await (0, hire_invoices_js_1.publishedEarlier)({ pool });
        const books = await (0, hire_invoices_js_1.hireInvoices)({ app, pool, world });
        const ready = (0, ready_to_bill_js_1.readyPages)({ app, pool }, HIRES.local);
        const billed = async (on) => (await ready.standing(on)).map((l) => l.cents);
        await t.test('nothing issued: another return bills the new time, and a hand-over that never was bills nothing', async () => {
            const on = await hire(HIRES, AGREED, 90);
            await on.out(7 * rate_hires_js_1.DAY);
            await on.elapsed(8 * rate_hires_js_1.DAY);
            await on.generate();
            strict_1.default.deepEqual(await billed(on), ['21000']);
            const later = await (0, hire_corrections_js_1.put)(on, 'back', '2026-05-14T10:00');
            (0, hire_corrections_js_1.says)(later.shown, 'came back on 2026-05-14 10:00, not on 2026-05-11 10:00.');
            await on.elapsed(11 * rate_hires_js_1.DAY);
            const moved = await (0, hire_corrections_js_1.put)(on, 'back', '2026-05-14T10:00');
            (0, hire_corrections_js_1.says)(moved.shown, 'Price: CAD 300.00 before tax. For what is recorded now: CAD 210.00.');
            strict_1.default.doesNotMatch(moved.shown, /invoiced already/u);
            await (0, hire_corrections_js_1.done)(moved.press());
            await on.generate();
            strict_1.default.deepEqual(await billed(on), ['30000']);
            const back = await (0, hire_corrections_js_1.put)(on, 'never');
            (0, hire_corrections_js_1.says)(back.shown, 'The return of One on 2026-05-14 10:00 never');
            await (0, hire_corrections_js_1.done)(back.press());
            const never = await (0, hire_corrections_js_1.put)(on, 'never');
            (0, hire_corrections_js_1.says)(never.shown, 'The hand-over of One on 2026-05-04 10:00 never happened.', 'Price: CAD 0.00 before tax.');
            await (0, hire_corrections_js_1.done)(never.press());
            (0, hire_corrections_js_1.says)(await on.refused(), 'It was never handed over, so there is nothing to charge.');
        });
        await t.test('issued: the invoice stays, what is too much is said to the cent, and once credited nothing more is asked', async () => {
            const party = await customer('Back early');
            const on = await hire(HIRES, AGREED, 90, party);
            await on.out(7 * rate_hires_js_1.DAY);
            await on.elapsed(8 * rate_hires_js_1.DAY);
            await on.generate();
            const [line] = await ready.standing(on);
            await books.issue(line, '2026-05-12', '210');
            const earlier = await (0, hire_corrections_js_1.put)(on, 'back', '2026-05-09T10:00');
            (0, hire_corrections_js_1.says)(earlier.shown, 'Price: CAD 150.00 before tax. For what is recorded now: CAD 210.00.', 'An invoice that was issued does not change.', 'That is CAD 60.00 too much: give a credit for CAD 60.00 on ');
            await (0, hire_corrections_js_1.done)(earlier.press());
            (0, hire_corrections_js_1.says)((await on.prepare()).shown, 'There is something to do by hand, and nothing to draft.', 'That is CAD 60.00 too much: HI-', ', 4 to 11 May 2026, 60.00 too much. For it, give a credit for CAD 60.00 on HI-');
            await (await books.credit(party, line, '60', '2026-05-12')).issue();
            const settled = await on.generate();
            (0, hire_corrections_js_1.says)(settled, 'Nothing new to charge.');
            strict_1.default.doesNotMatch(settled, /by hand/u);
        });
        await t.test('issued, taken back, credited, and out again later: the next charge bills all of it, to the cent', async () => {
            const party = await customer('Out later');
            const on = await hire(HIRES, AGREED, 90, party);
            await on.out(7 * rate_hires_js_1.DAY);
            await on.elapsed(8 * rate_hires_js_1.DAY);
            await on.generate();
            const [line] = await ready.standing(on);
            await books.issue(line, '2026-05-12', '210');
            await (0, hire_corrections_js_1.done)((await (0, hire_corrections_js_1.put)(on, 'never')).press());
            const never = await (0, hire_corrections_js_1.put)(on, 'never');
            (0, hire_corrections_js_1.says)(never.shown, 'That is CAD 210.00 too much: give a credit for CAD 210.00 on ');
            await (0, hire_corrections_js_1.done)(never.press());
            (0, hire_corrections_js_1.says)(await on.refused(), 'It was never handed over. CAD 210.00 is billed: give a credit for CAD 210.00 on ');
            await (await books.credit(party, line, '210', '2026-05-12')).issue();
            (0, hire_corrections_js_1.says)(await on.refused(), 'It was never handed over, so there is nothing to charge. What was billed was credited.');
            // It goes out for real, and is back five days later.
            await on.elapsed(9 * rate_hires_js_1.DAY);
            await on.move('start');
            await on.elapsed(14 * rate_hires_js_1.DAY);
            await on.move('return');
            const again = await on.generate();
            (0, hire_corrections_js_1.says)(again, 'CAD 150.00');
            strict_1.default.doesNotMatch(again, /by hand/u);
            strict_1.default.deepEqual((await billed(on)).sort(), ['15000', '21000']);
        });
        await t.test('before the hire begins: said with its way out before the yes, and that way works', async () => {
            const on = await hire(HIRES, AGREED, 90);
            await on.out(7 * rate_hires_js_1.DAY);
            await on.elapsed(8 * rate_hires_js_1.DAY);
            const early = await (0, hire_corrections_js_1.put)(on, 'handOver', '2026-05-03T10:00');
            (0, hire_corrections_js_1.says)(early.shown, 'After this its charge cannot be worked out:', 'was handed over on', 'before this record starts');
            await (0, hire_corrections_js_1.done)(early.press());
            (0, hire_corrections_js_1.says)(await on.refused(), 'before this record starts');
            await on.startAt('2026-05-03T10:00');
            await on.generate();
            strict_1.default.deepEqual(await billed(on), ['24000']);
        });
    }, { onTestClock: true, credits: true });
});
