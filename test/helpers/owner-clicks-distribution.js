"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.REFUND_DESIGN = void 0;
exports.clickRefundDesign = clickRefundDesign;
exports.clickOrder = clickOrder;
exports.prepareSlip = prepareSlip;
exports.shipNext = shipNext;
exports.owedOnOrder = owedOnOrder;
exports.minuteAfter = minuteAfter;
exports.pressBillTaken = pressBillTaken;
exports.billTaken = billTaken;
exports.clickMoney = clickMoney;
exports.issueRefund = issueRefund;
exports.stockPage = stockPage;
const strict_1 = __importDefault(require("node:assert/strict"));
const owner_clicks_designs_js_1 = require("./owner-clicks-designs.js");
const owner_clicks_journey_js_1 = require("./owner-clicks-journey.js");
/**
 * OWNER-DISTRIBUTION-1. The clicks an order shipped in parts adds to
 * OWNER-JOURNEYS-5: the refund design, a slip taken for the part that is
 * there, a bill typed for what one slip took, its payment, the return of a
 * slip, and the refund. Every control is found by the words a person reads.
 */
/** The refund the owner designs for the customer receipt. */
exports.REFUND_DESIGN = {
    entry: 'Customer refund',
    title: 'Customer refund and Refund application: new record types and 7 more changes',
};
async function clickRefundDesign(o) {
    await (0, owner_clicks_designs_js_1.openBuilder)(o);
    const form = () => o.form('Preview refund');
    await o.reveal('New customer refund');
    await o.fill('Refund record name', 'Customer refund', form());
    await o.fill('Customer credit', 'Customer receipt · Party', form());
    await o.fill('Refund number prefix', 'RF', form());
    await o.fill('Refund application record name', 'Refund application', form());
    await o.press('Preview refund');
    return (0, owner_clicks_designs_js_1.saveAndSend)(o, 'Customer refund', exports.REFUND_DESIGN.title);
}
/** An order with one line, saved and opened. */
async function clickOrder(o, order) {
    await o.sidebar('Dispatch orders');
    await o.press('New');
    await o.fill('Name', order.name);
    await o.fill('Currency', 'CAD');
    await o.choose('Location', 'North', 'North depot');
    await o.choose('Customer', 'Customer', 'Customer A');
    await o.fill('Line 1 description', 'Seal kits');
    await o.fill('Line 1 requested', order.quantity);
    await o.fill('Line 1 quote', order.price);
    await o.fill('Line 1 charge', order.total);
    await o.fill('Line 1 batch size', order.perSlip);
    await o.choose('Line 1 product', 'Seal', 'Seal kit');
    await o.press('Save draft');
    strict_1.default.equal(await o.heading(), order.name);
    await o.press('Open');
    await o.press('Confirm Open');
}
/** Prepare a slip of what the order still needs, or of the typed quantity. */
async function prepareSlip(o, order, typed) {
    await o.sidebar('Dispatch orders');
    await o.open(order);
    await o.press('Take entries from stock');
    if (typed?.refused) {
        await o.fill(typed.box, typed.refused[0]);
        await o.press('Review Take entries from stock');
        strict_1.default.match(await o.text(), typed.refused[1]);
    }
    if (typed)
        await o.fill(typed.box, typed.quantity);
    await o.press('Review Take entries from stock');
    await o.press('Confirm Take entries from stock');
    return o.text();
}
/** Ship the next slip of `order`, whose review shows exactly `expected`. */
async function shipNext(o, order, expected, typed) {
    strict_1.default.match(await prepareSlip(o, order, typed), /Take entries from stock: done/u, 'no slip was prepared for what the order still needs');
    await o.press('Back to order');
    await o.openRow(order + '/', 'Ready');
    const slip = o.record();
    await o.press('Take from stock');
    strict_1.default.deepEqual((await o.preview()).rows, expected, 'the slip is not what the order still needs at its cost');
    await o.press('Confirm Take from stock');
    strict_1.default.match(await o.text(), /Take from stock complete\./u);
    return slip;
}
/** LINE-OWED-1: the order page's own row: ordered, taken, back and owed. */
async function owedOnOrder(o, order) {
    await o.sidebar('Dispatch orders');
    await o.open(order);
    const table = await o.table('Entries taken and still owed');
    strict_1.default.deepEqual(table.columns, [
        'Line',
        'Unit',
        'Ordered',
        'Taken',
        'Put back',
        'Still owed',
        // BILL-TAKEN-1: the order has a button that bills by quantity.
        'Billed by button',
        // QUANTITY-1: out and on no bill.
        'Still to bill by button',
    ]);
    return table.rows;
}
/** The minute now, as Received at takes it, once it is after `instant`. */
async function minuteAfter(instant) {
    for (;;) {
        const minute = Math.floor(Date.now() / 60_000) * 60_000;
        if (minute > instant)
            return new Intl.DateTimeFormat('sv-SE', {
                timeZone: 'America/Edmonton',
                dateStyle: 'short',
                timeStyle: 'short',
            })
                .format(minute)
                .replace(' ', 'T');
        await new Promise((resolve) => setTimeout(resolve, 1000));
    }
}
/** Press the order's billing button; what the task answered. */
async function pressBillTaken(o, order) {
    await o.sidebar('Dispatch orders');
    await o.open(order);
    await o.press('Bill what was taken');
    await o.press('Review Bill what was taken');
    strict_1.default.match(await o.text(), /Bill what this Dispatch orders took from stock and has not billed yet, onto a draft Customer bill\./u);
    await o.press('Confirm Bill what was taken');
    return o.text();
}
/**
 * BILL-TAKEN-1: the bill of what one slip took, drafted by the order's
 * button, dated and issued. Nothing is typed but its date.
 */
