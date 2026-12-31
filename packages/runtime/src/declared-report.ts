export {
  openedSourceReport,
  type SourceReport,
} from '../../canonical-model/src/source-report-body.js';
export { askedLine, sourceChoicesOf } from './source-report.js';
import type { Condition } from '../../canonical-model/src/condition.js';
import type { OpenItemCoverage } from '../../canonical-model/src/open-item-detail.js';
import {
  createHash,
  createHmac,
  randomBytes,
  timingSafeEqual,
} from 'node:crypto';
import {
  canonicalize,
  GROUPED_RESULT_VERSION,
  SEVERAL_KEY,
  isRaisedFrom,
  type CurrencyPartition,
  type GroupedCell,
  type GroupedRow,
  type GroupKey,
} from '@north-star/canonical-model';
import {
  effectiveMeasures,
  reportColumnFor,
  reportDimensionLabel,
  filterParameterId,
  type RegisteredReport,
} from '../../canonical-model/src/declared-report.js';
import type { RequestRuntimeView } from './request-runtime-view.js';
import { dayCell, figureCell, type FileCell } from './excel-file.js';
import { csvOfCells } from './report-csv-cell.js';
import { isReportDay } from './report-period.js';
import type { SourceReportPage } from './source-report.js';
import { reportChart, type ReportChart } from './report-chart.js';
import type { ReportPivot } from '../../canonical-model/src/report-pivot.js';
import {
  pivotLayout,
  pivotPageSlice,
  type PivotLayout,
  type ReportPivotPage,
} from './report-pivot-page.js';

export function registeredReportFromPinnedView(
  view: RequestRuntimeView,
  queryId: string,
) {
  const payload = view.projections.query.payload;
  if (!payload || typeof payload !== 'object' || !('groupedReports' in payload))
    return undefined;
  const terms = payload.groupedReports;
  if (!Array.isArray(terms)) return undefined;
  const report = (terms as unknown as RegisteredReport[]).find(
    (term) => term.queryId === queryId,
  );
  if (!report) return undefined;
  return { report, collection: report.revision.body.source };
}

/** Only a compiled and verified first-party adapter can supply grouped facts.
 * The adapter acquires the live grants on the recorded source queries. */
export function registeredReportReadModelFromPinnedView(
  view: RequestRuntimeView,
  queryId: string,
) {
  const payload = view.projections.query.payload;
  if (
    !payload ||
    typeof payload !== 'object' ||
    !('reportReadModels' in payload) ||
    !Array.isArray(payload.reportReadModels)
  )
    return undefined;
  for (const source of payload.reportReadModels) {
    if (
      source &&
      typeof source === 'object' &&
      'queryId' in source &&
      source.queryId === queryId &&
      'profile' in source &&
      typeof source.profile === 'string' &&
      'sourceQueryId' in source &&
      typeof source.sourceQueryId === 'string'
    )
      return { profile: source.profile, sourceQueryId: source.sourceQueryId };
  }
  return undefined;
}

export const REPORT_READER_POLICY = Object.freeze({
  facts: 10_000,
  groups: 500,
  page: 50,
  bytes: 2 * 1024 * 1024,
  statementMs: 2000,
  deadlineMs: 5000,
});
export type ReportLimits = {
  readonly [K in keyof typeof REPORT_READER_POLICY]: number;
};
export type ReportParameter =
  string | readonly string[] | { from: string; until: string };
export interface ReportRequest {
  queryId: string;
  /** TAX-BOXES-1: over a source, only these of its rows. No address can say it. */
  readonly within?: Condition;
  company: string;
  parameters: Readonly<Record<string, ReportParameter>>;
  pageSize: number;
  cursor?: string;
  /** The file is CSV unless an Excel file is asked for. `companyName`: as this
   * person's own list of companies calls it; without one the file has its ID. */
  export?: { resultDigest: string; format?: 'xlsx'; companyName?: string };
  /** REPORT-OPENS-1: somebody asks for void papers too. */
  voidPapers?: 'counted';
}
/** REPORT-OPENS-1: one figure of a report: its currency, the row groups it
 * stands under (fewer for a subtotal, none for a total) and its column. */
