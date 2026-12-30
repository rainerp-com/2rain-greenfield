"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importDefault(require("node:test"));
const ledger_bank_js_1 = require("../../packages/canonical-model/src/ledger-bank.js");
const bank_completion_review_js_1 = require("../../packages/postgres-provider/src/bank-completion-review.js");
// ACCOUNTING-WIRING-1: the bank Complete Task's review text and the page's
// optional inputs.
(0, node_test_1.default)('an optional input the page sends as null is dropped like empty text', () => {
    const page = (0, ledger_bank_js_1.bankArgumentsFromPage)('complete', {
        bankAccountId: '1000',
        currency: null,
        outstanding: '  ',
        expectedOutstandingCount: '2',
    }, () => []);
    strict_1.default.deepEqual(page, {
        arguments: { bankAccountId: '1000', expectedOutstandingCount: '2' },
    });
});
(0, node_test_1.default)('minor units read as a decimal in the currency, sign first', () => {
    strict_1.default.equal((0, bank_completion_review_js_1.bankDecimal)(-350, 2), '-3.50');
    strict_1.default.equal((0, bank_completion_review_js_1.bankDecimal)(5, 2), '0.05');
    strict_1.default.equal((0, bank_completion_review_js_1.bankDecimal)('-5', 2), '-0.05');
    strict_1.default.equal((0, bank_completion_review_js_1.bankDecimal)(0, 2), '0.00');
    strict_1.default.equal((0, bank_completion_review_js_1.bankDecimal)(1234, 0), '1234');
    strict_1.default.equal((0, bank_completion_review_js_1.bankDecimal)('123456789012345678', 3), '123456789012345.678');
});
(0, node_test_1.default)('the review names each outstanding item, 50 to a page, every page reachable', () => {
    strict_1.default.equal((0, bank_completion_review_js_1.shownItems)([], 2, 'CAD'), 'No outstanding items');
    strict_1.default.equal((0, bank_completion_review_js_1.shownItems)([
        { entryNumber: 7, lineNumber: 1, date: '2026-05-04', amount: 1000 },
        { entryNumber: '9', lineNumber: 2, date: '2026-05-25', amount: -300 },
    ], 2, 'CAD'), '2 outstanding items: entry 7 · 2026-05-04 · 10.00 CAD; entry 9:2 · 2026-05-25 · -3.00 CAD');
    const many = Array.from({ length: bank_completion_review_js_1.SHOWN_ITEMS + 3 }, (_, n) => ({
        entryNumber: n + 1,
        lineNumber: 1,
        date: '2026-05-01',
        amount: -1,
    }));
    // ACCOUNTING-WIRING-2 (1b): no item is only counted; page 2 names the rest.
    const first = (0, bank_completion_review_js_1.shownItems)(many, 2, 'CAD');
    strict_1.default.ok(first.startsWith(`${String(bank_completion_review_js_1.SHOWN_ITEMS + 3)} outstanding items (page 1 of 2, items 1 to ${String(bank_completion_review_js_1.SHOWN_ITEMS)}; Edit inputs and type page 2 for the next): entry 1 `), first);
    strict_1.default.ok(!first.includes(`entry ${String(bank_completion_review_js_1.SHOWN_ITEMS + 1)} `), first);
    const second = (0, bank_completion_review_js_1.shownItems)(many, 2, 'CAD', 2);
    strict_1.default.ok(second.startsWith(`${String(bank_completion_review_js_1.SHOWN_ITEMS + 3)} outstanding items (page 2 of 2, items ${String(bank_completion_review_js_1.SHOWN_ITEMS + 1)} to ${String(bank_completion_review_js_1.SHOWN_ITEMS + 3)}): entry ${String(bank_completion_review_js_1.SHOWN_ITEMS + 1)} `), second);
    strict_1.default.ok(second.endsWith(`entry ${String(bank_completion_review_js_1.SHOWN_ITEMS + 3)} · 2026-05-01 · -0.01 CAD`));
    strict_1.default.equal((0, bank_completion_review_js_1.itemPages)(bank_completion_review_js_1.SHOWN_ITEMS + 3), 2);
    strict_1.default.equal((0, bank_completion_review_js_1.itemPages)(0), 1);
    strict_1.default.equal((0, bank_completion_review_js_1.requestedPage)(''), 1);
    strict_1.default.equal((0, bank_completion_review_js_1.requestedPage)(' 2 '), 2);
    strict_1.default.equal((0, bank_completion_review_js_1.requestedPage)('0'), null);
    strict_1.default.equal((0, bank_completion_review_js_1.requestedPage)('two'), null);
});
(0, node_test_1.default)('a review refusal names what it refuses', () => {
    strict_1.default.match((0, bank_completion_review_js_1.refusalWords)('bank.outstandingRefused', '999:2'), /^Entry 999:2 is not an older outstanding item of this bank account\./u);
    strict_1.default.match((0, bank_completion_review_js_1.refusalWords)('bank.entryUnknown', '12'), /^Entry 12 is not a journal entry of this company\./u);
});
(0, node_test_1.default)('the Match review lists candidates with date, amount and reference', () => {
    const review = {
        minorUnit: 2,
        lines: [
            {
                line: 1,
                date: '2026-06-02',
                amount: 1000,
                description: 'Counter deposit',
                match: null,
                candidates: [
                    {
                        entryNumber: 4,
                        lineNumber: 1,
                        date: '2026-06-02',
                        amount: 1000,
                        reference: 'bank.deposit',
                    },
                ],
            },
            {
                line: 2,
                date: '2026-06-03',
                amount: -25,
                description: 'Fee',
                match: { entryNumber: 5, lineNumber: 2 },
                candidates: [],
            },
        ],
    };
    strict_1.default.equal((0, bank_completion_review_js_1.shownCandidates)(review), 'Statement line 1 · 2026-06-02 · 10.00 · Counter deposit: entry 4 · 2026-06-02 · 10.00 · bank.deposit');
    strict_1.default.equal((0, bank_completion_review_js_1.singleCandidatePairs)(review), '1=4');
});
// ACCOUNTING-WIRING-2 review fixes.
(0, node_test_1.default)('Confirm says how many items it covers and how many the page does not show (L2)', () => {
    strict_1.default.equal((0, bank_completion_review_js_1.coverage)(55, 1), 'Confirming completes the month with all 55 outstanding items, including 5 not shown on this page.');
    strict_1.default.equal((0, bank_completion_review_js_1.coverage)(55, 2), 'Confirming completes the month with all 55 outstanding items, including 50 not shown on this page.');
    strict_1.default.equal((0, bank_completion_review_js_1.coverage)(3, 1), 'Confirming completes the month with all 3 outstanding items.');
    strict_1.default.equal((0, bank_completion_review_js_1.coverage)(1, 1), 'Confirming completes the month with all 1 outstanding item.');
});
(0, node_test_1.default)('candidates cut at 5 say how many more there are; a returned deposit names its pair (L7, ruling B)', () => {
    const cheque = (n) => ({
        entryNumber: n,
        lineNumber: 2,
        date: '2026-06-03',
        amount: -10000,
        reference: null,
    });
    const review = {
        minorUnit: 2,
        lines: [
            {
                line: 1,
                date: '2026-06-04',
                amount: -10000,
                description: 'Cheque',
                match: null,
                candidates: [1, 2, 3, 4, 5].map(cheque),
                candidateCount: 8,
            },
            {
                line: 2,
                date: '2026-06-05',
                amount: 3500,
                description: 'Deposit',
                match: null,
                candidates: [
                    {
                        entryNumber: 9,
                        lineNumber: 1,
                        date: '2026-06-01',
                        amount: 3500,
                        reference: 'bank.deposit',
                        returnedWith: 10,
                    },
                ],
                candidateCount: 1,
            },
        ],
    };
    const shown = (0, bank_completion_review_js_1.shownCandidates)(review);
    strict_1.default.ok(shown.includes('entry 5:2 · 2026-06-03 · -100.00 and 3 more with this amount (type the entry number)'), `the candidates past 5 are not counted: ${shown}`);
    strict_1.default.ok(shown.includes('entry 9 · 2026-06-01 · 35.00 · bank.deposit · returned with entry 10 (match both)'), shown);
    // One listed candidate of eight is not offered as the line's only one.
    strict_1.default.equal((0, bank_completion_review_js_1.singleCandidatePairs)(review), '2=9');
});
