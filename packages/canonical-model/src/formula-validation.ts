import { STRUCTURAL_LIMITS_V0 } from './constants.js';
import type { DerivedTerm } from './line-totals-schema.js';

/** The authored nodes use canonical v6. Projection readers pin the position profile. */
export const VALIDATION_NODE_VERSION = 'v6' as const;
/**
 * ROLE-LINE-1: asks whether a tick of the person's role shows the shared
 * record a rule reads through a link, in the company of the record that is
 * written. A read held in that one company is no answer to it: a shared
 * record takes a read held in every company.
 */
export const LINKED_RULE_READ_POLICY_INPUT_KIND =
  'linkedRuleReadPolicyInput' as const;
export const VALIDATION_POSITION_PROFILE =
  'northstar.formula-validation-position/v1' as const;

type Node = { readonly schemaVersion: typeof VALIDATION_NODE_VERSION };
export type Truth = 'true' | 'false' | 'unknown';
type Comparison =
  | 'equal'
  | 'notEqual'
  | 'lessThan'
  | 'lessThanOrEqual'
  | 'greaterThan'
  | 'greaterThanOrEqual';

export type ValidationScalar =
  | { readonly kind: 'text'; readonly value: string }
  | { readonly kind: 'boolean'; readonly value: boolean }
  | { readonly kind: 'integer'; readonly value: string }
  | { readonly kind: 'date'; readonly value: string }
  /**
   * X7: a logical date-time, read as its stored UTC instant
   * (`YYYY-MM-DDTHH:MM:SS.mmmZ`), or as a typed civil entry in one zone
   * (`YYYY-MM-DDTHH:MM`, a compiler witness). Never authored as a literal.
   */
  | { readonly kind: 'dateTime'; readonly value: string }
  | {
      readonly kind: 'decimal';
      readonly value: string;
      readonly precision: number;
      readonly scale: number;
      readonly currency: string | null;
      readonly unit: string | null;
    };

export type ValidationOperand = Node &
  (
    | { readonly kind: 'literal'; readonly scalar: ValidationScalar }
    | {
        readonly kind: 'field';
        readonly fieldId: string;
        readonly select: 'value' | 'textLength';
      }
    | {
        readonly kind: 'path';
        readonly relationIds: readonly string[];
        readonly fieldId: string;
      }
    /** FACTS-OF-DATES-1: a link of the record itself. Only "is filled in" is
     * asked of it (`required`), never what it leads to. */
    | { readonly kind: 'link'; readonly relationId: string }
  );
/** FORMULAS-1: what a formula answers, compared with "yes" (`worked-rule.ts`).
 * Only a rule asks it: a save check, and a check before an action. */
export type WorkedOperand = Node & {
  readonly kind: 'worked';
  readonly expression: DerivedTerm;
};
export type RuleOperand = ValidationOperand | WorkedOperand;

export type ValidationPredicate = PredicateOf<ValidationOperand>;
export type RulePredicate = PredicateOf<RuleOperand>;
export type PredicateOf<O> = Node &
  (
    | { readonly kind: 'required'; readonly operand: O }
    | {
        readonly kind: 'comparison';
        readonly operator: Comparison;
        readonly left: O;
        readonly right: O;
      }
    | { readonly kind: 'not'; readonly term: PredicateOf<O> }
    | {
        readonly kind: 'all' | 'any';
        readonly terms: readonly PredicateOf<O>[];
      }
  );

export type ResolvedOperand =
  | { readonly status: 'present'; readonly scalar: ValidationScalar }
  | {
      readonly status: 'absent';
      /** HIRE-RIGHT-1: a yes/no field that was never answered. */
      readonly of?: 'boolean';
    }
  | ValidationRefusal;
/**
 * HIRE-RIGHT-1: an owner's rule compares a yes/no nobody answered as "not
 * yes": a customer whose "On hold" is empty is not on hold, and "Checked must
 * be yes" does not hold. Only `required` still tells empty from no. A reader
 * that does not say what is absent (a workflow, a tone) keeps "unknown", which
 * never counts as yes there.
 */
export const UNANSWERED: ResolvedOperand = Object.freeze({
  status: 'absent',
  of: 'boolean',
});
const answered = (operand: ResolvedOperand): ResolvedOperand =>
  operand.status === 'absent' && operand.of === 'boolean'
    ? { status: 'present', scalar: { kind: 'boolean', value: false } }
    : operand;

