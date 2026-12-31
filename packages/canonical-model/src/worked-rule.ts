/**
 * FORMULAS-1: a rule that asks a formula. A save check, or a check before an
 * action, holds where a formula over the record answers "yes". It is the one
 * formula language with its one evaluator, over what the rule may read anyway:
 * the record's own fields and totals, a field one step along a link, and the
 * company's day.
 */
import { formulaTyper } from './formula-types.js';
import type { FormulaType } from './formula-functions.js';
import type { FormulaValidationFieldType } from './formula-validation-bindings.js';
import type {
  ResolvedOperand,
  ValidationOperand,
  ValidationScalar,
  WorkedOperand,
} from './formula-validation.js';
import type { DerivedTerm } from './line-totals-schema.js';
import {
  childrenOf,
  evaluateDerivedField,
  numberTypeOf,
  pathOperandKey,
  termReadsToday,
  TODAY_KEY,
} from './line-totals.js';

type Plain = Exclude<ValidationOperand, { kind: 'literal' }>;
type Leaf = Extract<DerivedTerm, { kind: 'field' | 'path' }>;
const schemaVersion = 'v6' as const;

/** Every field a formula reads, each once, as a rule asks for it. */
function leavesOf(term: DerivedTerm): ReadonlyMap<string, Leaf> {
  const found = new Map<string, Leaf>();
  const look = (one: DerivedTerm): void => {
    if (one.kind === 'field') found.set(one.fieldId, one);
    if (one.kind === 'path')
      found.set(pathOperandKey(one.relationIds[0], one.fieldId), one);
    childrenOf(one).forEach(look);
  };
  look(term);
  return found;
}
const asked = (leaf: Leaf): Plain =>
  leaf.kind === 'field'
    ? { schemaVersion, kind: 'field', fieldId: leaf.fieldId, select: 'value' }
    : {
        schemaVersion,
        kind: 'path',
        relationIds: leaf.relationIds,
        fieldId: leaf.fieldId,
      };

/**
 * What the formula answers over what `read` gives. What cannot be read stays
 * unread, and no value is no yes: neither an empty one nor one that cannot be
 * worked out.
 */
export function readWorked(
  { expression }: WorkedOperand,
  read: (operand: Plain) => ResolvedOperand,
): ResolvedOperand {
  const values: Record<string, unknown> = {};
  for (const [key, leaf] of leavesOf(expression)) {
    const given = read(asked(leaf));
    if (given.status === 'refused') return given;
    values[key] = given.status === 'present' ? given.scalar.value : null;
  }
  if (termReadsToday(expression)) {
    const day = read({
      schemaVersion,
      kind: 'field',
      fieldId: TODAY_KEY,
      select: 'value',
    });
    if (day.status !== 'present')
      return { status: 'refused', code: 'VALIDATION_OPERAND_UNREADABLE' };
    values[TODAY_KEY] = day.scalar.value;
  }
  const outcome = evaluateDerivedField(
    { expression, precision: 1, scale: 0, valueType: 'yesNo' },
    values,
  );
  return outcome.kind === 'value' && typeof outcome.value === 'boolean'
    ? {
        status: 'present',
        scalar: { kind: 'boolean', value: outcome.value },
      }
    : { status: 'absent', of: 'boolean' };
}

/** What a field of a rule holds, as a formula reads it. */
function typeOfField(
  type: FormulaValidationFieldType,
  options: readonly string[] | null,
): FormulaType | string {
  if (options) return { kind: 'choice', options };
  switch (type.kind) {
    case 'text':
      return { kind: 'text' };
    case 'boolean':
      return { kind: 'yesNo' };
    case 'date':
      return { kind: 'date' };
    case 'integer':
      return {
        kind: 'number',
        type: { precision: 19, scale: 0, currency: null, unit: null },
      };
    case 'decimal': {
      const { precision, scale, currency, unit } = type;
      return { kind: 'number', type: { precision, scale, currency, unit } };
    }
    default:
      return 'A rule with a formula reads numbers, dates, texts, yes/no and choices; an address or a date with a time is checked by a rule of its own.';
  }
}

/** Why a rule cannot ask this formula; `null`: it can. `fieldOf` says what a
 * field holds and keeps in mind that the rule reads it. */
