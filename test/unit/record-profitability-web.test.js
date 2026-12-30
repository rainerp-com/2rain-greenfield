"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// JOB-PROFITABILITY-1: the record page renders margin, revenue and cost by
// account group, and the postings behind them, escaping every value.
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importDefault(require("node:test"));
const costing_js_1 = require("../../apps/web/src/engine-answers/costing.js");
const record_part_pages_js_1 = require("../helpers/record-part-pages.js");
const COST = 'northstar.costing:source.';
/** The posted part of the margin panel, as the page draws it. */
const drawn = (report) => (0, record_part_pages_js_1.drawnByDefault)((0, costing_js_1.costAnswers)({
    record: { values: {}, costObjectProfitAndLoss: report },
    typeLabel: () => undefined,
    linkLabel: () => undefined,
    ownLabel: 'Job',
}));
const report = {
    status: 'available',
    cutover: '2026-01-01T00:00:00Z',
    months: [],
    totals: [
        { currency: 'CAD', revenue: '1000.00', cost: '750.00', margin: '250.00' },
    ],
    accounts: [
        {
            currency: 'CAD',
            class: 'income',
            group: 'northstar.ledger:role.revenue',
            accountCode: '4000',
            accountLabel: 'Sales <b>',
            amount: '1000.00',
        },
        {
            currency: 'CAD',
            class: 'expense',
            group: 'northstar.ledger:role.cost_of_sales',
            accountCode: '5000',
            accountLabel: 'Materials',
            amount: '750.00',
        },
    ],
    postings: [
        {
            entryId: '00000000-0000-4000-8000-000000000001',
            entryNumber: '7',
            line: 2,
            day: '2026-03-01',
            kind: 'manual',
            accountCode: '4000',
            currency: 'CAD',
            side: 'credit',
            amount: '1000.00',
        },
    ],
    postingsTruncated: true,
};
(0, node_test_1.default)('the record page shows margin, groups and postings', () => {
    const html = drawn(report);
    strict_1.default.deepEqual((0, record_part_pages_js_1.knownRows)(html, `${COST}posted`), [
        ['CAD', '1000.00', '750.00', '250.00'],
    ]);
    strict_1.default.deepEqual((0, record_part_pages_js_1.knownRows)(html, `${COST}by_account`)[1], [
        'Cost',
        'Cost of sales',
        '5000 Materials',
        'CAD',
        '750.00',
    ]);
    strict_1.default.match(html, /Sales &lt;b&gt;/u);
    strict_1.default.doesNotMatch(html, /Sales <b>/u);
    strict_1.default.deepEqual((0, record_part_pages_js_1.knownRows)(html, `${COST}postings`), [
        ['7 line 2', '2026-03-01', '4000', 'CAD', '', '1000.00'],
    ]);
    strict_1.default.match(html, /Showing the first 1 postings/u);
});
(0, node_test_1.default)('a report from before the profitability read renders only the months', () => {
    const html = drawn({
        status: 'available',
        cutover: report.cutover,
        months: [],
    });
    strict_1.default.match((0, record_part_pages_js_1.knownText)(html, `${COST}posted_by_month`), /since 2026-01-01\. No attributed journal lines\.$/u);
    strict_1.default.equal(html.split('data-known=').length, 2);
});
(0, node_test_1.default)('a month of an invoice or bill line counts as that line, not as a journal', () => {
    const posted = (kind) => drawn({
        ...report,
        sources: ['journal'],
        partsNotIncluded: 0,
        postings: [{ ...report.postings[0], kind }],
    });
    strict_1.default.match(posted('recognition'), /Margin counts journals and the invoice or bill lines that name this record\. Not in it: time recorded/u);
    strict_1.default.match(posted('manual'), /Not in it: invoices, bills and time/u);
});