export interface ReportFigure {
  readonly partition: CurrencyPartition;
  readonly keys: readonly GroupKey[];
  readonly column?: GroupKey;
}
export interface ReportOpenRequest extends Omit<
  ReportRequest,
  'cursor' | 'export'
> {
  figure: ReportFigure;
  /** Records before this page. */
  offset: number;
}
export interface ReportRecords {
  readonly kind: 'records';
  /** The record a row opens: of a line, the paper it stands on. */
  readonly records: readonly {
    readonly recordId: string;
    /** Per measure what this record adds; null where it adds none. */
    readonly values: readonly (string | null)[];
  }[];
  readonly recordCount: number;
  /** The figure, worked out again in the snapshot the records were read in. */
  readonly figure: readonly GroupedCell[];
  /** The names of linked records the figure is grouped by. */
  readonly keyLabels: readonly (string | null)[];
  /** NEW-YEAR-1: the first days that were moved for the figure. */
  readonly moved?: MovedDays;
  readonly horizon: ReportHorizon;
}
export type ReportRecordsResult =
  | ReportRecords
  | { kind: 'unavailable' | 'narrow' }
  /** The figure may be read, the records may not: no name and no count. */
  | { kind: 'recordsHidden' };

/** Whether this run leaves void papers out: the report says so, and nobody
 * asked for them on the page or by choosing Void in a filter. */
export function voidPapersLeftOut(
  report: RegisteredReport,
  req: Pick<ReportRequest, 'parameters' | 'voidPapers'>,
): boolean {
  const { voidPapers } = report;
  const kept = (report.revision.body as { voidPapers?: { fieldId: string } })
    .voidPapers;
  if (!voidPapers || !kept || req.voidPapers === 'counted') return false;
  const asked = req.parameters[filterParameterId(kept)];
  return asked === undefined || typeof asked === 'string'
    ? asked !== voidPapers.stateId
    : !(Array.isArray(asked) && asked.includes(voidPapers.stateId));
}
export interface ReportHorizon {
  readInstant: string;
  businessDate: string;
  zone: string;
  boundary: string;
}
export interface ReportPage {
  coverage?: OpenItemCoverage;
  kind: 'page';
  schemaVersion: typeof GROUPED_RESULT_VERSION;
  groups: GroupedRow[];
  totals: GroupedRow[];
  next: string | null;
  resultDigest: string;
  horizon: ReportHorizon;
  dimensionTypes: RegisteredReport['columns'][number]['type'][];
  dimensionLabels: string[];
  measureLabels: string[];
  /** RB-1: a v4 body's grid; `groups` are then its grid rows. */
  pivot?: ReportPivotPage;
  /** BUDGET-CHARTS-1: drawn from the same groups and totals. */
  chart?: ReportChart;
  /** NEW-YEAR-1: by filter, the first day that was moved, and what is said. */
  moved?: MovedDays;
}
export type MovedDays = Readonly<
  Record<string, { readonly from: string; readonly said: string }>
>;
export type ReportResult =
  | ReportPage
  | { kind: 'unavailable' | 'narrow' | 'refresh' }
  | { kind: 'csv'; bytes: string; receiptId: string }
  | { kind: 'xlsx'; bytes: Buffer; receiptId: string }
  /** BOOKS-REPORT-1: over what an engine lists. `days`: no such days;
   * `hidden`: the engine shows this person nothing here. */
  | SourceReportPage
  | { kind: 'days' | 'hidden' }
  /** What it reads is not there any more. */
  | { kind: 'gone' }
  /** BOOKS-REPORT-1: an engine says in its own words why it tells nothing. */
  | { kind: 'refused'; why: string };