export type ValidationRefusal = {
  readonly status: 'refused';
  readonly code:
    'VALIDATION_OPERAND_UNREADABLE' | 'VALIDATION_OPERAND_MALFORMED';
};

type Evaluated = { readonly status: 'evaluated'; readonly value: Truth };
type Evaluation = Evaluated | ValidationRefusal;
type ReadOperand = (
  operand: Exclude<RuleOperand, { kind: 'literal' }>,
) => ResolvedOperand;

const invert: Readonly<Record<Truth, Truth>> = {
  true: 'false',
  false: 'true',
  unknown: 'unknown',
};
const failedComparison: ValidationRefusal = {
  status: 'refused',
  code: 'VALIDATION_OPERAND_MALFORMED',
};

type Ordering = -1 | 0 | 1;

const INSTANT = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/u;
const TYPED_CIVIL = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/u;

function compareOrdered<T extends string | bigint>(
  left: T,
  right: T,
): Ordering {
  return left < right ? -1 : left > right ? 1 : 0;
}

function validCalendarDate(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/u.test(value)) return false;
  const [year, month, day] = value.split('-').map(Number) as [
    number,
    number,
    number,
  ];
  return year > 0 && day > 0 && day <= daysInCalendarMonth(year, month);
}

function daysInCalendarMonth(year: number, month: number): number {
  if (month === 2) {
    const leap = year % 4 === 0 && (year % 100 !== 0 || year % 400 === 0);
    return leap ? 29 : 28;
  }
  return [31, 0, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31][month - 1] ?? 0;
}

export function adjacentCalendarDates(value: string): readonly string[] {
  if (!validCalendarDate(value)) return [];
  const [year, month, day] = value.split('-').map(Number) as [
    number,
    number,
    number,
  ];
  const shift = (offset: -1 | 1): string | null => {
    let shiftedYear = year;
    let shiftedMonth = month;
    let shiftedDay = day + offset;
    if (shiftedDay === 0) {
      shiftedMonth -= 1;
      if (shiftedMonth === 0) {
        shiftedMonth = 12;
        shiftedYear -= 1;
      }
      shiftedDay = daysInCalendarMonth(shiftedYear, shiftedMonth);
    } else if (shiftedDay > daysInCalendarMonth(year, month)) {
      shiftedDay = 1;
      shiftedMonth += 1;
      if (shiftedMonth === 13) {
        shiftedMonth = 1;
        shiftedYear += 1;
      }
    }
    if (shiftedYear < 1 || shiftedYear > 9999) return null;
    return `${String(shiftedYear).padStart(4, '0')}-${String(shiftedMonth).padStart(2, '0')}-${String(shiftedDay).padStart(2, '0')}`;
  };
  return [shift(-1), value, shift(1)].filter((date) => date !== null);
}

function exactCoefficient(
  value: string,
  precision: number,
  scale: number,
): bigint | null {
  if (
    !Number.isInteger(precision) ||
    precision < 1 ||
    precision > 38 ||
    !Number.isInteger(scale) ||
    scale < 0 ||
    scale > 18 ||
    scale > precision ||
    value.length > 40 ||
    !/^-?(?:0|[1-9][0-9]*)(?:\.[0-9]+)?$/u.test(value)
  )
    return null;
  const sign = value.startsWith('-') ? -1n : 1n;
  const [whole = '', fraction = ''] = (
    sign < 0n ? value.slice(1) : value
  ).split('.');
  const wholeDigits = whole === '0' ? 0 : whole.length;
  if (wholeDigits > precision - scale || fraction.length > scale) return null;
  return sign * BigInt(whole + fraction.padEnd(scale, '0'));
}

