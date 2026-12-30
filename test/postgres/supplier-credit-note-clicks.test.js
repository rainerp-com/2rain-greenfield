"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-581 (estimate 200 s)
/**
 * SUPPLIER-CREDIT-1: once goods can go back, the owner clicks "New credit note"
 * against "The goods sent back" on Customize, reads what a credit books and
 * refuses, and saves it.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importDefault(require("node:test"));
const owner_clicks_js_1 = require("../helpers/owner-clicks.js");
const owner_clicks_designs_js_1 = require("../helpers/owner-clicks-designs.js");
const owner_clicks_journey_js_1 = require("../helpers/owner-clicks-journey.js");
const supplier_credit_clicks_js_1 = require("../helpers/supplier-credit-clicks.js");
const supplier_credit_design_js_1 = require("../helpers/supplier-credit-design.js");
(0, node_test_1.default)('an owner designs the credit for goods sent back, by clicking on Customize', async (t) => {
    await (0, supplier_credit_clicks_js_1.withCreditShop)(t, async ({ o }) => {
        await (0, owner_clicks_journey_js_1.clickFirstLocation)(o);
        await (0, owner_clicks_designs_js_1.openBuilder)(o);
        await o.reveal('New credit note');
        const form = () => o.form('Preview credit note');
        await o.fill('Credit record name', supplier_credit_design_js_1.NAMES.credit, form());
        await o.fill('Apply the credit to', 'From supplier · Supplier bills · Party', form());
        await o.fill('Account the credit goes against', 'The goods sent back', form());
        await o.fill('Credit number prefix', 'SC', form());
        await o.fill('Credit application record name', supplier_credit_design_js_1.NAMES.use, form());
        await o.press('Preview credit note');
        strict_1.default.match(await o.text(), /Each credit names one return, and each of its lines one line of that return.*goes to Price difference, an account the company must have\. Never more is credited than went back\. A credit with sales tax is not possible\./u);
        await o.press('Save draft', owner_clicks_js_1.COMPILE_WAIT);
        strict_1.default.match(await o.text(), /Draft saved for review/u);
    }, 'goodsBack');
});
