/**
 * BOOKS-REPORT-1: one run of a report over what an engine lists: which days it
 * reads, what it answers, and the same figures as a file. It knows no engine.
 */
import {
  workedOutWords,
  type WorkedOutMark,
} from '../../canonical-model/src/company-code.js';
import type { RegisteredReport } from '../../canonical-model/src/declared-report.js';
import { SOURCE_REPORT_VERSION } from '../../canonical-model/src/source-report.js';
import type { SourceReport } from '../../canonical-model/src/source-report-body.js';
import {
  hasPeriod,
  type SourceReportChoices,
} from '../../canonical-model/src/source-report.js';
import { daysOf } from '../../canonical-model/src/source-condition.js';
import { sourceColumn } from '../../canonical-model/src/source-report-read.js';
import type {
  SourcePeriod,
  SourceReportPart,
  SourceReportRow,
} from '../../canonical-model/src/source-report-read.js';
import { dayCell, figureCell, type FileCell } from './excel-file.js';
import { csvOfCells } from './report-csv-cell.js';
import { isReportDay } from './report-period.js';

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
  /** Day and minute it was read, by the company's clock. */
  readonly made: string;
  /** Whether the reader chose only some answers. */
  readonly chosen: boolean;
  readonly said: readonly string[];
  /** CODE-READ-1: a company's program gave the rows. Its time is no part of
   * what the report says. */
  readonly workedOut?: WorkedOutMark;
  readonly resultDigest: string;
}
/** The choices of a report over a source, or null for every other report. */
export const sourceChoicesOf = (
  report: RegisteredReport,
): SourceReportChoices | null => {
  const { body } = report.revision;
  return body.version === SOURCE_REPORT_VERSION ? body.engine : null;
};

/** The days a report asks for beside its own choice, or null. */
export const daysAskedBy = (choices: SourceReportChoices): number | null =>
  daysOf(choices.keep);
/** Answers one reader may choose at a time. */
const MOST_CHOSEN = 60;
/** What the reader asked, checked; null when it is no days or no number. */
export function sourceReportAsk(
  { choices, source }: SourceReport,
  parameters: Readonly<Record<string, unknown>>,
): {
  readonly from?: string;
  readonly through?: string;
  readonly days: number | null;
  /** The answers chosen, by column. */
  readonly only: ReadonlyMap<string, readonly string[]>;
  /** What the engine is asked for beside the time. */
  readonly also: ReadonlySet<string>;
} | null {
  const own = daysAskedBy(choices);
  const ask = choices.rows.kind === 'by' ? (choices.rows.ask ?? []) : [];
  const many = (name: string): readonly string[] | null => {
    const value = parameters[name];
    const all = value === undefined ? [] : [value].flat();
    return all.length <= MOST_CHOSEN &&
      all.every((one) => typeof one === 'string' && one.length <= 600)
      ? (all as string[])
      : null;
  };
  const only = new Map<string, readonly string[]>();
  for (const [i, columnId] of ask.entries()) {
    const chosen = many(`only${String(i)}`);
    if (!chosen) return null;
    if (chosen.length) only.set(columnId, chosen);
  }
  const also = many('also');
  if (!also?.every((id) => source.asks?.some(({ askId }) => askId === id)))
    return null;
  const allowed = new Set([
    ...(hasPeriod(source, choices) ? ['from', 'through'] : []),
    ...(own === null ? [] : ['days']),
  ]);
  const listed = new Set([
    ...ask.map((_, i) => `only${String(i)}`),
    ...(source.asks?.length ? ['also'] : []),
  ]);
  for (const [name, value] of Object.entries(parameters))
    if (!listed.has(name) && (!allowed.has(name) || typeof value !== 'string'))
      return null;
  const { from, through, days } = parameters as Record<
    string,
    string | undefined
  >;
  // A last day before the first one is no refusal: the run moves the first.
  if ([from, through].some((day) => day !== undefined && !isReportDay(day)))
    return null;
  if (days !== undefined && (!/^\d{1,4}$/u.test(days) || Number(days) > 3650))
    return null;
  return {
    ...(from !== undefined && { from }),
    ...(through !== undefined && { through }),
    days: days === undefined ? own : Number(days),
    only,
    also: new Set(also),
  };
}

