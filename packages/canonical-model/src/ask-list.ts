/**
 * BOOKS-EASE-1: a question that is answered out of a list: finding one by a few
 * letters of what it is called, and what is ticked, with its count and sum. It
 * knows no list, no question and no page.
 */
import { totalWords } from './amount-totals.js';

/** One thing that can be picked, as a person reads it. */
export interface Pickable {
  readonly id: string;
  readonly label: string;
  /** What tells two of one name apart, or what stands beside it. */
  readonly detail?: string;
  readonly amount?: { readonly value: string; readonly currency: string };
}

/** More than this is not read through in a menu: a person types letters. One
 * number for a question of a button and for a field of a record's form. */
export const MENU_MOST = 5;
/** The most rows of a list a form carries. Above it none is sent along: a person types
 * letters, and the server finds what has them. */
export const MOST_SENT = 500;

const plain = (text: string) =>
  text
    .normalize('NFKD')
    .replace(/\p{M}/gu, '')
    .toLowerCase()
    .replace(/\s+/gu, ' ')
    .trim();
/** A number whose name beside it begins with that number is read once. */
export const pickWords = ({ label, detail }: Pickable): string =>
  detail?.startsWith(`${label} `)
    ? detail
    : detail
      ? `${label}, ${detail}`
      : label;

/** What the box holds for one: its name, and more where the name is not its own. */
export const boxWords = (one: Pickable, all: readonly Pickable[]): string =>
  all.some(
    ({ id, label }) => id !== one.id && plain(label) === plain(one.label),
  )
    ? pickWords(one)
    : one.label;

/**
 * Those the typed words mean, in the order of the list: the one that is called
 * exactly so; else those with a word of their name beginning with each of them;
 * else those that hold them anywhere; and only then by what stands beside a name.
 * Only digits are a number: they are looked for among the numbers alone, never in
 * a name that happens to have them, wherever the list has numbers at all.
 */
export function pickedByWords<T extends Pickable>(
  all: readonly T[],
  words: string,
): readonly T[] {
  const typed = plain(words);
  if (!typed) return [];
  const exact = all.filter(
    (one) =>
      one.id === words.trim() ||
      [boxWords(one, all), one.label, pickWords(one)].some(
        (name) => plain(name) === typed,
      ),
  );
  if (exact.length) return exact;
  if (ONLY_DIGITS.test(typed) && all.some((one) => numbersOf(one).length)) {
    const among = (has: (number: string) => boolean) =>
      all.filter((one) => numbersOf(one).some(has));
    for (const found of [
      among((number) => number === typed),
      among((number) => number.startsWith(typed)),
      among((number) => number.includes(typed)),
    ])
      if (found.length) return found;
    return [];
  }
  const parts = typed.split(' ');
  const having = (
    name: (one: T) => string,
    has: (name: string, part: string) => boolean,
  ) =>
    all.filter((one) => {
      const words = plain(name(one));
      return parts.every((part) => has(words, part));
    });
  const begins = (name: string, part: string) =>
    ` ${name}`.includes(` ${part}`);
  const holds = (name: string, part: string) => name.includes(part);
  const called = ({ label }: T) => label;
  for (const found of [
    having(called, begins),
    having(called, holds),
    having(pickWords, holds),
  ])
    if (found.length) return found;
  return [];
}

const ONLY_DIGITS = /^\d+$/u;
const OPAQUE = /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/iu;
/** The numbers one is known by: its own, where that is no ID of the platform,
 * and the one its name begins with, such as 1010 or INV-0012. */
const numbersOf = ({ id, label }: Pickable): readonly string[] =>
  [OPAQUE.test(id) ? '' : id, label].flatMap((name) => {
    const first = plain(name).split(' ')[0]!;
    return /\d/u.test(first) ? [first] : [];
  });
/** The one that is meant and no other; or those a person has to choose from. A
 * number that only begins like the one that was typed is another number: it is
 * offered and never taken. */
export function pickedOne<T extends Pickable>(
  all: readonly T[],
  words: string,
): { readonly one?: T; readonly having: readonly T[] } {
  const having = pickedByWords(all, words);
  const typed = plain(words);
  const [only] = having;
  return having.length === 1 &&
    (!ONLY_DIGITS.test(typed) ||
      !numbersOf(only!).length ||
      numbersOf(only!).includes(typed))
    ? { one: only!, having }
    : { having };
}

/** What is ticked, by its ID: a comma stands between two. */
export const tickedIn = (value: string): readonly string[] => [
  ...new Set(
    value.split(',').flatMap((one) => (one.trim() ? [one.trim()] : [])),
  ),
];

/** How many are ticked and what they come to: one sum for each currency, never
 * one over two. An amount that is not told is said, and no sum hides it. */
export function tickedWords(
  all: readonly Pickable[],
  ticked: readonly string[],
): string {
  const chosen = all.filter(({ id }) => ticked.includes(id));
  if (!chosen.length) return 'Nothing is ticked yet.';
  const amounts = chosen.flatMap(({ amount }) =>
    amount ? [{ value: amount.value, unit: amount.currency, money: true }] : [],
  );
  const count = `${String(chosen.length)} ticked`;
  if (!amounts.length) return `${count}.`;
  const without = chosen.length - amounts.length;
  return `${count}, ${totalWords(amounts)}${without ? `; ${String(without)} of them without an amount` : ''}.`;
}
