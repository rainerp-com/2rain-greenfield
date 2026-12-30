"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
/**
 * ACCT-DOC-COVERAGE: the provider reader of the "no journal entry" count. A
 * malformed answer or a malformed cursor is `unavailable`, never a figure and
 * never an error; test/evidence/ACCT-DOC-COVERAGE.expected-red.json names the
 * control that turns each red.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importDefault(require("node:test"));
const ledger_posting_coverage_js_1 = require("../../packages/postgres-provider/src/ledger-posting-coverage.js");
const KEY = 'a'.repeat(64);
const ASK = {
    company: '00000000-0000-4000-8000-000000000001',
    releaseId: '00000000-0000-4000-8000-000000000002',
    fence: 1,
    epoch: 'northstar.current-policy/0',
    from: '2026-01-01',
    to: '2026-12-31',
};
const answer = (totalCount) => ({
    kind: 'coverage',
    meta: {
        company: ASK.company,
        from: ASK.from,
        to: ASK.to,
        booksStart: '2000-01-01',
        closedThrough: null,
        readInstant: '2026-12-11T00:00:00Z',
    },
    totals: [{ currency_code: 'CAD', reason: 'undeclared', count: totalCount }],
    missing: [{ currency_code: 'CAD', count: totalCount }],
    rows: [
        {
            currency_code: 'CAD',
            reason: 'undeclared',
            withheld: true,
            seek: ['CAD', KEY],
        },
    ],
});
const client = (raw) => {
    const asked = [];
    return {
        asked,
        client: {
            query: (_sql, values) => {
                asked.push(values);
                return Promise.resolve({ rows: [{ answer: raw }] });
            },
        },
    };
};
(0, node_test_1.default)('a well-formed answer is read', async () => {
    const read = await (0, ledger_posting_coverage_js_1.readPostingCoverage)(client(answer(1)).client, ASK);
    strict_1.default.equal(read.kind, 'coverage');
});
(0, node_test_1.default)('a malformed answer is unavailable, never a figure', async () => {
    strict_1.default.deepEqual(await (0, ledger_posting_coverage_js_1.readPostingCoverage)(client(answer(-1)).client, ASK), { kind: 'unavailable' }, 'a malformed answer was not unavailable');
});
(0, node_test_1.default)('a malformed cursor is unavailable and never reaches the database', async () => {
    const fake = client(answer(1));
    const after = ['CAD', 'not-a-date', 'x', 'y'];
    const read = await (0, ledger_posting_coverage_js_1.readPostingCoverage)(fake.client, { ...ASK, after });
    strict_1.default.deepEqual([read, fake.asked.length], [{ kind: 'unavailable' }, 0], 'a malformed cursor reached the database');
});
