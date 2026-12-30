/**
 * BOOKS-READ-1: a report that opens on a record, read without its page. Its
 * figures come in the shape every other report is answered in, so that the
 * proof and the question to a colleague know them. It names no report: the form,
 * the tables and the pages are what the report itself says.
 */
import {
  RecordInquirySchema,
  type RecordInquiry,
} from '../../canonical-model/src/read-model-dependencies.js';
import type { ImmutableJsonValue } from '../../runtime/src/request-runtime-view.js';
import {
  BAD_MARK,
  givenSoFar,
  holdMark,
  markText,
  MOVED_ON,
  mostThatFit,
  ReadMarkError,
  readMark,
} from '../../runtime/src/read-mark.js';
import type { SemanticQueryResultEnvelope } from '../../runtime/src/semantic-query-gateway.js';
import {
  askedOf,
  formWords,
  inFormWords,
  placeText,
  reportPlace,
  reportRows,
  tablesGiven,
  WholeAnswerError,
} from './whole-answers.js';

type Bag = Record<string, ImmutableJsonValue>;
/** One read of the report on its record, with these arguments beside it. */
export type AskReport = (args: Bag) => Promise<SemanticQueryResultEnvelope>;

export async function readReport(ask: AskReport, args: Bag) {
  const result = await ask(args);
  const [record] = result.outcome === 'exact' ? result.records : [];
  for (const value of Object.values(record?.values ?? {})) {
    const report = RecordInquirySchema.safeParse(value);
    if (report.success) return { result, record, report: report.data };
  }
  return { result, record, report: null };
}

/** The question was in a wrong shape: the caller shows a right one. */
export class ReportWords extends Error {}

export interface ReportAnswer {
  readonly content: Bag;
  readonly record?: SemanticQueryResultEnvelope['records'][number];
}

/** A report for the words it was asked with, as many rows as fit. */
export async function answerReport(
  ask: AskReport,
  asked: {
    readonly queryId: string;
    readonly recordId: string;
    readonly words: Bag;
    readonly cursor: ImmutableJsonValue | undefined;
    readonly most: number;
    readonly letters: number;
  },
): Promise<ReportAnswer> {
  const { queryId, recordId, words: said, most, letters } = asked;
  // The report's own form, read only where there are words to hold against it.
  const form = Object.keys(said).length
    ? (await readReport(ask, { describe: true })).report?.inputs
    : undefined;
  const { words, unknown } = inFormWords(said, form ?? []);
  const mark = readMark(asked.cursor);
  if (mark && mark.at === undefined) throw new ReadMarkError(BAD_MARK);
  const place = reportPlace(mark?.at);
  const { result, record, report } = await readReport(ask, {
    inquiry: { ...words, ...(place.page && { cursor: place.page }) },
  });
  if (!report) {
    if (form?.length && result.outcome === 'not-found')
      throw new ReportWords(
        `${
          unknown.length
            ? `This report does not know ${unknown.map((one) => `"${one}"`).join(', ')}`
            : 'This report cannot take one of these values, or not all of them together'
        }, so nothing is given. ${formWords(form)} An ID stands with the rows of the report that opens this one ("behind").`,
      );
    return {
      content: {
        queryId,
        outcome: result.outcome,
        records: [],
        ...(result.unsupportedReason && { reason: result.unsupportedReason }),
      },
    };
  }
  const wrong = report.inputs.filter((one) => one.refused);
  if (wrong.length)
    throw new ReportWords(
      `${wrong.map((one) => `"${one.name}" (${one.label}): ${one.refused!}`).join(' ')} ${formWords(report.inputs)}`,
    );
  if (!report.tables.length)
    throw mark
      ? new ReadMarkError(MOVED_ON)
      : new WholeAnswerError(
          `${report.notes.join('. ')}. Nothing is given. ${formWords(report.inputs)}`,
        );
  const page = reportRows(report, place.page !== null);
  const { rows } = page;
  // What was given on the pages before is held by the report's own mark.
  const of = [queryId, recordId, words, place.page];
  if (mark)
    holdMark({ ...mark, place: place.row }, of, rows.slice(0, place.row));
  const lines = report.tables
    .filter(({ paged }) => paged)
    .reduce((sum, table) => sum + table.rows.length, 0);
  const before = mark?.place ?? 0;
  const next = (count: number): string | null => {
    const row = place.row + count;
    if (row < rows.length)
      return markText({
        place: before + count,
        same: givenSoFar(of, rows.slice(0, row)),
        at: placeText({ ...place, row }),
      });
    return report.next === null
      ? null
      : markText({
          place: before + count,
          same: givenSoFar([queryId, recordId, words, report.next], []),
          at: placeText({
            row: 0,
            lines: place.lines + lines,
            page: report.next,
          }),
        });
  };
  const make = (count: number): Bag => {
    const goesOn = next(count);
    return {
      queryId,
      reads: report.title,
      outcome: rows.length ? 'exact' : 'nothing-there',
      recordId,
      inquiry: askedOf(report),
      ...(!mark && {
        sayBesideTheFigures: report.notes,
        ...(report.links && {
          otherWays: report.links as unknown as ImmutableJsonValue,
        }),
      }),
      ...(!mark &&
        report.tables.some((table) => !table.rows.length) && {
          nothingIn: report.tables
            .filter((table) => !table.rows.length)
            .map(({ label }) => label),
        }),
      ...(report.namesOf && { namesOf: report.namesOf }),
      rows: rows.slice(
        place.row,
        place.row + count,
      ) as unknown as ImmutableJsonValue,
      ...((mark ?? goesOn) && { given: tablesGiven(page, place, count) }),
      ...(goesOn && { nextCursor: goesOn }),
    };
  };
  const left = Math.min(most, rows.length - place.row);
  const count = mostThatFit(left, letters, make);
  if (!count && left) {
    const behind = next(1);
    throw new WholeAnswerError(
      `One row of “${report.title}” is too much for one answer, so nothing of it is given.${behind ? ` The cursor "${behind}" goes on behind it.` : ''}`,
    );
  }
  return { content: make(count), ...(record && { record }) };
}

/** The rows of a report asked again as it was, for a proof: all pages up to
 * this many rows. Null: it cannot be asked, or is longer than is read again. */
const PAGES_AGAIN = 40;
export async function reportAgain(
  ask: AskReport,
  inquiry: Bag,
): Promise<ReturnType<typeof reportRows>['rows'] | null> {
  const all: ReturnType<typeof reportRows>['rows'][number][] = [];
  let page: string | null = null;
  for (let n = 0; n < PAGES_AGAIN; n += 1) {
    const { report }: { report: RecordInquiry | null } = await readReport(ask, {
      inquiry: { ...inquiry, ...(page !== null && { cursor: page }) },
    });
    if (!report?.tables.length) return null;
    all.push(...reportRows(report, page !== null).rows);
    if (report.next === null) return all;
    page = report.next;
  }
  return null;
}
