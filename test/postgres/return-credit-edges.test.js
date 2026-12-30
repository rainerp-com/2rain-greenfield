"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-543 (estimate 232 s)
/**
 * RETURN-CREDIT-1, the rules one by one: a credit freed, lowered, restored or typed by hand;
 * credits given elsewhere; two invoices of one line; cents that do not divide.
 * Every amount is worked out in the comment beside it.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importDefault(require("node:test"));
const staff_browser_fixture_js_1 = require("../helpers/staff-browser-fixture.js");
const return_credit_world_js_1 = require("../helpers/return-credit-world.js");
const staff_held_money_js_1 = require("../helpers/staff-held-money.js");
const staff_planning_session_js_1 = require("../helpers/staff-planning-session.js");
(0, node_test_1.default)('what came back is credited where it was billed, and never twice', async (t) => {
    await (0, staff_browser_fixture_js_1.withStaffBrowser)(async (f) => {
        const session = await (0, staff_planning_session_js_1.passkeyPlanningSession)(f);
        const w = await (0, return_credit_world_js_1.returnCreditBench)(f, session);
        const { b } = w;
        const kit = await w.item('KIT-2', '500');
        const drafts = async (invoice) => (await w.credits()).filter((c) => c.state === 'draft' && c.invoice === invoice);
        const only = async (invoice) => {
            const [one, ...more] = await drafts(invoice);
            strict_1.default.ok(one && !more.length, 'expected one draft credit');
            return one;
        };
        const says = async (invoice) => (await only(invoice)).lines.map((l) => [l.quantity, l.amount]);
        /** Shipped, billed and issued: one line of `quantity` for `amount`. */
        const sold = async (name, quantity, amount) => {
            const order = await w.order(name, [kit, quantity, amount]);
            const slip = await w.ship(order.id);
            const invoice = await w.billed(order.id);
            return { ...order, line: order.lines[0], slip, invoice };
        };
        const uses = async () => (await b.applied(staff_held_money_js_1.CREDIT_LINE)).map((u) => u.id);
        await t.test('three for ten cents, one at a time', async () => {
            // 0.10 / 3: 0.03, then 0.07 in all, then 0.10 in all.
            const s = await sold('Cents', '3', '0.1');
            for (const amount of ['0.03', '0.04', '0.03']) {
                await w.back(s.id, s.slip, [[s.line, '1']]);
                await w.done(w.draftCredit(s.id));
                strict_1.default.deepEqual(await says(s.invoice.id), [['1', amount]]);
                await b.issue(staff_held_money_js_1.CREDIT, (await only(s.invoice.id)).id);
            }
            strict_1.default.equal((await b.header(staff_held_money_js_1.BILL, s.invoice.id)).balance, '0');
            await w.refusedCredit(s.id, /nothing left to credit/u, 'a cent more');
        });
        await t.test('a voided credit frees its goods; a lowered one the rest', async () => {
            // 4 for 100.00, 25.00 each; 3 back are 75.00.
            const s = await sold('Freed', '4', '100');
            await w.back(s.id, s.slip, [[s.line, '3']]);
            await w.done(w.draftCredit(s.id));
            strict_1.default.deepEqual(await says(s.invoice.id), [['3', '75']]);
            // The person lowers it to 1 and issues that.
            const draft = await only(s.invoice.id);
            await w.changeCredit(draft.id, { quantity: '1', amount: '25' });
            const before = await uses();
            await b.issue(staff_held_money_js_1.CREDIT, draft.id);
            await w.done(w.draftCredit(s.id));
            strict_1.default.deepEqual(await says(s.invoice.id), [['2', '50']]);
            await w.discard(await only(s.invoice.id));
            // The first is taken back whole: all 3 are to credit again.
            await w.release(draft.id, before);
            await w.voided(staff_held_money_js_1.CREDIT, draft.id);
            await w.done(w.draftCredit(s.id));
            strict_1.default.deepEqual(await says(s.invoice.id), [['3', '75']]);
        });
        await t.test('a removed draft put back is not a second credit', async () => {
            const s = await sold('Restored', '4', '100');
            await w.back(s.id, s.slip, [[s.line, '2']]);
            await w.done(w.draftCredit(s.id));
            const first = await only(s.invoice.id);
            await w.discard(first);
            await w.done(w.draftCredit(s.id));
            const second = await only(s.invoice.id);
            await w.restore(first);
            await b.issue(staff_held_money_js_1.CREDIT, first.id);
            await w.refusedAs(second.id, /says that 2 of a line came back, and only 0 came back and are not on another credit note\. Lower the quantity and the amount, or empty the quantity/u, 'the same goods were credited by two drafts');
            // Without a quantity it is money, not goods: a person's own choice.
            await w.changeCredit(second.id, { quantity: null, amount: '10' });
            await b.issue(staff_held_money_js_1.CREDIT, second.id);
            // 100.00 - 50.00 - 10.00
            strict_1.default.equal((await b.header(staff_held_money_js_1.BILL, s.invoice.id)).balance, '40');
        });
        await t.test('a review shown before another credit is not confirmed', async () => {
            const s = await sold('Raced', '4', '100');
            await w.back(s.id, s.slip, [[s.line, '1']]);
            await w.done(w.draftCredit(s.id));
            const draft = await only(s.invoice.id);
            const shown = await w.review(draft.id);
            await b.issue(staff_held_money_js_1.CREDIT, await w.credit(s.invoice, [[s.invoice.lines[0], '25']]));
            const books = await b.ledger();
            await strict_1.default.rejects(w.confirm(shown), /previewChanged/u, 'a credit was confirmed on a review that no longer held');
            strict_1.default.deepEqual(await b.ledger(), books);
            // Read again it names the other one: a person decides.
            strict_1.default.match((await w.review(draft.id)).review.summary, /Credits already taken off this invoice: CN-0*\d+ \(CAD 25\.00\)/u);
            // The line's own amount is gone from what may still be proposed.
            await w.discard(draft);
            const left = await w.refusedCredit(s.id, /CN-0*\d+ took back 25\.00 without saying how many\. If it was for these goods, void it and give it again with the quantity 1\. .*Nothing is drafted\./u, 'money given back was given again');
            strict_1.default.doesNotMatch(left, /nothing left/u);
        });
        await t.test('a credit used elsewhere, or on nothing, is named first', async () => {
            const other = await w.bill(w.customer, '60');
            const elsewhere = await w.typed('60');
            await w.useTyped(elsewhere.id, other.id, '60');
            const unused = await w.typed('12.5');
            // 7 for 252.00, 2 back: 72.00.
            const s = await sold('Named', '7', '252');
            await w.back(s.id, s.slip, [[s.line, '2']]);
            const shown = await w.preview(s.id);
            strict_1.default.equal(shown?.kind, 'preview', JSON.stringify(shown));
            const { summary } = shown;
            const said = (id, rest) => strict_1.default.ok(summary.includes(`${id.number} of CAD ${rest}`), `not named: ${rest} in ${summary}`);
            said(elsewhere, `60.00, ${b.terms.document_date}, was used on ${(await b.header(staff_held_money_js_1.BILL, other.id)).number}. It may already be for these goods.`);
            said(unused, `12.50, ${b.terms.document_date}, is not used yet. It may already be for these goods.`);
            // It warns; it refuses nothing and lowers nothing.
            await w.done(w.draftCredit(s.id));
            strict_1.default.deepEqual(await says(s.invoice.id), [['2', '72']]);
            await w.discard(await only(s.invoice.id));
            // 200.00 typed and used on this invoice: 52.00 is left of 252.00.
            const typed = await w.typed('200');
            await w.useTyped(typed.id, s.invoice.id, '200');
            const capped = await w.preview(s.id);
            strict_1.default.match(capped.summary, /Only CAD 52\.00 of CB-0*\d+ is left to credit; the goods were billed at CAD 72\.00\./u);
            await w.done(w.draftCredit(s.id));
            strict_1.default.deepEqual(await says(s.invoice.id), [['2', '52']], 'more was drafted than the invoice has left');
            await b.issue(staff_held_money_js_1.CREDIT, (await only(s.invoice.id)).id);
            strict_1.default.equal((await b.header(staff_held_money_js_1.BILL, s.invoice.id)).balance, '0');
        });
        await t.test('two invoices of one line: the newest first, each up to its own', async () => {
            const s = await sold('Two bills', '5', '100');
            await w.back(s.id, s.slip, [[s.line, '5']], true);
            const second = await w.billedAgain(s.id, s.invoice.id);
            const slip = await w.ship(s.id);
            await w.back(s.id, slip, [[s.line, '2']]);
            // 7 back of 10 billed, 3 with the customer: 5 on the newest for
            // 100.00, 2 on the first for 40.00.
            const shown = await w.preview(s.id);
            strict_1.default.match(shown.summary, /makes 2 draft credit notes, one for each invoice\..*Line 1 is on CB-0*\d+ and CB-0*\d+\. The newest is credited first, up to what it billed\./u);
            await w.done(w.draftCredit(s.id));
            strict_1.default.deepEqual([await says(second.id), await says(s.invoice.id)], [[['5', '100']], [['2', '40']]], 'the older invoice was credited first');
        });
    }, { drafts: true, initial: (0, return_credit_world_js_1.returnCreditInitial)() });
});
