"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
/**
 * EXT-FIELDS-1: which fields of a release show a price agreed with a
 * customer: the amount on the built-in record, and what the platform works
 * out or copies from it. Read from the projections a running release has, as
 * the gateways read them.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importDefault(require("node:test"));
const index_js_1 = require("../../packages/compiler/src/index.js");
const serving_gateways_js_1 = require("../../packages/postgres-provider/src/serving-gateways.js");
const composed_application_runtime_js_1 = require("../../packages/postgres-provider/src/composed-application-runtime.js");
const agreed_prices_js_1 = require("../../packages/runtime/src/agreed-prices.js");
const customer_rate_fixture_js_1 = require("../helpers/customer-rate-fixture.js");
function viewOf(release) {
    const { compiled } = (0, composed_application_runtime_js_1.parseCompiledApplication)(release).application;
    const of = (family) => (0, serving_gateways_js_1.projectionBinding)(compiled, family);
    return {
        projections: {
            operation: of(index_js_1.PROJECTION_FAMILY_IDS.operationCatalog),
            query: of(index_js_1.PROJECTION_FAMILY_IDS.queryCatalog),
            surface: of(index_js_1.PROJECTION_FAMILY_IDS.surfaceManifest),
        },
    };
}
(0, node_test_1.default)('an agreed price is followed through formulas, stored totals and the button that copies it, and never onto an invoice', () => {
    const guarded = (0, agreed_prices_js_1.agreedPriceFieldIds)(viewOf((0, customer_rate_fixture_js_1.customerRateRelease)()));
    strict_1.default.ok(guarded.has(customer_rate_fixture_js_1.OWN_RATE));
    for (const copy of [customer_rate_fixture_js_1.CUSTOMER_RATE, customer_rate_fixture_js_1.SOLD_AT, customer_rate_fixture_js_1.SHEET_RATE, customer_rate_fixture_js_1.RATE_NUMBER])
        strict_1.default.ok(guarded.has(copy), `a formula gives the rate away: ${copy}`);
    strict_1.default.ok(guarded.has(customer_rate_fixture_js_1.HOUR_AMOUNT));
    strict_1.default.ok(guarded.has(customer_rate_fixture_js_1.SHEET_TOTAL), 'a stored total gives the rate away');
    strict_1.default.ok(guarded.has(customer_rate_fixture_js_1.TOTAL_DUE), 'a button gives the rate away');
    strict_1.default.ok(!guarded.has(customer_rate_fixture_js_1.LIST_RATE), 'the price list’s own rate is hidden');
    strict_1.default.deepEqual([...guarded].filter((id) => id.includes('customer_bill')), [], 'an invoice hides its own prices');
});
