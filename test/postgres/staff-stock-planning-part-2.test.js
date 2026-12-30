"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-453 (estimate 292 s)
/**
 * CI-SPEED-1: part 2 of 2 of staff-stock-planning.test.ts, split by top-level
 * test with no test changed; the shared world is ../helpers/staff-stock-planning-suite.ts.
 */
require("../helpers/use-orders-design.js");
const customization_fixture_js_1 = require("../helpers/customization-fixture.js");
const line_totals_fixture_js_1 = require("../helpers/line-totals-fixture.js");
const builder_stock_books_js_1 = require("../helpers/builder-stock-books.js");
const staff_fulfilled_sale_js_1 = require("../helpers/staff-fulfilled-sale.js");
const node_test_1 = __importDefault(require("node:test"));
const staff_browser_fixture_js_1 = require("../helpers/staff-browser-fixture.js");
require("../helpers/staff-stock-planning-suite.js");
// The test supplies the receipt binding, setup access and stock designations.
// The owner starts the books and creates the accounts. No outgoing document,
// grant for its actions, or outgoing stock route exists in the initial release.
(0, node_test_1.default)('a signed-in owner publishes a demand plan that posts and reverses its confirmed stock cost', async (t) => {
    const authored = (0, builder_stock_books_js_1.withReceiptBooks)(customization_fixture_js_1.firstPartyAuthored);
    const initial = { authored, compiled: (0, line_totals_fixture_js_1.rentalApplication)(authored, []) };
    await (0, staff_browser_fixture_js_1.withStaffBrowser)(async (f) => {
        await (0, staff_fulfilled_sale_js_1.staffFulfilledSale)(f, 'installed', 'Charge', t);
    }, { drafts: true, initial });
});
