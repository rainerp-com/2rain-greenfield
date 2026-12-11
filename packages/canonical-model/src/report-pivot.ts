import {
  accumulateReportFacts,
  compareKeys,
  comparePartitions,
  emptyCell,
  finishGroups,
  type ReportCalendar,
  type ReportDimensionSpec,
  type ReportFactValue,
  type ReportMeasureSpec,
} from './grouped-aggregate-v2.js';
import type { GroupKey, GroupedRow } from './grouped-aggregate.js';
import type { ReportBody } from './schemas.js';

/** RB-1 (REPORT-BUILDER §2.1): surface reader rung for `grouped-report/v4`
 * bodies, a pivot column axis and first-dimension subtotals. Provisional;
 * renumbered at merge. */
export const REPORT_PIVOT_SURFACE_READER = 107;
/** One column axis carries at most 24 columns (calendar months included). */
export const REPORT_COLUMN_CEILING = 24;

/** v3 and later bodies may group by a link (a hidden target is Restricted).
 * The one place the gateway and the provider ask "v3 or later". */
export const linkGroupsBody = <B extends Pick<ReportBody, 'version'>>(
  body: B,
): body is Extract<B, { version: 'grouped-report/v3' | 'grouped-report/v4' }> =>
  body.version === 'grouped-report/v3' || body.version === 'grouped-report/v4';

/** The pivot a v4 body declares, or undefined for every older body. */
export function reportPivotOf(body: ReportBody) {
  if (body.version !== 'grouped-report/v4') return undefined;
  if (!body.columns && !body.subtotals) return undefined;
  return {
    columns: body.columns,
    subtotals: body.subtotals === 'firstDimension',
  };
}

/** Calendar months of [from, until): `until` is exclusive, as in a date
 * range filter. */
export function rangeMonths(from: string, until: string): string[] {
  const last = new Date(Date.parse(until + 'T00:00:00Z') - 86_400_000)
    .toISOString()
    .slice(0, 7);
  const months: string[] = [];
  let [year, month] = from.slice(0, 7).split('-').map(Number) as [
    number,
    number,
  ];
  for (;;) {
    const key =
      String(year).padStart(4, '0') + '-' + String(month).padStart(2, '0');
    if (key > last) return months;
    months.push(key);
    if (months.length > REPORT_COLUMN_CEILING) return months;
    month += 1;
    if (month > 12) {
      month = 1;
      year += 1;
    }
  }
}

/** The declared members of a column axis: a choice's options, yes and no,
 * the age bands and absence, or the months of the run's date range. */
export function columnMembers(
  column: ReportDimensionSpec,
  months?: readonly string[],
): GroupKey[] {
  if (column.kind === 'age')
    return [...column.bands!.map((b) => b.bandId), null];
  if (column.kind === 'calendar') return [...(months ?? [])];
  if (column.type === 'boolean') return ['false', 'true'];
  return [...(column.options ?? [])];
}

export interface ReportPivot {
  /** A column axis is declared (false: first-dimension subtotals only). */
  readonly byColumn: boolean;
  /** Every column, in order: the declared members, then any absent or
   * Restricted column the facts produced. */
  readonly columnKeys: readonly GroupKey[];
  /** One row per grid row (row keys), across all columns. */
  readonly rowTotals: readonly GroupedRow[];
  /** keys = [column]. */
  readonly columnTotals: readonly GroupedRow[];
  /** keys = [first dimension]. */
  readonly subtotals: readonly GroupedRow[];
  /** keys = [first dimension, column]. */
  readonly subtotalCells: readonly GroupedRow[];
}

export interface PivotShape {
  readonly rows: number;
  readonly column: boolean;
  readonly subtotals: boolean;
}
export type PivotLevel =
  | 'cells'
  | 'rowTotals'
  | 'columnTotals'
  | 'subtotals'
  | 'subtotalCells'
  | 'totals';

/** Each level is one SQL grouping set over the group keys
 * [d0 .. d(rows-1), column]; every set also groups by the currency
 * partition, so partitions never merge (amendment 5). `mask` is what
 * GROUPING(d0, ..., column) returns for the set. */
