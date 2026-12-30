"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-789 (estimate 110 s)
/**
 * INTERCO-BILL-1 on PostgreSQL: what is told of both papers after the draft was
 * made. 314.00 issued: owed on both sides; paid: nothing; a credit of 114.00 is
 * named with both papers until the other company enters its own; a void is told,
 * and nothing is undone by itself over there.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importDefault(require("node:test"));
const own_company_bills_world_js_1 = require("../helpers/own-company-bills-world.js");
(0, node_test_1.default)('INTERCO-BILL-1: both papers say what matches and what does not', { timeout: 900_000 }, async (t) => (0, own_company_bills_world_js_1.withOwnBills)('own-company-bills-match', async (w) => {
    const customer = await w.supplier('Quayside');
    const supplier = await w.supplier('Harbour Repairs');
    await w.nameThem(w.shop, customer, null);
    await w.nameThem(w.rental, null, supplier);
    /** The invoice and the draft it became. */
    const both = async () => {
        const invoice = await w.invoiceTo(customer);
        w.drafted(await w.confirm(invoice.recordId, await w.review(invoice.recordId)));
        const bill = (await w.bills()).at(-1).id;
        return { ...invoice, bill };
    };
    /** The same words, asked with either paper; none: the two match. */
    const said = async (pair, ...words) => {
        for (const both of [
            await w.papers(own_company_bills_world_js_1.INVOICE, pair.recordId, w.shop),
            await w.papers(own_company_bills_world_js_1.BILL, pair.bill, w.rental),
        ]) {
            const told = w.told(both);
            if (!words.length)
                strict_1.default.deepEqual(told, []);
            for (const one of words)
                strict_1.default.match(told.join(' '), one);
        }
    };
    /** Total, credited and still owed: of the invoice, then of the bill. */
    const amounts = async (pair) => {
        const { invoice, bill } = (await w.papers(own_company_bills_world_js_1.INVOICE, pair.recordId, w.shop)).papers;
        return [invoice, bill].map((one) => [
            Number(one.total),
            Number(one.credited),
            Number(one.owed),
        ]);
    };
    const main = await both();
    await t.test('issued: 314.00 is owed on both sides', async () => {
        await w.issue(own_company_bills_world_js_1.BILL, main.bill, undefined, w.rental);
        const [shop, rental] = [await w.books(w.shop), await w.books(w.rental)];
        strict_1.default.deepEqual(shop, { 1100: '31400', 4000: '-31400' });
        strict_1.default.deepEqual(rental, { 2000: '-31400', 6000: '31400' });
        strict_1.default.equal(Number(shop['1100']) + Number(rental['2000']), 0, 'the two do not come to nothing together');
        await said(main);
        strict_1.default.deepEqual(await amounts(main), [
            [314, 0, 314],
            [314, 0, 314],
        ]);
    });
    await t.test('paid here only: told; paid on both: they match', async () => {
        await w.pays('custom_customer_payments', { customer }, w.shop, '314', main.recordId);
        await said(main, /is still owed CAD 0\.00, and Quayside Rentals still owes CAD 314\.00/u);
        await w.pays(own_company_bills_world_js_1.PAYMENT, { supplier }, w.rental, '314', main.bill);
        await said(main);
        strict_1.default.equal((await w.books(w.rental))['2000'], '0');
    });
    await t.test('a credit of 114.00 is named with both papers', async () => {
        const pair = await both();
        const credit = await w.creditOf(customer, pair, '114');
        await said(pair, /credited CAD 114\.00 of this invoice/u, /Take it off the draft in Quayside Rentals/u);
        await w.issue(own_company_bills_world_js_1.BILL, pair.bill, undefined, w.rental);
        await w.use(own_company_bills_world_js_1.CREDIT, credit.recordId, w.shop, '114', pair.recordId);
        await said(pair, /CAD 114\.00 does not match\. Enter a supplier credit of CAD 114\.00 in Quayside Rentals/u);
        const theirs = await w.paper(own_company_bills_world_js_1.BILL_CREDIT, w.rental, { supplier }, [
            { item: 'Parts sent back', amount: '114' },
        ]);
        await w.use(own_company_bills_world_js_1.BILL_CREDIT, theirs.recordId, w.rental, '114', pair.bill);
        await said(pair);
        strict_1.default.deepEqual(await amounts(pair), [
            [314, 114, 200],
            [314, 114, 200],
        ]);
    });
    await t.test('voided while the bill is a draft: the draft says so and is removed', async () => {
        const pair = await both();
        await w.press(own_company_bills_world_js_1.INVOICE, pair.recordId, 'action_void');
        await said(pair, /This draft bill is not owed any more: remove it in Quayside Rentals/u);
        const bill = (await w.bills()).find((b) => b.id === pair.bill);
        strict_1.default.equal(bill.gone, false, 'it was removed by itself');
        await w.remove(pair.bill);
        await said(pair);
        strict_1.default.deepEqual(await w.offer(pair.recordId), {
            buyer: w.rental,
            stands: false,
            issued: false,
        });
        strict_1.default.match(w.refusal((await w.review(pair.recordId)).press), /one that was voided makes none/u);
    });
    await t.test('voided after it was issued: told with both papers', async () => {
        const pair = await both();
        await w.issue(own_company_bills_world_js_1.BILL, pair.bill, undefined, w.rental);
        const before = await w.books(w.rental);
        await w.press(own_company_bills_world_js_1.INVOICE, pair.recordId, 'action_void');
        await said(pair, /the bill of CAD 314\.00 still stands in Quayside Rentals\. Void it there/u);
        strict_1.default.deepEqual(await w.books(w.rental), before, 'something was undone by itself in the other company');
    });
    await t.test('the draft was removed and the invoice stands: it is made again, once', async () => {
        const pair = await both();
        await w.remove(pair.bill);
        await said(pair, /was removed in Quayside Rentals/u);
        strict_1.default.deepEqual(await w.offer(pair.recordId), {
            buyer: w.rental,
            stands: false,
            issued: true,
        });
        const count = (await w.bills()).length;
        w.drafted(await w.confirm(pair.recordId, await w.review(pair.recordId)));
        strict_1.default.equal((await w.bills()).length, count + 1);
        strict_1.default.deepEqual(w.told(await w.papers(own_company_bills_world_js_1.INVOICE, pair.recordId, w.shop)), []);
        // The one that was removed cannot come back beside it.
        const standing = async () => (await w.pool.query('SELECT count(*)::int AS n FROM platform.intercompany_bills WHERE invoice_record_id=$1 AND replaced_at IS NULL', [pair.recordId])).rows[0].n;
        strict_1.default.equal(await standing(), 1);
        await strict_1.default.rejects(w.press(own_company_bills_world_js_1.BILL, pair.bill, 'restore'), /Another bill was made in its place since/u, 'the removed bill came back beside the new one');
    });
    await t.test('another amount on the bill is named', async () => {
        const pair = await both();
        const line = w.table(w.id('entity', `${own_company_bills_world_js_1.BILL}_lines`));
        const { rows } = await w.pool.query(`SELECT record_id AS id FROM ${line.name} WHERE ${line.column(w.id('relation', `${own_company_bills_world_js_1.BILL}_lines_parent`))}=$1 ORDER BY ${line.column(w.id('field', `${own_company_bills_world_js_1.BILL}_lines_line_number`))}`, [pair.bill]);
        await w.succeeded(`${own_company_bills_world_js_1.BILL}_lines_update`, {
            recordId: rows[1].id,
            expectedRevision: 1,
            patch: { [w.id('field', `${own_company_bills_world_js_1.BILL}_lines_amount`)]: '100' },
        });
        await said(pair, /The invoice is CAD 314\.00 and the bill is CAD 300\.00: CAD 14\.00 does not match/u);
    });
}));
