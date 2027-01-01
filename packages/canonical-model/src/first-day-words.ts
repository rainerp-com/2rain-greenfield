/**
 * BOOKS-WORDS-1: what is said of the books in a company that keeps none. The one
 * question is asked in `first-day.ts`: has this company a first day of its books,
 * and may this person set them up? Whoever may reads the sentence that sends them
 * there; everybody else reads one that says nothing about books. Each sentence has
 * a code of its own.
 * ADOPT-4: a first day that is still to come is no beginning yet. Until it comes
 * nothing is said of books either; who sets them up reads that it is awaited.
 */
import { buttonNamed, whereButton } from './button-words.js';

export interface FirstDay {
  /** The first day of the books has come. */
  readonly begun: boolean;
  readonly setsUp: boolean;
  /** There is a first day, come or still to come; told to who sets up the books. */
  readonly daySet: boolean;
  /** May read the journal of the company, and so its accounts. */
  readonly readsJournal: boolean;
  /** The day before the first day has come, on which opening amounts are booked;
   * told to who reads the journal they stand in. */
  readonly eve: boolean;
}

const ASK = 'Ask who set it up.';
/** `awaited`: the day is set and still to come; without one `setsUp` says it. */
const WORDS = {
  /** A step that books by a rule of the company. */
  'firstDay.step': {
    setsUp:
      "The company's books have not started: set the books start before taking this step.",
    awaited:
      "The first day of this company's books is still to come. This step can be taken from that day on.",
    others: `This step cannot be done in this company yet. ${ASK}`,
  },
  'firstDay.taxReport': {
    setsUp:
      'This company has not started its books, so there is nothing to compare its bills with. Set the day its books start first.',
    awaited:
      "The first day of this company's books is still to come, so there is nothing to compare its bills with yet.",
    others: `This report cannot be made for this company yet. ${ASK}`,
  },
  'firstDay.taxAccount': {
    setsUp: `The books of this company have not started, so it has no accounts yet. Open the company, choose ${buttonNamed('setBooksStart')}, and come back. ${whereButton('setBooksStart')}`,
    others: `This cannot be chosen for this company yet. ${ASK}`,
  },
} as const satisfies Readonly<
  Record<
    `firstDay.${string}`,
    {
      readonly setsUp: string;
      readonly awaited?: string;
      readonly others: string;
    }
  >
>;
export type FirstDayCode = keyof typeof WORDS;

/** The sentence of a company whose books have not begun, for this person. */
export const firstDayWords = (
  code: FirstDayCode,
  person: (Pick<FirstDay, 'setsUp'> & Partial<Pick<FirstDay, 'daySet'>>) | null,
): string => {
  const words: (typeof WORDS)[FirstDayCode] & { readonly awaited?: string } =
    WORDS[code];
  if (!person?.setsUp) return words.others;
  return (person.daySet && words.awaited) || words.setsUp;
};

/** What is said of the first day at the issue of a paper before it, to who sets up the books; else nothing. */
export const beforeTheFirstDay = (
  { begun, setsUp, daySet }: Pick<FirstDay, 'begun' | 'setsUp' | 'daySet'>,
  /** One of its kind may have sales tax. */
  mayBeTaxed: boolean,
): string =>
  begun || !setsUp || !daySet
    ? ''
    : ` The first day of this company's books is still to come, so this is not booked. From that day on it takes no new money until it is brought into the books.${mayBeTaxed ? ' If sales tax is inside, it stays out of them until your accountant has said how it comes in.' : ''}`;

/** Whether nothing may be said of books here: not begun, and not theirs to set. */
export const booksUnsaid = (day: FirstDay): boolean =>
  !day.begun && !day.setsUp;
