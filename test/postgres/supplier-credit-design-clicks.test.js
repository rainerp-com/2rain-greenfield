"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-421 (estimate 178 s)
/**
 * SUPPLIER-CREDIT-1: on the shipped starter the owner clicks "Goods can go back to
 * the supplier" on Customize, reads what it does and who will hold the new
 * right, and saves it.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importDefault(require("node:test"));
const owner_clicks_js_1 = require("../helpers/owner-clicks.js");
const owner_clicks_designs_js_1 = require("../helpers/owner-clicks-designs.js");
const owner_clicks_journey_js_1 = require("../helpers/owner-clicks-journey.js");
const staff_parts_js_1 = require("../helpers/staff-parts.js");
const supplier_credit_clicks_js_1 = require("../helpers/supplier-credit-clicks.js");
const supplier_credit_design_js_1 = require("../helpers/supplier-credit-design.js");
(0, node_test_1.default)('an owner lets goods go back to the supplier, by clicking on Customize', async (t) => {
    await (0, supplier_credit_clicks_js_1.withCreditShop)(t, async ({ f, o }) => {
        await (0, owner_clicks_journey_js_1.clickFirstLocation)(o);
        // BATCH-267: a stock part; said in words until it is opened by name.
        await (0, owner_clicks_designs_js_1.openBuilder)(o);
        await o.reveal('Add to Goods receipts');
        strict_1.default.match(await o.text(), /Goods can go back to the supplier: not possible\. It decides about stock, so it is not open here yet\./u);
        strict_1.default.equal(await o.form('Preview goods back').count(), 0);
        await (0, staff_parts_js_1.setStaffPart)(f, 'open-kinds', 'goodsBack');
        await (0, owner_clicks_designs_js_1.openBuilder)(o);
        await o.reveal('Add to Goods receipts');
        const form = () => o.form('Preview goods back');
        await o.fill('Record of goods sent back', supplier_credit_design_js_1.NAMES.sent, form());
        await o.fill('Record of goods taken in again', supplier_credit_design_js_1.NAMES.again, form());
        await o.press('Preview goods back');
        const shown = await o.text();
        for (const sentence of [
            /Confirming it takes the goods out of stock at the cost they were received at\./u,
            /Goods the supplier has not billed: the bill to come covers only what stays\. Goods the supplier has billed wait as Returned, credit expected until the supplier’s credit is entered/u,
            /The rights to confirm Send goods back and Take goods in again are given by name only\. The owner holds them\. A role that holds every permission does not get them until you give them to it by name\./u,
            /an administrator must enable both actions once on the company page/u,
        ])
            strict_1.default.match(shown, sentence);
        await o.press('Save draft', owner_clicks_js_1.COMPILE_WAIT);
        strict_1.default.match(await o.text(), /Draft saved for review/u);
    }, 'starter');
});