export function pivotLevels(shape: PivotShape) {
  const width = shape.rows + (shape.column ? 1 : 0);
  const rows = Array.from({ length: shape.rows }, (_, i) => i);
  const c = shape.rows;
  const sets: { level: PivotLevel; positions: number[] }[] = [
    { level: 'cells', positions: shape.column ? [...rows, c] : rows },
    ...(shape.column
      ? [
          { level: 'rowTotals' as const, positions: rows },
          { level: 'columnTotals' as const, positions: [c] },
        ]
      : []),
    ...(shape.subtotals
      ? [
          { level: 'subtotals' as const, positions: [0] },
          ...(shape.column
            ? [{ level: 'subtotalCells' as const, positions: [0, c] }]
            : []),
        ]
      : []),
    { level: 'totals', positions: [] },
  ];
  return sets.map((s) => ({
    ...s,
    mask: Array.from({ length: width }, (_, j) => j)
      .filter((j) => !s.positions.includes(j))
      .reduce((m, j) => m + 2 ** (width - 1 - j), 0),
  }));
}

export interface PivotLevelRows {
  cells: GroupedRow[];
  rowTotals: GroupedRow[];
  columnTotals: GroupedRow[];
  subtotals: GroupedRow[];
  subtotalCells: GroupedRow[];
  totals: GroupedRow[];
}

const membersOf = (d: ReportDimensionSpec): GroupKey[] | undefined =>
  d.kind === 'age'
    ? [...d.bands!.map((b) => b.bandId), null]
    : d.kind === 'direct' && d.options
      ? [...d.options]
      : undefined;

/** Zero fill and order every level the same way in the provider and the
 * reference evaluator. Nothing is added up here: every figure is one the
 * reader computed for its own grouping set (amendment 4); a cell with no
 * facts is a typed zero (R8). Rows fill only when every row dimension is
 * finite (R8, as v2); the column axis always fills, for every grid row. */
