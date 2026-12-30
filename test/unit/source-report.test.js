"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
/**
 * BOOKS-REPORT-1, without a database: a report over rows any engine lists.
 * The figures are worked out by hand; two trades, one block.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importDefault(require("node:test"));
const engines_in_use_js_1 = require("../../packages/canonical-model/src/engines-in-use.js");
const invented_engine_js_1 = require("../helpers/invented-engine.js");
const source_report_js_1 = require("../../packages/canonical-model/src/source-report.js");
const source_report_read_js_1 = require("../../packages/canonical-model/src/source-report-read.js");
const source_condition_js_1 = require("../../packages/canonical-model/src/source-condition.js");
const source_report_rows_js_1 = require("../helpers/source-report-rows.js");
const NS = 'invented.trade:column.';
const id = (name) => (name.includes(':') ? name : `${NS}${name}`);
/** Choices written with short names of columns. */
const chosen = (value, key = '') => typeof value === 'string'
    ? ['columnId', 'restBy', 'day', 'by', 'valueId'].includes(key)
        ? id(value)
        : value
    : Array.isArray(value)
        ? // A sum line names other lines, not columns.
            value.map((one) => (key === 'of' ? one : chosen(one, key)))
        : value && typeof value === 'object'
            ? Object.fromEntries(Object.entries(value).map(([k, v]) => [k, chosen(v, k)]))
            : value;
