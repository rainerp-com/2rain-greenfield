/**
 * BOOKS-READ-1: a read of the assistant is whole, or says which part it is. As
 * many rows are given as fit, `given` says which of how many, and `nextCursor`
 * points right behind the last one. What cannot be gone on with is refused.
 * It goes by the shape of an answer and knows no list, report or type.
 */
import type { RecordInquiry } from '../../canonical-model/src/read-model-dependencies.js';
import type { ImmutableJsonValue } from '../../runtime/src/request-runtime-view.js';
import {
  BAD_MARK,
  mostThatFit,
  ReadMarkError,
} from '../../runtime/src/read-mark.js';
import { isRecord } from './catalog.js';

type Bag = Record<string, ImmutableJsonValue>;

export class WholeAnswerError extends Error {
  override name = 'ToolInputError';
}

export const rowsGiven = (
  before: number,
  rows: number,
  of: number | string,
): string =>
  `${rows ? `${String(before + 1)} to ${String(before + rows)}` : 'none'} of ${String(of)}`;

/** One row that is too much by itself: what to leave out. */
export function tooWide(
  what: string,
  values: unknown,
  /** Where the read goes on behind it. */
  behind?: string,
): WholeAnswerError {
  const largest = Object.entries(isRecord(values) ? values : {})
    .map(([id, value]) => [id, JSON.stringify(value).length] as const)
    .sort((a, b) => b[1] - a[1])
    .slice(0, 5)
    .map(([id, letters]) => `${id} (${String(letters)} letters)`);
  return new WholeAnswerError(
    `${what} is too much for one answer, so nothing of it is given. Name the fields you need in "selection".${behind === undefined ? '' : ` The cursor "${behind}" goes on behind it.`}${largest.length ? ` The largest: ${largest.join(', ')}.` : ''}`,
  );
}

// -------------------------------------------------------------- what was done

/** What a step says beside what it does, the least needed first. */
const DETAILS = [
  'fieldKinds',
  'observed',
  'precondition',
  'readBackQueryId',
  'values',
  'inputs',
  'review',
] as const;
/**
 * A plan, what came of it, or its reading back, in as many letters as there
 * are. Its ID, its yes, what is next and what each step does always stand
 * whole; only details go, for every step alike, and the answer names them.
 * Null: it is no answer of a plan.
 */
export function planThatFits(answer: Bag, letters: number): Bag | null {
  const { steps } = answer;
  if (
    typeof (answer.planId ?? answer.operationSessionId) !== 'string' ||
    !Array.isArray(steps) ||
    !steps.every(isRecord)
  )
    return null;
  let said = answer;
  for (let gone = 1; gone <= DETAILS.length; gone += 1) {
    if (JSON.stringify(said).length <= letters) break;
    const out = new Set<string>(DETAILS.slice(0, gone));
    const left = DETAILS.filter(
      (name) => out.has(name) && steps.some((step) => name in step),
    );
    if (!left.length) continue;
    said = {
      ...answer,
      steps: steps.map((step) =>
        Object.fromEntries(
          Object.entries(step).filter(([name]) => !out.has(name)),
        ),
      ),
      shortened: `Too long for one answer: ${left.join(', ')} of the steps are left out here, and nothing else. The plan itself is whole; to see values, read the records.`,
    };
  }
  return said;
}

// ------------------------------------------------------------ several tables

/** Rows under one heading; all headings of an answer are read as one row. */
interface Section {
  readonly rows: readonly unknown[];
}
/** What `count` rows from `skip` on are, by the number of their section. */
function windowOf(sections: readonly Section[], skip: number, count: number) {
  const parts: { at: number; from: number; to: number }[] = [];
  let before = 0;
  sections.forEach(({ rows }, at) => {
    const from = Math.max(0, skip - before);
    const to = Math.min(rows.length, skip + count - before);
    // One without rows is said once, with the first.
    if (to > from || (!rows.length && skip === 0))
      parts.push({ at, from, to: Math.max(from, to) });
    before += rows.length;
  });
  return parts;
}
const rowsIn = (sections: readonly Section[]) =>
  sections.reduce((sum, { rows }) => sum + rows.length, 0);

