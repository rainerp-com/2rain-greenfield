import { z } from 'zod';

import type { DisplayArithmetic } from './calculated-display.js';

/** ADR-0094 declarations (see line-totals.ts). */
export type DerivedTerm =
  | { readonly kind: 'field'; readonly fieldId: string }
  | { readonly kind: 'decimalLiteral'; readonly value: string }
  | {
      readonly kind: 'arithmetic';
      readonly operator: DisplayArithmetic;
      readonly left: DerivedTerm;
      readonly right: DerivedTerm;
    };

export interface DerivedDecimalDeclaration {
  readonly schemaVersion: 'v6';
  readonly fieldId: string;
  readonly entityId: string;
  readonly expression: DerivedTerm;
  readonly rounding: 'halfAwayFromZero';
  readonly absentAs?:
    | readonly {
        readonly fieldId: string;
        readonly value: string;
      }[]
    | undefined;
}

export interface RollupDeclaration {
  readonly schemaVersion: 'v6';
  readonly fieldId: string;
  readonly entityId: string;
  readonly label: string;
  readonly relationId: string;
  readonly operator: 'sum';
  readonly aggregandFieldId: string;
  readonly maximumLines: number;
  readonly materialize: 'onRead' | 'stored';
}

/**
 * X12: a header value computed on read from its totals, its stored decimals
 * and its other derived totals (subtotal less discount plus freight). It has
 * no column: like a total, it is computed in the get that reads it.
 */
export interface DerivedTotalDeclaration {
  readonly schemaVersion: 'v6';
  readonly fieldId: string;
  readonly entityId: string;
  readonly label: string;
  readonly expression: DerivedTerm;
  readonly rounding: 'halfAwayFromZero';
  readonly precision: number;
  readonly scale: number;
  readonly absentAs?:
    | readonly {
        readonly fieldId: string;
        readonly value: string;
      }[]
    | undefined;
}

export interface CreateOnlyFieldDeclaration {
  readonly schemaVersion: 'v6';
  readonly fieldId: string;
  readonly entityId: string;
}

export function rankedSourceSchemas(id: z.ZodType<string>, stored = false) {
  /**
   * A source field chosen by the value a header field holds, such as the item
   * price in the order's currency. With none matching there is no value -- a
   * price in another currency is never offered in its place.
   */
  const sourceByHeader = z.strictObject({
    headerFieldId: id,
    cases: z
      .array(
        z.strictObject({
          value: z.string().min(1).max(64),
          sourceFieldId: id,
        }),
      )
      .min(1)
      .max(8),
  });
  /**
   * A value read from the best of the ranked tables a header party is assigned
   * to, ahead of the declaration's own source -- a customer's price lists and
   * their quantity breaks (SALES-EXTRAS). The tables are the records of a List
   * that an assignment record ties to the header's party, matching header values
   * or fixed values, highest rank first; in each, the rows for the reference's
   * selection whose minimum is at or below the row's quantity (an empty quantity
   * is 1), the largest minimum winning and, among equal minimums, the lowest
   * value. The first table with such a row supplies the value -- or, with
   * `pick: 'table'`, that table's record id. With none, the declaration's own
   * source applies; a withheld read states no value. Optional v6 key (ADR-0047
   * §7).
   */
  const tieredSource = z.strictObject({
    tables: z.strictObject({
      queryId: id,
      assignment: z.strictObject({
        queryId: id,
        relationId: id,
        fieldId: id,
        headerFieldId: id,
      }),
      match: z
        .array(
          z.union([
            z.strictObject({
              fieldId: id,
              headerFieldId: id,
              ...(stored
                ? {
                    allowedValues: z
                      .array(z.string().min(1).max(64))
                      .min(1)
                      .max(64)
                      .optional(),
                  }
                : {}),
            }),
            z.strictObject({
              fieldId: id,
              value: z.string().min(1).max(180),
            }),
          ]),
        )
        .max(3),
      rankFieldId: id,
      /** How a picked table is named: its exact get and the field it shows. */
      getQueryId: id.optional(),
      labelFieldId: id.optional(),
    }),
    rows: z.strictObject({
      queryId: id,
      relationId: id,
      referenceFieldId: id,
      minimumFieldId: id,
      quantityFieldId: id,
      valueFieldId: id,
    }),
    pick: z.literal('table').optional(),
  });
  return { sourceByHeader, tieredSource };
}

