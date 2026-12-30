"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-490 (estimate 210 s)
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importDefault(require("node:test"));
const staff_books_start_js_1 = require("../helpers/staff-books-start.js");
const staff_browser_fixture_js_1 = require("../helpers/staff-browser-fixture.js");
const staff_credit_lines_js_1 = require("../helpers/staff-credit-lines.js");
const staff_held_money_js_1 = require("../helpers/staff-held-money.js");
const staff_planning_session_js_1 = require("../helpers/staff-planning-session.js");
// CREDIT-PART-1, review B1: a credit note with typed lines and a credit of
// invoice lines count together. In either order, all credits of an invoice
// take at most what it billed, and the review names what is already there.
(0, node_test_1.default)('typed and line credits together never take more than the invoice billed, in either order', async () => {
    await (0, staff_browser_fixture_js_1.withStaffBrowser)(async (f) => {
        const session = await (0, staff_planning_session_js_1.passkeyPlanningSession)(f);
        const model = await session.active();
        const c = await (0, staff_credit_lines_js_1.creditBench)(f, session, model.permissions);
        const { b, customer } = c;
        const words = async (id) => (await c.review(id)).review.summary;
        const lines = (invoice, ...amounts) => amounts.map((amount, at) => [invoice.lines[at], amount]);
        // ---- a typed credit used on nothing warns and is not counted
        const first = await c.bill(customer, '35', '65');
        const whole = await c.typed('100');
        const again = await c.credit(first, lines(first, '35', '65'));
        strict_1.default.match(await words(again), /also has credit not used on any invoice: GC-0*1 \(CAD 100\.00\)\. If it was given for this invoice, do not credit the same amount again\./u, 'an unused credit of the customer was not named');
        // ---- 100 typed and used, then 100 by line: refused
        await c.useTyped(whole.id, first.id, '100');
        strict_1.default.equal((await b.header(staff_held_money_js_1.BILL, first.id)).balance, '0');
        await c.refusedAs(again, /only CAD 0(?:\.00)? is left to credit, and this credit takes 100\.00/u, 'an invoice credited by a typed credit was credited again');
        // ---- 40 typed, then 60 by line: allowed, and not one cent more
        const second = await c.bill(customer, '35', '65');
        const part = await c.typed('40');
        await c.useTyped(part.id, second.id, '40');
        await c.refusedAs(await c.credit(second, lines(second, '35', '25.01')), /only CAD 60\.00 is left to credit, and this credit takes 60\.01/u, 'one cent more than was billed was credited by line');
        const rest = await c.credit(second, lines(second, '35', '25'));
        await b.issue(staff_held_money_js_1.CREDIT, rest, (shown) => {
            strict_1.default.match(shown, /Credits already taken off this invoice: GC-0*2 \(CAD 40\.00\)\./u, 'the review did not name the typed credit');
            strict_1.default.doesNotMatch(shown, /not used on any invoice/u);
            strict_1.default.match(shown, /owes by CAD 60\.00, from CAD 60\.00\./u);
            strict_1.default.match(shown, /The credited lines stay billed/u);
        });
        strict_1.default.equal((await b.header(staff_held_money_js_1.BILL, second.id)).balance, '0');
        // ---- 60 by line, then 40 typed: allowed, and not one cent more
        const third = await c.bill(customer, '35', '65');
        const uses = (await b.applied('custom_use_bill_credit')).map((u) => u.id);
        const lined = await c.credit(third, lines(third, '35', '25'));
        await b.issue(staff_held_money_js_1.CREDIT, lined);
        await c.release(lined, uses);
        strict_1.default.equal((await b.header(staff_held_money_js_1.BILL, third.id)).balance, '100');
        const late = await c.typed('50');
        const books = await b.ledger();
        await strict_1.default.rejects(c.useTyped(late.id, third.id, '40.01'), /only CAD 40\.00 of what it billed is left to credit, and this would use 40\.01/u, 'a typed credit took more than the line credits left');
        strict_1.default.equal((await b.header(staff_held_money_js_1.BILL, third.id)).balance, '100');
        await c.useTyped(late.id, third.id, '40');
        strict_1.default.equal((await b.header(staff_held_money_js_1.BILL, third.id)).balance, '60');
        await strict_1.default.rejects(c.useTyped(late.id, third.id, '0.01'), /only CAD 0(?:\.00)? of what it billed is left/u);
        strict_1.default.deepEqual(await b.ledger(), books, 'a use of a credit posted');
        // ---- a typed credit used between the review and the confirmation
        const fourth = await c.bill(customer, '35', '65');
        const open = await c.review(await c.credit(fourth, lines(fourth, '35')));
        const between = await c.typed('20');
        await c.useTyped(between.id, fourth.id, '20');
        const before = await b.ledger();
        await strict_1.default.rejects(c.confirm(open), /openItemPost\.previewChanged/u, 'a credit was confirmed on a review that missed an earlier credit');
        strict_1.default.deepEqual(await b.ledger(), before);
        // ---- a typed credit paid back is on no invoice, and is named as paid back
        const { other, scope } = c;
        const payBack = async (credit, amount, left) => b.use(staff_held_money_js_1.REFUND, await b.draftUse(staff_held_money_js_1.REFUND, other, amount), credit.id, `Apply CAD ${amount}.00 from ${credit.number}. Available CAD ${left}.00.`);
        const settled = await c.bill(other, '35', '65');
        await c.paid(settled.id, '100', other);
        const yesterday = new Date(b.terms.document_date + 'T00:00:00Z');
        yesterday.setUTCDate(yesterday.getUTCDate() - 1);
        const early = await c.typed('7', other, yesterday.toISOString().slice(0, 10));
        const withdrawn = await c.typed('11', other);
        await c.voided(staff_held_money_js_1.TYPED, withdrawn.id);
        const goodwill = await c.typed('100', other);
        await payBack(goodwill, '100', '100');
        strict_1.default.equal((await b.header(staff_held_money_js_1.TYPED, goodwill.id)).balance, '0');
        const twice = await c.credit(settled, lines(settled, '35', '65'), {
            party: other,
        });
        const told = await words(twice);
        strict_1.default.ok(told.includes(`not used on any invoice: ${goodwill.number} (CAD 100.00, paid back)`), 'a credit already paid back was not named');
        // BATCH-256: a business that bills later can give the credit first, so
        // one dated before the invoice is named while some of it is left to use.
        strict_1.default.ok(told.includes(`, ${early.number} (CAD 7.00).`), 'a live credit dated before the invoice was not named');
        strict_1.default.ok(!told.includes(withdrawn.number), 'a void credit was named');
        await payBack(early, '7', '7');
        strict_1.default.ok(!(await words(twice)).includes(early.number), 'an older credit with nothing left to use was named');
        // ---- 100 typed: 40 used on another invoice, 60 free, then 25 paid back
        const elsewhere = await c.bill(other, '50');
        const split = await c.typed('100', other);
        await c.useTyped(split.id, elsewhere.id, '40');
        strict_1.default.ok((await words(twice)).includes(`${split.number} (CAD 60.00)`), 'the free part of a partly used credit was not named');
        await payBack(split, '25', '60');
        const both = `${split.number} (CAD 60.00, of which CAD 25.00 paid back)`;
        strict_1.default.ok((await words(twice)).includes(both), 'a part paid back was not said');
        // ---- before the books start the review still names earlier credits
        const atStart = await c.credit(elsewhere, lines(elsewhere, '1'), {
            party: other,
        });
        const { rows: [start], } = await f.pool.query(`SELECT books_start::text AS day FROM platform.ledger_companies
          WHERE (tenant_id,environment_id,company_id)=($1,$2,$3)`, scope);
        const booksStart = (day) => c.tamper(`UPDATE platform.ledger_companies SET books_start=$4
            WHERE (tenant_id,environment_id,company_id)=($1,$2,$3)`, [...scope, day]);
        await booksStart(null);
        const unposted = await words(atStart);
        await booksStart(start.day);
        strict_1.default.match(unposted, /Books have not started/u);
        strict_1.default.ok(unposted.includes(`already taken off this invoice: ${split.number} (CAD 40.00).`), 'an earlier credit was not named before the books start');
        // ---- the page names it first, and suggests no refund as if none was made
        await b.issue(staff_held_money_js_1.CREDIT, twice, (shown) => {
            const named = shown.indexOf(`${goodwill.number} (CAD 100.00, paid back)`);
            const refund = shown.indexOf('refund it');
            strict_1.default.ok(named >= 0 && named < refund, 'a refund was suggested first');
            strict_1.default.match(shown, /The invoice owes nothing now, so the whole credit stays the customer’s\. Before you refund it or use it on another invoice, check the other credit named above/u, 'a refund was suggested as if nothing had gone back');
        });
        // ---- a credit this person may not read is said without its details
        const fifth = await c.credit(fourth, lines(fourth, '35'));
        strict_1.default.match(await words(fifth), /GC-0*4 \(CAD 20\.00\)/u);
        await (0, staff_books_start_js_1.unseatOwner)(f.pool, f.realm, 'northstar.app:permission.' + staff_held_money_js_1.TYPED + '_read');
        const hidden = await words(fifth);
        strict_1.default.match(hidden, /taken off this invoice: 1 credit not shown here\./u);
        strict_1.default.doesNotMatch(hidden, /GC-/u, 'an unreadable credit was named');
    }, {
        drafts: true,
        initial: (0, staff_credit_lines_js_1.billInitial)('payment', 'typedCredit', 'lineCredit', 'typedRefund'),
    });
});