/**
 * One thing with lists in it (a contract): its lists are given row by row, and
 * all else with the first. Null: not even that fits.
 */
export function partOf(
  whole: Bag,
  skip: number,
  letters: number,
  mark: (place: number) => string,
  wrap: (part: Bag, more: Bag) => unknown,
): Bag | null {
  const lists = Object.entries(whole).flatMap(([key, value]) =>
    Array.isArray(value) ? [{ key, rows: value as ImmutableJsonValue[] }] : [],
  );
  const single = Object.fromEntries(
    Object.entries(whole).filter(
      ([key, value]) =>
        !Array.isArray(value) &&
        (skip === 0 || ['operationId', 'queryId', 'id'].includes(key)),
    ),
  );
  const total = rowsIn(lists);
  if (skip > 0 && skip >= total) throw new ReadMarkError(BAD_MARK);
  const make = (rows: number) => {
    const parts = windowOf(lists, skip, rows);
    return wrap(
      {
        ...single,
        ...Object.fromEntries(
          parts.map(({ at, from, to }) => [
            lists[at]!.key,
            lists[at]!.rows.slice(from, to),
          ]),
        ),
      },
      skip > 0 || rows < total
        ? {
            given: parts
              .filter(({ to, from }) => to > from)
              .map(
                ({ at, from, to }) =>
                  `${lists[at]!.key} ${rowsGiven(from, to - from, lists[at]!.rows.length)}`,
              ),
            ...(skip + rows < total && { nextCursor: mark(skip + rows) }),
          }
        : {},
    );
  };
  const rows = mostThatFit(total - skip, letters, make);
  const part = make(rows) as Bag;
  return (rows > 0 || total === skip) && JSON.stringify(part).length <= letters
    ? part
    : null;
}

// ------------------------------------------------------- a report of a record

/** One row of a report for a reader without its page: its words by the names of
 * the columns, its figures with their currency, and what opens it. */
interface ReportRow {
  readonly table: string;
  readonly row: Readonly<Record<string, string>>;
  readonly figures: Readonly<Record<string, string>>;
  /** Which record it was booked for, as far as this person may see it. */
  readonly record?: string;
  /** What asks for the rows behind a figure: `inquiry` of that report. */
  readonly behind?: ImmutableJsonValue;
}
export interface ReportRows {
  /** The rows of this page of it, over all its tables. */
  readonly rows: readonly ReportRow[];
  /** For each: its number in its own table on this page, and how many of that
   * table are known by now; `more`: the table goes on. */
  readonly places: readonly {
    readonly at: number;
    readonly of: number;
    readonly more: boolean;
  }[];
}
const EMPTY = new Set(['', '—']);
/** All rows of all tables; behind its first page only of those that go on. */
export function reportRows(report: RecordInquiry, later: boolean): ReportRows {
  const rows: ReportRow[] = [];
  const places: ReportRows['places'][number][] = [];
  for (const table of report.tables) {
    if (later && !table.paged) continue;
    const { label, columns, figures: held } = table;
    const money = new Set(held?.columns);
    table.rows.forEach(({ cells, drill, drills = [] }, at) => {
      const currency =
        typeof held?.currency === 'number'
          ? (cells[held.currency] ?? '')
          : (held?.currency ?? '');
      const named = columns.map(
        (name, i) => [name, cells[i] ?? '', i] as const,
      );
      const said = named.filter(([, cell]) => !EMPTY.has(cell));
      const opens = [...(drill ? [drill] : []), ...drills];
      rows.push({
        table: label,
        row: Object.fromEntries(
          said.flatMap(([name, cell, i]) =>
            money.has(i) || i === held?.record ? [] : [[name, cell]],
          ),
        ),
        figures: Object.fromEntries(
          said.flatMap(([name, cell, i]) =>
            money.has(i)
              ? [
                  [
                    name,
                    currency && /^-?\d/u.test(cell)
                      ? `${cell} ${currency}`
                      : cell,
                  ],
                ]
              : [],
          ),
        ),
        ...(held?.record !== undefined &&
          !EMPTY.has(cells[held.record] ?? '') && {
            record: cells[held.record]!,
          }),
        ...(opens.length && {
          behind: Object.fromEntries(
            opens.map(({ column, queryId, parameters }) => [
              columns[column] ?? String(column),
              { queryId, inquiry: parameters },
            ]),
          ),
        }),
      });
      places.push({
        at,
        of: table.rows.length,
        more: table.paged === true && report.next !== null,
      });
    });
  }
  return { rows, places };
}

