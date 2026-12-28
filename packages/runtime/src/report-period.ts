/**
 * NEW-YEAR-1: the first and the last day of a report, one rule for every report
 * that asks for them. A last day before the first one moves the first to the
 * start of that last day's own book year, and the page says so; a day no report
 * can have is refused where it was typed. It knows no report by name.
 */

/** Whether a text is a day of the calendar, as a date box sends it. */
export const isReportDay = (text: string): boolean =>
  /^\d{4}-\d{2}-\d{2}$/u.test(text) &&
  Number.isFinite(Date.parse(text)) &&
  new Date(text).toISOString().slice(0, 10) === text;

/** The first day of the book year `day` lies in; the year begins in `month`. */
export function bookYearStart(day: string, month: number): string {
  const year =
    Number(day.slice(0, 4)) - (Number(day.slice(5, 7)) < month ? 1 : 0);
  // As the books have it: no day lies before the year 1.
  if (year < 1) return '0001-01-01';
  return `${String(year).padStart(4, '0')}-${String(month).padStart(2, '0')}-01`;
}

/** What the page says when the first day was moved. */
export const firstDayMoved = (
  /** The name of the box the first day stands in. */
  box: string,
  asked: string,
  { from, through }: { readonly from: string; readonly through: string },
): string =>
  `“${box}” was ${asked}, which is after ${through}. It was moved to ${from}, the first day of that book year.`;

export const NO_SUCH_DAY = 'Give a day that exists, for example 2026-12-31.';
export const NO_REPORT_FOR_DAY =
  'There is no report for this day. Choose another one.';
export const DAY_MISSING = 'Give this day too, or leave both empty.';

/** What is wrong with a box that holds a day, or null. */
export const dayRefusal = (typed: string): string | null =>
  typed === '' || isReportDay(typed) ? null : NO_SUCH_DAY;

/** The days of one answer; null: it is no answer about days. */
type DaysOf<T> = (
  answer: T,
) => { readonly from: string; readonly through: string } | null;

/**
 * One report read for the days somebody asked. No answer for them: a first day
 * after the last one moves to where the report opens for that last day, the
 * start of its book year; a day no report can have is named. What is kept from
 * this person has no answer for any day, and that is what is told: null.
 */
export async function forAskedDays<T>(
  asked: {
    readonly from?: string | undefined;
    readonly through?: string | undefined;
  },
  read: (days: typeof asked) => Promise<T | null | undefined>,
  daysOf: DaysOf<T>,
): Promise<
  | {
      readonly answer: T;
      /** Where the first day was moved to. */
      readonly moved?: { readonly from: string; readonly through: string };
    }
  | { readonly refused: 'from' | 'through' }
  | null
> {
  const { from, through } = asked;
  const answer = await read(asked);
  if (answer) return { answer };
  if (from !== undefined) {
    const opened = await read({ through });
    if (opened) {
      const days = daysOf(opened);
      if (!days) return { answer: opened };
      return from > days.through
        ? { answer: opened, moved: days }
        : { refused: 'from' };
    }
  }
  return through !== undefined && (await read({}))
    ? { refused: 'through' }
    : null;
}
