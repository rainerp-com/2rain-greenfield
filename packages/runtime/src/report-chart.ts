import {
  effectiveMeasures,
  type RegisteredReport,
} from '../../canonical-model/src/declared-report.js';
import type { GroupedRow } from '../../canonical-model/src/grouped-aggregate.js';
import { canonicalize } from '../../canonical-model/src/canonicalize.js';
import { reportChartOf } from '../../canonical-model/src/report-chart.js';
import {
  add,
  parseStoredNumber,
  toDecimalString,
} from './import-profile/exact-decimal.js';

/**
 * BUDGET-CHARTS-1: the figures of a report's chart, from the groups and the
 * totals the report has read for this person. It asks nothing else, so what
 * a person may not see in the table is not in the chart either.
 */

/** Bars one can still read, the one for all the others included. */
export const MOST_BARS = 12;
export const MOST_POINTS = 24;

export interface ChartPoint {
  readonly label: string;
  /** The report's own figure, or null: no value, which is not zero. */
  readonly value: string | null;
  /** What a quantity counts, as the table writes it. */
  readonly unit?: string;
  /** A line only: periods since the first one shown. */
  readonly at?: number;
}
export interface ChartPart {
  /** A currency, or empty: figures of two currencies share no chart. */
  readonly partition: string;
  readonly points: readonly ChartPoint[];
  readonly notes: readonly string[];
}
export interface ReportChart {
  readonly shape: 'bars' | 'line';
  readonly measure: string;
  readonly parts: readonly ChartPart[];
}

const minus = (total: string, parts: readonly string[]): string | null => {
  let left = parseStoredNumber(total);
  for (const part of parts) {
    const value = parseStoredNumber(part);
    if (!left || !value) return null;
    left = add(left, { units: -value.units, scale: value.scale });
  }
  return left && toDecimalString(left);
};
const size = (value: string | null) => Math.abs(Number(value ?? 0));
const DAY = 86_400_000;

/** How many periods lie between two calendar keys. */
function periodsBetween(
  from: string,
  to: string,
  unit: 'day' | 'week' | 'month',
): number {
  if (unit === 'month') {
    const months = (key: string) =>
      Number(key.slice(0, 4)) * 12 + Number(key.slice(5, 7));
    return months(to) - months(from);
  }
  const days = (Date.parse(to) - Date.parse(from)) / DAY;
  return unit === 'week' ? days / 7 : days;
}

