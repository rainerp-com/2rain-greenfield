/**
 * BANK-MATCH-1: what a company says about booking a match by itself, asked of
 * an answer of `findParts`. The finder says how sure the answer is; this says
 * whether the company lets that be booked, and tells a person why it waits.
 */
import type { Found, Unsure } from './find-parts.js';

export interface MatchRule {
  /** False: a person is always asked. */
  readonly byItself: boolean;
  /** An allowed difference may be booked without a person too. */
  readonly withDifference: boolean;
  /** The largest amount booked without a person, in cents; null is no limit. */
  readonly upTo: number | null;
}

/** A company that said nothing: propose only. */
export const ASK_ALWAYS: MatchRule = Object.freeze({
  byItself: false,
  withDifference: false,
  upTo: null,
});

export type Waits =
  | Unsure
  | { readonly why: 'asksAlways' }
  | { readonly why: 'difference' }
  | { readonly why: 'aboveLimit'; readonly upTo: number };

/** Null: it may be booked by itself. Else why it waits for a person. */
export function waitsFor(
  found: Found,
  amount: number,
  rule: MatchRule = ASK_ALWAYS,
): Waits | null {
  // What is unsure is told first: it helps the person who has to choose.
  if (found.sure === 'ask') return found.unsure ?? { why: 'nothing' };
  if (!rule.byItself) return { why: 'asksAlways' };
  if (found.sure === 'exactWithDifference' && !rule.withDifference)
    return { why: 'difference' };
  if (rule.upTo !== null && Math.abs(amount) > rule.upTo)
    return { why: 'aboveLimit', upTo: rule.upTo };
  return null;
}

const days = (count: number) =>
  `${String(count)} ${count === 1 ? 'day' : 'days'}`;

/** The one sentence a person reads. `money` writes cents as the page does. */
export function waitsWords(
  waits: Waits,
  money: (cents: number) => string,
): string {
  switch (waits.why) {
    case 'nothing':
      return 'Nothing that is open fits this amount.';
    case 'namesAnother':
      return `The text names ${waits.number}, which is open too. What fits is another one.`;
    case 'longerName':
      return `The text says ${waits.longer}, and what fits is of ${waits.name}.`;
    case 'namesSomebody':
      return `The text names ${waits.name}, so it may not be money between your own accounts.`;
    case 'mirrorAsks':
      return 'It fits. Money between two companies is booked only when a person says yes.';
    case 'otherSide':
      return 'Seen from the other account, that line may stand for something else.';
    case 'cameOnline':
      return 'For what fits, money came online already and waits to be booked. This may be that very money: look under the payments online first.';
    case 'outsideDays':
      return `Another answer fits this amount too, ${days(waits.apart)} apart and so outside the days you allow.`;
    case 'several':
      return `${String(waits.answers)} answers fit this amount.`;
    case 'otherLine':
      return 'Another open line fits the same amount.';
    case 'notNamed':
      return 'The amount fits, but no name or number in the text says so.';
    case 'days':
      return `${days(waits.apart)} apart, you allow ${String(waits.allowed)}.`;
    case 'piece':
      return 'This would be a part of a larger amount.';
    case 'manyParts':
      return 'It fits, in more than four parts. A person says yes to that.';
    case 'notAllGiven':
      return 'You do not see everything that is open, so there may be another answer.';
    case 'notAllTried':
      return 'Too much is open to try everything, so there may be another answer.';
    case 'asksAlways':
      return 'It fits. Your company asks a person every time.';
    case 'difference':
      return 'It fits but for the difference. Your company asks a person then.';
    case 'aboveLimit':
      return `It fits. Above ${money(waits.upTo)} your company asks a person.`;
  }
}
