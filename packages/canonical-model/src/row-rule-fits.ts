/**
 * BANK-RULES-1: which rule of a company is meant for a row. Fixed code: it is
 * given each rule with what of its condition the row does not meet
 * (`conditionMisses`), and chooses nothing where there is a choice.
 */
export interface RuleMisses<T> {
  readonly ruleId: string;
  readonly label: string;
  readonly misses: readonly T[];
}

export type FittingRule<T> =
  | { readonly fits: 'one'; readonly ruleId: string }
  /** Two or more: a person chooses, and reads the names of all. */
  | { readonly fits: 'several'; readonly ruleIds: readonly string[] }
  /** None; the best guess fails one thing only, and that is said. */
  | {
      readonly fits: 'almost';
      readonly guesses: readonly {
        readonly ruleId: string;
        readonly miss: T;
      }[];
    }
  | { readonly fits: 'none' };

export function fittingRule<T>(
  rules: readonly RuleMisses<T>[],
): FittingRule<T> {
  const whole = rules.filter(({ misses }) => misses.length === 0);
  if (whole.length === 1) return { fits: 'one', ruleId: whole[0]!.ruleId };
  if (whole.length > 1)
    return { fits: 'several', ruleIds: whole.map(({ ruleId }) => ruleId) };
  const guesses = rules.flatMap(({ ruleId, misses }) =>
    misses.length === 1 ? [{ ruleId, miss: misses[0]! }] : [],
  );
  return guesses.length ? { fits: 'almost', guesses } : { fits: 'none' };
}