function resolvedValueParts(id: z.ZodType<string>) {
  const { sourceByHeader, tieredSource } = rankedSourceSchemas(id, true);
  const range = z.strictObject({ fromFieldId: id, toFieldId: id });
  const refusal = z.string().regex(/^[A-Z][A-Z0-9_]{1,79}$/u);
  const fields = {
    selectionPolicy: z
      .strictObject({
        headerDateFieldId: id,
        frozenDateFieldId: id,
        rowRange: range,
        assignmentRange: range,
        companyEntityId: id,
        restrictFallbackFieldId: id,
        overridePermissionId: id,
        maximumReductionPercent: z.int().min(0).max(100),
        refusals: z.strictObject({
          overlap: refusal,
          ambiguous: refusal,
          belowFloor: refusal,
          unresolved: refusal,
        }),
      })
      .optional(),
    fieldId: id,
    referenceFieldId: id,
    parentRelationId: id,
    sourceByHeader,
    basisFieldId: id,
    sourceRowFieldId: id,
    referenceValueFieldId: id,
    tableFieldId: id,
    actorFieldId: id,
    basis: z.strictObject({
      ranked: z.string().min(1),
      fallback: z.string().min(1),
      override: z.string().min(1),
    }),
  };
  const declared = z.strictObject({
    ...fields,
    schemaVersion: z.literal('v6'),
    entityId: id,
    referenceQueryId: id,
    tiers: tieredSource.omit({ pick: true }).extend({
      tables: tieredSource.shape.tables.omit({
        getQueryId: true,
        labelFieldId: true,
      }),
    }),
  });
  const match = z.union([
    z.strictObject({ fieldId: id, value: z.string() }),
    z.strictObject({
      fieldId: id,
      headerFieldId: id,
      allowedValues: z
        .array(z.string().min(1).max(64))
        .min(1)
        .max(64)
        .optional(),
      options: z
        .array(z.strictObject({ label: z.string(), optionId: id }))
        .optional(),
    }),
  ]);
  const compiled = z.strictObject({
    ...fields,
    referenceEntityId: id,
    tables: z.strictObject({
      entityId: id,
      rankFieldId: id,
      match: z.array(match),
      assignment: tieredSource.shape.tables.shape.assignment
        .omit({ queryId: true })
        .extend({ entityId: id }),
    }),
    rows: tieredSource.shape.rows
      .omit({ queryId: true })
      .extend({ entityId: id }),
  });
  return { declared, compiled };
}

export const compiledResolvedValuesSchema = z
  .array(resolvedValueParts(z.string().min(1)).compiled)
  .min(1)
  .max(128);
export type CompiledResolvedValue = z.infer<
  typeof compiledResolvedValuesSchema
>[number];

export function lineTotalsSchemas(
  canonicalId: z.ZodType<string>,
  label: z.ZodType<string>,
  decimal: z.ZodType<string>,
) {
  const term: z.ZodType<DerivedTerm> = z.lazy(() =>
    z.discriminatedUnion('kind', [
      z.strictObject({ kind: z.literal('field'), fieldId: canonicalId }),
      z.strictObject({ kind: z.literal('decimalLiteral'), value: decimal }),
      z.strictObject({
        kind: z.literal('arithmetic'),
        operator: z.enum(['add', 'subtract', 'multiply']),
        left: term,
        right: term,
      }),
    ]),
  );
  const derivedDecimal: z.ZodType<DerivedDecimalDeclaration> = z.strictObject({
    schemaVersion: z.literal('v6'),
    fieldId: canonicalId,
    entityId: canonicalId,
    expression: term,
    rounding: z.literal('halfAwayFromZero'),
    absentAs: z
      .array(z.strictObject({ fieldId: canonicalId, value: decimal }))
      .min(1)
      .max(16)
      .optional(),
  });
  const rollup: z.ZodType<RollupDeclaration> = z.strictObject({
    schemaVersion: z.literal('v6'),
    fieldId: canonicalId,
    entityId: canonicalId,
    label,
    relationId: canonicalId,
    operator: z.literal('sum'),
    aggregandFieldId: canonicalId,
    maximumLines: z.int().min(1).max(100_000),
    materialize: z.enum(['onRead', 'stored']),
  });
  const derivedTotal: z.ZodType<DerivedTotalDeclaration> = z.strictObject({
    schemaVersion: z.literal('v6'),
    fieldId: canonicalId,
    entityId: canonicalId,
    label,
    expression: term,
    rounding: z.literal('halfAwayFromZero'),
    precision: z.int().min(1).max(38),
    scale: z.int().min(0).max(36),
    absentAs: z
      .array(z.strictObject({ fieldId: canonicalId, value: decimal }))
      .min(1)
      .max(16)
      .optional(),
  });
  const createOnly: z.ZodType<CreateOnlyFieldDeclaration> = z.strictObject({
    schemaVersion: z.literal('v6'),
    fieldId: canonicalId,
    entityId: canonicalId,
  });
  return {
    resolvedValues: z
      .array(resolvedValueParts(canonicalId).declared)
      .min(1)
      .max(128)
      .optional(),
    derivedDecimals: z.array(derivedDecimal).min(1).max(128).optional(),
    rollups: z.array(rollup).min(1).max(64).optional(),
    derivedTotals: z.array(derivedTotal).min(1).max(64).optional(),
    createOnlyFields: z.array(createOnly).min(1).max(256).optional(),
  };
}