export interface ReportSnapshot {
  groups: GroupedRow[];
  totals: GroupedRow[];
  facts: number;
  horizon: ReportHorizon;
  /** RB-1: every level of a v4 pivot, each read for its own grouping set. */
  pivot?: ReportPivot;
}
const key = randomBytes(32);
export const reportHash = (v: unknown) =>
  createHash('sha256').update(canonicalize(v)).digest('hex');
export const sealReportCursor = (value: {
  binding: string;
  last: string;
  expires: number;
}) => {
  const data = Buffer.from(JSON.stringify(value)).toString('base64url');
  return (
    data + '.' + createHmac('sha256', key).update(data).digest('base64url')
  );
};
export function unsealReportCursor(value: string) {
  if (value.length > 32_768) return null;
  const [data, sig, extra] = value.split('.');
  if (!data || !sig || extra !== undefined) return null;
  const expected = createHmac('sha256', key).update(data).digest();
  const supplied = Buffer.from(sig, 'base64url');
  if (
    supplied.length !== expected.length ||
    !timingSafeEqual(supplied, expected)
  )
    return null;
  return JSON.parse(Buffer.from(data, 'base64url').toString()) as {
    binding: string;
    last: string;
    expires: number;
  };
}
export const partitionLabel = (r: GroupedRow) =>
  r.partition.kind === 'currency'
    ? r.partition.code
    : r.partition.kind === 'noCurrency'
      ? 'No currency'
      : '';
export function displayGroupKey(
  report: RegisteredReport,
  i: number,
  value: GroupKey,
  title?: string | null,
) {
  const dim = report.revision.body.dimensions[i];
  if (value !== null && typeof value === 'object') return 'Restricted';
  if (value === SEVERAL_KEY) return 'Several records';
  if (
    dim?.kind === 'link' &&
    value === null &&
    dim.via.length === 1 &&
    isRaisedFrom(dim.via[0])
  )
    return 'Not raised from one';
  if (dim?.kind === 'link' && value !== null) return title || 'Unnamed';
  if (dim?.kind === 'age')
    return value === null
      ? dim.absentLabel
      : (dim.bands.find((b) => b.bandId === value)?.label ?? value);
  const field = dim && reportColumnFor(report, dim);
  return value === null
    ? 'Unspecified'
    : dim?.kind === 'calendar'
      ? value
      : (field?.options?.find((o) => o.id === value)?.label ?? value);
}
/** RB-1: a v4 body's column axis, labelled as its dimensions are. */
export function reportColumnLabel(report: RegisteredReport) {
  const body = report.revision.body;
  if (body.version !== 'grouped-report/v4' || !body.columns) return null;
  const axis = body.columns;
  const label = reportColumnFor(report, axis)?.label ?? axis.fieldId;
  return axis.kind === 'calendar'
    ? label + ' (month)'
    : axis.kind === 'age'
      ? label + ' age'
      : label;
}
export function displayColumnKey(report: RegisteredReport, value: GroupKey) {
  const body = report.revision.body;
  const axis = body.version === 'grouped-report/v4' ? body.columns : undefined;
  if (value !== null && typeof value === 'object') return 'Restricted';
  if (value === SEVERAL_KEY) return 'Several records';
  if (axis?.kind === 'age')
    return value === null
      ? axis.absentLabel
      : (axis.bands.find((b) => b.bandId === value)?.label ?? value);
  if (value === null) return 'Unspecified';
  if (axis?.kind === 'calendar') return value;
  const field = axis && reportColumnFor(report, axis);
  if (field?.type === 'boolean') return value === 'true' ? 'Yes' : 'No';
  return field?.options?.find((o) => o.id === value)?.label ?? value;
}
export const reportCsv = (...args: Parameters<typeof reportRows>): string =>
  csvOfCells(reportRows(...args));

