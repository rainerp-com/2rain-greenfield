import { quotientType } from '../../canonical-model/src/line-totals.js';
import type { TotalPlace } from './apply/place-field.js';
import type { LiteralValidationTarget } from './validation-draft.js';

/**
 * FAB-GAPS-2 (row 5): the Customize screen form "Divide one value by
 * another" (percent complete = earned hours / planned hours; cost per unit =
 * cost / quantity). It drafts one `addDerivedValue` derived total on the
 * record: the quotient of two of its numbers or totals, rounded once to the
 * places the owner chose, or x 100 as a percent. A zero divisor leaves the
 * value empty. Every typing question the owner can get wrong here is
 * answered in a sentence before anything is drafted; the compiler's binder
 * answers the rest.
 */
export const RATIO_MAXIMUM_PLACES = 6;

/** What a division reads on a record type (see `ratioOperands`). */
export function ratioOperandsOf(
  target: LiteralValidationTarget,
): NonNullable<LiteralValidationTarget['ratioOperands']> {
  if (target.ratioOperands)
    return target.ratioOperands.filter(
      (entry) => entry.valueType.kind === 'decimal',
    );
  const totalIds = new Set((target.totals ?? []).map((t) => t.fieldId));
  return [...target.fields, ...(target.totals ?? [])]
    .filter((entry) => entry.valueType.kind === 'decimal')
    .map((entry) => ({ ...entry, total: totalIds.has(entry.fieldId) }));
}

export function ratioDraft(
  target: LiteralValidationTarget,
  input: {
    readonly label: string;
    readonly numerator: string;
    readonly denominator: string;
    readonly places: string;
    readonly percent: boolean;
    /** TOTALS-SHOWN-1: where the value is shown, when the form asked. */
    readonly showOn?: readonly TotalPlace[];
  },
): unknown {
  const label = input.label.trim();
  if (!label || label.length > 80 || !/[\p{L}\p{N}]/u.test(label))
    throw new Error('Enter a name of up to 80 characters.');
  const operands = ratioOperandsOf(target);
  const numerator = operands.find((o) => o.fieldId === input.numerator);
  const denominator = operands.find((o) => o.fieldId === input.denominator);
  if (!numerator || !denominator)
    throw new Error(
      `Choose two numbers, amounts or totals of ${target.label} to divide.`,
    );
  const places = Number(input.places);
  if (!Number.isInteger(places) || places < 0 || places > RATIO_MAXIMUM_PLACES)
    throw new Error(
      `Choose from 0 to ${String(RATIO_MAXIMUM_PLACES)} decimal places.`,
    );
  type Decimal = Extract<
    LiteralValidationTarget['fields'][number]['valueType'],
    { kind: 'decimal' }
  >;
  // A percent keeps two more places in the quotient, so x 100 loses none.
  const quotientPlaces = input.percent ? places + 2 : places;
  const result = quotientType(
    numerator.valueType as Decimal,
    denominator.valueType as Decimal,
    quotientPlaces,
  );
  if (typeof result === 'string') throw new Error(result);
  if (input.percent && (result.currency || result.unit))
    throw new Error(
      'A percent divides like by like: money by money of the same currency, or a number by a number.',
    );
  const term = (operand: typeof numerator) =>
    operand.total
      ? { kind: 'value', label: operand.label }
      : { kind: 'field', fieldId: operand.fieldId };
  const quotient = {
    kind: 'arithmetic',
    operator: 'divide',
    left: term(numerator),
    right: term(denominator),
    scale: quotientPlaces,
  };
  return {
    kind: 'addDerivedValue',
    schemaVersion: 'v6',
    entity: target.entityId,
    value: {
      kind: 'derivedTotal',
      label,
      expression: input.percent
        ? {
            kind: 'arithmetic',
            operator: 'multiply',
            left: quotient,
            right: { kind: 'decimalLiteral', value: '100' },
          }
        : quotient,
      scale: places,
      ...(input.showOn && { showOn: input.showOn }),
    },
  };
}
