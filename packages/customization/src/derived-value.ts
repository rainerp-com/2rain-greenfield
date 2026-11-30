import { z } from 'zod';

/**
 * X12 (ADR-0094 s2 member): one computed value of a record type, declared
 * through Customize. One member, four general forms:
 *
 * - `derived`: an existing stored decimal, money or quantity field the server
 *   computes from same-row inputs and other derived values of the row
 *   (a line amount, a line allowance, a line net).
 * - `total`: a header value that sums one stored decimal of its lines over
 *   one parent-scoped relation, computed on read (a subtotal).
 * - `derivedTotal`: a header value computed on read from its totals, stored
 *   decimals and other derived totals (subtotal plus freight).
 * - `createOnly`: a stored field fixed at creation (the currency a total
 *   reads must be).
 *
 * A total and a derived total get their field ID from their label, as a
 * calculated display does; an expression names one by `{ kind: 'value',
 * label }`, so the model never invents an ID (rule 10). The compiler's
 * binder decides every typing, ordering and cycle question; this member only
 * places the declaration.
 */
const canonicalId = z
  .string()
  .min(1)
  .max(180)
  .regex(
    /^[a-z][a-z0-9]*(?:\.[a-z][a-z0-9]*)+:[a-z][a-z0-9]*(?:[._-][a-z0-9]+)*$/u,
  );
const label = z.string().trim().min(1).max(80);
const decimal = z
  .string()
  .regex(/^(?:0|-?(?:[1-9]\d*(?:\.\d*[1-9])?|0\.\d*[1-9]))$/u);

export type DerivedValueTerm =
  | { readonly kind: 'field'; readonly fieldId: string }
  | { readonly kind: 'value'; readonly label: string }
  | { readonly kind: 'decimalLiteral'; readonly value: string }
  | {
      readonly kind: 'arithmetic';
      readonly operator: 'add' | 'subtract' | 'multiply';
      readonly left: DerivedValueTerm;
      readonly right: DerivedValueTerm;
    }
  // X7: date maths, placed as the canonical terms (bindLineTotals types them).
  | {
      readonly kind: 'duration';
      readonly unit: 'days' | 'hours' | 'minutes';
      readonly from: DerivedValueTerm;
      readonly to: DerivedValueTerm;
      readonly scale: number;
      readonly rounding: 'halfAwayFromZero' | 'ceiling' | 'floor';
    }
  | {
      readonly kind: 'shift';
      readonly unit: 'days' | 'hours' | 'minutes';
      readonly from: DerivedValueTerm;
      readonly amount: DerivedValueTerm;
    };
const unit = z.enum(['days', 'hours', 'minutes']);

export const DerivedValueTermSchema: z.ZodType<DerivedValueTerm> = z.lazy(() =>
  z.discriminatedUnion('kind', [
    z.strictObject({ kind: z.literal('field'), fieldId: canonicalId }),
    z.strictObject({ kind: z.literal('value'), label }),
    z.strictObject({ kind: z.literal('decimalLiteral'), value: decimal }),
    z.strictObject({
      kind: z.literal('arithmetic'),
      operator: z.enum(['add', 'subtract', 'multiply']),
      left: DerivedValueTermSchema,
      right: DerivedValueTermSchema,
    }),
    z.strictObject({
      kind: z.literal('duration'),
      unit,
      from: DerivedValueTermSchema,
      to: DerivedValueTermSchema,
      scale: z.int().min(0).max(6),
      rounding: z.enum(['halfAwayFromZero', 'ceiling', 'floor']),
    }),
    z.strictObject({
      kind: z.literal('shift'),
      unit,
      from: DerivedValueTermSchema,
      amount: DerivedValueTermSchema,
    }),
  ]),
);

const absentAs = z
  .array(z.strictObject({ fieldId: canonicalId, value: decimal }))
  .min(1)
  .max(16)
  .optional();

export const AddDerivedValueSchema = z.strictObject({
  kind: z.literal('addDerivedValue'),
  schemaVersion: z.literal('v6'),
  entity: canonicalId,
  value: z.discriminatedUnion('kind', [
    z.strictObject({
      kind: z.literal('derived'),
      fieldId: canonicalId,
      expression: DerivedValueTermSchema,
      absentAs,
    }),
    z.strictObject({
      kind: z.literal('total'),
      label,
      relationId: canonicalId,
      aggregandFieldId: canonicalId,
      maximumLines: z.int().min(1).max(100_000).optional(),
    }),
    z.strictObject({
      kind: z.literal('derivedTotal'),
      label,
      expression: DerivedValueTermSchema,
      scale: z.int().min(0).max(36),
      precision: z.int().min(1).max(38).optional(),
      absentAs,
    }),
    z.strictObject({ kind: z.literal('createOnly'), fieldId: canonicalId }),
  ]),
});
export type AddDerivedValuePatch = z.infer<typeof AddDerivedValueSchema>;

export const DERIVED_VALUE_DRAFTER_GUIDANCE =
  'Use for a value the system computes instead of a person typing it: a number, a total, a date moved by days, or the time between two dates. "derived": an EXISTING number or money field of the record computed from other number fields of the same record and other derived values (line amount = quantity x price; discount amount = amount x discount % x 0.01; net = amount - discount amount); the field is then never typed in. "total": a new value on a record that sums one number or money field of its lines (relationId is the line table\'s parent link). "derivedTotal": a new value on a record computed from its totals and its own number fields (total = subtotal + freight); name a total or derived total by { kind: "value", label }. "createOnly": a field fixed once the record is created; a total over amounts whose currency is a stored field needs that currency field createOnly and required. Put a whole chain in one changeSet, each value after the values it reads. Never divide; use multiply by a literal such as 0.01. Dates: { kind: "duration", unit, from, to, scale, rounding } is a number from one date or date-time field to another (days for dates; hours, minutes or civil days for date-times; rounding "ceiling" counts a part day as a whole); { kind: "shift", unit, from, amount } moves one by a whole number and fills a date or date-time field (warranty end = sold + 365 days).';
