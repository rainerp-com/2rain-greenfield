/**
 * BOOKS-REPORT-1: one run of a report over what an engine lists: which days it
 * reads, what it answers, and the same figures as a file. It knows no engine.
 */
import type { RegisteredReport } from '../../canonical-model/src/declared-report.js';
import { SOURCE_REPORT_VERSION } from '../../canonical-model/src/source-report.js';
import type { ProvidedSource } from '../../canonical-model/src/engine-sources.js';
import {
  hasPeriod,
  type SourceReportChoices,
} from '../../canonical-model/src/source-report.js';
import { sourceColumn } from '../../canonical-model/src/source-report-read.js';
import type {
  SourcePeriod,
  SourceReportPart,
  SourceReportRow,
} from '../../canonical-model/src/source-report-read.js';
import { csvCell } from './report-csv-cell.js';

export interface SourceReportPage {
  readonly kind: 'source';
  readonly parts: readonly SourceReportPart[];
  /** The times read, the asked one first; none for what is there now. */
  readonly times: readonly SourcePeriod[];
  /** `day`: what stands at the last day of each; else what is in it. */
  readonly at: 'day' | 'period';
  /** Within how many days, when the report asks that. */
  readonly days: number | null;
  readonly today: string;
  readonly said: readonly string[];
  readonly resultDigest: string;
}
export interface SourceReport {
  readonly choices: SourceReportChoices;
  readonly source: ProvidedSource;
  readonly stood: ProvidedSource | undefined;
}
export function sourceReportOf(report: RegisteredReport): SourceReport | null {
  const { body } = report.revision;
  return body.version === SOURCE_REPORT_VERSION && report.engine
    ? {
        choices: body.engine,
        source: report.engine.source,
        stood: report.engine.stood,
      }
    : null;
}

/** The days a report asks for beside its own choice, or null. */
export const daysAskedBy = (choices: SourceReportChoices): number | null => {
  for (const one of choices.keep)
    if (one.kind === 'withinDays') return one.days;
  return null;
};
const isDay = (text: string) =>
  /^\d{4}-\d{2}-\d{2}$/u.test(text) &&
  Number.isFinite(Date.parse(text)) &&
  new Date(text).toISOString().slice(0, 10) === text;

/** What the reader asked, checked; null when it is no days or no number. */
export function sourceReportAsk(
  { choices, source }: SourceReport,
  parameters: Readonly<Record<string, unknown>>,
): {
  readonly from?: string;
  readonly through?: string;
  readonly days: number | null;
} | null {
  const own = daysAskedBy(choices);
  const allowed = new Set([
    ...(hasPeriod(source, choices) ? ['from', 'through'] : []),
    ...(own === null ? [] : ['days']),
  ]);
  for (const [name, value] of Object.entries(parameters))
    if (!allowed.has(name) || typeof value !== 'string') return null;
  const { from, through, days } = parameters as Record<
    string,
    string | undefined
  >;
  if ([from, through].some((day) => day !== undefined && !isDay(day)))
    return null;
  if (from !== undefined && through !== undefined && from > through)
    return null;
  if (days !== undefined && (!/^\d{1,4}$/u.test(days) || Number(days) > 3650))
    return null;
  return {
    ...(from !== undefined && { from }),
    ...(through !== undefined && { through }),
    days: days === undefined ? own : Number(days),
  };
}

const KIND_WORDS = {
  line: 'Line',
  sum: 'Sum',
  own: 'Line',
  rest: 'Not sorted',
  total: 'Total',
  group: 'Row',
} as const;

/** The report as a file: every figure of the page, one row for each. */
export function sourceReportCsv(
  { choices, source }: SourceReport,
  page: SourceReportPage,
  company: string,
): string {
  const label = (id: string) => sourceColumn(source, id).label;
  const names =
    choices.rows.kind === 'by'
      ? choices.rows.columns.map((c) => c.label ?? label(c.columnId))
      : ['Line'];
  const header = [
    'Row',
    'Company',
    'From',
    'Through',
    ...names,
    ...choices.figures.flatMap((f) => [
      f.label,
      `${f.label}: currency or unit`,
      `${f.label}: rows not known`,
    ]),
  ];
  const at = (period: SourcePeriod | undefined) => [
    period?.from ?? '',
    period?.through ?? page.today,
  ];
  const numeric = (text: string) => ({ text, numeric: true });
  const cells = (row: SourceReportRow, index: number) => {
    // A figure in two currencies takes two rows; nothing is added together.
    const deep = Math.max(
      1,
      ...row.cells[index]!.map((cell) => cell.amounts.length),
    );
    return Array.from({ length: deep }, (_, i) =>
      row.cells[index]!.flatMap((cell) => [
        numeric(
          cell.hidden && !i
            ? 'Not shown to you'
            : (cell.amounts[i]?.value ?? ''),
        ),
        cell.amounts[i]?.per ?? '',
        numeric(i ? '' : String(cell.unknown)),
      ]),
    );
  };
  const text: string[] = [];
  const push = (
    row: readonly (string | { text: string; numeric: boolean })[],
  ) =>
    text.push(
      row
        .map((c) =>
          typeof c === 'string' ? csvCell(c) : csvCell(c.text, c.numeric),
        )
        .join(','),
    );
  push(header);
  const blanks = (count: number) => Array.from({ length: count }, () => '');
  for (const part of page.parts) {
    const width = 4 + names.length + choices.figures.length * 3;
    const periods = page.times.length ? page.times : [undefined];
    periods.forEach((period, index) => {
      for (const row of part.rows) {
        for (const line of cells(row, index))
          push([
            KIND_WORDS[row.kind],
            company,
            ...at(period),
            ...row.keys.map((key) => key ?? ''),
            ...line,
          ]);
        for (const one of row.bundles?.[index]?.listed ?? [])
          push([
            'Not sorted, one by one',
            company,
            one.day ?? '',
            one.day ?? '',
            `${source.bundle ? label(source.bundle.columnId) : ''} ${one.number}`,
            ...blanks(names.length - 1),
            numeric(one.value),
            part.per ?? '',
            ...blanks(width - 6 - names.length),
          ]);
      }
      for (const one of part.balances?.[index] ?? [])
        for (const [name, value] of [
          [choices.balance!.opening, one.opening],
          [choices.balance!.movement, one.movement],
          [choices.balance!.closing, one.closing],
        ] as const)
          push([
            name,
            company,
            ...at(period),
            one.keys?.map((key) => key ?? '').join(' ') ?? '',
            ...blanks(names.length - 1),
            numeric(value),
            part.per ?? '',
            ...blanks(width - 6 - names.length),
          ]);
    });
  }
  return `${text.join('\r\n')}\r\n`;
}
