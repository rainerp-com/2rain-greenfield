"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
/**
 * BUDGET-GROUPS-1: the groups of the statements, their sums and their words,
 * without a database. The figures are those of the brief.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importDefault(require("node:test"));
const ledger_budget_js_1 = require("../../packages/postgres-provider/src/ledger-budget.js");
const ledger_groups_js_1 = require("../../packages/postgres-provider/src/ledger-groups.js");
const ledger_result_read_js_1 = require("../../packages/postgres-provider/src/ledger-result-read.js");
const ledger_statement_read_js_1 = require("../../packages/postgres-provider/src/ledger-statement-read.js");
const role = (kind) => `northstar.ledger:role.${kind}`;
const id = (n) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const row = (code, side, kind, current, prior = 0) => ({
    currency_code: 'CAD',
    minor_unit: 2,
    class: side,
    group: role(kind),
    account_id: id(Number(code)),
    code,
    label: `Name ${code}`,
    current: String(current),
    prior: String(prior),
});
const page = (statement, rows) => ({
    kind: 'statement',
    meta: {
        company: id(1),
        statement,
        from: '2026-01-01',
        through: '2026-01-31',
        priorFrom: statement === 'income' ? '2025-12-01' : null,
        priorThrough: '2025-12-31',
        booksStart: '2025-12-01',
        closedThrough: null,
        zone: 'UTC',
        boundary: '00:00',
        record: null,
        recordLabel: null,
        readInstant: '2026-02-01T00:00:00Z',
    },
    rows,
    totals: [
        {
            currency_code: 'CAD',
            minor_unit: 2,
            income: ['0', '0'],
            expense: ['0', '0'],
            net: ['0', '0'],
            assets: ['0', '0'],
            claims: ['0', '0'],
            difference: ['0', '0'],
        },
    ],
});
/** The month of the brief: 5200 is what a count found missing. */
const MONTH = [
    row('4000', 'income', 'revenue', 518_800, 500_000),
    row('5000', 'expense', 'cost_of_sales', 43_960, 40_000),
    row('5200', 'expense', 'stock_differences', 2_310),
    row('6000', 'expense', 'expense', 97_000, 90_000),
    row('6100', 'expense', 'bank_fees', 1_450, 1_000),
    row('6200', 'expense', 'expense', 60_000),
];
const besideBudget = (rows, budget) => {
    const statement = page('income', rows);
    const planned = (0, ledger_budget_js_1.budgetOfPeriod)({ label: 'Budget row', currencyCode: 'CAD' }, budget.map(([account, amount]) => ({ account, day: '2026-01-01', amount })), ['2026-01'], 2);
    strict_1.default.ok(planned && 'byCode' in planned);
    const beside = (0, ledger_budget_js_1.compareBudget)({ label: 'Budget row', currencyCode: 'CAD' }, statement, planned.byCode, new Map(), 2, 1);
    strict_1.default.ok(!('notShown' in beside));
    return (0, ledger_statement_read_js_1.statementTables)(statement, undefined, beside);
};
const cells = (laid, at) => laid.tables[at].rows.map((one) => one.cells);
void (0, node_test_1.default)('each group has its line, beside its budget and the period before', () => {
    const laid = besideBudget(MONTH, [
        ['4000', '5500'],
        ['5000', '500'],
        ['6000', '1000'],
    ]);
    strict_1.default.deepEqual(cells(laid, 1).map((one) => one.slice(1)), [
        [
            'Income',
            '5188.00',
            '5500.00',
            '-312.00, less income than budgeted',
            '5000.00',
            '188.00',
        ],
        [
            'Cost of sales',
            '462.70',
            '500.00',
            '37.30 under budget; 23.10 without a budget (5200)',
            '400.00',
            '62.70',
        ],
        [
            'Gross result',
            '4725.30',
            '5000.00',
            '-274.70, worse than budgeted; costs 23.10 without a budget (5200)',
            '4600.00',
            '125.30',
        ],
        [
            'Operating expenses',
            '1584.50',
            '1000.00',
            '584.50 over budget; 614.50 without a budget (6100; 6200)',
            '910.00',
            '674.50',
        ],
        [
            'Result',
            '3140.80',
            '4000.00',
            '-859.20, worse than budgeted; costs 637.60 without a budget (5200; 6100; 6200)',
            '3690.00',
            '-549.20',
        ],
    ], 'a group is not the sum of its accounts');
    strict_1.default.deepEqual(cells(laid, 0).map((one) => [one[1], one[2]]), [
        ['Income', '4000'],
        ['Cost of sales', '5000'],
        ['Cost of sales', '5200'],
        ['Operating expenses', '6000'],
        ['Operating expenses', '6100'],
        ['Operating expenses', '6200'],
    ]);
});
void (0, node_test_1.default)('income and costs without a budget are told apart; an empty group has no line', () => {
    const laid = besideBudget([
        row('4000', 'income', 'revenue', 10_000),
        row('4500', 'income', 'other_income', 700),
        row('6000', 'expense', 'expense', 4_000),
        row('6050', 'expense', 'other_expense', 300),
    ], [
        ['4000', '100'],
        ['6000', '40'],
    ]);
    strict_1.default.deepEqual(cells(laid, 1).map((one) => one.slice(1, 5)), [
        ['Income', '100.00', '100.00', '0.00, as budgeted'],
        ['Operating expenses', '40.00', '40.00', '0.00, as budgeted'],
        ['Other income', '7.00', 'No budget', ''],
        ['Other costs', '3.00', 'No budget', ''],
        [
            'Result',
            '64.00',
            '60.00',
            '4.00, better than budgeted; income 7.00 and costs 3.00 without a budget (4500; 6050)',
        ],
    ]);
    // Accounts of one group stand together, whatever their codes.
    strict_1.default.deepEqual(cells((0, ledger_statement_read_js_1.statementTables)(page('income', [
        row('6000', 'expense', 'other_expense', 1),
        row('6100', 'expense', 'expense', 1),
        row('6200', 'expense', 'other_expense', 1),
    ])), 0).map((one) => one[2]), ['6100', '6000', '6200']);
});
void (0, node_test_1.default)('the balance sheet has its own groups', () => {
    const laid = (0, ledger_statement_read_js_1.statementTables)(page('balance', [
        row('1000', 'asset', 'cash', 50_000, 40_000),
        row('1200', 'asset', 'inventory_asset', 9_000),
        row('1500', 'asset', 'fixed_asset', 30_000, 30_000),
        row('1590', 'asset', 'accumulated_depreciation', -5_000),
        row('2000', 'liability', 'payable', 8_000),
        row('2700', 'liability', 'loan', 20_000, 20_000),
        row('3000', 'equity', 'owner_equity', 50_000, 50_000),
        { ...row('0', 'equity', '', 6_000), group: null, account_id: null },
    ]));
    strict_1.default.deepEqual(cells(laid, 1).map((one) => one.slice(1)), [
        ['Current assets', '590.00', '400.00', ''],
        ['Fixed assets', '250.00', '300.00', ''],
        ['Assets', '840.00', '700.00', ''],
        ['Current liabilities', '80.00', '0.00', ''],
        ['Loans', '200.00', '200.00', ''],
        ['Equity', '560.00', '500.00', ''],
        ['Liabilities and equity', '840.00', '700.00', ''],
        ['Difference', '0.00', '0.00', 'Balanced'],
    ]);
});
void (0, node_test_1.default)('every kind of the chart is in a group, and one that comes later in none it is not', () => {
    const inGroup = {};
    for (const kind of [
        'revenue',
        'discounts_given',
        'other_income',
        'later_income',
    ])
        inGroup[kind] = (0, ledger_groups_js_1.groupOf)({ class: 'income', group: role(kind) });
    for (const kind of [
        'cost_of_sales',
        'purchase_price_variance',
        'stock_differences',
        'expense',
        'bank_fees',
        'other_expense',
        'rounding_difference',
        'later_cost',
    ])
        inGroup[kind] = (0, ledger_groups_js_1.groupOf)({ class: 'expense', group: role(kind) });
    strict_1.default.deepEqual(inGroup, {
        revenue: 'income',
        discounts_given: 'income',
        other_income: 'otherIncome',
        later_income: 'otherIncome',
        cost_of_sales: 'costOfSales',
        purchase_price_variance: 'costOfSales',
        stock_differences: 'costOfSales',
        expense: 'operating',
        bank_fees: 'operating',
        other_expense: 'otherCosts',
        rounding_difference: 'otherCosts',
        later_cost: 'otherCosts',
    });
});
void (0, node_test_1.default)('a sum with a figure kept from the reader is not told, nor any sum it is part of', () => {
    const lines = (0, ledger_groups_js_1.groupLines)('income', [
        { class: 'income', group: role('revenue'), amounts: ['5000', '10'] },
        { class: 'expense', group: role('cost_of_sales'), amounts: ['70', '1'] },
        {
            class: 'expense',
            group: role('stock_differences'),
            amounts: [null, '1'],
        },
        { class: 'expense', group: role('expense'), amounts: ['300', '1'] },
    ], 2);
    strict_1.default.deepEqual(lines.map(({ key, amounts }) => [key, ...amounts]), [
        ['income', '5000', '10'],
        ['costOfSales', null, '2'],
        ['gross', null, '8'],
        ['operating', '300', '1'],
        ['result', null, '7'],
    ], 'a sum gives away the figure that was kept');
});
void (0, node_test_1.default)('by shop: a total of each group in each column, exact beyond a floating number', () => {
    const shops = new Map([
        [id(1), 'North'],
        [id(2), 'South'],
    ]);
    const amounts = (code, side, north, south, none) => ({
        currency_code: 'CAD',
        minor_unit: 2,
        class: side,
        account_id: id(Number(code)),
        code,
        label: `Name ${code}`,
        whole: (BigInt(north) + BigInt(south) + BigInt(none)).toString(),
        parts: { [id(1)]: north, [id(2)]: south, none },
    });
    const read = {
        kind: 'result',
        meta: {
            company: id(9),
            from: '2026-01-01',
            through: '2026-01-31',
            booksStart: '2026-01-01',
            closedThrough: null,
            zone: 'UTC',
            boundary: '00:00',
            markedSince: '2026-01-03',
            readInstant: '2026-02-01T00:00:00Z',
        },
        marks: [...shops.keys()],
        rest: 0,
        rows: [
            amounts('4000', 'income', '9007199254740993', '200', '0'),
            amounts('5000', 'expense', '100', '40', '7'),
            amounts('5200', 'expense', '10', '-10', '0'),
            amounts('6000', 'expense', '50', '20', '1'),
        ],
        undivided: [],
    };
    const kinds = new Map([
        [id(4000), role('revenue')],
        [id(5000), role('cost_of_sales')],
        [id(5200), role('stock_differences')],
        [id(6000), role('expense')],
    ]);
    const known = (0, ledger_result_read_js_1.withKinds)(read, kinds);
    const columns = (0, ledger_result_read_js_1.resultColumns)(read, shops, 'Shop');
    const laid = (0, ledger_result_read_js_1.resultTables)(known, columns, { id: 'shop', label: 'Shop' }, 'q');
    strict_1.default.deepEqual(laid.tables[0].rows.filter(({ cells: of }) => of[2] === '').map(({ cells: of }) => [`${of[1]} ${of[3]}`.trim(), ...of.slice(4)]), [
        [
            'Income Total',
            '90071992547409.93',
            '2.00',
            '0.00',
            '90071992547411.93',
        ],
        ['Cost of sales Total', '1.10', '0.30', '0.07', '1.47'],
        ['Gross result', '', '', '', '90071992547410.46'],
        ['Operating expenses Total', '0.50', '0.20', '0.01', '0.71'],
        ['Marked so far', '90071992547408.33', '1.50', '', ''],
        ['Not marked', '', '', '-0.08', ''],
        ['Result', '', '', '', '90071992547409.75'],
    ]);
    strict_1.default.equal((0, ledger_result_read_js_1.resultGroups)(known.rows, columns).at(-1).key, 'result');
    kinds.delete(id(5200));
    strict_1.default.equal((0, ledger_result_read_js_1.withKinds)(read, kinds), null, 'a group was guessed');
});