export function finishPivot(
  dims: readonly ReportDimensionSpec[],
  column: ReportDimensionSpec | undefined,
  measures: readonly ReportMeasureSpec[],
  levels: PivotLevelRows,
  declaredColumns: readonly GroupKey[],
): { groups: GroupedRow[]; totals: GroupedRow[]; pivot: ReportPivot } {
  const totals = [...levels.totals].sort((a, b) =>
    comparePartitions(a.partition, b.partition),
  );
  const partitions = totals.map((t) => t.partition);
  const rowMembers = dims.map(membersOf);
  const rowFinite = rowMembers.every(Boolean);
  // Declared members keep their declared order (a choice's options as
  // authored, never sorted by id); observed extras follow, then Restricted,
  // then absence (compareKeys ranks those last).
  const declaredAt = new Map(
    declaredColumns.flatMap((k, i) =>
      typeof k === 'string' ? [[k, i] as const] : [],
    ),
  );
  const compareColumns = (a: GroupKey, b: GroupKey) => {
    const x = typeof a === 'string' ? declaredAt.get(a) : undefined;
    const y = typeof b === 'string' ? declaredAt.get(b) : undefined;
    if (x !== undefined && y !== undefined) return x - y;
    if (x !== undefined) return -1;
    if (y !== undefined) return 1;
    return compareKeys([column!], [a], [b]);
  };
  const columnKeys = column
    ? [
        ...new Map(
          [
            ...declaredColumns,
            ...levels.columnTotals.map((r) => r.keys[0]!),
          ].map((k) => [JSON.stringify(k), k] as const),
        ).values(),
      ].sort(compareColumns)
    : [];
  const fill = (
    rows: GroupedRow[],
    positions: readonly number[],
    withColumn: boolean,
  ) => {
    const seen = new Set(
      rows.map((r) => JSON.stringify([r.partition, r.keys])),
    );
    const add = (row: GroupedRow) => {
      const id = JSON.stringify([row.partition, row.keys]);
      if (seen.has(id)) return;
      seen.add(id);
      rows.push(row);
    };
    const columns: (GroupKey | undefined)[] = withColumn
      ? columnKeys
      : [undefined];
    const tuples: {
      partition: GroupedRow['partition'];
      keys: GroupKey[];
      labels?: readonly (string | null)[];
    }[] = [];
    if (rowFinite || positions.length === 0) {
      let product: GroupKey[][] = [[]];
      for (const p of positions)
        product = product.flatMap((t) => rowMembers[p]!.map((k) => [...t, k]));
      for (const partition of partitions)
        for (const keys of product) tuples.push({ partition, keys });
    }
    // Every observed grid row is column-filled, finite or not: a choice's
    // members exclude absence and Restricted, so a record with no value in
    // a finite row dimension is a grid row the product never names.
    if (withColumn && positions.length > 0) {
      const observed = new Map<string, (typeof tuples)[number]>();
      for (const r of rows) {
        const keys = r.keys.slice(0, positions.length);
        const id = JSON.stringify([r.partition, keys]);
        if (!observed.has(id))
          observed.set(id, {
            partition: r.partition,
            keys,
            ...(r.keyLabels && {
              labels: r.keyLabels.slice(0, positions.length),
            }),
          });
      }
      tuples.push(...observed.values());
    }
    for (const t of tuples)
      for (const c of columns)
        add({
          keys: c === undefined ? t.keys : [...t.keys, c],
          ...(t.labels && {
            keyLabels: c === undefined ? t.labels : [...t.labels, null],
          }),
          partition: t.partition,
          cells: measures.map(emptyCell),
        });
    const rowSpecs = positions.map((p) => dims[p]!);
    return rows.sort(
      (a, b) =>
        comparePartitions(a.partition, b.partition) ||
        compareKeys(rowSpecs, a.keys, b.keys) ||
        (withColumn
          ? compareColumns(
              a.keys[positions.length] ?? null,
              b.keys[positions.length] ?? null,
            )
          : 0),
    );
  };
  const rowPositions = dims.map((_, i) => i);
  const groups = column
    ? fill(levels.cells, rowPositions, true)
    : finishGroups(dims, measures, levels.cells, partitions);
  return {
    groups,
    totals,
    pivot: {
      byColumn: !!column,
      columnKeys,
      rowTotals: column ? fill(levels.rowTotals, rowPositions, false) : [],
      columnTotals: column ? fill(levels.columnTotals, [], true) : [],
      subtotals: fill(levels.subtotals, [0], false),
      subtotalCells: column ? fill(levels.subtotalCells, [0], true) : [],
    },
  };
}

/** The pivot's grid rows: one per row-key tuple and partition. The 500
 * ceiling counts these (ADR-0089 R6, amendment 6), never cells. */
export const pivotGridRows = (snapshot: {
  groups: readonly GroupedRow[];
  pivot?: ReportPivot;
}) => (snapshot.pivot?.byColumn ? snapshot.pivot.rowTotals : snapshot.groups);

type Fact = Readonly<Record<string, ReportFactValue>>;
/** Reference pivot over complete, already-authorized facts: each level is
 * evaluated from the facts at its own grouping, never from another level. */
export function evaluatePivotFacts(
  dims: readonly ReportDimensionSpec[],
  column: ReportDimensionSpec | undefined,
  subtotals: boolean,
  measures: readonly ReportMeasureSpec[],
  facts: readonly Fact[],
  calendar: ReportCalendar,
  declaredColumns: readonly GroupKey[] = [],
) {
  const at = (specs: ReportDimensionSpec[]) =>
    accumulateReportFacts(specs, measures, facts, calendar).groups;
  const all = accumulateReportFacts(dims, measures, facts, calendar);
  const col = column ? [column] : [];
  return finishPivot(
    dims,
    column,
    measures,
    {
      cells: column ? at([...dims, ...col]) : all.groups,
      rowTotals: column ? all.groups : [],
      columnTotals: column ? at(col) : [],
      subtotals: subtotals ? at([dims[0]!]) : [],
      subtotalCells: subtotals && column ? at([dims[0]!, ...col]) : [],
      totals: all.totals,
    },
    declaredColumns,
  );
}

/** The column axis as a path-bearing operand list (empty before v4): a link
 * the axis reaches through supplies a value, so it stays required. */
export const reportColumnAxes = (body: ReportBody) =>
  body.version === 'grouped-report/v4' && body.columns ? [body.columns] : [];
