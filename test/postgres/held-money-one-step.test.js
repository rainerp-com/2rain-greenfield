"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-520 (estimate 259 s)
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importDefault(require("node:test"));
const staff_browser_fixture_js_1 = require("../helpers/staff-browser-fixture.js");
const staff_credit_lines_js_1 = require("../helpers/staff-credit-lines.js");
const staff_held_money_js_1 = require("../helpers/staff-held-money.js");
const staff_planning_session_js_1 = require("../helpers/staff-planning-session.js");
// CREDIT-PART-1: one confirmed press releases a held deposit, voids its hold
// and applies it to an invoice. All of it happens or none of it, a second
// press adds nothing, and the books and the records agree after every step.
// `held-money-refused` has the presses that cannot finish.
(0, node_test_1.default)('one press uses held money on an invoice once, and that invoice is then credited', async () => {
    await (0, staff_browser_fixture_js_1.withStaffBrowser)(async (f) => {
        const session = await (0, staff_planning_session_js_1.passkeyPlanningSession)(f);
        const model = await (0, staff_held_money_js_1.publishCreditUse)(session, {
            label: 'Held money',
            application: 'Hold allocation',
            prefix: 'HM',
            heldFor: staff_held_money_js_1.ORDER,
        });
        const c = await (0, staff_credit_lines_js_1.creditBench)(f, session, model.permissions);
        const { b, customer, other } = c;
        const { hold, state, everything } = await (0, staff_held_money_js_1.heldPresses)(b, customer, f.locationId);
        // ---- used on an invoice: one press, three steps
        const receipt = await b.receive(customer, '300');
        const invoice = await c.bill(customer, '80.05');
        const theirs = await b.bill(other, '50');
        const first = await hold('300', receipt.id);
        strict_1.default.equal(await b.agree(), 30000);
        const all = [
            [staff_held_money_js_1.RECEIPT, receipt.id],
            [staff_held_money_js_1.HOLD, first.held.id],
            [staff_held_money_js_1.BILL, invoice.id],
        ];
        const before = await everything(...all);
        const page = await b.page(staff_held_money_js_1.RECEIPT, receipt.id, 'held');
        strict_1.default.match(page, /CB-0*1 · CAD 80\.05/u, 'the invoice is not offered');
        strict_1.default.ok(!page.includes(theirs.id), "another customer's invoice is offered");
        for (const to of [
            { target: invoice.id, amount: '80.06' },
            { target: theirs.id, amount: '50' },
        ])
            strict_1.default.equal((await b.reviewHeldUse(receipt.id, first.line, to)).status, 422, 'a use that cannot be was reviewed');
        const review = await b.reviewHeldUse(receipt.id, first.line, {
            target: invoice.id,
            amount: '80.05',
        });
        strict_1.default.match(review.html, /Release CAD 300\.00 held on HM-0*1, void HM-0*1 and apply CAD 80\.05 from RC-0*1 to [^?]*CB-0*1\? CAD 219\.95 of RC-0*1 is then the customer’s credit/u);
        strict_1.default.deepEqual(await everything(...all), before, 'a review wrote');
        const pressed = await review.confirm();
        strict_1.default.equal(pressed.status, 303, pressed.html);
        strict_1.default.equal(await b.agree(), 0);
        strict_1.default.equal(await state(staff_held_money_js_1.HOLD, first.held.id), 'void');
        strict_1.default.equal((await b.header(staff_held_money_js_1.BILL, invoice.id)).balance, '0');
        strict_1.default.equal((await b.header(staff_held_money_js_1.RECEIPT, receipt.id)).balance, '219.95');
        strict_1.default.deepEqual(await b.net(), {
            receivable: -16995,
            revenue: -13005,
            undeposited_funds: 30000,
        });
        const after = await everything(...all);
        const again = await review.confirm();
        strict_1.default.equal(again.status, 303, 'the retry was refused');
        strict_1.default.deepEqual(await everything(...all), after, 'a second press used the deposit twice');
        // ---- the deposit paid the invoice: a credit of it stays the customer's
        const back = await c.credit(invoice, [[invoice.lines[0], '80.05']]);
        const kept = await b.issue(staff_held_money_js_1.CREDIT, back, (words) => strict_1.default.match(words, /owes nothing now, so the whole credit stays/u));
        strict_1.default.equal(kept.balance, '80.05');
        strict_1.default.equal((await b.header(staff_held_money_js_1.RECEIPT, receipt.id)).balance, '219.95');
        strict_1.default.equal(await b.agree(), 0);
    }, { drafts: true, initial: (0, staff_credit_lines_js_1.billInitial)('payment', 'lineCredit') });
});