/** The question a report answered, days filled in, to ask it again. */
export const askedOf = ({ inputs, keep }: RecordInquiry): Bag => ({
  ...keep,
  ...Object.fromEntries(
    inputs.filter(({ value }) => value).map(({ name, value }) => [name, value]),
  ),
});

/** Of a mark in a report: the row on its page, the lines of the pages before,
 * and its own mark of the page. */
export interface ReportPlace {
  readonly row: number;
  readonly lines: number;
  readonly page: string | null;
}
export const placeText = ({ row, lines, page }: ReportPlace): string =>
  `${String(row)}.${String(lines)}.${page ?? ''}`;
export function reportPlace(at: string | undefined): ReportPlace {
  if (at === undefined) return { row: 0, lines: 0, page: null };
  const [, row, lines, page] = /^(\d{1,9})\.(\d{1,9})\.(.*)$/su.exec(at) ?? [];
  if (row === undefined) throw new ReadMarkError(BAD_MARK);
  return { row: Number(row), lines: Number(lines), page: page || null };
}

/** Which rows of which table an answer gives, table by table. */
export function tablesGiven(
  { rows, places }: ReportRows,
  { row: skip, lines }: ReportPlace,
  count: number,
): string[] {
  const given = new Map<string, { from: number; n: number; of: string }>();
  for (let i = skip; i < skip + count; i += 1) {
    const { at, of, more } = places[i]!;
    // Behind the first page only a table that goes on has lines before it.
    const passed = lines;
    const one = given.get(rows[i]!.table) ?? {
      from: passed + at,
      n: 0,
      of: `${more ? 'more than ' : ''}${String(passed + of)}`,
    };
    given.set(rows[i]!.table, { ...one, n: one.n + 1 });
  }
  return [...given].map(
    ([table, { from, n, of }]) => `${table}: ${rowsGiven(from, n, of)}`,
  );
}

/** The words of a report as its own form has them: by name, or by what stands
 * over the box. A word that is not there stays as it was said. */
export function inFormWords(
  words: Bag,
  form: RecordInquiry['inputs'],
): { readonly words: Bag; readonly unknown: readonly string[] } {
  const plain = (text: string) => text.toLowerCase().replace(/[^\p{L}]/gu, '');
  const said: Bag = {};
  const unknown: string[] = [];
  for (const [word, value] of Object.entries(words)) {
    const box =
      form.find(({ name }) => name === word) ??
      form.find(({ name, label }) =>
        [name, label].some((one) => plain(one) === plain(word)),
      );
    if (!box) unknown.push(word);
    const name = box?.name ?? word;
    if (Object.hasOwn(said, name) && said[name] !== value)
      throw new WholeAnswerError(
        `"${word}" is said twice, with two values. Say it once.`,
      );
    said[name] = value;
  }
  return { words: said, unknown };
}

const KINDS = { date: 'YYYY-MM-DD', text: 'text', checkbox: '"yes"' } as const;
/** What a report takes, from its own form. */
export const formWords = (form: RecordInquiry['inputs']): string =>
  `This report takes in "inquiry": ${form.map(({ name, label, type }) => `"${name}" (${label}, ${KINDS[type]})`).join(', ')}. All may be left out.`;
