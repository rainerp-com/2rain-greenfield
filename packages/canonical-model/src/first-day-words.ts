/**
 * BOOKS-WORDS-1: what is said of the books in a company that keeps none. The one
 * question is asked in `first-day.ts`: has this company a first day of its books,
 * and may this person set them up? Whoever may reads the sentence that sends them
 * there; everybody else reads one that says nothing about books. Each sentence has
 * a code of its own.
 */
import { buttonNamed, whereButton } from './button-words.js';

export interface FirstDay {
  /** The company has a first day, also one that is still to come. */
  readonly begun: boolean;
  readonly setsUp: boolean;
  /** May read the journal of the company, and so its accounts. */
  readonly readsJournal: boolean;
}

const ASK = 'Ask who set it up.';
const WORDS = {
  /** A step that books by a rule of the company. */
  'firstDay.step': {
    setsUp:
      "The company's books have not started: set the books start before taking this step.",
    others: `This step cannot be done in this company yet. ${ASK}`,
  },
  'firstDay.taxReport': {
    setsUp:
      'This company has not started its books, so there is nothing to compare its bills with. Set the day its books start first.',
    others: `This report cannot be made for this company yet. ${ASK}`,
  },
  'firstDay.taxAccount': {
    setsUp: `The books of this company have not started, so it has no accounts yet. Open the company, choose ${buttonNamed('setBooksStart')}, and come back. ${whereButton('setBooksStart')}`,
    others: `This cannot be chosen for this company yet. ${ASK}`,
  },
} as const satisfies Readonly<
  Record<`firstDay.${string}`, Readonly<Record<'setsUp' | 'others', string>>>
>;
export type FirstDayCode = keyof typeof WORDS;

/** The sentence of a company without a first day, for this person. */
export const firstDayWords = (
  code: FirstDayCode,
  person: Pick<FirstDay, 'setsUp'> | null,
): string => WORDS[code][person?.setsUp ? 'setsUp' : 'others'];

/** Whether nothing may be said of books here: no first day, and not theirs to set. */
export const booksUnsaid = (day: FirstDay): boolean =>
  !day.begun && !day.setsUp;
