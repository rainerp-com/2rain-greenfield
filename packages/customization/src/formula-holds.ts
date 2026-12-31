/**
 * FORMULAS-1: every field a formula reads as a value says what it holds, so
 * that the one evaluator never guesses. A number says nothing, and neither
 * does a date where only a date can stand: those terms keep their bytes.
 */
import type { ReadAs } from '../../canonical-model/src/line-totals-schema.js';

import type {
  DerivedValueCondition,
  DerivedValueTerm,
} from './derived-value.js';

/** What the field, the field of a linked record or the total holds. */
export type Holds = (
  read: Extract<DerivedValueTerm, { kind: 'field' | 'path' | 'value' }>,
) => ReadAs | undefined;

export function sayingWhatIsRead(
  term: DerivedValueTerm,
  holds: Holds,
  dateStands = true,
): DerivedValueTerm {
  const deep = (one: DerivedValueTerm) => sayingWhatIsRead(one, holds, false);
  const date = (one: DerivedValueTerm) => sayingWhatIsRead(one, holds, true);
  const when = (one: DerivedValueCondition): DerivedValueCondition => {
    switch (one.kind) {
      case 'compare':
        return { ...one, left: deep(one.left), right: deep(one.right) };
      case 'not':
        return { ...one, term: when(one.term) };
      case 'yes':
        return { ...one, of: deep(one.of) };
      default:
        return { ...one, terms: one.terms.map(when) };
    }
  };
  switch (term.kind) {
    case 'field':
    case 'path':
    case 'value': {
      if (term.as) return term;
      const as = holds(term);
      return as && !(as === 'date' && dateStands) ? { ...term, as } : term;
    }
    case 'least':
    case 'greatest':
    case 'arithmetic':
      return { ...term, left: deep(term.left), right: deep(term.right) };
    case 'round':
      return { ...term, operand: deep(term.operand) };
    case 'duration':
    case 'dayCount':
    case 'calendarCount':
      return { ...term, from: date(term.from), to: date(term.to) };
    case 'shift':
      return { ...term, from: date(term.from), amount: deep(term.amount) };
    case 'conditional':
      return {
        ...term,
        when: when(term.when),
        then: deep(term.then),
        else: deep(term.else),
      };
    case 'call':
      return { ...term, args: term.args.map(deep) };
    case 'choose':
      return {
        ...term,
        cases: term.cases.map((one) => ({
          when: when(one.when),
          then: deep(one.then),
        })),
        ...(term.else ? { else: deep(term.else) } : {}),
      };
    case 'test':
      return { ...term, when: when(term.when) };
    default:
      return term;
  }
}
