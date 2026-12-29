/**
 * UNIVERSAL-CALCULATIONS-1: the Customize formula editor. An owner picks a
 * field (FORMULAS-1: a number, text, yes/no, choice or date) of a record type, types a formula over its fields (a field
 * picker lists every name it may use), checks it against sample values (the
 * live sample result is the server's own evaluator over the placed
 * declaration) and drafts it as one `addDerivedValue` member, the change
 * kind the AI drafter proposes too. Server-rendered, works with scripts off.
 * The forms themselves are rendered by `customize-screen.ts`, the one admitted
 * Customize renderer (SURF001); this file names the fields they offer.
 */
import type { ReadAs } from '../../../packages/canonical-model/src/line-totals-schema.js';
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
    ...(target.otherKinds ?? []).map((field) => ({
      ...field,
      date: field.holds === 'date',
    })),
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