export function reportChart(
  report: RegisteredReport,
  snapshot: {
    readonly groups: readonly GroupedRow[];
    readonly totals: readonly GroupedRow[];
  },
  words: {
    readonly group: (row: GroupedRow, dimension: number) => string;
    readonly partition: (row: GroupedRow) => string;
  },
): ReportChart | null {
  const { body } = report.revision;
  const chart = reportChartOf(body);
  if (!chart) return null;
  const measures = effectiveMeasures(report);
  const index = measures.findIndex((m) => m.measureId === chart.measureId);
  const measure = measures[index];
  if (!measure) return null;
  // Only these add up; the rest of an average is no average.
  const adds = ['count', 'sum'].includes(measure.operator.kind);
  const byPartition = new Map<string, GroupedRow[]>();
  for (const row of snapshot.groups) {
    const key = canonicalize(row.partition);
    byPartition.set(key, [...(byPartition.get(key) ?? []), row]);
  }
  const value = (row: GroupedRow) => row.cells[index]?.value ?? null;
  const label = (row: GroupedRow) =>
    body.dimensions.map((_, i) => words.group(row, i)).join(' · ');

  const unitOf = (rows: readonly GroupedRow[]) => {
    const unit = rows
      .map((row) => row.cells[index]?.unitId)
      .find((one) => one !== undefined);
    return unit === undefined ? {} : { unit };
  };

  /** The latest whole periods that fit; the largest of one that does not. */
  const latest = (
    rows: readonly GroupedRow[],
    largest: readonly GroupedRow[],
  ) => {
    const dimension = body.dimensions[0];
    const unit = dimension?.kind === 'calendar' ? dimension.unit : 'day';
    const periods = [
      ...new Set(rows.map((row) => row.keys[0]).filter((k) => k !== null)),
    ]
      .filter((k) => typeof k === 'string')
      .sort()
      .reverse();
    const kept: GroupedRow[] = [];
    let count = 0;
    for (const period of periods) {
      const more = rows.filter((row) => row.keys[0] === period);
      if (kept.length + more.length > MOST_BARS - 1) break;
      kept.push(...more);
      count += 1;
    }
    return count
      ? { rows: kept, words: `latest ${String(count)} ${unit}s` }
      : {
          rows: largest
            .filter((row) => row.keys[0] === periods[0])
            .slice(0, MOST_BARS - 1),
          words: `${String(MOST_BARS - 1)} largest of the latest ${unit}`,
        };
  };

  const bars = (rows: readonly GroupedRow[], key: string): ChartPart => {
    const partition = words.partition(rows[0]!);
    const unit = unitOf(rows);
    const first = body.dimensions[0]?.kind;
    const all = rows.length <= MOST_BARS;
    const largest = [...rows].sort((a, b) => size(value(b)) - size(value(a)));
    // Over time whole periods are drawn, the latest that fit, so that none is
    // left out between two; ages keep their order; anything else reads
    // largest first.
    const time = first === 'calendar' ? latest(rows, largest) : null;
    const kept = all
      ? largest
      : (time?.rows ?? largest.slice(0, MOST_BARS - 1));
    const shown =
      first === 'calendar' || first === 'age'
        ? rows.filter((row) => kept.includes(row))
        : kept;
    const points: ChartPoint[] = shown.map((row) => ({
      label: label(row),
      value: value(row),
      ...unit,
    }));
    if (all) return { partition, points, notes: [] };
    const others = rows.length - shown.length;
    const which = `The ${time?.words ?? `${String(shown.length)} largest`} are drawn`;
    const total = snapshot.totals.find(
      (row) => canonicalize(row.partition) === key,
    );
    const rest =
      adds && total
        ? minus(
            value(total) ?? '',
            shown.map((row) => value(row) ?? '0'),
          )
        : null;
    return rest === null
      ? {
          partition,
          points,
          notes: [
            `${which}. The other ${String(others)} are in the table${adds ? '' : `: ${measure.label} of several groups does not add up to one figure`}.`,
          ],
        }
      : {
          partition,
          points: [
            ...points,
            { label: `Other (${String(others)} groups)`, value: rest, ...unit },
          ],
          notes: [
            `${which} by name, and the other ${String(others)} together as Other.`,
          ],
        };
  };

  const line = (rows: readonly GroupedRow[]): ChartPart => {
    const dimension = body.dimensions[0];
    const unit = dimension?.kind === 'calendar' ? dimension.unit : 'day';
    const dated = rows
      .flatMap((row) =>
        typeof row.keys[0] === 'string' ? [{ row, key: row.keys[0] }] : [],
      )
      .sort((a, b) => (a.key < b.key ? -1 : 1));
    // The latest periods, counted on the calendar and not by the rows.
    const last = dated.at(-1)?.key;
    const shown = dated.filter(
      ({ key }) => periodsBetween(key, last!, unit) < MOST_POINTS,
    );
    const from = shown[0]?.key;
    const earlier = dated.length - shown.length;
    const undated = rows.length - dated.length;
    return {
      partition: words.partition(rows[0]!),
      points: shown.map(({ row, key }) => ({
        label: label(row),
        value: value(row),
        ...unitOf(rows),
        at: periodsBetween(from!, key, unit),
      })),
      notes: [
        ...(earlier
          ? [
              `The latest ${String(MOST_POINTS)} ${unit}s are drawn. ${String(earlier)} earlier ${earlier === 1 ? 'one is' : 'ones are'} in the table.`,
            ]
          : []),
        ...(undated
          ? ['What has no date is not on the line. It is in the table.']
          : []),
      ],
    };
  };

  return {
    shape: chart.shape,
    measure: measure.label,
    parts: [...byPartition].map(([key, rows]) =>
      chart.shape === 'line' ? line(rows) : bars(rows, key),
    ),
  };
}
