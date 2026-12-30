"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-452 (estimate 293 s)
/**
 * RETURN-CREDIT-1, review round 2, on orders of 10 at 5.00 billed by slip: CB-1
 * is 7 for 35.00, CB-2 is 3 for 15.00. Money given on one bill was taken off
 * goods of the other one, so that bill cannot give back all of its own goods.
 *
 * | step                                   | given on CB-1 | on CB-2 | goods |
 * |----------------------------------------|---------------|---------|-------|
 * | CN-1, 5.00 without a quantity, on CB-2 |               |  5.00   |       |
 * | 2 of slip 1 back, less 5.00            |  2 for 5.00   |         | 10.00 |
 * | 3 of slip 2 back: 10.00 is left there  |               | 3 for 10.00 | 25.00 |
 * | the way that is named: 5.00 on CB-1    |  5.00         |         | 25.00 |
 *
 * And while an amount is still open, nobody is told to credit "more".
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importDefault(require("node:test"));
const staff_browser_fixture_js_1 = require("../helpers/staff-browser-fixture.js");
const return_credit_world_js_1 = require("../helpers/return-credit-world.js");
const slip_credits_js_1 = require("../helpers/slip-credits.js");
const staff_held_money_js_1 = require("../helpers/staff-held-money.js");
const staff_books_start_js_1 = require("../helpers/staff-books-start.js");
const staff_planning_session_js_1 = require("../helpers/staff-planning-session.js");
(0, node_test_1.default)('what a bill cannot give back is named, and an open amount is asked for first', async (t) => {
    await (0, staff_browser_fixture_js_1.withStaffBrowser)(async (f) => {
        const session = await (0, staff_planning_session_js_1.passkeyPlanningSession)(f);
        const w = await (0, return_credit_world_js_1.returnCreditBench)(f, session);
        const { voided, given, sold, page, summary, credited, press, used, uses, } = await (0, slip_credits_js_1.slipCredits)(w, 'KIT-8');
        await t.test('the rest is named before the yes, and given', async () => {
            const s = await sold('Rest');
            const one = await given(s.second, '5');
            await s.back(0, '2');
            await credited(s, s.first, '2', '5');
            await s.back(1, '3');
            const rest = `CAD 5.00 of these goods cannot be credited on ${s.second.number}, because ${one.number} took 5.00 there that was taken off for goods of ${s.first.number}. Credit CAD 5.00 on ${s.first.number} without a quantity as well.`;
            for (const [where, said] of [
                ['page', await page(s)],
                ['review', await summary(s)],
            ])
                strict_1.default.ok(said.includes(rest), `the draft is too low and the ${where} does not say so: ${said}`);
            await credited(s, s.second, '3', '10', rest);
            strict_1.default.deepEqual(await s.owed(), ['30', '0']);
            // Issued without the rest: it stays named, and nothing is "settled".
            const left = await w.refusedCredit(s.id, /Nothing is drafted/u, 'rest');
            strict_1.default.ok(left.includes(rest), left);
            const last = await given(s.first, '5');
            // 5.00 + 5.00 + 10.00 + 5.00 for goods of 25.00: 5 of 10 are kept.
            strict_1.default.deepEqual(await s.owed(), ['25', '0']);
            const done = await w.refusedCredit(s.id, /nothing left to credit/u, 'given twice');
            strict_1.default.doesNotMatch(done, /cannot be credited on/u);
            // The review's second case of an amount that is still open.
            await s.back(0, '1');
            const way = `${last.number} took back 5.00 without saying how many. If it was for these goods`;
            for (const [where, said] of [
                ['press', await press(s)],
                ['page', (await w.pageNotes(s.id)).join(' ')],
            ]) {
                strict_1.default.ok(said.includes(way), `the billing ${where} does not name the open amount: ${said}`);
                strict_1.default.doesNotMatch(said, /Credit 1 more/u);
            }
            await credited(s, s.first, '1', '5');
            strict_1.default.deepEqual(await s.owed(), ['20', '0']);
        });
        await t.test('the rest given first: the draft says so', async () => {
            const s = await sold('First');
            const one = await given(s.second, '5');
            await s.back(0, '2');
            await credited(s, s.first, '2', '5');
            await s.back(1, '3');
            const other = await given(s.first, '5');
            const said = await summary(s);
            strict_1.default.ok(said.includes(`CAD 5.00 of these goods cannot be credited on ${s.second.number}, because ${one.number} took 5.00 there that was taken off for goods of ${s.first.number}. ${other.number} gave that back already: leave ${other.number} as it is.`), said);
            strict_1.default.doesNotMatch(said, /void it and give it again/u);
            await credited(s, s.second, '3', '10');
            strict_1.default.deepEqual(await s.owed(), ['25', '0']);
            await w.refusedCredit(s.id, /nothing left to credit/u, 'again');
        });
        await t.test('a bill that can give nothing more', async () => {
            const s = await sold('Nothing');
            const one = await given(s.second, '15');
            await s.back(0, '4');
            await credited(s, s.first, '4', '5');
            await s.back(1, '3');
            const said = await w.refusedCredit(s.id, /Nothing is drafted/u, 'nothing can be drafted on that bill');
            strict_1.default.ok(said.includes(`CAD 15.00 of these goods cannot be credited on ${s.second.number}, because ${one.number} took 15.00 there that was taken off for goods of ${s.first.number}. Credit CAD 15.00 on ${s.first.number} without a quantity as well.`), `what the bill cannot give is not named: ${said}`);
            await given(s.first, '15');
            // 15.00 + 5.00 + 15.00 for 7 at 5.00.
            strict_1.default.deepEqual(await s.owed(), ['15', '0']);
            strict_1.default.doesNotMatch(await page(s), /Credit CAD/u);
        });
        await t.test('an amount given after a lower credit is open', async () => {
            const s = await sold('Fee');
            await s.back(0, '2');
            await given(s.first, '8', '2');
            const two = await given(s.first, '5');
            await s.back(0, '1');
            const way = `${two.number} took back 5.00 without saying how many. If it was for these goods, void it and give it again with the quantity 1.`;
            for (const [where, said] of [
                ['press', await press(s)],
                ['page', (await w.pageNotes(s.id)).join(' ')],
            ]) {
                strict_1.default.ok(said.includes(way), `the billing ${where} does not name the open amount: ${said}`);
                strict_1.default.doesNotMatch(said, /Credit 1 more/u, `the billing ${where} asks for more credit beside an open amount`);
            }
            // That way, to its end: 8.00 and 5.00 for the 3, the fee kept.
            await voided(two);
            await given(s.first, '5', '1');
            strict_1.default.deepEqual(await s.owed(), ['22', '15']);
            await w.refusedCredit(s.id, /nothing left to credit/u, 'again');
        });
        // Last: the right is taken away and stays away.
        await t.test('a void names no credit that may not be read', async () => {
            const s = await sold('Withheld');
            const one = await given(s.first, '5');
            await s.back(0, '2');
            const two = await credited(s, s.first, '2', '5');
            await w.release(one.id, (await used()).filter((id) => id !== uses.get(one.id)));
            await strict_1.default.rejects(w.voided(staff_held_money_js_1.CREDIT, one.id), new RegExp(`${two.number} was lowered by 5\\.00 because`, 'u'));
            await (0, staff_books_start_js_1.unseatOwner)(f.pool, f.realm, `northstar.app:permission.${staff_held_money_js_1.CREDIT}_lines_read`);
            await strict_1.default.rejects(w.voided(staff_held_money_js_1.CREDIT, one.id), (error) => {
                strict_1.default.match(error.message, /This credit cannot be voided yet: another credit note that you may not read was lowered because of it\. Ask someone who may read credit notes to void that one first\./u);
                strict_1.default.ok(!error.message.includes(two.number) &&
                    !error.message.includes('5.00'), `a credit note was told to a person who may not read it: ${error.message}`);
                return true;
            });
        });
    }, { drafts: true, initial: (0, slip_credits_js_1.slipCreditInitial)() });
});
