/**
 * AI-WARNS-1: a warning that a company wrote for a person is read by a person,
 * whoever presses. A review says it twice: in its text, which a page shows, and
 * in a field of its own, by which everything that acts without a reader stops.
 */
import { MOVE_CONDITION_SENTENCES } from '../../canonical-model/src/move-condition.js';

export interface Warned {
  readonly warnings?: readonly string[];
}

/** The one way a warning gets into a review: never into its text alone. */
export function withWarnings<R extends Warned & { readonly summary: string }>(
  review: R,
  facts: readonly string[],
): R {
  if (!facts.length) return review;
  const words = facts.map((fact) => MOVE_CONDITION_SENTENCES.warned(fact));
  return {
    ...review,
    summary: [review.summary, ...words].join(' '),
    warnings: [...(review.warnings ?? []), ...words],
  };
}

/**
 * The one place that decides whether a person has to say yes because of what
 * was looked at: the words they read first, or null. Whoever acts without a
 * person at the review (a plan, a job, a run) asks here and stops on words.
 */
export const readByAPerson = (
  ...looked: readonly Warned[]
): readonly string[] | null => {
  const words = [...new Set(looked.flatMap(({ warnings }) => warnings ?? []))];
  return words.length ? words : null;
};