async function billTaken(o, order, expected) {
    strict_1.default.match(await pressBillTaken(o, order), /Bill what was taken: done/u, 'no bill was drafted for what the slip took');
    await o.sidebar('Customer bill');
    await o.openRow('Customer A', 'Draft');
    const record = o.record();
    const page = await o.text();
    for (const part of [expected.line, `${expected.amount} CAD`])
        strict_1.default.ok(page.includes(part), `the drafted bill does not show ${part}`);
    await o.press('Edit');
    await o.fill('Document date', (0, owner_clicks_journey_js_1.companyToday)());
    await o.press('Save draft');
    await o.press('Issue');
    const { rows } = await o.preview();
    await o.press('Confirm Issue');
    strict_1.default.match(await o.text(), /Issue complete\./u);
    return { record, rows };
}
/** Money in or out: the ordinary form of a payment type, saved and opened. */
async function clickMoney(o, entry, name, amount) {
    await o.sidebar(entry);
    await o.press('New');
    await o.fill('Customer', 'Customer A');
    await o.fill('Name', name);
    await o.fill('Currency', 'CAD');
    await o.fill('Document date', (0, owner_clicks_journey_js_1.companyToday)());
    await o.fill('Amount', amount);
    await o.press('Save');
    await o.open(name);
    return o.record();
}
/** The refund's Issue: pick the receipt it repays, review, confirm. */
async function issueRefund(o, page, receipt) {
    await o.press('Issue');
    await page.getByLabel(receipt, { exact: true }).check();
    await o.press('Review');
    const reviewed = await o.preview();
    await o.press('Confirm Issue');
    strict_1.default.match(await o.text(), /Issue complete\./u);
    return reviewed;
}
/** The one item's row of a stock page, by its column words. */
async function stockPage(o, name) {
    await o.sidebar(name);
    const table = await o.table();
    const row = table.rows.find((cells) => cells.includes('Seal kit'));
    strict_1.default.ok(row, name + ' does not show the item');
    return Object.fromEntries(table.columns.map((c, i) => [c, row[i] ?? '']));
}
