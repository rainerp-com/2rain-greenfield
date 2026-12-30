"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-16 (estimate 834 s)
const node_test_1 = __importDefault(require("node:test"));
const staff_browser_fixture_js_1 = require("../helpers/staff-browser-fixture.js");
const staff_fresh_inflow_js_1 = require("../helpers/staff-fresh-inflow.js");
(0, node_test_1.default)('a signed-in owner publishes an unpriced receipt and staff receive five units once', async () => {
    await (0, staff_browser_fixture_js_1.withStaffBrowser)(staff_fresh_inflow_js_1.staffFreshInflow, { drafts: true });
});
(0, node_test_1.default)('a signed-in receipt matches its source header and item and reserves only the original line quantity', async () => {
    await (0, staff_browser_fixture_js_1.withStaffBrowser)((f) => (0, staff_fresh_inflow_js_1.staffFreshInflow)(f, true), { drafts: true });
});
(0, node_test_1.default)('a signed-in owner prices a receipt against open supply and freezes its reviewed value once', async () => {
    await (0, staff_browser_fixture_js_1.withStaffBrowser)((f) => (0, staff_fresh_inflow_js_1.staffFreshInflow)(f, 'priced'), {
        drafts: true,
    });
});