export function workedRefusal(
  expression: DerivedTerm,
  fieldOf: (operand: Plain) => {
    readonly type: FormulaValidationFieldType;
    readonly options: readonly string[] | null;
  } | null,
): string | null {
  const held = (term: Leaf): FormulaType | string => {
    const found = fieldOf(asked(term));
    return found
      ? typeOfField(found.type, found.options)
      : 'A rule with a formula reads the fields of this record, and those one step along a link that everybody who writes it may read.';
  };
  const typer = formulaTyper({
    today: null,
    held,
    moved: (term) => {
      if (term.kind === 'field' || term.kind === 'path') return held(term);
      if (term.kind !== 'shift') return typer.kindOf(term);
      const from =
        term.from.kind === 'field' || term.from.kind === 'path'
          ? held(term.from)
          : typer.kindOf(term.from);
      const amount = typer.kindOf(term.amount);
      if (typeof from === 'string') return from;
      if (typeof amount === 'string') return amount;
      return from.kind === 'date' &&
        term.unit === 'days' &&
        amount.kind === 'number' &&
        amount.type.scale === 0 &&
        !amount.type.currency &&
        !amount.type.unit
        ? from
        : 'A date moves by a whole number of days.';
    },
    number: (term) => {
      if (term.kind === 'field' || term.kind === 'path') return held(term);
      const type = numberTypeOf(term, {
        kindOf: typer.kindOf,
        asks: typer.condition,
        dateOf: (one) =>
          one.kind === 'field' || one.kind === 'path'
            ? held(one)
            : typer.kindOf(one),
      });
      return typeof type === 'string' ? type : { kind: 'number', type };
    },
  });
  const type = typer.kindOf(expression);
  if (typeof type === 'string') return type;
  return type.kind === 'yesNo'
    ? null
    : 'A rule asks a formula that answers yes or no, such as [Amount] > 0.';
}

/**
 * The values written in a formula, near which an example that passes and one
 * that does not are looked for: numbers and what lies beyond them, texts and
 * texts that hold them, dates, and a day some days from today. An edit has to
 * change something and still pass, so each comes with a second one like it.
 */
export function writtenValues(
  term: DerivedTerm,
  today: string,
): readonly ValidationScalar[] {
  const found: ValidationScalar[] = [];
  const number = (value: string) =>
    found.push({
      kind: 'decimal',
      value,
      precision: 38,
      scale: Math.min(value.split('.')[1]?.length ?? 0, 18),
      currency: null,
      unit: null,
    });
  const text = (value: string) => found.push({ kind: 'text', value });
  const moved = (from: string, days: number) => {
    const at = Date.parse(`${from}T00:00:00Z`) + days * 86_400_000;
    const value = new Date(at).toISOString().slice(0, 10);
    if (/^\d{4}-/u.test(value)) found.push({ kind: 'date', value });
  };
  const look = (one: DerivedTerm): void => {
    if (one.kind === 'decimalLiteral') {
      number(one.value);
      const whole = Number(one.value);
      if (Number.isSafeInteger(whole) && Math.abs(whole) < 1e12)
        for (const beyond of [whole + 9, whole - 9, whole * 3 + 1])
          number(String(beyond));
      if (Number.isInteger(whole) && Math.abs(whole) <= 3_660)
        for (const days of [whole, -whole, whole + 30, -whole - 30])
          moved(today, days);
      if (/^\d{1,3}$/u.test(one.value) && whole > 0 && whole <= 400) {
        text('A'.repeat(whole));
        text('B'.repeat(whole));
        text('C'.repeat(whole + 1));
      }
    }
    if (one.kind === 'textLiteral' && one.value !== '')
      for (const like of [
        one.value,
        one.value.toLowerCase(),
        `${one.value} x`,
        `x ${one.value}`,
      ])
        text(like);
    if (one.kind === 'dateLiteral')
      for (const days of [0, 30, -30]) moved(one.value, days);
    childrenOf(one).forEach(look);
  };
  look(term);
  return found;
}

/** The formulas the rules of a design ask. */
export function declaresWorkedRules(revision: unknown): boolean {
  const { formulaRules } = (revision ?? {}) as { formulaRules?: unknown };
  return (
    Array.isArray(formulaRules) &&
    JSON.stringify(formulaRules).includes('"kind":"worked"')
  );
}
