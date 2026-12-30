"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importDefault(require("node:test"));
const index_js_1 = require("../../packages/canonical-model/src/index.js");
const declared_report_v2_js_1 = require("../../packages/canonical-model/src/declared-report-v2.js");
const report_pivot_choices_js_1 = require("../../packages/canonical-model/src/report-pivot-choices.js");
const report_pivot_js_1 = require("../../packages/canonical-model/src/report-pivot.js");
const declared_report_js_1 = require("../../packages/runtime/src/declared-report.js");
// RB-1 (REPORT-BUILDER §2.1, design read amendments 4, 5, 6): the pivot body,
// its refusals, the reference pivot and the grid-row page.
const F = (local) => 'northstar.app:field.t_' + local;
const source = {
    kind: 'generatedCollection',
    grain: 'record',
    listSurfaceId: 'northstar.app:surface.t_invoice_list',
    queryId: 'northstar.app:query.t_invoice_list',
    entityId: 'northstar.app:entity.t_invoice',
    readPermissionId: 'northstar.app:permission.t_invoice_read',
    scope: 'company',
};
const statusOptions = [
    { id: 'open', label: 'Open' },
    { id: 'paid', label: 'Paid' },
    { id: 'void', label: 'Void' },
];
const operand = (local, type, extra = {}) => ({
    fieldId: F(local),
    type,
    presence: 'optional',
    classification: 'internal',
    ...extra,
});
const fields = [
    {
        operand: operand('customer', 'text', {
            maximumLength: 120,
            collation: 'binary',
        }),
        label: 'Customer',
    },
    {
        operand: operand('region', 'text', {
            maximumLength: 120,
            collation: 'binary',
        }),
        label: 'Region',
    },
    {
        operand: operand('status', 'choice'),
        label: 'Status',
        options: statusOptions,
    },
    {
        operand: operand('size', 'choice'),
        label: 'Size',
        options: Array.from({ length: 25 }, (_, i) => ({
            id: 's' + i,
            label: 'S' + i,
        })),
    },
    { operand: operand('paid', 'boolean'), label: 'Paid' },
    {
        operand: operand('invoiced', 'date', { basis: 'civilDate' }),
        label: 'Invoiced',
    },
    {
        operand: operand('amount', 'decimal', {
            precision: 18,
            scale: 2,
            currency: { kind: 'fixed', currencyCode: 'CAD' },
        }),
        label: 'Amount',
    },
];
const offer = {
    source,
    label: 'Invoices',
    fields,
    grain: 'record',
    sourceV2: source,
    links: [],
    measures: [],
    v1: null,
};
const count = {
    kind: 'inline',
    measureId: 'northstar.app:measure.t_count',
    label: 'Count',
    operator: { kind: 'count' },
};
const choices = (extra) => index_js_1.ReportChoicesSchema.parse({
    dimensions: [{ kind: 'direct', fieldId: F('customer') }],
    filters: [],
    measures: [count],
    outputs: [{ kind: 'table' }],
    ...extra,
});
(0, node_test_1.default)('RB-1: columns and subtotals resolve to a v4 body; without them a body keeps its older version', () => {
    const pivot = (0, declared_report_v2_js_1.resolveReportChoicesV2)(offer, choices({ columns: { kind: 'direct', fieldId: F('status') } }), 'authoring');
    strict_1.default.ok(typeof pivot !== 'string', String(pivot));
    strict_1.default.equal(pivot.version, 'grouped-report/v4');
    strict_1.default.ok(pivot.version === 'grouped-report/v4' && pivot.columns);
    strict_1.default.deepEqual(pivot.operands.map((o) => o.fieldId), [F('customer'), F('status')]);
    // The stored check resolves the same body, so a release revalidates it.
    strict_1.default.deepEqual((0, declared_report_v2_js_1.resolveReportChoicesV2)(offer, choices({ columns: { kind: 'direct', fieldId: F('status') } }), 'stored'), pivot);
    const plain = (0, declared_report_v2_js_1.resolveReportChoicesV2)(offer, choices({}), 'authoring');
    strict_1.default.ok(typeof plain !== 'string');
    strict_1.default.equal(plain.version, 'grouped-report/v2');
    strict_1.default.ok(!('columns' in plain) && !('subtotals' in plain));
    strict_1.default.notEqual((0, declared_report_v2_js_1.reportDigestV2)(plain), (0, declared_report_v2_js_1.reportDigestV2)(pivot));
    for (const columns of [
        { kind: 'direct', fieldId: F('paid') },
        {
            kind: 'age',
            fieldId: F('invoiced'),
            bands: index_js_1.DEFAULT_AGE_BANDS,
            absentLabel: 'None',
        },
    ])
        strict_1.default.equal((0, declared_report_v2_js_1.resolveReportChoicesV2)(offer, choices({ columns }), 'authoring').version, 'grouped-report/v4');
    const months = (0, declared_report_v2_js_1.resolveReportChoicesV2)(offer, choices({
        columns: { kind: 'calendar', fieldId: F('invoiced'), unit: 'month' },
        filters: [{ kind: 'dateRange', fieldId: F('invoiced') }],
    }), 'authoring');
    strict_1.default.equal(months.version, 'grouped-report/v4');
    const sub = (0, declared_report_v2_js_1.resolveReportChoicesV2)(offer, choices({
        dimensions: [
            { kind: 'direct', fieldId: F('region') },
            { kind: 'direct', fieldId: F('customer') },
        ],
        subtotals: 'firstDimension',
    }), 'authoring');
    strict_1.default.ok(typeof sub !== 'string' && sub.version === 'grouped-report/v4');
    strict_1.default.equal(sub.subtotals, 'firstDimension');
});
(0, node_test_1.default)('RB-1: a column axis is refused in words unless it is a fixed set beside at most three rows', () => {
    const refused = (extra, check = 'authoring') => (0, declared_report_v2_js_1.resolveReportChoicesV2)(offer, choices(extra), check);
    strict_1.default.equal(refused({ columns: { kind: 'direct', fieldId: F('region') } }), report_pivot_choices_js_1.COLUMNS_NEED_A_FIXED_SET);
    strict_1.default.equal(refused({ columns: { kind: 'direct', fieldId: F('size') } }), report_pivot_choices_js_1.COLUMNS_NEED_A_FIXED_SET);
    // Option counts are live: a stored body is not refused for them.
    strict_1.default.equal(refused({ columns: { kind: 'direct', fieldId: F('size') } }, 'stored').version, 'grouped-report/v4');
    strict_1.default.equal(refused({
        columns: { kind: 'calendar', fieldId: F('invoiced'), unit: 'month' },
    }), report_pivot_choices_js_1.MONTH_COLUMNS_NEED_A_RANGE);
    strict_1.default.equal(refused({ columns: { kind: 'direct', fieldId: F('customer') } }), 'Columns need a field that is not already a row.');
    strict_1.default.equal(refused({
        dimensions: ['customer', 'region', 'invoiced', 'amount'].map((f) => ({
            kind: 'direct',
            fieldId: F(f),
        })),
        columns: { kind: 'direct', fieldId: F('status') },
    }), 'A report groups by at most four fields, columns included.');
    strict_1.default.equal(refused({ subtotals: 'firstDimension' }), 'Subtotals need at least two row groupings.');
});
(0, node_test_1.default)('RB-1: grouping sets and month columns', () => {
    strict_1.default.deepEqual((0, report_pivot_js_1.pivotLevels)({ rows: 2, column: true, subtotals: true }).map((l) => [
        l.level,
        l.positions,
        l.mask,
    ]), [
        ['cells', [0, 1, 2], 0],
        ['rowTotals', [0, 1], 1],
        ['columnTotals', [2], 6],
        ['subtotals', [0], 3],
        ['subtotalCells', [0, 2], 2],
        ['totals', [], 7],
    ]);
    strict_1.default.deepEqual((0, report_pivot_js_1.rangeMonths)('2026-01-15', '2026-04-01'), [
        '2026-01',
        '2026-02',
        '2026-03',
    ]);
    strict_1.default.equal((0, report_pivot_js_1.rangeMonths)('2025-01-01', '2027-01-01').length, 24);
    strict_1.default.equal((0, report_pivot_js_1.rangeMonths)('2025-01-01', '2027-01-02').length, 25);
});
// Invoices: two currencies, customers by status. Every expected figure is
// worked by hand below the facts.
const stored = {
    kind: 'stored',
    fieldId: 'currency',
    codes: ['CAD', 'USD'],
};
const facts = [
    {
        customer: 'A',
        region: 'East',
        status: 'open',
        currency: 'CAD',
        amount: '10.00',
    },
    {
        customer: 'A',
        region: 'East',
        status: 'paid',
        currency: 'CAD',
        amount: '5.55',
    },
    {
        customer: 'B',
        region: 'East',
        status: 'open',
        currency: 'CAD',
        amount: '1.01',
    },
    {
        customer: 'B',
        region: 'East',
        status: 'open',
        currency: 'CAD',
        amount: '2.02',
    },
    {
        customer: 'C',
        region: 'West',
        status: 'paid',
        currency: 'CAD',
        amount: null,
    },
    {
        customer: 'A',
        region: 'East',
        status: 'void',
        currency: 'USD',
        amount: '7.00',
    },
];
const customerDim = {
    operand: 'customer',
    kind: 'direct',
    type: 'text',
};
const regionDim = {
    operand: 'region',
    kind: 'direct',
    type: 'text',
};
const statusAxis = {
    operand: 'status',
    kind: 'direct',
    type: 'choice',
    options: ['open', 'paid', 'void'],
};
const measures = [
    { id: 'count', operator: 'count', scale: 0 },
    {
        id: 'amount',
        operator: 'sum',
        operand: 'amount',
        scale: 2,
        type: 'decimal',
        currency: stored,
    },
    {
        id: 'regions',
        operator: 'distinctCount',
        operand: 'region',
        scale: 0,
        type: 'text',
    },
];
const calendar = {
    businessDate: '2026-12-11',
    zone: 'UTC',
    boundary: '00:00:00',
};
const values = (r) => r.cells.map((c) => c.value);
const CAD = { kind: 'currency', code: 'CAD' };
const USD = { kind: 'currency', code: 'USD' };
(0, node_test_1.default)('RB-1: the reference pivot reads each level for its own grouping, exact to the cent and per currency', () => {
    const result = (0, index_js_1.evaluatePivotFacts)([regionDim, customerDim], statusAxis, true, measures, facts, calendar, ['open', 'paid', 'void']);
    const { pivot } = result;
    strict_1.default.deepEqual(pivot.columnKeys, ['open', 'paid', 'void']);
    // Grid rows: CAD East·A, East·B, West·C; USD East·A.
    strict_1.default.deepEqual(pivot.rowTotals.map((r) => [r.partition, r.keys, values(r)]), [
        [CAD, ['East', 'A'], ['2', '15.55', '1']],
        [CAD, ['East', 'B'], ['2', '3.03', '1']],
        [CAD, ['West', 'C'], ['1', '0.00', '1']],
        [USD, ['East', 'A'], ['1', '7.00', '1']],
    ]);
    // Every grid row has every column; an empty one is a typed zero.
    strict_1.default.equal(result.groups.length, 4 * 3);
    strict_1.default.deepEqual(result.groups
        .filter((g) => g.partition.kind === 'currency' && g.partition.code === 'CAD')
        .slice(0, 3)
        .map((g) => [g.keys, values(g)]), [
        [
            ['East', 'A', 'open'],
            ['1', '10.00', '1'],
        ],
        [
            ['East', 'A', 'paid'],
            ['1', '5.55', '1'],
        ],
        [
            ['East', 'A', 'void'],
            ['0', '0.00', '0'],
        ],
    ]);
    // Column totals per currency: CAD open 3 invoices, 13.03, one region.
    strict_1.default.deepEqual(pivot.columnTotals.map((r) => [r.partition, r.keys, values(r)]), [
        [CAD, ['open'], ['3', '13.03', '1']],
        [CAD, ['paid'], ['2', '5.55', '2']],
        [CAD, ['void'], ['0', '0.00', '0']],
        [USD, ['open'], ['0', '0.00', '0']],
        [USD, ['paid'], ['0', '0.00', '0']],
        [USD, ['void'], ['1', '7.00', '1']],
    ]);
    // Subtotals never merge CAD and USD (amendment 5).
    strict_1.default.deepEqual(pivot.subtotals.map((r) => [r.partition, r.keys, values(r)]), [
        [CAD, ['East'], ['4', '18.58', '1']],
        [CAD, ['West'], ['1', '0.00', '1']],
        [USD, ['East'], ['1', '7.00', '1']],
    ]);
    strict_1.default.equal(pivot.subtotalCells.length, 3 * 3);
    strict_1.default.deepEqual(result.totals.map((r) => [r.partition, values(r)]), [
        [CAD, ['5', '18.58', '2']],
        [USD, ['1', '7.00', '1']],
    ]);
    // The record without an amount is carried at every level above it.
    strict_1.default.equal(pivot.subtotals[1].cells[1].recordsWithoutMeasure, 1);
    strict_1.default.equal(result.totals[0].cells[1].recordsWithoutMeasure, 1);
});
const report = {
    queryId: 'northstar.app:query.t_report',
    label: 'Invoices by customer and status',
    revision: {
        reportId: 'northstar.app:report.t_report',
        revisionId: '00000000-0000-4000-8000-000000000001',
        body: {
            version: 'grouped-report/v4',
            source,
            dimensions: [
                { kind: 'direct', fieldId: F('region') },
                { kind: 'direct', fieldId: F('customer') },
            ],
            columns: { kind: 'direct', fieldId: F('status') },
            subtotals: 'firstDimension',
            filters: [],
            measures: [],
            outputs: [{ kind: 'table' }, { kind: 'csv' }],
            links: [],
            operands: [],
        },
    },
    columns: [
        { ...operand('region', 'text'), columnName: 'region', label: 'Region' },
        {
            ...operand('customer', 'text'),
            columnName: 'customer',
            label: 'Customer',
        },
        {
            ...operand('status', 'choice'),
            columnName: 'status',
            label: 'Status',
            options: statusOptions,
        },
    ],
    measures: measures.map((m) => ({
        measureId: m.id,
        label: m.id,
        operator: { kind: m.operator },
    })),
};
const view = {
    principalId: 'p',
    tenantId: 't',
    environmentId: 'e',
    release: { releaseId: 'r' },
    pointer: { fence: 1 },
    entryPolicyVersion: '1',
};
const snapshot = () => {
    const r = (0, index_js_1.evaluatePivotFacts)([regionDim, customerDim], statusAxis, true, measures, facts, calendar, ['open', 'paid', 'void']);
    return {
        ...r,
        facts: facts.length,
        horizon: {
            readInstant: '2026-12-11T12:00:00.000Z',
            businessDate: '2026-12-11',
            zone: 'UTC',
            boundary: '00:00:00',
        },
    };
};
const request = (cursor) => ({
    queryId: report.queryId,
    company: 'c',
    parameters: {},
    pageSize: 2,
    ...(cursor && { cursor }),
});
(0, node_test_1.default)('RB-1: a pivot page is cut by grid row; each row carries its own total, read for its grouping set', () => {
    const first = (0, declared_report_js_1.reportPage)(view, report, request(), snapshot(), declared_report_js_1.REPORT_READER_POLICY);
    strict_1.default.equal(first.kind, 'page');
    const page = first;
    strict_1.default.ok(page.pivot);
    strict_1.default.deepEqual(page.pivot.columns.map((c) => c.label), ['Open', 'Paid', 'Void']);
    // Two grid rows, never a partial one: all three columns of each.
    strict_1.default.deepEqual(page.groups.map((g) => [g.keys, values(g)]), [
        [
            ['East', 'A'],
            ['2', '15.55', '1'],
        ],
        [
            ['East', 'B'],
            ['2', '3.03', '1'],
        ],
    ], 'a row total is not the reader’s own figure for its grouping set (added up from its cells?)');
    strict_1.default.deepEqual(page.pivot.rows.map((row) => row.map((cells) => cells[1].value)), [
        ['10.00', '5.55', '0.00'],
        ['3.03', '0.00', '0.00'],
    ]);
    // A's two statuses each count one region; the row counts one, not two.
    strict_1.default.deepEqual(page.pivot.rows[0].map((cells) => cells[2].value), ['1', '1', '0']);
    strict_1.default.equal(page.groups[0].cells[2].value, '1');
    strict_1.default.deepEqual(page.pivot.subtotals.map((s) => [s.partition, s.keys, values(s)]), [[CAD, ['East'], ['4', '18.58', '1']]]);
    strict_1.default.deepEqual(page.pivot.columnTotals.map((t) => t.map((cells) => cells[0].value)), [
        ['3', '2', '0'],
        ['0', '0', '1'],
    ]);
    const second = (0, declared_report_js_1.reportPage)(view, report, request(page.next), snapshot(), declared_report_js_1.REPORT_READER_POLICY);
    strict_1.default.deepEqual(second.groups.map((g) => [g.partition, g.keys]), [
        [CAD, ['West', 'C']],
        [USD, ['East', 'A']],
    ]);
    strict_1.default.equal(second.next, null);
    strict_1.default.deepEqual(second.pivot.subtotals.map((s) => [s.partition, s.keys]), [
        [CAD, ['West']],
        [USD, ['East']],
    ]);
    // The ceiling counts grid rows (amendment 6): 4 rows of 3 columns fit 4.
    strict_1.default.equal((0, declared_report_js_1.reportPage)(view, report, request(), snapshot(), {
        ...declared_report_js_1.REPORT_READER_POLICY,
        groups: 4,
    }).kind, 'page');
    strict_1.default.equal((0, declared_report_js_1.reportPage)(view, report, request(), snapshot(), {
        ...declared_report_js_1.REPORT_READER_POLICY,
        groups: 3,
    }).kind, 'narrow');
});
(0, node_test_1.default)('RB-1: a pivot CSV carries every level as its own rows', () => {
    const csv = (0, declared_report_js_1.reportCsv)(report, snapshot(), 'c').split('\r\n');
    strict_1.default.match(csv[0], /"Region","Customer","Status","Currency","count"/u);
    const kinds = csv.slice(1, -1).map((l) => l.split(',')[0]);
    strict_1.default.deepEqual([...new Set(kinds)], ['"Group"', '"Row total"', '"Subtotal"', '"Column total"', '"Total"']);
    strict_1.default.ok(csv.includes(csv.find((l) => l.startsWith('"Row total"') && l.includes('"East","A","","CAD"'))));
    const rowTotal = csv.find((l) => l.startsWith('"Row total"') && l.includes('"East","A","","CAD"'));
    strict_1.default.match(rowTotal, /"CAD","2","","0","15\.55","","0","1",""/u);
});
(0, node_test_1.default)('RB-1: the Customize form offers finite columns and submits the axis and subtotals', async () => {
    const { columnChoices, reportSubmission } = await import('../../apps/web/src/customize-report.js');
    const target = { ...offer, reports: [], namedMeasures: [] };
    const offered = columnChoices(target, '30,60');
    // REPORT-OPENS-1: Size has more choices than columns can show. It was
    // offered and then refused; what cannot be saved is not offered.
    strict_1.default.deepEqual(offered.map((c) => c.label), ['Status', 'Paid', 'Invoiced by month', 'Invoiced age']);
    const patch = reportSubmission([target], {
        surface: source.listSurfaceId,
        prior: '',
        label: 'By region and customer',
        group0: JSON.stringify({ kind: 'direct', fieldId: F('region') }),
        group1: JSON.stringify({ kind: 'direct', fieldId: F('customer') }),
        columns: JSON.stringify(offered[0].value),
        subtotals: 'on',
        measure0: JSON.stringify({
            kind: 'inline',
            measureId: 'northstar.app:measure.custom_count',
            label: 'Count',
            operator: { kind: 'count' },
        }),
    });
    strict_1.default.equal(patch.version, 'report-revision/v4');
    strict_1.default.ok(patch.body.version === 'grouped-report/v4');
    strict_1.default.deepEqual(patch.body.columns, {
        kind: 'direct',
        fieldId: F('status'),
    });
    strict_1.default.equal(patch.body.subtotals, 'firstDimension');
});
// Review finding 1: a pivot whose row groupings are all choices, with one
// record that has no value in the row choice. Finding 4: options declared in
// a non-alphabetical order keep that order as columns.
const jobOptions = [
    { id: 'open', label: 'Open' },
    { id: 'done', label: 'Done' },
    { id: 'cancelled', label: 'Cancelled' },
];
const jobAxis = {
    operand: 'status',
    kind: 'direct',
    type: 'choice',
    options: jobOptions.map((o) => o.id),
};
const paidAxis = {
    operand: 'paid',
    kind: 'direct',
    type: 'boolean',
};
const jobFacts = [
    { status: 'open', paid: 'true', region: 'East', currency: 'CAD' },
    { status: null, paid: 'true', region: 'West', currency: 'CAD' },
    { status: 'cancelled', paid: 'false', region: 'East', currency: 'CAD' },
];
const jobReport = (dimension, axis) => ({
    ...report,
    revision: {
        ...report.revision,
        body: {
            ...report.revision.body,
            dimensions: [{ kind: 'direct', fieldId: F(dimension) }],
            columns: { kind: 'direct', fieldId: F(axis) },
            subtotals: undefined,
        },
    },
    columns: [
        {
            ...operand('status', 'choice'),
            columnName: 'status',
            label: 'Status',
            options: jobOptions,
        },
        { ...operand('paid', 'boolean'), columnName: 'paid', label: 'Paid' },
        { ...operand('region', 'text'), columnName: 'region', label: 'Region' },
    ],
});
const jobSnapshot = (dims, axis, declared) => ({
    ...(0, index_js_1.evaluatePivotFacts)(dims, axis, false, measures, jobFacts, calendar, [
        ...declared,
    ]),
    facts: jobFacts.length,
    horizon: {
        readInstant: '2026-12-11T12:00:00.000Z',
        businessDate: '2026-12-11',
        zone: 'UTC',
        boundary: '00:00:00',
    },
});
(0, node_test_1.default)('RB-1: a pivot grouped by a choice renders a record with no value in it as a blank grid row, zero-filled', () => {
    const result = (0, declared_report_js_1.reportPage)(view, jobReport('status', 'paid'), { ...request(), pageSize: 10 }, jobSnapshot([jobAxis], paidAxis, ['false', 'true']), declared_report_js_1.REPORT_READER_POLICY);
    strict_1.default.equal(result.kind, 'page', JSON.stringify(result));
    const page = result;
    // Every declared status is a grid row (rows fill: the dimension is
    // finite; row order is v2's), and the blank status is one more, last.
    strict_1.default.deepEqual(page.groups.map((g) => [g.keys, g.cells[0].value]), [
        [['cancelled'], '1'],
        [['done'], '0'],
        [['open'], '1'],
        [[null], '1'],
    ]);
    strict_1.default.deepEqual(page.pivot.rows.map((row) => row.map((cells) => cells[0].value)), [
        ['1', '0'],
        ['0', '0'],
        ['0', '1'],
        ['0', '1'],
    ]);
});
(0, node_test_1.default)('RB-1: pivot columns keep the declared option order, then absence', () => {
    const snap = jobSnapshot([regionDim], jobAxis, jobOptions.map((o) => o.id));
    strict_1.default.deepEqual(snap.pivot.columnKeys, ['open', 'done', 'cancelled', null]);
    const page = (0, declared_report_js_1.reportPage)(view, jobReport('region', 'status'), { ...request(), pageSize: 10 }, snap, declared_report_js_1.REPORT_READER_POLICY);
    strict_1.default.deepEqual(page.pivot.columns.map((c) => c.label), ['Open', 'Done', 'Cancelled', 'Unspecified']);
    // East: open 1, done 0, cancelled 1; West: the blank status only.
    strict_1.default.deepEqual(page.pivot.rows.map((row) => row.map((cells) => cells[0].value)), [
        ['1', '0', '1', '0'],
        ['0', '0', '0', '1'],
    ]);
    // The cells of a grid row are in column order too (the CSV walks them).
    strict_1.default.deepEqual(snap.groups.filter((g) => g.keys[0] === 'East').map((g) => g.keys[1]), ['open', 'done', 'cancelled', null]);
});
