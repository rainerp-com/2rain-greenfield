"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-137 (estimate 485 s)
require("../helpers/use-orders-design.js");
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importDefault(require("node:test"));
const staff_browser_fixture_js_1 = require("../helpers/staff-browser-fixture.js");
const staff_document_stock_js_1 = require("../helpers/staff-document-stock.js");
const staff_customer_credit_js_1 = require("../helpers/staff-customer-credit.js");
const staff_held_money_js_1 = require("../helpers/staff-held-money.js");
const staff_planning_session_js_1 = require("../helpers/staff-planning-session.js");
// DEPOSIT-HOLD-1: CAD 300 received from a customer is held for one record,
// then released: CAD 80.05 pays part of that customer's invoice, CAD 119.95
// is returned in cash and CAD 100 is held again. After every step the
// liability account equals what the records hold, and income moves only with
// the invoice. Issue, release and void go through the signed-in pages, each
// sent twice; the refusals are sent to the engine directly.
(0, node_test_1.default)('money held for a record is owed back, used in parts, and never lost or doubled', async () => {
    await (0, staff_browser_fixture_js_1.withStaffBrowser)(async (f) => {
        const { session } = await (0, staff_customer_credit_js_1.publishCustomerCredit)(f, staff_planning_session_js_1.passkeyPlanningSession);
        await (0, staff_held_money_js_1.publishCreditUse)(session, {
            label: 'Held money',
            application: 'Hold allocation',
            prefix: 'HM',
            heldFor: staff_held_money_js_1.ORDER,
        });
        const model = await (0, staff_held_money_js_1.publishCreditUse)(session, {
            label: 'Customer refund',
            application: 'Refund application',
            prefix: 'RF',
        });
        const b = await (0, staff_held_money_js_1.heldMoneyBench)(f, session, model.permissions);
        const ns = 'northstar.app:';
        const grant = (0, staff_planning_session_js_1.planGrant)(f, model.permissions);
        for (const id of ['party', staff_held_money_js_1.ORDER])
            for (const action of ['archive', 'update'])
                await grant(ns + 'permission.' + id + '_' + action);
        const customer = await b.create('party', { number: 'C-01', name: 'A' });
        const other = await b.create('party', { number: 'C-02', name: 'B' });
        const order = await b.create(staff_held_money_js_1.ORDER, { name: 'Order 1', currency: 'CAD' }, { location: f.locationId, customer });
        // ---- take
        const receipt = await b.receive(customer, '300');
        const theirs = await b.receive(other, '500');
        const received = { receivable: -80000, undeposited_funds: 80000 };
        strict_1.default.deepEqual(await b.net(), received);
        const over = await b.draftUse(staff_held_money_js_1.HOLD, customer, '300.01', order);
        await strict_1.default.rejects(b.review(staff_held_money_js_1.HOLD, over, receipt.id), /openItem\.exceedsBalance/u, 'more was held than received');
        const draft = await b.draftUse(staff_held_money_js_1.HOLD, customer, '300', order);
        await strict_1.default.rejects(b.review(staff_held_money_js_1.HOLD, draft, theirs.id), /openItem\.counterpartyMismatch/u, "another customer's money was held");
        strict_1.default.deepEqual(await b.net(), received, 'a refusal posted');
        const held = await b.use(staff_held_money_js_1.HOLD, draft, receipt.id, 'Apply CAD 300.00 from ' +
            String(receipt.number) +
            '. Available CAD 300.00. Remaining CAD 0.00.');
        strict_1.default.match(held.number, /^HM-0*1$/u);
        strict_1.default.deepEqual(await b.net(), {
            other_current_liability: -30000,
            receivable: -50000,
            undeposited_funds: 80000,
        }, 'held money was not booked as owed back');
        strict_1.default.equal(await b.agree(), 30000);
        // The record says what it still holds before anyone closes it.
        const page = () => b
            .page(staff_held_money_js_1.ORDER, order)
            .then((html) => /<section[^>]*aria-label="Held money">([\s\S]*?)<\/section>/u.exec(html)?.[1]);
        strict_1.default.match((await page()) ?? '', /CAD 300\.00 still held for this record and owed back[\s\S]*before you close or cancel/u, 'the record hides the money it holds');
        // MERGE-RECORDS-1: the hold is stored settled with nothing open, and
        // the money is still owed. Neither the customer nor the record it is
        // held for is merged away meanwhile.
        const second = await b.create(staff_held_money_js_1.ORDER, { name: 'Order 2', currency: 'CAD' }, { location: f.locationId, customer });
        const heldInTheWay = async (type, one, keep) => {
            const seen = await (0, staff_document_stock_js_1.mergeRead)(f, session.handle, {
                entityId: type,
                duplicateId: one,
                keepId: keep,
            });
            // Both are read, whether something stands in the way or not.
            strict_1.default.ok(seen.kind !== 'refused', JSON.stringify(seen));
            return JSON.stringify(seen).includes(held.id);
        };
        const [party, orders] = [ns + 'entity.party', ns + 'entity.' + staff_held_money_js_1.ORDER];
        strict_1.default.ok(await heldInTheWay(party, customer, other), 'a customer whose money is held merged away');
        strict_1.default.ok(await heldInTheWay(orders, order, second), 'the record money is held for merged away');
        // The receipt keeps its ordinary invoice form beside held money.
        strict_1.default.match(await b.page(staff_held_money_js_1.RECEIPT, receipt.id), /Show applied amounts[\s\S]*Show held amounts/u);
        // Held money cannot be used while it is held.
        const invoice = await b.bill(customer, '80.05');
        await strict_1.default.rejects(b.apply(receipt.id, invoice.id, '0.01'), /openItem\.sourceNotOpen/u, 'held money paid an invoice');
        const early = await b.draftUse(staff_held_money_js_1.REFUND, customer, '0.01');
        await strict_1.default.rejects(b.review(staff_held_money_js_1.REFUND, early, receipt.id), /openItem\.sourceNotOpen/u, 'held money was returned while held');
        await strict_1.default.rejects(async () => b.invoke(await b.request(staff_held_money_js_1.HOLD + '_action_void', {
            recordId: held.id,
            expectedRevision: held.revision,
            arguments: {},
        })), /openItem\.notOpen/u, 'a funded hold was voided');
        strict_1.default.equal(await b.agree(), 30000);
        // ---- release: the amount goes back to the credit, then the hold ends
        const [line] = await b.applied(staff_held_money_js_1.HOLD_LINE);
        await b.release(receipt.id, line.id);
        strict_1.default.equal((await b.header(staff_held_money_js_1.RECEIPT, receipt.id)).balance, '300');
        // Released, not voided: the books still owe this money back, so the
        // receipt cannot fund anything else until the hold is voided.
        const notVoided = /booked as held[\s\S]*Void that hold first/u;
        const twice = await b.draftUse(staff_held_money_js_1.HOLD, customer, '300', order);
        await strict_1.default.rejects(b.review(staff_held_money_js_1.HOLD, twice, receipt.id), notVoided, 'the same money was held twice');
        const unowed = await b.draftUse(staff_held_money_js_1.REFUND, customer, '300');
        await strict_1.default.rejects(b.review(staff_held_money_js_1.REFUND, unowed, receipt.id), notVoided, 'money still booked as held was paid back');
        await strict_1.default.rejects(b.apply(receipt.id, invoice.id, '80.05'), notVoided, 'money still booked as held paid an invoice');
        strict_1.default.equal(await b.agree(), 30000, 'a refused use moved the books');
        // The record says so on its own line, never as money still held.
        const between = (await page()) ?? '';
        strict_1.default.match(between, /CAD 300\.00 was released but is still booked as held\.[\s\S]*Void the hold/u);
        strict_1.default.doesNotMatch(between, /still held for this record/u);
        await b.voidHold(held.id);
        strict_1.default.equal(await b.agree(), 0);
        strict_1.default.equal((await b.header(staff_held_money_js_1.HOLD, held.id)).state, ns + 'state.' + staff_held_money_js_1.HOLD + '_void');
        strict_1.default.match((await page()) ?? '', /Nothing is held for this record now/u);
        // The money went back to the customer's credit: that hold is history
        // (the refused drafts above still stand in the way).
        strict_1.default.equal(await heldInTheWay(party, customer, other), false);
        strict_1.default.equal(await heldInTheWay(orders, order, second), false);
        // ---- apply part, return part, hold the rest again
        await b.apply(receipt.id, invoice.id, '80.05');
        strict_1.default.equal((await b.header(staff_held_money_js_1.BILL, invoice.id)).balance, '0');
        const back = await b.draftUse(staff_held_money_js_1.REFUND, customer, '119.95');
        await b.use(staff_held_money_js_1.REFUND, back, receipt.id, 'Apply CAD 119.95 from ' +
            String(receipt.number) +
            '. Available CAD 219.95. Remaining CAD 100.00.');
        const tooMuch = await b.draftUse(staff_held_money_js_1.HOLD, customer, '100.01', order);
        await strict_1.default.rejects(b.review(staff_held_money_js_1.HOLD, tooMuch, receipt.id), /openItem\.exceedsBalance/u, 'money already used was held again');
        const rest = await b.draftUse(staff_held_money_js_1.HOLD, customer, '100', order);
        await b.use(staff_held_money_js_1.HOLD, rest, receipt.id, 'Apply CAD 100.00 from ' +
            String(receipt.number) +
            '. Available CAD 100.00. Remaining CAD 0.00.');
        strict_1.default.equal(await b.agree(), 10000);
        strict_1.default.deepEqual(await b.net(), {
            cash: -11995,
            other_current_liability: -10000,
            receivable: -50000,
            revenue: -8005,
            undeposited_funds: 80000,
        });
        strict_1.default.match((await page()) ?? '', /CAD 100\.00 still held/u);
        // Partly used, partly held: the receipt still explains every cent.
        const mixed = await b.page(staff_held_money_js_1.RECEIPT, receipt.id, 'applied');
        strict_1.default.match(mixed, /<td>CB-0*1<\/td><td>CAD 80\.05<\/td>/u);
        // Nothing of the receipt is left over, and the neighbour never moved.
        const spent = await b.header(staff_held_money_js_1.RECEIPT, receipt.id);
        strict_1.default.deepEqual([spent.applied, spent.balance], ['300', '0']);
        strict_1.default.deepEqual(await b.header(staff_held_money_js_1.RECEIPT, theirs.id), theirs);
        // ---- the one liability account, once set aside for another company, is
        // no longer picked by itself; chosen in the account map, it is used.
        const aside = await b.setAside('2350');
        const later = await b.draftUse(staff_held_money_js_1.HOLD, other, '10', order);
        await strict_1.default.rejects(b.review(staff_held_money_js_1.HOLD, later, theirs.id), /ledger\.unmappedRole: northstar\.ledger:role\.other_current_liability/u, 'held money was booked to an intercompany account nobody chose');
        await aside.choose();
        const { review } = await b.review(staff_held_money_js_1.HOLD, later, theirs.id);
        strict_1.default.match(JSON.stringify(review.rows), /2350 Money held for customers/u);
    }, { drafts: true });
});
