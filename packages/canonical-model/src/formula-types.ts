/**
 * FORMULAS-1: which kind of value a formula gives, asked by the binder of a
 * stored value, of a value worked out at the look, and of a rule. The caller
 * says what a field holds and how a number or a moved date is typed (its own
 * rules of today); this module types what is said around them, and answers
 * every misuse with a sentence.
 */
import {
  CHOICE_IN_TEXT,
  functionType,
  sharedType,
  type FormulaType,
} from './formula-functions.js';
import type { DerivedCondition, DerivedTerm } from './line-totals-schema.js';

type Conditional = Extract<DerivedTerm, { kind: 'conditional' | 'choose' }>;
export interface FormulaReads {
  /** A number, by the rules the caller had before; or why it is none. */
  readonly number: (term: DerivedTerm) => FormulaType | string;
  /** A date field, or a date that is moved. */
  readonly moved: (term: DerivedTerm) => FormulaType | string;
  /** What the field (or the field through a link) holds. */
  readonly held: (
    term: Extract<DerivedTerm, { kind: 'field' | 'path' }>,
  ) => FormulaType | string;
  /** Why TODAY cannot stand here; `null`: it can. */
  readonly today: string | null;
}

export const TODAY_IN_STORED =
  'A saved value does not change by itself overnight, so TODAY cannot stand in it. Use it in a value that is worked out when somebody looks, or in a rule.';

const literalNumber = (term: DerivedTerm): boolean =>
  term.kind === 'decimalLiteral';
const written = (term: DerivedTerm): string | undefined =>
  term.kind === 'textLiteral' || term.kind === 'decimalLiteral'
    ? term.value
    : undefined;

export function formulaTyper(reads: FormulaReads) {
  /** Several answers as one kind; an option written out takes its choice's. */
  const together = (
    terms: readonly DerivedTerm[],
    refusal: string,
  ): FormulaType | string => {
    const typed: { type: FormulaType; literal: boolean }[] = [];
    // An answer left blank (`""`) fits every kind.
    const given = terms.filter(
      (term) => !(term.kind === 'textLiteral' && term.value === ''),
    );
    if (!given.length) return { kind: 'text' };
    for (const term of given) {
      const type = kindOf(term);
      if (typeof type === 'string') return type;
      typed.push({ type, literal: literalNumber(term) });
    }
    const choice = typed.find(({ type }) => type.kind === 'choice')?.type;
    if (choice?.kind === 'choice')
      for (const [at, term] of given.entries())
        if (term.kind === 'textLiteral') {
          if (!choice.options.includes(term.value)) return notAnOption(term);
          typed[at] = { type: choice, literal: false };
        }
    return sharedType(typed) ?? refusal;
  };
  const comparison = (
    condition: Extract<DerivedCondition<DerivedTerm>, { kind: 'compare' }>,
  ): string | null => {
    const ordered =
      condition.operator !== 'equal' && condition.operator !== 'notEqual';
    const type = together(
      [condition.left, condition.right],
      'A condition compares two values of one kind: numbers of the same currency and unit, dates, texts, yes/no, or a choice and one of its options.',
    );
    if (typeof type === 'string') return type;
    return ordered && !['number', 'date', 'dateTime'].includes(type.kind)
      ? 'Only numbers and dates are more or less than another; compare a text, a yes/no or a choice with = or <>.'
      : null;
  };
  const condition = (value: DerivedCondition<DerivedTerm>): string | null => {
    switch (value.kind) {
      case 'compare':
        return comparison(value);
      case 'not':
        return condition(value.term);
      case 'yes': {
        const type = kindOf(value.of);
        if (typeof type === 'string') return type;
        return type.kind === 'yesNo'
          ? null
          : 'A condition is a comparison or a yes/no.';
      }
      default:
        for (const entry of value.terms) {
          const found = condition(entry);
          if (found) return found;
        }
        return null;
    }
  };
  const answers = (term: Conditional): readonly DerivedTerm[] =>
    term.kind === 'conditional'
      ? [term.then, term.else]
      : [
          ...term.cases.map(({ then }) => then),
          ...(term.else ? [term.else] : []),
        ];
  const kindOf = (term: DerivedTerm): FormulaType | string => {
    switch (term.kind) {
      case 'textLiteral':
        return { kind: 'text' };
      case 'yesNoLiteral':
        return { kind: 'yesNo' };
      case 'dateLiteral':
        return { kind: 'date' };
      case 'test':
        return condition(term.when) ?? { kind: 'yesNo' };
      case 'shift':
        return reads.moved(term);
      case 'field':
      case 'path': {
        if (!term.as) return reads.number(term);
        const held = reads.held(term);
        if (typeof held === 'string') return held;
        const as = held.kind === 'dateTime' ? 'date' : held.kind;
        return as === term.as
          ? held
          : `This field is not what the formula takes it for (${term.as}).`;
      }
      case 'conditional':
      case 'choose': {
        for (const when of term.kind === 'conditional'
          ? [term.when]
          : term.cases.map((one) => one.when)) {
          const found = condition(when);
          if (found) return found;
        }
        return together(
          answers(term),
          'Every answer of an if has one kind: numbers of the same currency and unit, dates, texts, yes/no, or options of one choice.',
        );
      }
      case 'call': {
        if (term.name === 'today' && reads.today) return reads.today;
        const args: {
          type: FormulaType;
          literal: boolean;
          written?: string | undefined;
        }[] = [];
        for (const arg of term.args) {
          // IFERROR(…, "") and ISBLANK take a blank beside any kind.
          if (
            term.name === 'iferror' &&
            args.length &&
            arg.kind === 'textLiteral' &&
            arg.value === ''
          ) {
            args.push(args[0]!);
            continue;
          }
          const type = kindOf(arg);
          if (typeof type === 'string') return type;
          args.push({
            type,
            literal: literalNumber(arg),
            written: written(arg),
          });
        }
        return functionType(term.name, args, term.scale);
      }
      default:
        return reads.number(term);
    }
  };
  return { kindOf, condition, answers };
}

const notAnOption = (term: { readonly value: string }): string =>
  `“${term.value}” is none of the options of this choice.`;

/** Why these answers cannot fill a choice with `options`; `null`: they can. */
export function choiceRefusal(
  term: DerivedTerm,
  options: readonly string[],
  type: FormulaType,
): string | null {
  if (type.kind !== 'choice' && type.kind !== 'text')
    return 'A choice is filled with one of its options.';
  const leaves = (one: DerivedTerm): readonly DerivedTerm[] =>
    one.kind === 'conditional'
      ? [...leaves(one.then), ...leaves(one.else)]
      : one.kind === 'choose'
        ? [
            ...one.cases.flatMap(({ then }) => leaves(then)),
            ...(one.else ? leaves(one.else) : []),
          ]
        : one.kind === 'call' && one.name === 'iferror'
          ? one.args.flatMap(leaves)
          : [one];
  for (const leaf of leaves(term))
    if (
      leaf.kind === 'textLiteral' &&
      leaf.value !== '' &&
      !options.includes(leaf.value)
    )
      return notAnOption(leaf);
  return null;
}
export { CHOICE_IN_TEXT };
