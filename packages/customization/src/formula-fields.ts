/**
 * UNIVERSAL-CALCULATIONS-1, FORMULAS-1: the fields a formula of a record type
 * may read and fill, for the form in Customize, a rule and the assistant.
 */
import type { ReadAs } from '../../canonical-model/src/line-totals-schema.js';
import type { FormulaField } from './formula-text.js';
import type { LiteralValidationTarget } from './validation-draft.js';

/**
 * The fields a formula on `target` may read, and the ones it may fill. A value
 * reads numbers and dates through a link, a rule reads texts, yes/no and
 * choices there too.
 */
export function formulaFields(
  target: LiteralValidationTarget,
  asks: 'value' | 'rule' = 'value',
): {
  readonly picker: readonly (FormulaField & { readonly date: boolean })[];
  readonly fillable: readonly {
    fieldId: string;
    label: string;
    /** Of a text: the most letters it keeps. */
    precision: number;
    scale: number;
    holds?: ReadAs | undefined;
    options?: FormulaField['options'];
  }[];
} {
  // PRICE-LIST-ANY-1: an amount in the currency its own record names is a number
  // a formula reads and fills too ("Amount" is quantity times price). The
  // compiler answers for two currencies in one formula.
  const known = new Set(target.fields.map(({ fieldId }) => fieldId));
  const own = [
    ...target.fields,
    ...(target.ratioOperands ?? []).filter(
      ({ fieldId, total }) => !total && !known.has(fieldId),
    ),
  ];
  const picker = [
    ...own.flatMap(({ fieldId, label, valueType }) =>
      valueType.kind === 'decimal' ||
      valueType.kind === 'integer' ||
      valueType.kind === 'date'
        ? [{ fieldId, label, date: valueType.kind === 'date' }]
        : [],
    ),
    ...(target.headerFields ?? []).map(
      ({ fieldId, label, relationId, date }) => ({
        fieldId,
        label,
        relationId,
        date: date === true,
      }),
    ),
    // UNIVERSAL-CALCULATIONS-2 (b): the record's totals by name, and the
    // numbers of its collections, totalled with sum/count/lowest/highest.
    ...(target.totals ?? []).map(({ fieldId, label }) => ({
      fieldId,
      label,
      total: true,
      date: false,
    })),
    ...(target.collections ?? []).map(
      ({ fieldId, label, relationId, collection }) => ({
        fieldId,
        label,
        relationId,
        collection,
        date: false,
      }),
    ),
    // UNIVERSAL-CALCULATIONS-2 (a): [Link].[Field] of a linked record.
    ...(target.linkFields ?? []).map(
      ({ fieldId, label, relationId, link, date }) => ({
        fieldId,
        label,
        relationId,
        link,
        date: date === true,
      }),
    ),
    // FORMULAS-1: texts, yes/no and choices, and what a total counts by.
    ...(target.otherKinds ?? []).flatMap((field) =>
      asks === 'value' &&
      field.relationId !== undefined &&
      field.collection === undefined
        ? []
        : [{ ...field, date: field.holds === 'date' }],
    ),
  ];
  const fillable = own.flatMap(({ fieldId, label, valueType }) =>
    valueType.kind === 'decimal'
      ? [
          {
            fieldId,
            label,
            precision: valueType.precision,
            scale: valueType.scale,
          },
        ]
      : valueType.kind === 'date'
        ? [{ fieldId, label, precision: 1, scale: 0, holds: 'date' as const }]
        : [],
  );
  const others = (target.otherKinds ?? []).flatMap(
    ({ fieldId, label, holds, options, most, relationId }) =>
      relationId === undefined
        ? [{ fieldId, label, precision: most ?? 1, scale: 0, holds, options }]
        : [],
  );
  return { picker, fillable: [...fillable, ...others] };
}
