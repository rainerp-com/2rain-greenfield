"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.OTHER_BILL_DESIGN = exports.CREDIT_DESIGN = void 0;
exports.clickCreditDesign = clickCreditDesign;
exports.clickPurchaseOrder = clickPurchaseOrder;
exports.receivePart = receivePart;
exports.draftBill = draftBill;
exports.correctBill = correctBill;
exports.issueOpen = issueOpen;
exports.useOnBill = useOnBill;
exports.paySupplier = paySupplier;
exports.supplierCredit = supplierCredit;
const strict_1 = __importDefault(require("node:assert/strict"));
const owner_clicks_js_1 = require("./owner-clicks.js");
const owner_clicks_designs_js_1 = require("./owner-clicks-designs.js");
const owner_clicks_journey_js_1 = require("./owner-clicks-journey.js");
const owner_clicks_purchase_designs_js_1 = require("./owner-clicks-purchase-designs.js");
/**
 * OWNER-PURCHASE-2. The clicks an order that arrives in parts adds to
 * OWNER-JOURNEYS-5: the credit note design, an order, an arrival of part of
 * it, a bill whose page is read before it is issued and corrected on the
 * same page, a payment, and a supplier's credit. Every control is found by
 * the words a person reads.
 */
/** The credit note the owner designs for the supplier bill. */
exports.CREDIT_DESIGN = {
    entry: 'Supplier credit',
    title: 'Supplier credit and Use supplier credit: new record types and 8 more changes',
};
/** A second type of bill for the same arrivals, beside the supplier bill. */
exports.OTHER_BILL_DESIGN = {
    ...owner_clicks_purchase_designs_js_1.PURCHASE_DESIGNS.find((design) => design.kind === 'bill'),
    entry: 'Later bill',
    name: 'Later bill',
    title: 'Later bill: new record type and 8 more changes',
    prefix: 'LB',
};
async function clickCreditDesign(o) {
    await (0, owner_clicks_designs_js_1.openBuilder)(o);
    const form = () => o.form('Preview credit note');
    await o.reveal('New credit note');
    await o.fill('Credit record name', 'Supplier credit', form());
    await o.fill('Apply the credit to', 'From supplier · Supplier bill · Party', form());
    await o.fill('Account the credit goes against', 'Expense', form());
    await o.fill('Credit number prefix', 'SC', form());
    await o.fill('Credit application record name', 'Use supplier credit', form());
    await o.press('Preview credit note');
    strict_1.default.match(await o.text(), /Issuing a credit debits payables and credits Expense\..*A credit moves no stock and no money, does not change what stock cost and calculates no tax\./u, 'the design does not say which account the credit goes against');
    return (0, owner_clicks_designs_js_1.saveAndSend)(o, 'Supplier credit', exports.CREDIT_DESIGN.title);
}
/** An order of one line, saved and opened. */
async function clickPurchaseOrder(o, order) {
    await o.sidebar('Source requests');
    await o.press('New');
    await o.fill('Name', order.name);
    await o.fill('Currency', 'CAD');
    await o.choose('Location', 'North', 'North depot');
    await o.choose('Supplier', 'Supplier', 'Supplier A');
    await o.fill('Line 1 description', order.line);
    await o.fill('Line 1 requested', order.quantity);
    await o.fill('Line 1 unit', 'EA');
    await o.fill('Line 1 unit rate', order.rate);
    await o.fill('Line 1 amount', order.amount);
    await o.choose('Line 1 product', 'Seal', 'Seal kit');
    await o.press('Save draft');
    strict_1.default.equal(await o.heading(), order.name);
    await o.press('Open');
    await o.press('Confirm Open');
}
/** What arrived of `order`, received at its own cost; its review's row. */
async function receivePart(o, arrival) {
    await o.sidebar('Arrivals');
    await o.press('New');
    await o.fill('Name', arrival.name);
    await o.fill('Currency', 'CAD');
    const yesterday = new Date();
    yesterday.setUTCDate(yesterday.getUTCDate() - 1);
    await o.fill('Received at', yesterday.toISOString().slice(0, 10) + 'T12:00');
    await o.choose('Location', 'North', 'North depot');
    await o.choose('Source', arrival.order.split(' ')[0], arrival.order);
    await o.fill('Line 1 description', arrival.line);
    await o.fill('Line 1 arrived', arrival.quantity);
    await o.fill('Line 1 unit cost', arrival.cost);
    await o.fill('Line 1 unit', 'EA');
    await o.choose('Line 1 product', 'Seal', 'Seal kit');
    await o.choose('Line 1 stock location', 'North', 'North depot');
    await o.choose('Line 1 origin', arrival.orderLine.split(' ')[0], (0, owner_clicks_js_1.lineOf)(arrival.orderLine));
    await o.press('Save draft');
    const record = o.record();
    await o.press('Mark ready');
    await o.press('Confirm Mark ready');
    await o.press('Receive stock');
    const { rows } = await o.preview();
    await o.press('Confirm Receive stock');
    strict_1.default.match(await o.text(), /Receive stock complete\./u);
    return { record, rows };
}
/** The figures of a bill's one line. */
async function fillFigures(o, line) {
    await o.fill('Line 1 billed', line.billed);
    await o.fill('Line 1 price', line.price);
    await o.fill('Line 1 amount', line.amount);
}
/** A supplier bill for one arrival, saved as a draft; its page's words. */
async function draftBill(o, name, orderLine, line, type = 'Supplier bill') {
    await o.sidebar(type);
    await o.press('New');
    await o.fill('Name', name);
    await o.fill('Currency', 'CAD');
    await o.fill('Document date', (0, owner_clicks_journey_js_1.companyToday)());
    await o.choose('Supplier', 'Supplier', 'Supplier A');
    await o.fill('Line 1 description', name);
    await o.fill('Line 1 unit', 'EA');
    await o.choose('Line 1 request', orderLine.split(' ')[0], (0, owner_clicks_js_1.lineOf)(orderLine));
    await o.choose('Line 1 product', 'Seal', 'Seal kit');
    await o.choose('Line 1 delivery', line.delivery.split(' ')[0], (0, owner_clicks_js_1.lineOf)(line.delivery));
    await fillFigures(o, line);
    await o.press('Save draft');
    strict_1.default.equal(await o.heading(), name);
    return { record: o.record(), page: await o.text() };
}
/** Correct the open draft's figures (its links stay); its page's words. */
async function correctBill(o, line) {
    await o.press('Edit');
    await fillFigures(o, line);
    await o.press('Save draft');
    return o.text();
}
/** Issue the open document; the accounts its review names. */
async function issueOpen(o) {
    await o.press('Issue');
    const { rows } = await o.preview();
    await o.press('Confirm Issue');
    strict_1.default.match(await o.text(), /Issue complete\./u);
    return rows;
}
/** Use the open payment or credit on one open bill; the review's row. */
async function useOnBill(o, bill, amount) {
    await o.press('Show open balances');
    await o.fill('Document', bill);
    await o.fill('Amount to apply (CAD)', amount);
    await o.press('Review payment');
    const { rows } = await o.preview();
    await o.press('Confirm payment application');
    return rows;
}
/** Money paid to the supplier, saved, opened and issued. */
async function paySupplier(o, name, amount) {
    await o.sidebar('Outgoing funds');
    await o.press('New');
    await o.fill('Supplier', 'Supplier A');
    await o.fill('Name', name);
    await o.fill('Currency', 'CAD');
    await o.fill('Document date', (0, owner_clicks_journey_js_1.companyToday)());
    await o.fill('Amount', amount);
    await o.press('Save');
    await o.open(name);
    const record = o.record();
    await issueOpen(o);
    return record;
}
/** What the supplier takes off, saved and issued; its review's accounts. */
async function supplierCredit(o, name, item, amount) {
    await o.sidebar('Supplier credit');
    await o.press('New');
    await o.fill('Name', name);
    await o.fill('Currency', 'CAD');
    await o.fill('Document date', (0, owner_clicks_journey_js_1.companyToday)());
    await o.choose('Supplier', 'Supplier', 'Supplier A');
    await o.fill('Line 1 item', item);
    await o.fill('Line 1 amount', amount);
    await o.press('Save draft');
    const record = o.record();
    return { record, rows: await issueOpen(o) };
}
