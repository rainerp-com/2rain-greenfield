/**
 * BANK-RULES-1: what two rows that a person booked the same way have in common, as
 * a condition of a rule. Fixed code: it compares words, amounts and days, and says
 * nothing where nothing tells them from any other row. It knows no source by name.
 */
import { plainWords } from './condition.js';
import type { RowDirection } from './row-rule.js';

export interface LearntRow {
  readonly day: string | null;
  /** With its sign; null where such a row has no amount. */
  readonly cents: bigint | null;
  readonly currency: string | null;
  /** The texts a person knows it by, by their column. */
  readonly texts: Readonly<Record<string, string>>;
}
export interface LearntCondition {
  readonly words: { readonly columnId: string; readonly words: string };
  readonly direction?: RowDirection;
  readonly currency?: string;
  /** Only where it was the same each time; without its sign. */
  readonly cents?: bigint;
  /** Where all lie in one week of their month: the 1st to the 7th, and on. */
  readonly days?: { readonly first: number; readonly last: number };
  /** Each was in a month of its own. */
  readonly once?: 'month';
}

const WORDS_MOST = 100;
const lettersOf = (text: string) => text.replace(/[^\p{L}]/gu, '').length;
/** The longest run of whole words, in order, that stands in every text. Numbers
 * at its ends are left off: a date or a reference is another one next time. */
function commonWords(texts: readonly string[]): string | null {
  const [first = '', ...others] = texts.map(plainWords);
  const words = first.split(' ').filter(Boolean);
  let best = '';
  for (let from = 0; from < words.length; from += 1)
    for (let to = from + 1; to <= words.length; to += 1) {
      if ([words[from]!, words[to - 1]!].some((one) => /^\d+$/u.test(one)))
        continue;
      const run = words.slice(from, to).join(' ');
      if (run.length > WORDS_MOST) break;
      if (!others.every((one) => ` ${one} `.includes(` ${run} `))) break;
      if (lettersOf(run) > lettersOf(best)) best = run;
    }
  // One small word of many tells nothing: more than half of the shortest text.
  const least = Math.min(...[first, ...others].map(lettersOf));
  if (lettersOf(best) < 3 || lettersOf(best) * 2 <= least) return null;
  // As it stands in the text, where that says the same words.
  const large = best.toUpperCase();
  return texts.every((one) => one === one.toUpperCase()) &&
    plainWords(large) === best
    ? large
    : best;
}

/** The week of its month, as people count: 1 to 7, 8 to 14, 15 to 21, the rest. */
const weekOf = (day: number) => Math.min(Math.floor((day - 1) / 7), 3);

/** Null: they have nothing in common that a rule could go by. */
export function learnCondition(
  rows: readonly LearntRow[],
): LearntCondition | null {
  const [one] = rows;
  if (!one || rows.length < 2) return null;
  const same = <T>(of: (row: LearntRow) => T): boolean =>
    rows.every((row) => of(row) === of(one));
  if (
    !same(({ currency }) => currency) ||
    !same(({ cents }) => (cents === null ? null : cents < 0n))
  )
    return null;
  const words = Object.keys(one.texts)
    .flatMap((columnId) => {
      const found = commonWords(rows.map(({ texts }) => texts[columnId] ?? ''));
      return found === null ? [] : [{ columnId, words: found }];
    })
    .sort((a, b) => lettersOf(b.words) - lettersOf(a.words))[0];
  if (!words) return null;
  const days = rows.flatMap(({ day }) => (day === null ? [] : [day]));
  const months =
    days.length === rows.length &&
    new Set(days.map((day) => day.slice(0, 7))).size === rows.length;
  const weeks = new Set(days.map((day) => weekOf(Number(day.slice(8, 10)))));
  const [week = 0] = weeks;
  return {
    words,
    ...(one.cents !== null && {
      direction: one.cents < 0n ? ('out' as const) : ('in' as const),
      ...(one.currency !== null && { currency: one.currency }),
      ...(one.currency !== null &&
        same(({ cents }) => cents) && {
          cents: one.cents < 0n ? -one.cents : one.cents,
        }),
    }),
    ...(months &&
      weeks.size === 1 && {
        days: { first: week * 7 + 1, last: week === 3 ? 31 : week * 7 + 7 },
      }),
    ...(months && { once: 'month' as const }),
  };
}
