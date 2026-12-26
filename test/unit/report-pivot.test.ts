import assert from 'node:assert/strict';
import test from 'node:test';
import {
  DEFAULT_AGE_BANDS,
  ReportChoicesSchema,
  evaluatePivotFacts,
  type ReportChoices,
  type ReportCurrencyBinding,
  type ReportDimensionSpec,
  type ReportMeasureSpec,
} from '../../packages/canonical-model/src/index.js';
import {
  reportDigestV2,
  resolveReportChoicesV2,
  type ReportOfferV2,
} from '../../packages/canonical-model/src/declared-report-v2.js';
import type { RegisteredReport } from '../../packages/canonical-model/src/declared-report.js';
import {
  COLUMNS_NEED_A_FIXED_SET,
  MONTH_COLUMNS_NEED_A_RANGE,
} from '../../packages/canonical-model/src/report-pivot-choices.js';
import {
  pivotLevels,
  rangeMonths,
} from '../../packages/canonical-model/src/report-pivot.js';
import {
  REPORT_READER_POLICY,
  reportCsv,
  reportPage,
  type ReportPage,
  type ReportSnapshot,
} from '../../packages/runtime/src/declared-report.js';

// RB-1 (REPORT-BUILDER §2.1, design read amendments 4, 5, 6): the pivot body,
// its refusals, the reference pivot and the grid-row page.
const F = (local: string) => 'northstar.app:field.t_' + local;
const source = {
  kind: 'generatedCollection',
  grain: 'record',
  listSurfaceId: 'northstar.app:surface.t_invoice_list',
  queryId: 'northstar.app:query.t_invoice_list',
  entityId: 'northstar.app:entity.t_invoice',
  readPermissionId: 'northstar.app:permission.t_invoice_read',
  scope: 'company',
} as const;
const statusOptions = [
  { id: 'open', label: 'Open' },
  { id: 'paid', label: 'Paid' },
  { id: 'void', label: 'Void' },
];
const operand = (
  local: string,
  type: string,
  extra: Record<string, unknown> = {},
) => ({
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
} as unknown as ReportOfferV2;
const count = {
  kind: 'inline',
  measureId: 'northstar.app:measure.t_count',
  label: 'Count',
  operator: { kind: 'count' },
} as const;
const choices = (extra: Record<string, unknown>): ReportChoices =>
  ReportChoicesSchema.parse({
    dimensions: [{ kind: 'direct', fieldId: F('customer') }],
    filters: [],
    measures: [count],
    outputs: [{ kind: 'table' }],
    ...extra,
  });

test('RB-1: columns and subtotals resolve to a v4 body; without them a body keeps its older version', () => {
  const pivot = resolveReportChoicesV2(
    offer,
    choices({ columns: { kind: 'direct', fieldId: F('status') } }),
    'authoring',
  );
  assert.ok(typeof pivot !== 'string', String(pivot));
  assert.equal(pivot.version, 'grouped-report/v4');
  assert.ok(pivot.version === 'grouped-report/v4' && pivot.columns);
  assert.deepEqual(
    pivot.operands.map((o) => o.fieldId),
    [F('customer'), F('status')],
  );
  // The stored check resolves the same body, so a release revalidates it.
  assert.deepEqual(
    resolveReportChoicesV2(
      offer,
      choices({ columns: { kind: 'direct', fieldId: F('status') } }),
      'stored',
    ),
    pivot,
  );
  const plain = resolveReportChoicesV2(offer, choices({}), 'authoring');
  assert.ok(typeof plain !== 'string');
  assert.equal(plain.version, 'grouped-report/v2');
  assert.ok(!('columns' in plain) && !('subtotals' in plain));
  assert.notEqual(reportDigestV2(plain), reportDigestV2(pivot));
  for (const columns of [
    { kind: 'direct', fieldId: F('paid') },
    {
      kind: 'age',
      fieldId: F('invoiced'),
      bands: DEFAULT_AGE_BANDS,
      absentLabel: 'None',
    },
  ])
    assert.equal(
      (
        resolveReportChoicesV2(offer, choices({ columns }), 'authoring') as {
          version: string;
        }
      ).version,
      'grouped-report/v4',
    );
  const months = resolveReportChoicesV2(
    offer,
    choices({
      columns: { kind: 'calendar', fieldId: F('invoiced'), unit: 'month' },
      filters: [{ kind: 'dateRange', fieldId: F('invoiced') }],
    }),
    'authoring',
  );
  assert.equal((months as { version: string }).version, 'grouped-report/v4');
  const sub = resolveReportChoicesV2(
    offer,
    choices({
      dimensions: [
        { kind: 'direct', fieldId: F('region') },
        { kind: 'direct', fieldId: F('customer') },
      ],
      subtotals: 'firstDimension',
    }),
    'authoring',
  );
  assert.ok(typeof sub !== 'string' && sub.version === 'grouped-report/v4');
  assert.equal(sub.subtotals, 'firstDimension');
});

test('RB-1: a column axis is refused in words unless it is a fixed set beside at most three rows', () => {
  const refused = (
    extra: Record<string, unknown>,
    check: 'authoring' | 'stored' = 'authoring',
  ) => resolveReportChoicesV2(offer, choices(extra), check);
  assert.equal(
    refused({ columns: { kind: 'direct', fieldId: F('region') } }),
    COLUMNS_NEED_A_FIXED_SET,
  );
  assert.equal(
    refused({ columns: { kind: 'direct', fieldId: F('size') } }),
    COLUMNS_NEED_A_FIXED_SET,
  );
  // Option counts are live: a stored body is not refused for them.
  assert.equal(
    (
      refused(
        { columns: { kind: 'direct', fieldId: F('size') } },
        'stored',
      ) as {
        version: string;
      }
    ).version,
    'grouped-report/v4',
  );
  assert.equal(
    refused({
      columns: { kind: 'calendar', fieldId: F('invoiced'), unit: 'month' },
    }),
    MONTH_COLUMNS_NEED_A_RANGE,
  );
  assert.equal(
    refused({ columns: { kind: 'direct', fieldId: F('customer') } }),
    'Columns need a field that is not already a row.',
  );
  assert.equal(
    refused({
      dimensions: ['customer', 'region', 'invoiced', 'amount'].map((f) => ({
        kind: 'direct',
        fieldId: F(f),
      })),
      columns: { kind: 'direct', fieldId: F('status') },
    }),
    'A report groups by at most four fields, columns included.',
  );
  assert.equal(
    refused({ subtotals: 'firstDimension' }),
    'Subtotals need at least two row groupings.',
  );
});

test('RB-1: grouping sets and month columns', () => {
  assert.deepEqual(
    pivotLevels({ rows: 2, column: true, subtotals: true }).map((l) => [
      l.level,
      l.positions,
      l.mask,
    ]),
    [
      ['cells', [0, 1, 2], 0],
      ['rowTotals', [0, 1], 1],
      ['columnTotals', [2], 6],
      ['subtotals', [0], 3],
      ['subtotalCells', [0, 2], 2],
      ['totals', [], 7],
    ],
  );
  assert.deepEqual(rangeMonths('2026-01-15', '2026-04-01'), [
    '2026-01',
    '2026-02',
    '2026-03',
  ]);
  assert.equal(rangeMonths('2025-01-01', '2027-01-01').length, 24);
  assert.equal(rangeMonths('2025-01-01', '2027-01-02').length, 25);
});

// Invoices: two currencies, customers by status. Every expected figure is
// worked by hand below the facts.
const stored: ReportCurrencyBinding = {
  kind: 'stored',
  fieldId: 'currency' as never,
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
const customerDim: ReportDimensionSpec = {
  operand: 'customer',
  kind: 'direct',
  type: 'text',
};
const regionDim: ReportDimensionSpec = {
  operand: 'region',
  kind: 'direct',
  type: 'text',
};
const statusAxis: ReportDimensionSpec = {
  operand: 'status',
  kind: 'direct',
  type: 'choice',
  options: ['open', 'paid', 'void'],
};
const measures: ReportMeasureSpec[] = [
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
const values = (r: { cells: readonly { value: string | null }[] }) =>
  r.cells.map((c) => c.value);
const CAD = { kind: 'currency', code: 'CAD' } as const;
const USD = { kind: 'currency', code: 'USD' } as const;

test('RB-1: the reference pivot reads each level for its own grouping, exact to the cent and per currency', () => {
  const result = evaluatePivotFacts(
    [regionDim, customerDim],
    statusAxis,
    true,
    measures,
    facts,
    calendar,
    ['open', 'paid', 'void'],
  );
  const { pivot } = result;
  assert.deepEqual(pivot.columnKeys, ['open', 'paid', 'void']);
  // Grid rows: CAD East·A, East·B, West·C; USD East·A.
  assert.deepEqual(
    pivot.rowTotals.map((r) => [r.partition, r.keys, values(r)]),
    [
      [CAD, ['East', 'A'], ['2', '15.55', '1']],
      [CAD, ['East', 'B'], ['2', '3.03', '1']],
      [CAD, ['West', 'C'], ['1', '0.00', '1']],
      [USD, ['East', 'A'], ['1', '7.00', '1']],
    ],
  );
  // Every grid row has every column; an empty one is a typed zero.
  assert.equal(result.groups.length, 4 * 3);
  assert.deepEqual(
    result.groups
      .filter(
        (g) => g.partition.kind === 'currency' && g.partition.code === 'CAD',
      )
      .slice(0, 3)
      .map((g) => [g.keys, values(g)]),
    [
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
    ],
  );
  // Column totals per currency: CAD open 3 invoices, 13.03, one region.
  assert.deepEqual(
    pivot.columnTotals.map((r) => [r.partition, r.keys, values(r)]),
    [
      [CAD, ['open'], ['3', '13.03', '1']],
      [CAD, ['paid'], ['2', '5.55', '2']],
      [CAD, ['void'], ['0', '0.00', '0']],
      [USD, ['open'], ['0', '0.00', '0']],
      [USD, ['paid'], ['0', '0.00', '0']],
      [USD, ['void'], ['1', '7.00', '1']],
    ],
  );
  // Subtotals never merge CAD and USD (amendment 5).
  assert.deepEqual(
    pivot.subtotals.map((r) => [r.partition, r.keys, values(r)]),
    [
      [CAD, ['East'], ['4', '18.58', '1']],
      [CAD, ['West'], ['1', '0.00', '1']],
      [USD, ['East'], ['1', '7.00', '1']],
    ],
  );
  assert.equal(pivot.subtotalCells.length, 3 * 3);
  assert.deepEqual(
    result.totals.map((r) => [r.partition, values(r)]),
    [
      [CAD, ['5', '18.58', '2']],
      [USD, ['1', '7.00', '1']],
    ],
  );
  // The record without an amount is carried at every level above it.
  assert.equal(pivot.subtotals[1]!.cells[1]!.recordsWithoutMeasure, 1);
  assert.equal(result.totals[0]!.cells[1]!.recordsWithoutMeasure, 1);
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
} as unknown as RegisteredReport;
const view = {
  principalId: 'p',
  tenantId: 't',
  environmentId: 'e',
  release: { releaseId: 'r' },
  pointer: { fence: 1 },
  entryPolicyVersion: '1',
} as never;
const snapshot = (): ReportSnapshot => {
  const r = evaluatePivotFacts(
    [regionDim, customerDim],
    statusAxis,
    true,
    measures,
    facts,
    calendar,
    ['open', 'paid', 'void'],
  );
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
const request = (cursor?: string) => ({
  queryId: report.queryId,
  company: 'c',
  parameters: {},
  pageSize: 2,
  ...(cursor && { cursor }),
});

test('RB-1: a pivot page is cut by grid row; each row carries its own total, read for its grouping set', () => {
  const first = reportPage(
    view,
    report,
    request(),
    snapshot(),
    REPORT_READER_POLICY,
  );
  assert.equal(first.kind, 'page');
  const page = first as ReportPage;
  assert.ok(page.pivot);
  assert.deepEqual(
    page.pivot.columns.map((c) => c.label),
    ['Open', 'Paid', 'Void'],
  );
  // Two grid rows, never a partial one: all three columns of each.
  assert.deepEqual(
    page.groups.map((g) => [g.keys, values(g)]),
    [
      [
        ['East', 'A'],
        ['2', '15.55', '1'],
      ],
      [
        ['East', 'B'],
        ['2', '3.03', '1'],
      ],
    ],
    'a row total is not the reader’s own figure for its grouping set (added up from its cells?)',
  );
  assert.deepEqual(
    page.pivot.rows.map((row) => row.map((cells) => cells[1]!.value)),
    [
      ['10.00', '5.55', '0.00'],
      ['3.03', '0.00', '0.00'],
    ],
  );
  // A's two statuses each count one region; the row counts one, not two.
  assert.deepEqual(
    page.pivot.rows[0]!.map((cells) => cells[2]!.value),
    ['1', '1', '0'],
  );
  assert.equal(page.groups[0]!.cells[2]!.value, '1');
  assert.deepEqual(
    page.pivot.subtotals.map((s) => [s.partition, s.keys, values(s)]),
    [[CAD, ['East'], ['4', '18.58', '1']]],
  );
  assert.deepEqual(
    page.pivot.columnTotals.map((t) => t.map((cells) => cells[0]!.value)),
    [
      ['3', '2', '0'],
      ['0', '0', '1'],
    ],
  );
  const second = reportPage(
    view,
    report,
    request(page.next!),
    snapshot(),
    REPORT_READER_POLICY,
  ) as ReportPage;
  assert.deepEqual(
    second.groups.map((g) => [g.partition, g.keys]),
    [
      [CAD, ['West', 'C']],
      [USD, ['East', 'A']],
    ],
  );
  assert.equal(second.next, null);
  assert.deepEqual(
    second.pivot!.subtotals.map((s) => [s.partition, s.keys]),
    [
      [CAD, ['West']],
      [USD, ['East']],
    ],
  );
  // The ceiling counts grid rows (amendment 6): 4 rows of 3 columns fit 4.
  assert.equal(
    reportPage(view, report, request(), snapshot(), {
      ...REPORT_READER_POLICY,
      groups: 4,
    }).kind,
    'page',
  );
  assert.equal(
    reportPage(view, report, request(), snapshot(), {
      ...REPORT_READER_POLICY,
      groups: 3,
    }).kind,
    'narrow',
  );
});

test('RB-1: a pivot CSV carries every level as its own rows', () => {
  const csv = reportCsv(report, snapshot(), 'c').split('\r\n');
  assert.match(csv[0]!, /"Region","Customer","Status","Currency","count"/u);
  const kinds = csv.slice(1, -1).map((l) => l.split(',')[0]);
  assert.deepEqual(
    [...new Set(kinds)],
    ['"Group"', '"Row total"', '"Subtotal"', '"Column total"', '"Total"'],
  );
  assert.ok(
    csv.includes(
      csv.find(
        (l) => l.startsWith('"Row total"') && l.includes('"East","A","","CAD"'),
      )!,
    ),
  );
  const rowTotal = csv.find(
    (l) => l.startsWith('"Row total"') && l.includes('"East","A","","CAD"'),
  )!;
  assert.match(rowTotal, /"CAD","2","","0","15\.55","","0","1",""/u);
});

test('RB-1: the Customize form offers finite columns and submits the axis and subtotals', async () => {
  const { columnChoices, reportSubmission } =
    await import('../../apps/web/src/customize-report.js');
  const target = { ...offer, reports: [], namedMeasures: [] } as never;
  const offered = columnChoices(target, '30,60');
  // REPORT-OPENS-1: Size has more choices than columns can show. It was
  // offered and then refused; what cannot be saved is not offered.
  assert.deepEqual(
    offered.map((c) => c.label),
    ['Status', 'Paid', 'Invoiced by month', 'Invoiced age'],
  );
  const patch = reportSubmission([target], {
    surface: source.listSurfaceId,
    prior: '',
    label: 'By region and customer',
    group0: JSON.stringify({ kind: 'direct', fieldId: F('region') }),
    group1: JSON.stringify({ kind: 'direct', fieldId: F('customer') }),
    columns: JSON.stringify(offered[0]!.value),
    subtotals: 'on',
    measure0: JSON.stringify({
      kind: 'inline',
      measureId: 'northstar.app:measure.custom_count',
      label: 'Count',
      operator: { kind: 'count' },
    }),
  });
  assert.equal(patch.version, 'report-revision/v4');
  assert.ok(patch.body.version === 'grouped-report/v4');
  assert.deepEqual(patch.body.columns, {
    kind: 'direct',
    fieldId: F('status'),
  });
  assert.equal(patch.body.subtotals, 'firstDimension');
});

// Review finding 1: a pivot whose row groupings are all choices, with one
// record that has no value in the row choice. Finding 4: options declared in
// a non-alphabetical order keep that order as columns.
const jobOptions = [
  { id: 'open', label: 'Open' },
  { id: 'done', label: 'Done' },
  { id: 'cancelled', label: 'Cancelled' },
];
const jobAxis: ReportDimensionSpec = {
  operand: 'status',
  kind: 'direct',
  type: 'choice',
  options: jobOptions.map((o) => o.id),
};
const paidAxis: ReportDimensionSpec = {
  operand: 'paid',
  kind: 'direct',
  type: 'boolean',
};
const jobFacts = [
  { status: 'open', paid: 'true', region: 'East', currency: 'CAD' },
  { status: null, paid: 'true', region: 'West', currency: 'CAD' },
  { status: 'cancelled', paid: 'false', region: 'East', currency: 'CAD' },
];
const jobReport = (dimension: string, axis: string) =>
  ({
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
  }) as unknown as RegisteredReport;
const jobSnapshot = (
  dims: ReportDimensionSpec[],
  axis: ReportDimensionSpec,
  declared: string[],
): ReportSnapshot => ({
  ...evaluatePivotFacts(dims, axis, false, measures, jobFacts, calendar, [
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

test('RB-1: a pivot grouped by a choice renders a record with no value in it as a blank grid row, zero-filled', () => {
  const result = reportPage(
    view,
    jobReport('status', 'paid'),
    { ...request(), pageSize: 10 },
    jobSnapshot([jobAxis], paidAxis, ['false', 'true']),
    REPORT_READER_POLICY,
  );
  assert.equal(result.kind, 'page', JSON.stringify(result));
  const page = result as ReportPage;
  // Every declared status is a grid row (rows fill: the dimension is
  // finite; row order is v2's), and the blank status is one more, last.
  assert.deepEqual(
    page.groups.map((g) => [g.keys, g.cells[0]!.value]),
    [
      [['cancelled'], '1'],
      [['done'], '0'],
      [['open'], '1'],
      [[null], '1'],
    ],
  );
  assert.deepEqual(
    page.pivot!.rows.map((row) => row.map((cells) => cells[0]!.value)),
    [
      ['1', '0'],
      ['0', '0'],
      ['0', '1'],
      ['0', '1'],
    ],
  );
});

test('RB-1: pivot columns keep the declared option order, then absence', () => {
  const snap = jobSnapshot(
    [regionDim],
    jobAxis,
    jobOptions.map((o) => o.id),
  );
  assert.deepEqual(snap.pivot!.columnKeys, ['open', 'done', 'cancelled', null]);
  const page = reportPage(
    view,
    jobReport('region', 'status'),
    { ...request(), pageSize: 10 },
    snap,
    REPORT_READER_POLICY,
  ) as ReportPage;
  assert.deepEqual(
    page.pivot!.columns.map((c) => c.label),
    ['Open', 'Done', 'Cancelled', 'Unspecified'],
  );
  // East: open 1, done 0, cancelled 1; West: the blank status only.
  assert.deepEqual(
    page.pivot!.rows.map((row) => row.map((cells) => cells[0]!.value)),
    [
      ['1', '0', '1', '0'],
      ['0', '0', '0', '1'],
    ],
  );
  // The cells of a grid row are in column order too (the CSV walks them).
  assert.deepEqual(
    snap.groups.filter((g) => g.keys[0] === 'East').map((g) => g.keys[1]),
    ['open', 'done', 'cancelled', null],
  );
});
