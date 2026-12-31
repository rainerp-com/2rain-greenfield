/**
 * BOOKS-READ-1: where a read goes on. One kind of mark for every list, search,
 * source and report that the assistant reads in parts: the number of the rows
 * before it, and a check over the question and exactly those rows. A row that
 * came, went or changed among them, or another question, refuses the mark: else
 * a row would be left out or given twice without a word.
 */
import { createHash } from 'node:crypto';

export interface ReadMark {
  /** The rows that were given before it. */
  readonly place: number;
  readonly same: string;
  /** Where the read itself pages: its own mark. */
  readonly at?: string;
}
export class ReadMarkError extends Error {
  override readonly name = 'ReadMarkError';
}
export const BAD_MARK =
  'This cursor cannot be used here. Give the nextCursor of the last answer exactly as it came, with the same question, or no cursor to begin again.';
export const MOVED_ON =
  'This cursor is of another question, or what was given before it has changed since. Begin again without a cursor, and use nothing of the parts before.';

/** The same words in another order are the same question. (`canonicalize` does
 * this too, but refuses a number with decimals, which a question may hold.) */
const inOrder = (_: string, value: unknown): unknown =>
  typeof value === 'object' && value !== null && !Array.isArray(value)
    ? Object.fromEntries(
        Object.entries(value).sort(([a], [b]) => (a < b ? -1 : 1)),
      )
    : value;
/** The check over a question and the rows that were given of it. */
export const givenSoFar = (
  question: unknown,
  rows: readonly unknown[],
): string =>
  createHash('sha256')
    .update(JSON.stringify([JSON.stringify(question, inOrder), rows]))
    .digest('hex')
    .slice(0, 32);

export const markText = ({ place, same, at }: ReadMark): string =>
  [String(place), same, ...(at === undefined ? [] : [at])].join('.');

export function readMark(cursor: unknown): ReadMark | null {
  if (cursor === undefined || cursor === null || cursor === '') return null;
  const [, place, same, at] =
    /^(\d{1,9})\.([0-9a-f]{32})(?:\.(.+))?$/su.exec(String(cursor)) ?? [];
  if (place === undefined || same === undefined || Number(place) < 1)
    throw new ReadMarkError(BAD_MARK);
  return { place: Number(place), same, ...(at !== undefined && { at }) };
}

/** Refuses a mark that is not of this question and these rows before it. */
export function holdMark(
  mark: ReadMark | null,
  question: unknown,
  before: readonly unknown[],
): void {
  if (
    mark &&
    (before.length !== mark.place || givenSoFar(question, before) !== mark.same)
  )
    throw new ReadMarkError(MOVED_ON);
}

/** The most rows of `count` whose answer has no more than `letters`; 0: not
 * even one. */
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