/** The report's file, row by row, with what each value is. */
export function reportRows(
  report: RegisteredReport,
  snapshot: ReportSnapshot,
  company: string,
  /** Said in a column of its own by a report that can leave void papers out. */
  voidLeftOut = false,
  /** How a stored moment is written: a CSV keeps it as it is stored. */
  moment: (instant: string) => FileCell = (instant) => instant,
): FileCell[][] {
  const { body } = report.revision;
  const measures = effectiveMeasures(report);
  const labels = body.dimensions.map((_, i) => reportDimensionLabel(report, i));
  const pivot = snapshot.pivot;
  const axisLabel = pivot?.byColumn ? reportColumnLabel(report) : null;
  const prefix = [
    'Row',
    'Company',
    'Business date',
    'Time zone',
    'Day boundary',
    'Read instant',
    ...(report.voidPapers ? ['Void papers'] : []),
  ];
  const header = [
    ...prefix,
    ...labels,
    ...(axisLabel === null ? [] : [axisLabel]),
    'Currency',
    ...measures.flatMap((m) => [
      m.label,
      'Unit',
      'Records without ' + m.label,
      // v2 only: an average carries its exact ratio as evidence.
      ...(m.operator.kind === 'average'
        ? [m.label + ' exact sum', m.label + ' exact count']
        : []),
    ]),
  ];
  // EXCEL-OUT-1: what a key is, by the type of the field it groups by.
  const keyCell = (i: number, r: GroupedRow): FileCell => {
    const dim = body.dimensions[i]!;
    const words = displayGroupKey(
      report,
      i,
      r.keys[i] ?? null,
      r.keyLabels?.[i],
    );
    const type =
      dim.kind === 'age' || r.keys[i] === null
        ? undefined
        : reportColumnFor(report, dim)?.type;
    if (type === 'integer' || type === 'decimal') return figureCell(words);
    if (type === 'date') return dayCell(words);
    return type === 'instant' && dim.kind !== 'calendar'
      ? moment(words)
      : words;
  };
  // RB-1: a pivot's levels as their own rows; a column the line does not
  // group by is blank, like a total's keys.
  const line = (kind: string, r: GroupedRow, rowKeys: number) => {
    const keys: FileCell[] = [
      ...body.dimensions.map((_, i) => (i < rowKeys ? keyCell(i, r) : '')),
      ...(axisLabel === null
        ? []
        : [
            r.keys.length > rowKeys
              ? displayColumnKey(report, r.keys[rowKeys] ?? null)
              : '',
          ]),
    ];
    return row(kind, r, keys);
  };
  const row = (kind: string, r: GroupedRow, pivotKeys?: FileCell[]) => {
    const context: FileCell[] = [
      kind,
      company,
      dayCell(snapshot.horizon.businessDate),
      snapshot.horizon.zone,
      snapshot.horizon.boundary,
      moment(snapshot.horizon.readInstant),
      ...(report.voidPapers ? [voidLeftOut ? 'Left out' : 'Counted'] : []),
    ];
    const keys =
      pivotKeys ??
      body.dimensions.map((_, i) => (kind === 'Total' ? '' : keyCell(i, r)));
    const currency =
      r.partition.kind === 'currency' ? r.partition.code : undefined;
    return [
      ...context,
      ...keys,
      partitionLabel(r),
      ...r.cells.flatMap((c, i): FileCell[] => {
        // A count is a count, whatever currency its row is in.
        const per =
          measures[i]?.operator.kind === 'count'
            ? undefined
            : (c.unitId ?? currency);
        return [
          figureCell(c.value ?? null, per),
          c.unitId ?? '',
          figureCell(String(c.recordsWithoutMeasure)),
          ...(c.exact
            ? [figureCell(c.exact.sum, per), figureCell(String(c.exact.count))]
            : []),
        ];
      }),
    ];
  };
  const n = body.dimensions.length;
  return [
    header,
    ...(pivot
      ? [
          ...snapshot.groups.map((r) => line('Group', r, n)),
          ...pivot.rowTotals.map((r) => line('Row total', r, n)),
          ...pivot.subtotals.map((r) => line('Subtotal', r, 1)),
          ...pivot.subtotalCells.map((r) => line('Subtotal', r, 1)),
          ...pivot.columnTotals.map((r) => line('Column total', r, 0)),
          ...snapshot.totals.map((r) => line('Total', r, 0)),
        ]
      : [
          ...snapshot.groups.map((r) => row('Group', r)),
          ...snapshot.totals.map((r) => row('Total', r)),
        ]),
  ];
}
export function reportPage(
  view: RequestRuntimeView,
  report: RegisteredReport,
  req: ReportRequest,
  snapshot: ReportSnapshot,
  limits: ReportLimits,
): ReportPage | { kind: 'narrow' | 'refresh' } {
  const dimensionLabels = report.revision.body.dimensions.map((_, i) =>
    reportDimensionLabel(report, i),
  );
  const dimensionTypes = report.revision.body.dimensions.map((d) => {
    const field = reportColumnFor(report, d)!;
    return d.kind === 'age'
      ? 'choice'
      : d.kind === 'calendar'
        ? d.unit === 'month'
          ? 'text'
          : 'date'
        : field.basis === 'civilDate'
          ? 'date'
          : field.type;
  });
  const measureLabels = effectiveMeasures(report).map((m) => m.label);
  const layout =
    snapshot.pivot &&
    pivotLayout(snapshot, snapshot.pivot, reportColumnLabel(report), (k) =>
      displayColumnKey(report, k),
    );
  const page = groupedReportPage(
    view,
    req,
    layout ? { ...snapshot, groups: [...layout.grid] } : snapshot,
    limits,
    {
      ...(layout && { layout }),
      dimensionLabels,
      dimensionTypes,
      measureLabels,
      revisionId: report.revision.revisionId,
      optionLabels: report.columns.map((c) => c.options ?? null),
    },
  );
  // After the page's own checks: a report that may not be shown has no chart.
  if (page.kind !== 'page') return page;
  const chart = reportChart(report, snapshot, {
    group: (row, i) =>
      displayGroupKey(report, i, row.keys[i] ?? null, row.keyLabels?.[i]),
    partition: partitionLabel,
  });
  return chart ? { ...page, chart } : page;
}