/** What stands beside the figures, on the page and in the file. */
export const saidWith = ({ said, chosen, workedOut }: SourceReportPage) => [
  ...(workedOut ? [workedOutWords(workedOut)] : []),
  ...said,
  ...(chosen
    ? ['Only what was chosen is listed; what is said here speaks of all of it.']
    : []),
];
export const ENDS_DISAGREE = 'The start and the movement do not make the end.';

const KIND_WORDS = {
  line: 'Line',
  sum: 'Sum',
  own: 'Line',
  rest: 'Not sorted',
  total: 'Total',
  group: 'Row',
} as const;

/** A period as the page and its files name it. */
export const periodWords = (page: SourceReportPage, at: number) => {
  const period = page.times[at];
  return !period
    ? page.today
    : page.at === 'day'
      ? period.through
      : `${period.from} to ${period.through}`;
};

/** The report as a file: every figure of the page, one row for each. */
export const sourceReportCsv = (
  ...args: Parameters<typeof sourceReportRows>
): string => csvOfCells(sourceReportRows(...args));

/** The same, row by row, with what each value is. */
export function sourceReportRows(
  { choices, source }: SourceReport,
  page: SourceReportPage,
  company: string,
): FileCell[][] {
  const label = (id: string) => sourceColumn(source, id).label;
  const names =
    choices.rows.kind === 'by'
      ? choices.rows.columns.map((c) => c.label ?? label(c.columnId))
      : ['Line'];
  // EXCEL-OUT-1: a key that is a day is a day in the file.
  const dated =
    choices.rows.kind === 'by'
      ? choices.rows.columns.map(
          (c) => sourceColumn(source, c.columnId).value.kind === 'date',
        )
      : [];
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
    dayCell(period?.from ?? null),
    dayCell(period?.through ?? page.today),
  ];
  const cells = (row: SourceReportRow, index: number) => {
    // A figure in two currencies takes two rows; nothing is added together.
    const deep = Math.max(
      1,
      ...row.cells[index]!.map((cell) => cell.amounts.length),
    );
    return Array.from({ length: deep }, (_, i) =>
      row.cells[index]!.flatMap((cell): FileCell[] => [
        cell.hidden && !i
          ? 'Not shown to you'
          : figureCell(cell.amounts[i]?.value ?? null, cell.amounts[i]?.per),
        cell.amounts[i]?.per ?? '',
        figureCell(i ? null : String(cell.unknown)),
      ]),
    );
  };
  const rows: FileCell[][] = [];
  const push = (row: FileCell[]) => rows.push(row);
  push(header);
  const blanks = (count: number) => Array.from({ length: count }, () => '');
  const note = (words: string, period: SourcePeriod | undefined) =>
    push([
      'Note',
      company,
      ...at(period),
      words,
      ...blanks(names.length - 1 + choices.figures.length * 3),
    ]);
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
            ...row.keys.map((key, at) =>
              dated[at] ? dayCell(key) : (key ?? ''),
            ),
            ...line,
          ]);
        for (const one of row.bundles?.[index]?.listed ?? [])
          push([
            'Not sorted, one by one',
            company,
            dayCell(one.day ?? null),
            dayCell(one.day ?? null),
            `${source.together ? label(source.together.columnId) : ''} ${one.number}`,
            ...blanks(names.length - 1),
            figureCell(one.value, part.per),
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
            figureCell(value, part.per),
            part.per ?? '',
            ...blanks(width - 6 - names.length),
          ]);
      if (part.balances?.[index]?.some((one) => !one.ties))
        note(ENDS_DISAGREE, period);
    });
  }
  for (const one of saidWith(page)) note(one, page.times[0]);
  return rows;
}
