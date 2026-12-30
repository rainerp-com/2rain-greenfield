"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
/**
 * LOT-SERIAL-2: the owner's settings page for lot and serial numbers. Turning
 * it on is two steps, and the second shows the permanent sentence; somebody
 * who is not the owner sees the state and no button. (Who the owner is, is the
 * database's own answer: test/postgres/stock-tracking.test.ts.)
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importDefault(require("node:test"));
const customize_screen_js_1 = require("../../apps/web/src/customize-screen.js");
const contracts_js_1 = require("../../packages/domain/src/inventory/contracts.js");
const COMPANY = '74000000-0000-4000-8000-000000000001';
const companies = {
    kind: 'company',
    search: '',
    rows: [{ id: COMPANY, name: 'Foothills <Ltd>', detail: 'FH', state: null }],
    more: false,
};
const page = (owner, on, chosen = null, turnedOn = false) => (0, customize_screen_js_1.renderStockTrackingSettings)({
    owner,
    enabledAt: new Map(on ? [[COMPANY, '2026-12-22T10:00:00.000Z']] : []),
    refusal: null,
    words: contracts_js_1.STOCK_TRACKING_SETTING,
}, companies, '', chosen, turnedOn).html;
(0, node_test_1.default)('LOT-SERIAL-2 settings: choosing a company turns nothing on by itself', () => {
    const list = page(true, false);
    strict_1.default.match(list, /name="stockTrackingCompany"/u);
    strict_1.default.doesNotMatch(list, /stockTrackingConfirmation/u);
    strict_1.default.match(list, /already has stock history stays Not tracked/u);
    const confirm = page(true, false, COMPANY);
    strict_1.default.match(confirm, /name="stockTrackingConfirmation"[^>]*required/u);
    strict_1.default.equal(confirm.includes(contracts_js_1.STOCK_TRACKING_SETTING.confirmation), true);
    strict_1.default.match(confirm, /Turn on for Foothills &lt;Ltd&gt;, for good/u);
});
(0, node_test_1.default)('LOT-SERIAL-2 settings: only the owner is offered the button, and an open company none', () => {
    for (const html of [page(false, false), page(false, false, COMPANY)]) {
        strict_1.default.doesNotMatch(html, /stockTrackingCompany"/u);
        strict_1.default.match(html, /Only the owner can turn this on/u);
    }
    const on = page(true, true, COMPANY, true);
    strict_1.default.match(on, /On since 2026-12-22/u);
    strict_1.default.match(on, /data-stock-tracking-on/u);
    strict_1.default.doesNotMatch(on, /name="stockTrackingCompany"/u);
});