/** Registered read models and generated collections bind the same page contract. */
export function groupedReportPage(
  view: RequestRuntimeView,
  req: ReportRequest,
  snapshot: ReportSnapshot,
  limits: ReportLimits,
  metadata: Pick<
    ReportPage,
    'dimensionLabels' | 'dimensionTypes' | 'measureLabels' | 'coverage'
  > & {
    revisionId: string;
    optionLabels: unknown;
    /** RB-1: the complete grid; the page carries its rows' slice. */
    layout?: PivotLayout;
  },
): ReportPage | { kind: 'narrow' | 'refresh' } {
  const { dimensionLabels, dimensionTypes, measureLabels } = metadata;
  const result = {
    ...(metadata.coverage && { coverage: metadata.coverage }),
    groups: snapshot.groups,
    totals: snapshot.totals,
    dimensionLabels,
    dimensionTypes,
    measureLabels,
    ...(metadata.layout && {
      pivot: {
        columnLabel: metadata.layout.columnLabel,
        columns: metadata.layout.columns,
        rows: metadata.layout.rows,
        columnTotals: metadata.layout.columnTotals,
        subtotals: metadata.layout.subtotals,
      },
    }),
  };
  if (
    snapshot.groups.length > limits.groups ||
    Buffer.byteLength(JSON.stringify(result)) > limits.bytes
  )
    return { kind: 'narrow' };
  const resultDigest = reportHash({
    ...result,
    labels: metadata.optionLabels,
  });
  const binding = reportHash([
    view.principalId,
    view.tenantId,
    view.environmentId,
    req.company,
    view.release.releaseId,
    view.pointer.fence,
    view.entryPolicyVersion,
    req.queryId,
    metadata.revisionId,
    req.parameters,
    ...(req.voidPapers ? [{ voidPapers: req.voidPapers }] : []),
    snapshot.horizon.businessDate,
    snapshot.horizon.zone,
    snapshot.horizon.boundary,
    resultDigest,
  ]);
  if (req.export && req.export.resultDigest !== binding)
    return { kind: 'refresh' };
  const rowKey = (r: GroupedRow) => canonicalize([r.partition, r.keys]);
  let start = 0;
  const now = Date.parse(snapshot.horizon.readInstant);
  if (req.cursor) {
    const token = unsealReportCursor(req.cursor);
    if (!token || now >= token.expires || token.binding !== binding)
      return { kind: 'refresh' };
    const index = snapshot.groups.findIndex((r) => rowKey(r) === token.last);
    if (index < 0) return { kind: 'refresh' };
    start = index + 1;
  }
  const groups = snapshot.groups.slice(start, start + req.pageSize);
  const next =
    start + groups.length < snapshot.groups.length
      ? sealReportCursor({
          binding,
          last: rowKey(groups.at(-1)!),
          expires: now + 900_000,
        })
      : null;
  return {
    ...result,
    kind: 'page',
    schemaVersion: GROUPED_RESULT_VERSION,
    groups,
    ...(metadata.layout && {
      pivot: pivotPageSlice(metadata.layout, start, req.pageSize),
    }),
    next,
    resultDigest: binding,
    horizon: snapshot.horizon,
  };
}

