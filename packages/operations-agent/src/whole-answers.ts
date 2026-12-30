/**
 * BOOKS-READ-1: a read of the assistant is whole, or says which part it is. As
 * many rows are given as fit, `given` says which of how many, and `nextCursor`
 * points right behind the last one. What cannot be gone on with is refused.
 * It goes by the shape of an answer and knows no list, report or type.
 */
import { createHash } from 'node:crypto';

import type { RecordInquiry } from '../../canonical-model/src/read-model-dependencies.js';
import type { ImmutableJsonValue } from '../../runtime/src/request-runtime-view.js';
import { isRecord } from './catalog.js';

type Bag = Record<string, ImmutableJsonValue>;

export class WholeAnswerError extends Error {
  override name = 'ToolInputError';
}

/** The most rows of `count` whose answer has no more than `letters`. */
export function mostThatFit(
  count: number,
  letters: number,
  make: (rows: number) => unknown,
): number {
  const fits = (rows: number) => JSON.stringify(make(rows)).length <= letters;
  if (fits(count)) return count;
  let [low, high] = [0, count];
  while (high - low > 1) {
    const half = Math.floor((low + high) / 2);
    if (fits(half)) low = half;
    else high = half;
  }
  return low;
}

export const rowsGiven = (
  before: number,
  rows: number,
  of: number | string,
): string =>
  `${rows ? `${String(before + 1)} to ${String(before + rows)}` : 'none'} of ${String(of)}`;

export const BAD_MARK =
  'This cursor cannot be used here. Give the nextCursor of the last answer exactly as it came, with the same question, or no cursor to begin again.';

/** A mark that is the number of the rows before it. */
export function placeOf(cursor: ImmutableJsonValue | undefined): number {
  if (cursor === undefined || cursor === null || cursor === '') return 0;
  if (typeof cursor !== 'string' || !/^\d{1,9}$/u.test(cursor))
    throw new WholeAnswerError(BAD_MARK);
  return Number(cursor);
}

/** One row that is too much by itself: what to leave out. */
export function tooWide(what: string, values: unknown): WholeAnswerError {
  const largest = Object.entries(isRecord(values) ? values : {})
    .map(([id, value]) => [id, JSON.stringify(value).length] as const)
    .sort((a, b) => b[1] - a[1])
    .slice(0, 5)
    .map(([id, letters]) => `${id} (${String(letters)} letters)`);
  return new WholeAnswerError(
    `${what} is too much for one answer, so nothing of it is given. Name the fields you need in "selection".${largest.length ? ` The largest: ${largest.join(', ')}.` : ''}`,
  );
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
  if (skip > 0 && skip >= total) throw new WholeAnswerError(BAD_MARK);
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
            ...(skip + rows < total && { nextCursor: String(skip + rows) }),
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

/** Where a report goes on: its own page, the place in it, the lines before it,
 * and what must still be the same. */
export interface ReportMark {
  readonly page: string | null;
  readonly skip: number;
  readonly before: number;
  readonly same: string;
}
const sameAs = (value: unknown) =>
  createHash('sha256').update(JSON.stringify(value)).digest('hex').slice(0, 24);
const written = (mark: ReportMark) =>
  Buffer.from(
    JSON.stringify([mark.page, mark.skip, mark.before, mark.same]),
  ).toString('base64url');

export function reportMark(
  cursor: ImmutableJsonValue | undefined,
): ReportMark | null {
  if (cursor === undefined || cursor === null || cursor === '') return null;
  const whole = (value: unknown): value is number =>
    typeof value === 'number' && Number.isSafeInteger(value) && value >= 0;
  try {
    const [page, skip, before, same] = JSON.parse(
      Buffer.from(String(cursor), 'base64url').toString('utf8'),
    ) as unknown[];
    if (
      (page === null || typeof page === 'string') &&
      whole(skip) &&
      whole(before) &&
      typeof same === 'string'
    )
      return { page, skip, before, same };
  } catch {
    // Not one of ours.
  }
  throw new WholeAnswerError(BAD_MARK);
}

/** One row of a report, without its headings; the largest cell is not cut. */
const REPORT_ROW =
  'One row of this report is too much for one answer, so nothing of it is given. Ask for less of it.';

/**
 * As many rows of a report as fit, over all its tables. A table without pages of
 * its own is given with the first of them alone. The figures are given once, as
 * the page writes them.
 */
export function reportPart(
  report: RecordInquiry,
  asked: {
    readonly mark: ReportMark | null;
    /** What the mark is of: another question refuses it. */
    readonly question: unknown;
    readonly most: number;
    readonly letters: number;
    readonly wrap: (report: ImmutableJsonValue, more: Bag) => unknown;
  },
): ImmutableJsonValue {
  const { mark, question } = asked;
  const tables = mark?.page
    ? report.tables.filter(({ paged }) => paged)
    : report.tables;
  // Behind a page of its own the report itself refuses books that changed.
  const own = sameAs(question);
  const here = sameAs([question, tables]);
  const skip = mark?.skip ?? 0;
  const total = rowsIn(tables);
  if (mark && (mark.same !== (skip ? here : own) || (skip && skip >= total)))
    throw new WholeAnswerError(
      'The question or the books behind this cursor are not the same any more. Ask again without a cursor, and use nothing of the parts before.',
    );
  const before = mark?.before ?? 0;
  const paged = tables.reduce(
    (sum, { paged: more, rows }) => sum + (more ? rows.length : 0),
    0,
  );
  const make = (count: number) => {
    const parts = windowOf(tables, skip, count);
    const next: ReportMark | null =
      skip + count < total
        ? { page: mark?.page ?? null, skip: skip + count, before, same: here }
        : report.next
          ? { page: report.next, skip: 0, before: before + paged, same: own }
          : null;
    const { title, inputs, notes, links, keep } = report;
    return asked.wrap(
      {
        title,
        inputs,
        ...(mark
          ? {}
          : { notes, ...(links && { links }), ...(keep && { keep }) }),
        tables: parts.map(({ at, from, to }) => {
          const { label, columns, rows } = tables[at]!;
          return { label, columns, rows: rows.slice(from, to) };
        }),
      } as unknown as ImmutableJsonValue,
      next || mark
        ? {
            given: parts
              .filter(({ from, to }) => to > from)
              .map(({ at, from, to }) => {
                const { label, paged: more, rows } = tables[at]!;
                const passed = more ? before : 0;
                const known = passed + rows.length;
                return `${label}: ${rowsGiven(
                  passed + from,
                  to - from,
                  more && report.next ? `more than ${String(known)}` : known,
                )}`;
              }),
            ...(next && { nextCursor: written(next) }),
          }
        : {},
    );
  };
  const left = Math.min(asked.most, total - skip);
  const rows = mostThatFit(left, asked.letters, make);
  if (!rows && left) throw new WholeAnswerError(REPORT_ROW);
  return make(rows) as ImmutableJsonValue;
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
