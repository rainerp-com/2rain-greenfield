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
  asksTime,
  type SourceReportChoices,
} from '../../canonical-model/src/source-report.js';
import { daysOf } from '../../canonical-model/src/source-condition.js';
import { sourceColumn } from '../../canonical-model/src/source-report-read.js';
import type {
  SourcePeriod,
  SourceReportPart,
  SourceReportRow,
} from '../../canonical-model/src/source-report-read.js';
import type { SourceBeside } from '../../canonical-model/src/source-beside.js';
import type { SourceExplained } from '../../canonical-model/src/source-explain.js';
import {
  besideColumns,
  type BesideCell,
  type BesidePair,
  type BesidePart,
  type Side,
} from '../../canonical-model/src/source-beside-read.js';
import { dayCell, figureCell, type FileCell } from './excel-file.js';
import { csvOfCells } from './report-csv-cell.js';
import { isReportDay } from './report-period.js';

/** REPORT-TWO-1: the figure a person opened, with where its page starts. */
export interface AskedFigure {
  readonly side: Side;
  readonly pair: number;
  readonly keys: readonly (string | null)[] | null;
  /** Of a row that stands apart from the other side, else empty. */
  readonly apart: string;
  readonly from: number;
}
/** Rows behind a figure that stand on one page. */
export const OPENED_ROWS = 50;
export interface OpenedFigureRows {
  readonly at: AskedFigure;
  readonly columns: readonly string[];
  readonly rows: readonly {
    readonly record: string | null;
    readonly cells: readonly (string | null)[];
    readonly value: string | null;
    readonly per: string | null;
  }[];
  readonly all: number;
  readonly sums: readonly {
    readonly per: string | null;
    readonly value: string;
  }[];
}

export interface SourceReportPage {
  readonly kind: 'source';
  readonly parts: readonly SourceReportPart[];
  /** REPORT-TWO-1: instead of the parts, for a report with two sides. */
  readonly beside?: BesidePart & {
    /** Sides of which this person is not shown everything. */
    readonly partly: readonly Side[];
    /** Null: every row stands here. */
    readonly differs: SourceBeside['differs'] | null;
  };
  readonly opened?: OpenedFigureRows;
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
  /** EXPLAIN-1: the lines over their limit, taken apart. */
  readonly explained?: SourceExplained;
  /** Only the changes were asked for: the report stands on its own page. */
  readonly changedOnly?: true;
  readonly resultDigest: string;
}
/** The choices of a report over a source, or null for every other report. */
export const sourceChoicesOf = (
  report: RegisteredReport,
): SourceReportChoices | null => {
  const { body } = report.revision;
  return body.version === SOURCE_REPORT_VERSION ? body.engine : null;
};

/** Whether what changed can be asked for by itself. Of two lists each is read
 * twice whatever is asked, so nothing would be won. */
export const changesAlone = ({ explain, beside }: SourceReportChoices) =>
  explain !== undefined && beside === undefined;

/** The days a report asks for beside its own choice, or null. */
export const daysAskedBy = (choices: SourceReportChoices): number | null =>
  daysOf(choices.keep);
/** TAX-BOXES-1: the named line whose rows are asked for. */
export const askedLine = (
  parameters: Readonly<Record<string, unknown>> | undefined,
): string | undefined =>
  typeof parameters?.line === 'string' ? parameters.line : undefined;
