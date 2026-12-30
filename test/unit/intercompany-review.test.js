"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importDefault(require("node:test"));
const intercompany_review_js_1 = require("../../packages/postgres-provider/src/intercompany-review.js");
// ACCOUNTING-WIRING-2: the intercompany post Task's review words.
(0, node_test_1.default)('the review shows this company and the partner company lines', () => {
    strict_1.default.equal((0, intercompany_review_js_1.shownIntercompanyRows)({
        previewDigest: 'x',
        currency: 'CAD',
        date: '2026-02-12',
        rows: [
            ['a', '1910', '700', ''],
            ['a', '1000', '', '700'],
            ['b', '6000', '700', ''],
            ['b', '2510', '', '700'],
        ],
    }, 'a'), 'On 2026-02-12 in CAD (minor units): this company account 1910 debit 700, account 1000 credit 700; partner company account 6000 debit 700, account 2510 credit 700');
});
(0, node_test_1.default)('a refused preview says why in plain words', () => {
    strict_1.default.match((0, intercompany_review_js_1.intercompanyRefusal)('ledger.unavailable'), /intercompany permission in both companies/u);
    strict_1.default.match((0, intercompany_review_js_1.intercompanyRefusal)('error: ledger.intercompanyNotDesignated'), /Set the intercompany accounts/u);
    strict_1.default.match((0, intercompany_review_js_1.intercompanyRefusal)('error: ledger.intercompanyTaxAccount'), /Book it by hand with a journal in each company, and name the tax/u);
    strict_1.default.match((0, intercompany_review_js_1.intercompanyRefusal)('ledger.invalidOperation'), /\(ledger\.invalidOperation\)/u);
});