function compareScalars(
  left: ValidationScalar,
  right: ValidationScalar,
  operator: Comparison,
): Ordering | null {
  if (left.kind === 'integer' && right.kind === 'integer') {
    if (
      [left.value, right.value].some(
        (value) => value.length > 40 || !/^-?(?:0|[1-9][0-9]*)$/u.test(value),
      )
    )
      return null;
    return compareOrdered(BigInt(left.value), BigInt(right.value));
  }
  if (left.kind === 'decimal' && right.kind === 'decimal') {
    if (left.currency !== right.currency || left.unit !== right.unit)
      return null;
    const a = exactCoefficient(left.value, left.precision, left.scale);
    const b = exactCoefficient(right.value, right.precision, right.scale);
    if (a === null || b === null) return null;
    const scale = Math.max(left.scale, right.scale);
    return compareOrdered(
      a * 10n ** BigInt(scale - left.scale),
      b * 10n ** BigInt(scale - right.scale),
    );
  }
  if (left.kind === 'date' && right.kind === 'date') {
    if (![left.value, right.value].every(validCalendarDate)) return null;
    return compareOrdered(left.value, right.value);
  }
  // X7: two instants compare as instants; both spellings are fixed-width, so
  // their text order is their time order. Two spellings never mix.
  if (left.kind === 'dateTime' && right.kind === 'dateTime') {
    const spelling = [INSTANT, TYPED_CIVIL].find((pattern) =>
      pattern.test(left.value),
    );
    if (!spelling || !spelling.test(right.value)) return null;
    return compareOrdered(left.value, right.value);
  }
  if (operator === 'equal' || operator === 'notEqual') {
    if (left.kind === 'boolean' && right.kind === 'boolean')
      return left.value === right.value ? 0 : 1;
    if (left.kind === 'text' && right.kind === 'text')
      return left.value === right.value ? 0 : 1;
  }
  return null;
}

export function sameValidationValue(
  left: ValidationScalar | null,
  right: ValidationScalar | null,
): boolean {
  if (left === null || right === null) return left === right;
  return compareScalars(left, right, 'equal') === 0;
}

function compare(operator: Comparison, balance: Ordering): Truth {
  const holds = {
    equal: balance === 0,
    notEqual: balance !== 0,
    lessThan: balance < 0,
    lessThanOrEqual: balance <= 0,
    greaterThan: balance > 0,
    greaterThanOrEqual: balance >= 0,
  }[operator];
  return holds ? 'true' : 'false';
}

export function inspectValidation(
  predicate: RulePredicate,
  read: ReadOperand,
): Evaluation {
  const resolve = (operand: RuleOperand): ResolvedOperand => {
    if (operand.kind === 'literal')
      return { status: 'present', scalar: operand.scalar };
    const resolved = read(operand);
    if (
      operand.kind !== 'field' ||
      operand.select !== 'textLength' ||
      resolved.status !== 'present'
    )
      return resolved;
    if (resolved.scalar.kind !== 'text') return failedComparison;
    return {
      status: 'present',
      scalar: {
        kind: 'integer',
        value: String(Array.from(resolved.scalar.value).length),
      },
    };
  };
  const walk = (term: RulePredicate, depth: number): Evaluation => {
    if (
      depth > STRUCTURAL_LIMITS_V0.maximumExpressionDepth ||
      term.schemaVersion !== VALIDATION_NODE_VERSION
    )
      return failedComparison;
    switch (term.kind) {
      case 'required': {
        const operand = resolve(term.operand);
        if (operand.status === 'refused') return operand;
        return {
          status: 'evaluated',
          value: operand.status === 'present' ? 'true' : 'false',
        };
      }
      case 'comparison': {
        const left = answered(resolve(term.left));
        const right = answered(resolve(term.right));
        if (left.status === 'refused') return left;
        if (right.status === 'refused') return right;
        if (left.status === 'absent' || right.status === 'absent')
          return { status: 'evaluated', value: 'unknown' };
        const balance = compareScalars(
          left.scalar,
          right.scalar,
          term.operator,
        );
        if (balance === null) return failedComparison;
        return { status: 'evaluated', value: compare(term.operator, balance) };
      }
      case 'not': {
        const child = walk(term.term, depth + 1);
        if (child.status === 'refused') return child;
        return { status: 'evaluated', value: invert[child.value] };
      }
      case 'all':
      case 'any': {
        const results = term.terms.map((child) => walk(child, depth + 1));
        const refused = results.find(
          (result): result is ValidationRefusal => result.status === 'refused',
        );
        if (refused) return refused;
        const decisive = term.kind === 'all' ? 'false' : 'true';
        if (
          results.some(
            (result) =>
              result.status === 'evaluated' && result.value === decisive,
          )
        ) {
          return { status: 'evaluated', value: decisive };
        }
        if (
          results.some(
            (result) =>
              result.status === 'evaluated' && result.value === 'unknown',
          )
        ) {
          return { status: 'evaluated', value: 'unknown' };
        }
        return { status: 'evaluated', value: invert[decisive] };
      }
    }
  };
  return walk(predicate, 1);
}
