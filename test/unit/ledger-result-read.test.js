"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
/** SHOP-RESULT-1B: the columns, the sums and the words, without a database. */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importDefault(require("node:test"));
const ledger_result_read_js_1 = require("../../packages/postgres-provider/src/ledger-result-read.js");
const record_labels_js_1 = require("../../packages/postgres-provider/src/record-labels.js");
const ledger_budget_js_1 = require("../../packages/postgres-provider/src/ledger-budget.js");
const id = (n) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const DEPOT = { id: 'depot', label: 'Depot' };
const names = (...all) => new Map(all.map((name, n) => [id(n + 1), name]));
const page = (marks, parts, whole, more = {}) => ({
    kind: 'result',
    meta: {
        company: id(999),
        from: '2026-01-01',
        through: '2026-01-31',
        booksStart: '2026-01-01',
        closedThrough: null,
        zone: 'UTC',
        boundary: '00:00',
        markedSince: '2026-01-03',
        readInstant: '2026-02-01T00:00:00Z',
    },
    marks: Array.from({ length: marks }, (_, n) => id(n + 1)),
    rest: 0,
    rows: [
        {
            currency_code: 'CAD',
            minor_unit: 2,
            class: 'income',
            group: 'northstar.ledger:role.revenue',
            account_id: id(500),
            code: '4000',
            label: 'Sales',
            whole,
            parts,
        },
    ],
    undivided: [],
    ...more,
});
void (0, node_test_1.default)('two with one name are told apart, and one without rights has no name', () => {
    const columns = (0, ledger_result_read_js_1.resultColumns)({ marks: [id(1), id(2), id(3)], rest: 0 }, names('North', 'North', record_labels_js_1.UNOPENABLE_RECORD), 'Depot');
    strict_1.default.deepEqual(columns.map(({ label }) => label), ['North', 'North (2)', 'Depots you may not see', 'Not marked']);
    strict_1.default.deepEqual((0, ledger_result_read_js_1.columnRecords)(columns, 'hidden'), { including: [id(3)] });
    strict_1.default.deepEqual((0, ledger_result_read_js_1.columnRecords)(columns, 'none'), {});
    strict_1.default.equal((0, ledger_result_read_js_1.columnRecords)(columns, id(9)), null);
});
void (0, node_test_1.default)('twelve stand alone; of thirteen the eleven largest, and the others are the rest', () => {
    const all = names(...Array.from({ length: 13 }, (_, n) => `D${String(n)}`));
    const of = (marks, rest = 0) => (0, ledger_result_read_js_1.resultColumns)({ marks: [...all.keys()].slice(0, marks), rest }, all, 'Depot');
    strict_1.default.equal(of(12).length, 13);
    strict_1.default.equal(of(12).at(-2).label, 'D11');
    strict_1.default.equal(of(13).length, 13);
    strict_1.default.equal(of(13).at(-2).label, 'Others (2)');
    const many = of(13, 40);
    strict_1.default.equal(many.at(-2).label, 'Others (42)');
    strict_1.default.deepEqual(many.at(-2).parts, [id(12), id(13), 'rest']);
    // Its lines are all that name none of the columns shown.
    strict_1.default.deepEqual((0, ledger_result_read_js_1.columnRecords)(many, 'others'), {
        excluding: Array.from({ length: 11 }, (_, n) => id(n + 1)),
    });
});
void (0, node_test_1.default)('a row that is not the sum of its columns is not shown', () => {
    const columns = (0, ledger_result_read_js_1.resultColumns)({ marks: [id(1)], rest: 0 }, names('A'), 'Depot');
    const laid = (parts, whole) => (0, ledger_result_read_js_1.resultTables)(page(1, parts, whole), columns, DEPOT, 'q');
    strict_1.default.ok(laid({ [id(1)]: '700', none: '300' }, '1000'));
    strict_1.default.equal(laid({ [id(1)]: '700' }, '1000'), null, 'a cent is missing');
    strict_1.default.equal(laid({ [id(1)]: '1000', [id(2)]: '0' }, '1000'), null, 'a part has no column');
});
void (0, node_test_1.default)('each currency has its own bottom lines, in its own cents', () => {
    const two = page(1, { [id(1)]: '700', none: '300' }, '1000');
    const laid = (0, ledger_result_read_js_1.resultTables)({
        ...two,
        rows: [
            ...two.rows,
            {
                ...two.rows[0],
                currency_code: 'JPY',
                minor_unit: 0,
                class: 'expense',
                group: 'northstar.ledger:role.expense',
                whole: '45',
                parts: { [id(1)]: '45' },
            },
        ],
    }, (0, ledger_result_read_js_1.resultColumns)({ marks: [id(1)], rest: 0 }, names('A'), 'Depot'), DEPOT, 'q');
    strict_1.default.deepEqual(laid.tables[0].rows.filter(({ cells }) => cells[1] === '').map(({ cells }) => [cells[0], ...cells.slice(3)]), [
        ['CAD', 'Marked so far', '7.00', '', ''],
        ['CAD', 'Not marked', '', '3.00', ''],
        ['CAD', 'Result', '', '', '10.00'],
        ['JPY', 'Marked so far', '-45', '', ''],
        ['JPY', 'Not marked', '', '0', ''],
        ['JPY', 'Result', '', '', '-45'],
    ]);
    strict_1.default.ok(laid.notes.includes('Not marked, JPY: nothing.'));
    strict_1.default.equal((0, ledger_budget_js_1.formatMinor)('-45', 0), '-45');
});
void (0, node_test_1.default)('the whole list is read only by who may read every record of it', async () => {
    const may = (eligible, own, read = { queryId: 'x:query.depot_get' }) => (0, record_labels_js_1.mayReadWholeList)({
        previewEligibility: () => Promise.resolve(eligible),
        previewOwnRecordsOnly: () => Promise.resolve(own),
    }, {}, read, id(1));
    strict_1.default.equal(await may('eligible', false), true);
    strict_1.default.equal(await may('ineligible', false), false);
    strict_1.default.equal(await may('eligible', true), false, 'who sees only their own');
});