/** Answers one reader may choose at a time. */
const MOST_CHOSEN = 60;
/** What the reader asked, checked; null when it is no days or no number. */
export function sourceReportAsk(
  { choices, source, theirs, behind }: SourceReport,
  parameters: Readonly<Record<string, unknown>>,
): {
  readonly from?: string;
  readonly through?: string;
  readonly days: number | null;
  /** The answers chosen, by column. */
  readonly only: ReadonlyMap<string, readonly string[]>;
  /** What the engine is asked for beside the time. */
  readonly also: ReadonlySet<string>;
  /** REPORT-TWO-1: rows that differ by more than this, or all of them. */
  readonly more: string | null;
  readonly open: AskedFigure | null;
  /** EXPLAIN-1: only what changed, on a page of its own. */
  readonly changed: boolean;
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
  if (
    !also?.every((id) =>
      [source, theirs].some((of) =>
        of?.asks?.some(({ askId }) => askId === id),
      ),
    )
  )
    return null;
  const allowed = new Set([
    ...(asksTime({ choices, source, theirs }) ? ['from', 'through'] : []),
    ...(own === null ? [] : ['days']),
    ...(choices.beside ? ['open', 'openFrom'] : []),
    ...(choices.beside?.differs ? ['more'] : []),
    ...(behind ? ['line'] : []),
    ...(changesAlone(choices) ? ['changed'] : []),
  ]);
  const listed = new Set([
    ...ask.map((_, i) => `only${String(i)}`),
    ...(source.asks?.length || theirs?.asks?.length ? ['also'] : []),
  ]);
  for (const [name, value] of Object.entries(parameters))
    if (!listed.has(name) && (!allowed.has(name) || typeof value !== 'string'))
      return null;
  const { from, through, days, more } = parameters as Record<
    string,
    string | undefined
  >;
  // A last day before the first one is no refusal: the run moves the first.
  if ([from, through].some((day) => day !== undefined && !isReportDay(day)))
    return null;
  if (days !== undefined && (!/^\d{1,4}$/u.test(days) || Number(days) > 3650))
    return null;
  if (
    more !== undefined &&
    more !== 'all' &&
    !/^\d{1,15}(\.\d{1,6})?$/u.test(more)
  )
    return null;
  const open = askedFigure(choices, parameters);
  if (open === undefined) return null;
  return {
    more: more ?? null,
    changed: parameters.changed !== undefined,
    open,
    ...(from !== undefined && { from }),
    ...(through !== undefined && { through }),
    days: days === undefined ? own : Number(days),
    only,
    also: new Set(also),
  };
}

/** The figure an address names; null: none; undefined: none there is. */
function askedFigure(
  { figures, rows }: SourceReportChoices,
  { open, openFrom }: Readonly<Record<string, unknown>>,
): AskedFigure | null | undefined {
  if (open === undefined) return null;
  const from = Number(openFrom ?? '0');
  if (!Number.isSafeInteger(from) || from < 0 || from > 100_000)
    return undefined;
  let asked: unknown;
  try {
    asked = JSON.parse(String(open));
  } catch {
    return undefined;
  }
  if (!Array.isArray(asked) || asked.length !== 4) return undefined;
  const [side, pair, keys, apart] = asked as unknown[];
  const width = rows.kind === 'by' ? rows.columns.length : 0;
  return (side === 'ours' || side === 'theirs') &&
    typeof pair === 'number' &&
    figures[pair] !== undefined &&
    typeof apart === 'string' &&
    apart.length <= 600 &&
    (keys === null ||
      (Array.isArray(keys) &&
        keys.length === width &&
        keys.every(
          (key) =>
            key === null || (typeof key === 'string' && key.length <= 600),
        )))
    ? { side, pair, keys: keys as (string | null)[] | null, apart, from }
    : undefined;
}
/** How an address names a figure. */
export const figureAsked = ({
  side,
  pair,
  keys,
  apart,
}: Omit<AskedFigure, 'from'>): string =>
  JSON.stringify([side, pair, keys, apart]);

/** Why a cell has no figure, for the page and for the file. */
export function noFigureWords(
  { none, pers, called }: BesideCell,
  { ours, theirs }: Pick<SourceBeside, 'ours' | 'theirs'>,
): string {
  switch (none) {
    case 'notThere':
      return 'Not there';
    case 'notShown':
      return 'Not known: not everything is shown to you';
    case 'hidden':
      return 'Not shown to you';
    case 'unknown':
      return 'Not known';
    case 'units':
      return `${(pers ?? []).join(' and ')} are not subtracted`;
    case 'nothing':
      return 'Of nothing there is no percent';
    case 'oneSide':
      return `Not in both “${ours}” and “${theirs}”`;
    case 'partly':
      return 'Not worked out';
    case 'apart':
      return 'Not set against this row';
    case 'empty':
      return 'Nothing says which row this is on the other side';
    case 'several':
      return `${[
        [called?.ours ?? 0, ours] as const,
        [called?.theirs ?? 0, theirs] as const,
      ]
        .filter(([count]) => count > 1)
        .map(([count, name]) => `${String(count)} of “${name}”`)
        .join(
          ' and ',
        )} are called “${called?.word ?? ''}”; let them meet by the code`;
    default:
      return '';
  }
}

