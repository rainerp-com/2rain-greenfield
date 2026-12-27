/**
 * UNIVERSAL-CALCULATIONS-1: the Customize formula editor. An owner picks a
 * number field of a record type, types a formula over its fields (a field
 * picker lists every name it may use), checks it against sample values (the
 * live sample result is the server's own evaluator over the placed
 * declaration) and drafts it as one `addDerivedValue` member, the change
 * kind the AI drafter proposes too. Server-rendered, works with scripts off.
 * The forms themselves are rendered by `customize-screen.ts`, the one admitted
 * Customize renderer (SURF001); this file names the fields they offer.
 */
import type { FormulaField } from '../../../packages/customization/src/index.js';
import type { LiteralValidationTarget } from '../../../packages/customization/src/validation-draft.js';

/** UNIVERSAL-CALCULATIONS-2 (b): the target choice for a new value. */
export const NEW_VALUE = '__new_value__';

/** The fields a formula on `target` may read, and the ones it may fill. */
export function formulaFields(target: LiteralValidationTarget): {
  readonly picker: readonly (FormulaField & { readonly date: boolean })[];
  readonly fillable: readonly {
    fieldId: string;
    label: string;
    precision: number;
    scale: number;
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
      : [],
  );
  return { picker, fillable };
}