const choices = (value) => source_report_js_1.SourceReportChoicesSchema.parse(chosen({ total: 'Total', ...value }));
const text = { kind: 'text' };
const column = (name, label, value) => ({
    columnId: id(name),
    label,
    value,
    ...((value.kind === 'money' || value.kind === 'quantity') && { adds: true }),
});
const account = [
    column('account', 'Account', text),
    column('kind', 'Kind of account', text),
    column('currency', 'Currency', text),
    column('net', 'Net', {
        kind: 'money',
        currency: { columnId: id('currency') },
    }),
];
const source = (name, label, more) => ({
    sourceId: `invented.trade:source.${name}`,
    label,
    row: 'one row',
    parts: [
        {
            partId: 'invented.trade:part.all',
            label: 'All',
            rests: { queryIds: ['invented.trade:query.all'], fieldIds: [] },
        },
    ],
    companies: 'one',
    order: [],
    limits: { rows: 1000 },
    ...more,
});
const books = source('lines', 'Posted lines', {
    columns: [
        ...account,
        column('day', 'Day', { kind: 'date' }),
        column('entry', 'Entry', text),
        column('back', 'Takes back', { kind: 'yesNo' }),
    ],
    speaksOf: 'period',
    together: { columnId: id('entry') },
    takesBack: { columnId: id('back') },
    stoodAt: 'invented.trade:source.balances',
});
const balances = source('balances', 'Balances', {
    columns: account,
    speaksOf: 'day',
});
const shelf = source('lots', 'Stock there now', {
    columns: [
        column('item', 'Item', text),
        column('place', 'Place', text),
        column('lot', 'Lot', text),
        column('until', 'Last good day', { kind: 'date' }),
        column('unit', 'Unit', text),
        column('currency', 'Currency', text),
        column('free', 'There', {
            kind: 'quantity',
            unit: { columnId: id('unit') },
        }),
        column('value', 'Value', {
            kind: 'money',
            currency: { columnId: id('currency') },
        }),
    ],
    speaksOf: 'now',
});
const sources = (sourceId) => [books, balances, shelf].find((one) => one.sourceId === sourceId);
/** A posted entry: account, kind, amount; debit is above zero. */
const entry = (number, day, lines, more = {}) => lines.map(([code, kind, net]) => ({
    entry: number,
    day,
    account: code,
    kind,
    net,
    currency: 'CAD',
    back: null,
    ...more,
}));
const level = (code, kind, net, currency = 'CAD') => ({
    account: code,
    kind,
    net,
    currency,
});
const cash = choices({
    sourceId: books.sourceId,
    keep: { where: (0, source_condition_js_1.isOneOf)('kind', ['cash']) },
    rows: {
        kind: 'lines',
        against: true,
        lines: [
            {
                kind: 'sorted',
                lineId: 'customers',
                label: 'Customers',
                when: { where: (0, source_condition_js_1.isOneOf)('kind', ['receivable']) },
            },
            {
                kind: 'sorted',
                lineId: 'suppliers',
                label: 'Suppliers',
                when: { where: (0, source_condition_js_1.isOneOf)('kind', ['payable']) },
            },
            {
                kind: 'sorted',
                lineId: 'costs',
                label: 'Costs',
                when: { where: (0, source_condition_js_1.isOneOf)('kind', ['expense', 'fees']) },
            },
            {
                kind: 'sorted',
                lineId: 'loans',
                label: 'Loans',
                when: { where: (0, source_condition_js_1.isOneOf)('kind', ['loan']) },
            },
            {
                kind: 'sum',
                lineId: 'work',
                label: 'From work',
                of: ['customers', 'suppliers', 'costs'],
            },
        ],
        rest: 'Not sorted',
        restBy: 'account',
        onlyFilled: false,
    },
    figures: [
        { columnId: 'net', label: 'In', show: 'in' },
        { columnId: 'net', label: 'Out', show: 'out' },
        { columnId: 'net', label: 'Together', show: 'net' },
    ],
    balance: {
        opening: 'At the start',
        movement: 'Movement',
        closing: 'At the end',
        by: ['account'],
    },
    csv: true,
});
/** Every row as its name and its figures, one period. */
const said = (part, at = 0) => Object.fromEntries((part?.rows ?? []).map((row) => [
    row.keys.map((key) => key ?? '-').join(' · '),
    row.cells[at].map((cell) => cell.amounts.map((a) => a.value).join('+')),
]));
const long = (rows) => rows.map((row) => Object.fromEntries(Object.entries(row).map(([k, v]) => [id(k), v])));
const read = (chosen_, of, readings, today = '2027-01-31', hidden = []) => {
    strict_1.default.equal((0, source_report_js_1.sourceReportProblem)(chosen_, sources), null);
    const on = { choices: chosen_, today };
    const levels = (rows) => (0, source_report_rows_js_1.sortSourceLevels)({ ...on, source: balances, rows: long(rows) });
    return (0, source_report_read_js_1.composeSourceReport)({
        choices: chosen_,
        source: of,
        hidden: new Set(hidden.map(id)),
        readings: readings.map(({ rows, opening, closing }) => ({
            sorted: (0, source_report_rows_js_1.sortSourceRows)({ ...on, source: of, rows: long(rows) }),
            ...(opening && { opening: levels(opening) }),
            ...(closing && { closing: levels(closing) }),
        })),
    });
};
const month = [
    ...entry('11', '2027-01-04', [
        ['1000', 'cash', '300.00'],
        ['1100', 'receivable', '-300.00'],
    ]),
    ...entry('12', '2027-01-08', [
        ['2000', 'payable', '175.00'],
        ['1000', 'cash', '-175.00'],
    ]),
    ...entry('13', '2027-01-10', [
        ['6000', 'expense', '100.00'],
        ['1000', 'cash', '-100.00'],
    ]),
    // Between two of its own accounts.
    ...entry('14', '2027-01-12', [
        ['1010', 'cash', '400.00'],
        ['1000', 'cash', '-400.00'],
    ]),
    // No money in it at all.
    ...entry('15', '2027-01-13', [
        ['1100', 'receivable', '900.00'],
        ['4000', 'revenue', '-900.00'],
    ]),
];
void (0, node_test_1.default)('money of a month: 1,000.00, 25.00 of movement, 1,025.00', () => {
    const [part, ...others] = read(cash, books, [
        {
            rows: month,
            opening: [
                level('1000', 'cash', '1000.00'),
                level('1100', 'receivable', '50.00'),
            ],
            closing: [
                level('1000', 'cash', '625.00'),
                level('1010', 'cash', '400.00'),
                level('1100', 'receivable', '650.00'),
            ],
        },
    ]);
    strict_1.default.equal(others.length, 0);
    strict_1.default.equal(part.per, 'CAD');
    strict_1.default.deepEqual(said(part), {
        Customers: ['300.00', '0.00', '300.00'],
        Suppliers: ['0.00', '175.00', '-175.00'],
        Costs: ['0.00', '100.00', '-100.00'],
        Loans: ['0.00', '0.00', '0.00'],
        'From work': ['300.00', '275.00', '25.00'],
        '-': ['300.00', '275.00', '25.00'],
    });
    strict_1.default.deepEqual(part.balances, [
        [
            {
                keys: ['1000'],
                opening: '1000.00',
                movement: '-375.00',
                closing: '625.00',
            },
            {
                keys: ['1010'],
                opening: '0.00',
                movement: '400.00',
                closing: '400.00',
            },
            {
                keys: null,
                opening: '1000.00',
                movement: '25.00',
                closing: '1025.00',
                ties: true,
            },
        ],
    ]);
});
void (0, node_test_1.default)('rent of 100.00 paid with 80.00 and a loan of 20.00 is not sorted, by its number', () => {
    const [part] = read(cash, books, [
        {
            rows: entry('16', '2027-01-20', [
                ['6000', 'expense', '100.00'],
                ['1000', 'cash', '-80.00'],
                ['2500', 'loan', '-20.00'],
            ]),
            opening: [level('1000', 'cash', '100.00')],
            closing: [level('1000', 'cash', '20.00')],
        },
    ]);
    const rest = part.rows.find((row) => row.kind === 'rest');
    strict_1.default.deepEqual(rest.keys, ['Not sorted']);
    strict_1.default.deepEqual(said(part)['Not sorted'], ['0.00', '80.00', '-80.00']);
    strict_1.default.deepEqual(rest.bundles, [
        { all: 1, listed: [{ number: '16', day: '2027-01-20', value: '-80.00' }] },
    ]);
    strict_1.default.deepEqual(said(part).Costs, ['0.00', '0.00', '0.00']);
    strict_1.default.equal(part.balances[0].at(-1).ties, true);
});
void (0, node_test_1.default)('one payment for two things has the amount of each, and one kind on both sides is that kind', () => {
    const [part] = read(cash, books, [
        {
            rows: [
                ...entry('1', '2027-01-02', [
                    ['2000', 'payable', '60.00'],
                    ['6000', 'expense', '40.00'],
                    ['1000', 'cash', '-100.00'],
                ]),
                // 100.00 of costs, 3.00 of it given back in the same entry.
                ...entry('2', '2027-01-03', [
                    ['6000', 'expense', '100.00'],
                    ['6010', 'fees', '-3.00'],
                    ['1000', 'cash', '-97.00'],
                ]),
            ],
            opening: [],
            closing: [level('1000', 'cash', '-197.00')],
        },
    ]);
    strict_1.default.deepEqual(said(part).Suppliers, ['0.00', '60.00', '-60.00']);
    strict_1.default.deepEqual(said(part).Costs, ['0.00', '137.00', '-137.00']);
    strict_1.default.equal(part.rows.some((row) => row.kind === 'rest'), false);
});
void (0, node_test_1.default)('what fits no line stands under its own name and is never left out', () => {
    const [part] = read(cash, books, [
        {
            rows: entry('3', '2027-01-05', [
                ['1300', 'inventory', '58.80'],
                ['1000', 'cash', '-58.80'],
            ]),
            opening: [level('1000', 'cash', '58.80')],
            closing: [level('1000', 'cash', '0.00')],
        },
    ]);
    const own = part.rows.find((row) => row.kind === 'own');
    strict_1.default.deepEqual(own.keys, ['1300']);
    strict_1.default.deepEqual(said(part)['1300'], ['0.00', '58.80', '-58.80']);
    strict_1.default.deepEqual(said(part)['-'], ['0.00', '58.80', '-58.80']);
});
void (0, node_test_1.default)('a payment taken back is taken off where it stood', () => {
    const paid = [
        ['2000', 'payable', '175.00'],
        ['1000', 'cash', '-175.00'],
    ];
    const [part] = read(cash, books, [
        {
            rows: [
                ...entry('1', '2027-01-02', paid),
                ...entry('2', '2027-01-09', paid.map(([a, k, n]) => [
                    a,
                    k,
                    n.startsWith('-') ? n.slice(1) : `-${n}`,
                ]), { back: 'yes' }),
            ],
            opening: [level('1000', 'cash', '500.00')],
            closing: [level('1000', 'cash', '500.00')],
        },
    ]);
    strict_1.default.deepEqual(said(part).Suppliers, ['0.00', '0.00', '0.00']);
});
void (0, node_test_1.default)('an end that was read and does not follow from the movement does not tie', () => {
    const [part] = read(cash, books, [
        {
            rows: month,
            opening: [level('1000', 'cash', '1000.00')],
            closing: [level('1000', 'cash', '1024.99')],
        },
    ]);
    const whole = part.balances[0].at(-1);
    strict_1.default.deepEqual([whole.movement, whole.closing, whole.ties], ['25.00', '1024.99', false]);
});
void (0, node_test_1.default)('two currencies are two statements, never one sum', () => {
    const parts = read(cash, books, [
        {
            rows: [
                ...month,
                ...entry('17', '2027-01-15', [
                    ['1020', 'cash', '70.00'],
                    ['1100', 'receivable', '-70.00'],
                ], { currency: 'USD' }),
            ],
            opening: [level('1000', 'cash', '1000.00')],
            closing: [
                level('1000', 'cash', '1025.00'),
                level('1020', 'cash', '70.00', 'USD'),
            ],
        },
    ]);
    strict_1.default.deepEqual(parts.map((one) => one.per), ['CAD', 'USD']);
    strict_1.default.deepEqual(said(parts[1]).Customers, ['70.00', '0.00', '70.00']);
    strict_1.default.equal(parts.every((one) => one.balances[0].at(-1).ties), true);
});
void (0, node_test_1.default)('two periods stand side by side, each with its own start and end', () => {
    const [part] = read({ ...cash, compare: 'before' }, books, [
        {
            rows: month,
            opening: [level('1000', 'cash', '1000.00')],
            closing: [level('1000', 'cash', '1025.00')],
        },
        {
            rows: entry('5', '2026-12-05', [
                ['1000', 'cash', '1000.00'],
                ['1100', 'receivable', '-1000.00'],
            ]),
            opening: [],
            closing: [level('1000', 'cash', '1000.00')],
        },
    ]);
    strict_1.default.equal(said(part, 0).Customers[2], '300.00');
    strict_1.default.equal(said(part, 1).Customers[2], '1000.00');
    strict_1.default.deepEqual(part.balances.map((all) => all.at(-1).closing), ['1025.00', '1000.00']);
});
void (0, node_test_1.default)('the period beside another keeps whole months whole', () => {
    const at = (from, through, how = 'before') => {
        const other = (0, source_report_read_js_1.comparedPeriod)({ from, through }, how);
        return `${other.from} ${other.through}`;
    };
    strict_1.default.equal(at('2027-03-01', '2027-03-31'), '2027-02-01 2027-02-28');
    strict_1.default.equal(at('2027-01-01', '2027-03-31'), '2026-10-01 2026-12-31');
    strict_1.default.equal(at('2027-03-10', '2027-03-16'), '2027-03-03 2027-03-09');
    strict_1.default.equal(at('2028-02-01', '2028-02-29', 'yearBefore'), '2027-02-01 2027-02-28');
    strict_1.default.equal(at('2027-02-01', '2027-02-28', 'yearBefore'), '2026-02-01 2026-02-28');
    strict_1.default.equal(at('2028-02-01', '2028-02-15', 'yearBefore'), '2027-02-01 2027-02-15');
    // February of a leap year, a year after an ordinary one: its last day too.
    strict_1.default.equal(at('2029-02-01', '2029-02-28', 'yearBefore'), '2028-02-01 2028-02-29');
});
const lots = (days) => choices({
    sourceId: shelf.sourceId,
    keep: { where: (0, source_condition_js_1.isDueWithin)('until', days) },
    rows: {
        kind: 'by',
        columns: [
            { columnId: 'until' },
            { columnId: 'item' },
            { columnId: 'lot' },
        ],
    },
    figures: [
        { columnId: 'free', label: 'There', show: 'net' },
        { columnId: 'value', label: 'Value', show: 'net' },
    ],
    csv: true,
});
const lot = (more) => ({
    item: 'Sealant',
    place: 'North',
    lot: 'L-17',
    until: '2027-02-10',
    unit: 'EA',
    currency: 'CAD',
    free: '7',
    value: '34.30',
    ...more,
});
void (0, node_test_1.default)('a lot that ends in 10 days is on the list of 14 days and not on that of 7', () => {
    const rows = [lot({})];
    const names = (days) => read(lots(days), shelf, [{ rows }])[0].rows.map((row) => row.keys);
    strict_1.default.deepEqual(names(14), [
        ['2027-02-10', 'Sealant', 'L-17'],
        [null, null, null],
    ]);
    strict_1.default.deepEqual(names(7), [[null, null, null]]);
});
void (0, node_test_1.default)('a list counts each unit apart, and says what nobody knows', () => {
    const [part] = read(lots(14), shelf, [
        {
            rows: [
                lot({}),
                lot({
                    item: 'Oil',
                    lot: 'L-2',
                    unit: 'L',
                    free: '2.5',
                    value: null,
                    currency: null,
                }),
                lot({ item: 'Tape', lot: 'L-3', until: '2027-01-30' }),
                lot({ item: 'Paint', lot: 'L-4', until: null }),
            ],
        },
    ]);
    strict_1.default.deepEqual(part.rows.map((row) => row.keys[1]), ['Tape', 'Oil', 'Sealant', null]);
    strict_1.default.deepEqual(part.rows.at(-1).cells[0], [
        {
            amounts: [
                { per: 'EA', value: '14' },
                { per: 'L', value: '2.5' },
            ],
            unknown: 0,
        },
        { amounts: [{ per: 'CAD', value: '68.60' }], unknown: 1 },
    ]);
    strict_1.default.deepEqual(part.rows[1].cells[0][1], { amounts: [], unknown: 1 });
});
void (0, node_test_1.default)('figures are exact: no rounding, and cents stay written', () => {
    strict_1.default.equal((0, source_report_read_js_1.sourceExactText)((0, source_report_read_js_1.sourceExact)('25.00')), '25.00');
    strict_1.default.equal((0, source_report_read_js_1.sourceExactText)((0, source_report_read_js_1.sourceExact)('-0.000000000000000001')), '-0.000000000000000001');
    strict_1.default.equal((0, source_report_read_js_1.sourceExactText)((0, source_report_read_js_1.sourceExact)('99999999999999999999.99')), '99999999999999999999.99');
    strict_1.default.throws(() => (0, source_report_read_js_1.sourceExact)('1e3'));
    strict_1.default.throws(() => (0, source_report_read_js_1.sourceExact)('1,000.00'));
});
void (0, node_test_1.default)('choices that do not hold together are refused in words', () => {
    const refused = (change, said) => strict_1.default.match((0, source_report_js_1.sourceReportProblem)(choices({ ...cash, ...change }), sources) ?? '', said);
    refused({ sourceId: 'invented.trade:source.gone' }, /not offered/u);
    refused({ keep: undefined }, /Say first which rows count/u);
    refused({
        keep: { where: (0, source_condition_js_1.isOneOf)('net', ['1']) },
    }, /is a number\. Compare it with a number/u);
    refused({
        keep: {
            where: {
                kind: 'required',
                schemaVersion: 'v6',
                operand: { kind: 'engine', schemaVersion: 'v6', valueId: 'entry' },
            },
        },
    }, /is not known of where it stood/u);
    refused({
        keep: { where: (0, source_condition_js_1.isDueWithin)('kind', 7) },
    }, /is not a date\. Do not compare it with a day/u);
    refused({
        rows: {
            ...cash.rows,
            lines: [{ kind: 'sum', lineId: 'all', label: 'All', of: ['nothing'] }],
        },
    }, /at least one line/u);
    refused({
        keep: {
            where: {
                kind: 'comparison',
                schemaVersion: 'v6',
                operator: 'greaterThan',
                left: { kind: 'engine', schemaVersion: 'v6', valueId: 'net' },
                right: {
                    kind: 'literal',
                    schemaVersion: 'v6',
                    scalar: {
                        kind: 'decimal',
                        value: '100',
                        precision: 38,
                        scale: 18,
                        currency: null,
                        unit: null,
                    },
                },
            },
        },
    }, /Say in which currency Net is compared/u);
    refused({ day: 'day' }, /has days of its own/u);
    strict_1.default.match((0, source_report_js_1.sourceReportProblem)({ ...lots(7), compare: 'before' }, sources) ?? '', /what is there now/u);
});
void (0, node_test_1.default)('stock of now has no start and no end: refused in words, never a false one', () => {
    // The end of June, asked in July, would be what is there in July.
    const movements = source('moves', 'Stock movements', {
        columns: [...shelf.columns, column('day', 'Day', { kind: 'date' })],
        speaksOf: 'period',
        stoodAt: shelf.sourceId,
    });
    strict_1.default.match((0, source_report_js_1.sourceReportProblem)(choices({
        sourceId: movements.sourceId,
        rows: { kind: 'by', columns: [{ columnId: 'item' }] },
        figures: [{ columnId: 'free', label: 'There', show: 'net' }],
        balance: { opening: 'A', movement: 'B', closing: 'C', by: [] },
        csv: false,
    }), (one) => (one === movements.sourceId ? movements : sources(one))) ?? '', /cannot say where it stood/u);
});
void (0, node_test_1.default)('income is shown with the other sign, and the sums do not change', () => {
    const when = (value) => ({ where: (0, source_condition_js_1.isOneOf)('kind', [value]) });
    const [part] = read(choices({
        sourceId: books.sourceId,
        rows: {
            kind: 'lines',
            against: false,
            lines: [
                {
                    kind: 'sorted',
                    lineId: 'sales',
                    label: 'Sales',
                    when: when('revenue'),
                    turned: true,
                },
                {
                    kind: 'sorted',
                    lineId: 'costs',
                    label: 'Costs',
                    when: when('expense'),
                },
                {
                    kind: 'sum',
                    lineId: 'result',
                    label: 'Result',
                    of: ['sales', 'costs'],
                    turned: true,
                },
            ],
            rest: 'Not sorted',
            onlyFilled: false,
        },
        figures: [{ columnId: 'net', label: 'Amount', show: 'net' }],
        csv: false,
    }), books, [
        {
            rows: [
                ...entry('1', '2027-01-02', [
                    ['1000', 'cash', '5000.00'],
                    ['4000', 'revenue', '-5000.00'],
                ]),
                ...entry('2', '2027-01-03', [
                    ['6000', 'expense', '1200.00'],
                    ['1000', 'cash', '-1200.00'],
                ]),
            ],
        },
    ]);
    strict_1.default.deepEqual(said(part), {
        Sales: ['5000.00'],
        Costs: ['1200.00'],
        Result: ['3800.00'],
        'Not sorted': ['3800.00'],
        '-': ['0.00'],
    });
});
void (0, node_test_1.default)('a day of its own gives the rows of now a period, and rows are counted', () => {
    const counted = choices({
        sourceId: shelf.sourceId,
        day: 'until',
        rows: { kind: 'by', columns: [{ columnId: 'place' }] },
        figures: [{ columnId: source_report_js_1.ROWS_COLUMN, label: 'Lots', show: 'net' }],
        csv: false,
    });
    strict_1.default.equal((0, source_report_js_1.sourceReportProblem)(counted, sources), null);
    const sorted = (0, source_report_rows_js_1.sortSourceRows)({
        source: shelf,
        choices: counted,
        today: '2027-01-31',
        day: id('until'),
        period: { from: '2027-02-01', through: '2027-02-28' },
        rows: long([
            lot({}),
            lot({ lot: 'L-2', until: '2027-02-28' }),
            lot({ lot: 'L-3', until: '2027-03-01' }),
            lot({ lot: 'L-4', until: null }),
        ]),
    });
    strict_1.default.deepEqual(sorted.groups.map(({ keys, net }) => [keys, net]), [[['North'], '2']]);
});
void (0, node_test_1.default)('a figure kept from a person is said, never 0 and in no sum', () => {
    const [part] = read(lots(14), shelf, [{ rows: [lot({})] }], undefined, [
        'value',
    ]);
    for (const row of part.rows) {
        strict_1.default.deepEqual(row.cells[0][1], {
            amounts: [],
            unknown: 0,
            hidden: true,
        });
        strict_1.default.equal(row.cells[0][0].amounts[0].value, '7');
    }
});
void (0, node_test_1.default)('an engine that only a report reads is among those a release uses', () => {
    const design = (lifecycle, sourceId) => ({
        surfaces: [
            {
                surfaceId: 'a.b:surface.custom_report_x',
                lifecycle,
                report: { body: { engine: { sourceId } } },
            },
        ],
    });
    // Without it a reader that looks its own declaration up there finds nothing,
    // and the report stops unless the company also has a list over the engine.
    strict_1.default.deepEqual((0, engines_in_use_js_1.enginesInUse)(design('active', invented_engine_js_1.FIRED))?.sources.map((one) => one.sourceId), [invented_engine_js_1.FIRED]);
    strict_1.default.equal((0, engines_in_use_js_1.enginesInUse)(design('retired', invented_engine_js_1.FIRED)), null);
    // The records of a list are read from the list itself.
    strict_1.default.equal((0, engines_in_use_js_1.enginesInUse)(design('active', 'a.b:source.records_of_custom_x_list')), null);
});