/** How many rows are on one side only: their amounts count in the totals. */
export function besideCountWords(
  { rows, figures, beside }: SourceReportChoices,
  { count, shown, partly, without }: NonNullable<SourceReportPage['beside']>,
): string[] {
  if (!beside || rows.kind !== 'by') return [];
  const { ours, theirs, pairs } = beside;
  const many = (n: number) => `${String(n)} ${n === 1 ? 'row' : 'rows'}`;
  return [
    ...(shown < count.all
      ? [
          `${many(shown)} of ${String(count.all)} ${shown === 1 ? 'is' : 'are'} shown: what differs, what is on one side only and what cannot be compared. The totals are of all of them.`,
        ]
      : []),
    // What a person is not shown all of may be there all the same.
    ...(partly.length || (!count.onlyOurs && !count.onlyTheirs)
      ? []
      : [
          `${many(count.onlyOurs)} only in “${ours}” and ${String(count.onlyTheirs)} only in “${theirs}”; what they hold counts in the totals.`,
        ]),
    ...(count.apart
      ? [
          `${many(count.apart)} cannot be set against the other side, and each says why; what they hold counts in the totals.`,
        ]
      : []),
    ...rows.columns.flatMap(({ none }, column) => {
      const said = without.filter((one) => one.column === column);
      return said.length
        ? [
            `${none ?? ''}: ${said
              .map(
                ({ side, pair, per, value, share }) =>
                  `${side === 'ours' ? figures[pair]!.label : pairs[pair]!.label} ${value}${per ? ` ${per}` : ''}${share === null ? '' : `, ${share} % of it`}`,
              )
              .join(
                '; ',
              )}. So a row is not yet the whole of what belongs to it.`,
          ]
        : [];
    }),
  ];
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

/** A report with two sides as a file: a line for each row and, where a figure
 * stands in two currencies, one for each of them. */
function besideRows(
  { choices, source }: SourceReport,
  page: SourceReportPage,
  part: NonNullable<SourceReportPage['beside']>,
  company: string,
): FileCell[][] {
  const { rows, beside, total } = choices;
  if (rows.kind !== 'by' || !beside) return [];
  const columns = besideColumns(choices);
  const names = rows.columns.map(
    (c) => c.label ?? sourceColumn(source, c.columnId).label,
  );
  const [period] = page.times;
  const at = [
    company,
    dayCell(period?.from ?? null),
    dayCell(period?.through ?? page.today),
  ];
  const dated = rows.columns.map(
    (c) => sourceColumn(source, c.columnId).value.kind === 'date',
  );
  const lines: FileCell[][] = [
    [
      ...['Row', 'Company', 'From', 'Through'],
      ...names,
      ...columns.flatMap(({ label, of }) => [
        label,
        `${label}: ${of === 'ofOurs' || of === 'ofTheirs' ? 'percent of' : 'currency or unit'}`,
        `${label}: note`,
      ]),
    ],
  ];
  const add = (
    kind: string,
    keys: readonly FileCell[],
    pairs: readonly BesidePair[],
  ) => {
    const cells = columns.map(({ of, pair }) => pairs[pair]![of]);
    const deep = Math.max(1, ...cells.map((one) => one.amounts.length));
    for (let i = 0; i < deep; i += 1)
      lines.push([
        kind,
        ...at,
        ...keys,
        ...cells.flatMap((one, index): FileCell[] => [
          figureCell(
            one.amounts[i]?.value ?? null,
            /^of(?:Ours|Theirs)$/u.test(columns[index]!.of)
              ? null
              : one.amounts[i]?.per,
          ),
          one.amounts[i]?.per ?? '',
          i
            ? ''
            : one.unknown
              ? `${String(one.unknown)} not known`
              : noFigureWords(one, beside),
        ]),
      ]);
  };
  for (const row of part.rows)
    add(
      'Row',
      row.keys.map((key, i) => (dated[i] ? dayCell(key) : (key ?? ''))),
      row.pairs,
    );
  if (part.total)
    add(
      'Total',
      names.map((_, i) => (i ? '' : (total ?? ''))),
      part.total,
    );
  for (const one of [...saidWith(page), ...besideCountWords(choices, part)])
    lines.push([
      'Note',
      ...at,
      one,
      ...Array.from(
        { length: names.length - 1 + columns.length * 3 },
        () => '',
      ),
    ]);
  return lines;
}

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
  engine: SourceReport,
  page: SourceReportPage,
  company: string,
): FileCell[][] {
  if (page.beside) return besideRows(engine, page, page.beside, company);
  const { choices, source } = engine;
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
            `${source.together ? (source.together.named ?? label(source.together.columnId)) : ''} ${one.number}`,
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
