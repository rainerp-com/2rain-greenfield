"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
/**
 * INTERCO-BILL-1: what is told of both papers when they do not match, by
 * hand: a repair shop billed a rental company 314.00.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importDefault(require("node:test"));
const own_company_bills_js_1 = require("../../packages/canonical-model/src/own-company-bills.js");
const paper = (over = {}) => ({
    state: 'issued',
    number: 'X-1',
    currency: 'CAD',
    total: '314.00',
    credited: '0',
    owed: '314.00',
    ...over,
});
const said = (invoice, bill) => (0, own_company_bills_js_1.paperDifferences)({ invoice: paper(invoice), bill: paper(bill) }, 'North', 'South');
const draft = { state: 'draft', owed: null };
(0, node_test_1.default)('they match: draft and issued, paid and credited on both sides', () => {
    strict_1.default.deepEqual(said({}, draft), []);
    strict_1.default.deepEqual(said({}, {}), []);
    strict_1.default.deepEqual(said({ owed: '0' }, { owed: '0.00' }), []);
    const credited = { credited: '114.00', owed: '200.00' };
    strict_1.default.deepEqual(said(credited, credited), []);
});
(0, node_test_1.default)('a credit in one company is named with its amount, whichever side entered it', () => {
    strict_1.default.deepEqual(said({ credited: '114.00', owed: '200.00' }, {}), [
        'North credited CAD 114.00 of this invoice, and South took CAD 0.00 off its bill: CAD 114.00 does not match. Enter a supplier credit of CAD 114.00 in South.',
    ]);
    strict_1.default.match(said({ credited: '114.00', owed: '200.00' }, draft)[0], /Take it off the draft in South/u);
    strict_1.default.match(said({}, { credited: '14.00', owed: '300.00' })[0], /CAD 14\.00 does not match\. Credit CAD 14\.00 in North/u);
});
(0, node_test_1.default)('a voided paper: what stands on the other side, and what to do', () => {
    const gone = { state: 'void', owed: null };
    strict_1.default.match(said(gone, draft)[0], /remove it in South/u);
    strict_1.default.match(said(gone, {})[0], /the bill of CAD 314\.00 still stands in South\. Void it there/u);
    strict_1.default.deepEqual(said(gone, gone), []);
    strict_1.default.deepEqual(said(gone, { state: 'removed' }), []);
    strict_1.default.match(said({}, gone)[0], /bill was voided in South, but the invoice of CAD 314\.00 still stands in North/u);
    strict_1.default.match(said({}, { state: 'removed' })[0], /was removed in South/u);
});
(0, node_test_1.default)('another amount, another currency, and a payment on one side only', () => {
    strict_1.default.match(said({}, { total: '300.00', owed: '300.00' })[0], /CAD 14\.00 does not match/u);
    strict_1.default.match(said({}, { currency: 'USD' })[0], /in CAD and the bill in USD/u);
    strict_1.default.match(said({ owed: '0' }, {})[0], /North is still owed CAD 0\.00, and South still owes CAD 314\.00/u);
    // Credits this person may not see are not called zero.
    strict_1.default.match(said({ credited: null, owed: '200.00' }, {})[0], /A payment or a credit is entered in one company only/u);
});
(0, node_test_1.default)('amounts to the cent, with their thousands', () => {
    strict_1.default.equal((0, own_company_bills_js_1.paperAmount)(1234567n * 10n ** 16n), '12,345.67');
    strict_1.default.equal((0, own_company_bills_js_1.paperAmount)(-5n * 10n ** 16n), '-0.05');
});
(0, node_test_1.default)('every refusal says why, and what to do', () => {
    const words = [
        'billStands',
        'notIssued',
        'taxed',
        'otherCurrency',
        'noLines',
        'tooManyLines',
        'supplierMissing',
    ].map((why) => (0, own_company_bills_js_1.ownBillStopWords)(why, 'South', 100));
    strict_1.default.equal(new Set(words).size, 7);
    strict_1.default.match(words[2], /for your accountant to say.*in South by hand/u);
    strict_1.default.match(words[5], /more than 100 lines/u);
});
