"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-134 (estimate 493 s)
const node_test_1 = __importDefault(require("node:test"));
const staff_browser_fixture_js_1 = require("../helpers/staff-browser-fixture.js");
const staff_fresh_inflow_js_1 = require("../helpers/staff-fresh-inflow.js");
(0, node_test_1.default)('a signed-in owner publishes the first accounting receipt and staff book its inventory and clearing once', async () => {
    await (0, staff_browser_fixture_js_1.withStaffBrowser)((f) => (0, staff_fresh_inflow_js_1.staffFreshInflow)(f, 'booked'), {
        drafts: true,
    });
});
