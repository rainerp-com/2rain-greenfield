import { z } from 'zod';

/**
 * BUDGET-CHARTS-1: a chart is one more output of a report, beside its table.
 * It names one of the report's own measures and reads nothing of its own, so
 * it can show no more than the table does.
 */

/** A lower runtime would refuse the output it does not know. */
export const REPORT_CHART_SURFACE_READER = 228;

/**
 * SCREENS-UPGRADE-1: the shapes that read two groups, first by second: parts
 * stacked in one bar, and a shaded grid. An older reader refuses both.
 */
export const REPORT_CHART_GRID_SURFACE_READER = 242;
const CHART_SHAPES = ['bars', 'line', 'stacked', 'heat'] as const;
export type ReportChartShape = (typeof CHART_SHAPES)[number];
const isGrid = (shape: unknown) => shape === 'stacked' || shape === 'heat';

export const reportChartSchema = <Id extends z.ZodType<string>>(id: Id) =>
  z.strictObject({
    kind: z.literal('chart'),
    shape: z.enum(CHART_SHAPES),
    measureId: id,
  });
export interface ReportChartChoice {
  readonly kind: 'chart';
  readonly shape: ReportChartShape;
  readonly measureId: string;
}

export const reportChartOf = (body: {
  readonly outputs: readonly { readonly kind: string }[];
}): ReportChartChoice | undefined =>
  body.outputs.find((o): o is ReportChartChoice => o.kind === 'chart');

/** Whether any surface of a release shows a chart, for its reader floor. */
export const declaresReportChart = (
  surfaces: readonly unknown[],
  shape: (shape: unknown) => boolean = () => true,
): boolean =>
  surfaces.some((surface) => {
    const outputs = (
      surface as {
        readonly report?: { readonly body?: { readonly outputs?: unknown } };
      } | null
    )?.report?.body?.outputs;
    return (
      Array.isArray(outputs) &&
      outputs.some(
        (o: { readonly kind?: unknown; readonly shape?: unknown }) =>
          o.kind === 'chart' && shape(o.shape),
      )
    );
  });
export const declaresReportChartGrid = (surfaces: readonly unknown[]) =>
  declaresReportChart(surfaces, isGrid);

/** Why this chart cannot be drawn from this report, in words, or null. */
export function chartChoiceProblem(
  choices: {
    readonly outputs: readonly { readonly kind: string }[];
    readonly dimensions: readonly { readonly kind: string }[];
    readonly measures: readonly { readonly measureId: string }[];
    readonly columns?: unknown;
    readonly subtotals?: unknown;
  },
  /** Whether a measure's value is a number; a smallest date is not. */
  isNumber: (measureId: string) => boolean,
  /** Whether a measure's groups add up to one figure: a count or a sum. */
  adds?: (measureId: string) => boolean,
): string | null {
  const chart = reportChartOf(choices);
  if (!chart) return null;
  if (!choices.measures.some((m) => m.measureId === chart.measureId))
    return 'Choose a measure of this report for its chart.';
  if (choices.columns || choices.subtotals)
    return 'A chart needs a report without Columns and Subtotals.';
  if (!isNumber(chart.measureId))
    return 'A chart shows a number, and this measure is a date.';
  if (
    chart.shape === 'line' &&
    (choices.dimensions.length !== 1 ||
      choices.dimensions[0]!.kind !== 'calendar')
  )
    return 'A line needs one group only, by day, week or month. Choose bars for other groups.';
  if (isGrid(chart.shape) && choices.dimensions.length !== 2)
    return `${chart.shape === 'heat' ? 'A shaded grid' : 'A stacked chart'} needs exactly two groups: the first is its rows, the second its ${chart.shape === 'heat' ? 'columns' : 'parts'}.`;
  if (chart.shape === 'stacked' && adds && !adds(chart.measureId))
    return 'Stacked parts add up to a whole, and this measure does not add up. Choose a shaded grid, a count or a sum.';
  return null;
}
