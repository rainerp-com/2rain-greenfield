"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.STOCK_COST_BOX = exports.COST_BILL_DESIGN = void 0;
exports.clickCostBillDesign = clickCostBillDesign;
exports.issueCostBill = issueCostBill;
const strict_1 = __importDefault(require("node:assert/strict"));
const owner_clicks_journey_js_1 = require("./owner-clicks-journey.js");
const owner_clicks_designs_js_1 = require("./owner-clicks-designs.js");
/**
 * FREIGHT-COST-1. The clicks of a bill whose cost becomes part of what goods
 * cost: its design with the box ticked, the bill, the page that spreads it and
 * its undo. Every control is found by the words a person reads.
 */
exports.COST_BILL_DESIGN = {
    entry: 'Carrier bill',
    title: 'Carrier bill, Carrier payment and Carrier allocation: new record types and 13 more changes',
};
exports.STOCK_COST_BOX = 'Costs on these bills, such as freight or duty, can be added to the goods in stock';
async function clickCostBillDesign(o) {
    await (0, owner_clicks_designs_js_1.openBuilder)(o);
    const form = () => o.form('Preview bills and payments');
    await o.reveal('New supplier bills and payments');
    await o.fill('Supplier record type', 'Party', form());
    await o.fill('Bill record name', 'Carrier bill', form());
    await o.fill('Bill number prefix', 'CR', form());
    await o.fill('Payment record name', 'Carrier payment', form());
    await o.fill('Payment number prefix', 'CP', form());
    await o.fill('Payment application record name', 'Carrier allocation', form());
    await o.tick(exports.STOCK_COST_BOX, form());
    await o.press('Preview bills and payments');
    strict_1.default.match(await o.text(), /It moves the amount from expense to stock, and to cost of sales for goods already gone.*They are given by name only: you hold them, and nobody else until you name them on a role/u, 'the design does not say what the box does and who may use it');
    return (0, owner_clicks_designs_js_1.saveAndSend)(o, 'Carrier bill', exports.COST_BILL_DESIGN.title);
}
/** One bill of one line, saved and issued; its record. */
async function issueCostBill(o, name, amount) {
    await o.sidebar('Carrier bill');
    await o.press('New');
    await o.fill('Name', name);
    await o.fill('Currency', 'CAD');
    await o.fill('Document date', (0, owner_clicks_journey_js_1.companyToday)());
    await o.choose('Supplier', 'Carrier', 'Carrier A');
    await o.fill('Line 1 item', 'Freight in');
    await o.fill('Line 1 amount', amount);
    await o.press('Save draft');
    const record = o.record();
    await o.press('Issue');
    const { rows } = await o.preview();
    await o.press('Confirm Issue');
    strict_1.default.match(await o.text(), /Issue complete\./u);
    return { record, rows };
}
