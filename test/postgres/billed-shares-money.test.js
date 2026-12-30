"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-370 (estimate 158 s)
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importDefault(require("node:test"));
const staff_browser_fixture_js_1 = require("../helpers/staff-browser-fixture.js");
const staff_credit_lines_js_1 = require("../helpers/staff-credit-lines.js");
const staff_held_money_js_1 = require("../helpers/staff-held-money.js");
const staff_planning_session_js_1 = require("../helpers/staff-planning-session.js");
const shares_setup_js_1 = require("../helpers/shares-setup.js");
const visible_text_js_1 = require("../helpers/visible-text.js");
// EVERY-LINKED-1, with books: a phase of 10,000.00 with a deposit of 2,000.00
// is billed at 40 %. The page tells the 800.00 to take off apart from what was
// really applied, and what a credit note took back; a bill with money on it is
// not voided, and the shares that are billed stay as they are.
(0, node_test_1.default)('a share, its deposit really applied and a part of it credited: the page and the books agree', async () => {
    await (0, staff_browser_fixture_js_1.withStaffBrowser)(async (f) => {
        const session = await (0, staff_planning_session_js_1.passkeyPlanningSession)(f);
        const model = await session.active();
        const c = await (0, staff_credit_lines_js_1.creditBench)(f, session, model.permissions);
        const { b, customer } = c;
        const project = await b.create(shares_setup_js_1.PROJECT, { name: 'Hall', currency: 'CAD' }, { customer });
        const phase = await b.create(shares_setup_js_1.PHASE, {
            line_number: '1',
            phase: 'Frame',
            agreed: '10000',
            deposit: '2000',
        }, { parent: project });
        const press = async (upTo) => {
            const { capabilityResult } = await b.invoke(await b.request(`${shares_setup_js_1.PROJECT}_customer_bill_generate`, {
                recordId: project,
                expectedRevision: 1,
                shares: [{ lineId: phase, upTo }],
            }));
            const { documentId } = capabilityResult;
            await b.invoke(await b.request(`${staff_held_money_js_1.BILL}_update`, {
                recordId: documentId,
                expectedRevision: (await b.header(staff_held_money_js_1.BILL, documentId)).revision,
                patch: {
                    [`northstar.app:field.${staff_held_money_js_1.BILL}_document_date`]: b.terms.document_date,
                },
            }));
            return documentId;
        };
        const page = async () => (0, visible_text_js_1.visibleText)(await b.page(shares_setup_js_1.PROJECT, project));
        const lineOf = async (bill) => (await f.pool.query(`SELECT line_id::text AS id FROM platform.open_item_supplied_lines WHERE item_id = $1 AND released_at IS NULL`, [bill])).rows[0].id;
        const first = await press('40');
        await b.issue(staff_held_money_js_1.BILL, first);
        const { number, balance } = await b.header(staff_held_money_js_1.BILL, first);
        strict_1.default.equal(balance, '4000');
        strict_1.default.deepEqual(await b.net(), { receivable: 400000, revenue: -400000 });
        strict_1.default.match(await page(), new RegExp(`${number}: deposit to take off this bill CAD 800\\.00; money really applied to it so far CAD 0\\.00\\.`, 'u'), 'the page called a deposit used that nobody applied');
        // ---- 1,000.00 of the bill is credited and nothing is paid: the credit is
        // told as a credit, no cent of the deposit is off, no share comes back
        const note = await c.credit({ id: first }, [
            [await lineOf(first), '1000'],
        ]);
        await b.issue(staff_held_money_js_1.CREDIT, note);
        strict_1.default.equal((await b.header(staff_held_money_js_1.BILL, first)).balance, '3000');
        const credited = await page();
        strict_1.default.match(credited, /deposit to take off this bill CAD 800\.00; money really applied to it so far CAD 0\.00, and credits of CAD 1,000\.00, which are no deposit\./u, 'a credit note was told as deposit money');
        strict_1.default.match(credited, /Billed so far 40 %, CAD 4,000\.00 of CAD 10,000\.00\. At most 60 % more, CAD 6,000\.00, is still to bill\./u);
        strict_1.default.match(credited, /CAD 1,000\.00 of it was credited\. A credit gives no share back: to charge that again, add a line for it\./u, 'the page is silent about a credit');
        // ---- the customer's 2,000.00; 800.00 of it is applied by a person
        const receipt = await b.receive(customer, '2000');
        await b.apply(receipt.id, first, '800');
        strict_1.default.equal((await b.header(staff_held_money_js_1.BILL, first)).balance, '2200');
        strict_1.default.equal((await b.header(staff_held_money_js_1.RECEIPT, receipt.id)).balance, '1200');
        strict_1.default.match(await page(), /deposit to take off this bill CAD 800\.00; money really applied to it so far CAD 800\.00, and credits of CAD 1,000\.00, which are no deposit\./u);
        strict_1.default.deepEqual(await b.net(), {
            receivable: 100000,
            revenue: -300000,
            undeposited_funds: 200000,
        });
        // ---- money stands on it: it is not voided, and its share stays billed
        await strict_1.default.rejects(c.voided(staff_held_money_js_1.BILL, first), (error) => {
            strict_1.default.match(error.message, /openItem\.notOpen/u);
            return true;
        }, 'a bill with a payment on it was voided');
        strict_1.default.equal((await b.applied(staff_held_money_js_1.PAYMENT_LINE)).length, 1);
        // ---- the rest: exactly 6,000.00, with 1,200.00 of the deposit
        const last = await press('100');
        await b.issue(staff_held_money_js_1.BILL, last);
        strict_1.default.equal((await b.header(staff_held_money_js_1.BILL, last)).balance, '6000');
        await b.apply(receipt.id, last, '1200');
        strict_1.default.equal((await b.header(staff_held_money_js_1.BILL, last)).balance, '4800');
        strict_1.default.equal((await b.header(staff_held_money_js_1.RECEIPT, receipt.id)).balance, '0');
        strict_1.default.match(await page(), /Nothing is left to bill\./u);
        strict_1.default.deepEqual(await b.net(), {
            receivable: 700000,
            revenue: -900000,
            undeposited_funds: 200000,
        });
    }, { drafts: true, initial: (0, shares_setup_js_1.sharesInitial)() });
});