/** What a report was narrowed to, in its own labels. */
export function reportFilterWords(
  report: RegisteredReport,
  req: Pick<ReportRequest, 'parameters'>,
): FileCell[][] {
  return report.revision.body.filters.flatMap((filter): FileCell[][] => {
    const value: unknown = req.parameters[filterParameterId(filter)];
    const field = reportColumnFor(report, filter);
    if (value === undefined || !field) return [];
    const words = (one: unknown) =>
      field.type === 'boolean'
        ? one === 'true'
          ? 'Yes'
          : 'No'
        : (field.options?.find((o) => o.id === one)?.label ?? String(one));
    if (filter.kind === 'dateRange') {
      const { from, until } = value as { from: string; until: string };
      return [[field.label, dayCell(from), dayCell(until)]];
    }
    return [
      [
        field.label,
        Array.isArray(value) ? value.map(words).join(', ') : words(value),
      ],
    ];
  });
}

export function validReportParameters(
  report: RegisteredReport,
  req: ReportRequest,
) {
  const declarations = report.revision.body.filters;
  if (
    !req.parameters ||
    typeof req.parameters !== 'object' ||
    Array.isArray(req.parameters)
  )
    return false;
  const date = (value: unknown): value is string =>
    typeof value === 'string' && isReportDay(value);
  return Object.entries(req.parameters).every(([id, value]) => {
    const filter = declarations.find((f) => filterParameterId(f) === id);
    const field = filter && reportColumnFor(report, filter);
    if (!field || !filter) return false;
    if (filter.kind === 'dateRange')
      return (
        !!value &&
        typeof value === 'object' &&
        'from' in value &&
        'until' in value &&
        Object.keys(value).length === 2 &&
        date(value.from) &&
        // A last day before the first one: the run moves the first.
        date(value.until)
      );
    if (filter.kind === 'membership')
      return (
        Array.isArray(value) &&
        value.length > 0 &&
        value.length <= 32 &&
        value.every((v) => field.options?.some((o) => o.id === v))
      );
    if (
      typeof value !== 'string' ||
      value.length > Math.min(field.maximumLength ?? 512, 512)
    )
      return false;
    switch (field.type) {
      case 'choice':
        return !!field.options?.some((o) => o.id === value);
      case 'boolean':
        return ['true', 'false'].includes(value);
      case 'integer':
        return /^-?(0|[1-9]\d{0,17})$/u.test(value);
      case 'quantity':
      case 'decimal':
        return /^-?(0|[1-9]\d{0,37})(\.\d{1,18})?$/u.test(value);
      case 'date':
        return date(value);
      case 'instant':
        return (
          /^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(?:\.\d{3})?Z$/u.test(value) &&
          Number.isFinite(Date.parse(value))
        );
      default:
        return true;
    }
  });
}
