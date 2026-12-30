"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-418 (estimate 130 s)
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importDefault(require("node:test"));
const ledger_closed_through_fixture_js_1 = require("../helpers/ledger-closed-through-fixture.js");
const staff_books_start_js_1 = require("../helpers/staff-books-start.js");
const staff_browser_fixture_js_1 = require("../helpers/staff-browser-fixture.js");
const staff_credit_lines_js_1 = require("../helpers/staff-credit-lines.js");
const staff_held_money_js_1 = require("../helpers/staff-held-money.js");
const staff_planning_session_js_1 = require("../helpers/staff-planning-session.js");
// CREDIT-PART-1: what happened to the invoice, its accounts or the books since
// it was issued. The credit goes back where the invoice was booked or is
// refused at the review with the true reason, and what it lowers is what the
// invoice still owes.
(0, node_test_1.default)('a credit follows what became of its invoice: paid, part paid, voided, closed or booked elsewhere', async () => {
    await (0, staff_browser_fixture_js_1.withStaffBrowser)(async (f) => {
        const session = await (0, staff_planning_session_js_1.passkeyPlanningSession)(f);
        const model = await session.active();
        const c = await (0, staff_credit_lines_js_1.creditBench)(f, session, model.permissions);
        const { b, scope, customer, credit, accounts, refusedAs } = c;
        // ---- voided and credited again: each void gives the line back
        const start = await b.net();
        const twice = await c.bill(customer, '30');
        const again = () => credit(twice, [[twice.lines[0], '30']]);
        for (const round of ['first', 'second']) {
            const id = await again();
            await b.issue(staff_held_money_js_1.CREDIT, id);
            await refusedAs(await again(), /Only CAD 0(?:\.00)? of an invoice line is left/u, 'a line was credited beside its ' + round + ' credit');
            await c.release(id);
            await c.voided(staff_held_money_js_1.CREDIT, id);
        }
        await c.voided(staff_held_money_js_1.BILL, twice.id);
        strict_1.default.deepEqual(await b.net(), start, 'the voids left a balance');
        // ---- closed books and another currency
        const invoice = await c.bill(customer, '35', '65');
        const [goods, work] = invoice.lines;
        await refusedAs(await credit(invoice, [[goods, '5']], { currency: 'USD' }), /in another currency/u, 'an invoice was credited in another currency');
        const small = await credit(invoice, [[goods, '5']]);
        const close = (through) => (0, ledger_closed_through_fixture_js_1.setClosedThroughAsOwner)(f.pool, `UPDATE platform.ledger_companies SET closed_through=${through}
            WHERE (tenant_id,environment_id,company_id)=($1,$2,$3)`, scope);
        await close(`'${b.terms.document_date}'::date`);
        await refusedAs(small, /ledger\.closedBooks/u, 'a credit was posted in closed books');
        await close('NULL');
        // ---- the invoice's account is retired: said at the review, by name
        const inUse = (active) => c.tamper(`UPDATE platform.ledger_accounts SET active=$4
            WHERE (tenant_id,environment_id,company_id)=($1,$2,$3) AND account_code='4000'`, [...scope, active]);
        const { rows: [later], } = await f.pool.query(`INSERT INTO platform.ledger_accounts(tenant_id,environment_id,company_id,account_id,account_code,kind_role_id,label)
         VALUES ($1,$2,$3,gen_random_uuid(),'4100','northstar.ledger:role.revenue','Later sales') RETURNING account_id AS id`, scope);
        await f.pool.query(`INSERT INTO platform.ledger_account_bindings(tenant_id,environment_id,company_id,role_id,account_id)
         VALUES ($1,$2,$3,'northstar.ledger:role.revenue',$4)`, [...scope, later.id]);
        await inUse(false);
        await refusedAs(small, /booked on account 4000 Sales, which is no longer in use/u, 'the review did not say that the account is retired');
        await inUse(true);
        // ---- booked on two accounts: the entry does not say which line is where
        const elsewhere = await c.bill(customer, '10');
        await c.tamper(`INSERT INTO platform.ledger_lines(tenant_id,environment_id,entry_id,line_number,company_id,account_id,role_id,side,currency_code,amount)
         SELECT l.tenant_id,l.environment_id,l.entry_id,99,l.company_id,$5,'northstar.ledger:role.discounts_given',l.side,l.currency_code,1
           FROM platform.ledger_lines l JOIN platform.ledger_entries x USING (tenant_id,environment_id,entry_id)
          WHERE (x.tenant_id,x.environment_id,x.company_id,x.record_id)=($1,$2,$3,$4)
            AND x.reason_code='openItem.issue' AND l.side='C'`, [...scope, elsewhere.id, later.id]);
        await refusedAs(await credit(elsewhere, [[elsewhere.lines[0], '5']]), /booked on more than one account/u, 'a credit chose one of two accounts by itself');
        await c.tamper(`DELETE FROM platform.ledger_lines
          WHERE (tenant_id,environment_id,company_id)=($1,$2,$3) AND line_number=99`, scope);
        // ---- part paid: only what is still owed is lowered, the rest is kept
        const receipt = await c.paid(invoice.id, '80');
        const large = await credit(invoice, [[work, '65']]);
        const kept = await b.issue(staff_held_money_js_1.CREDIT, large, (words) => strict_1.default.match(words, /owes by CAD 20\.00, from CAD 20\.00\. The rest stays the customer’s credit/u));
        strict_1.default.equal(kept.balance, '45');
        strict_1.default.equal((await b.header(staff_held_money_js_1.BILL, invoice.id)).balance, '0');
        strict_1.default.deepEqual(await accounts(large), ['1100 C 6500', '4000 D 6500'], 'the credit did not go back to the account the invoice was booked on');
        // ---- paid in full: the credit stays the customer's
        const last = await credit(invoice, [[goods, '35']]);
        const whole = await b.issue(staff_held_money_js_1.CREDIT, last, (words) => strict_1.default.match(words, /owes nothing now, so the whole credit stays/u));
        strict_1.default.equal(whole.balance, '35');
        strict_1.default.equal((await b.header(staff_held_money_js_1.RECEIPT, receipt.id)).balance, '0');
        strict_1.default.equal((await b.applied(staff_held_money_js_1.PAYMENT_LINE)).length, 1);
        // ---- a balance this person may not read is never called zero
        const unread = await credit(elsewhere, [[elsewhere.lines[0], '5']]);
        await (0, staff_books_start_js_1.unseatOwner)(f.pool, f.realm, 'northstar.app:permission.' + staff_held_money_js_1.BILL + '_read');
        const blind = await b.issue(staff_held_money_js_1.CREDIT, unread, (words) => {
            strict_1.default.match(words, /What the invoice owes could not be read here/u);
            strict_1.default.doesNotMatch(words, /owes nothing now/u);
        });
        strict_1.default.equal(blind.balance, '5', 'an unread invoice was lowered');
        strict_1.default.equal((await b.header(staff_held_money_js_1.BILL, elsewhere.id)).balance, '10');
    }, { drafts: true, initial: (0, staff_credit_lines_js_1.billInitial)('payment', 'lineCredit') });
});
