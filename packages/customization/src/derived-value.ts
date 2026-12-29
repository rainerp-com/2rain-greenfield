import { z } from 'zod';

import {
  FORMULA_FUNCTION_NAMES,
  MAXIMUM_CASES,
  MAXIMUM_FUNCTION_SCALE,
  MAXIMUM_FUNCTION_VALUES,
} from '../../canonical-model/src/formula-functions.js';
import {
  CALCULATION_ROUNDINGS,
  READ_AS,
  type CalculationRounding,
  type CallTerm,
  type ChooseTerm,
  type ReadAs,
  type TestTerm,
  type WrittenDateTerm,
  type WrittenTextTerm,
  type WrittenYesNoTerm,
} from '../../canonical-model/src/line-totals-schema.js';

/**
 * X12 (ADR-0094 s2 member): one computed value of a record type, declared
 * through Customize. One member, four general forms:
 *
 * - `derived`: an existing stored decimal, money or quantity field the server
 *   computes from same-row inputs and other derived values of the row
 *   (a line amount, a line allowance, a line net).
 * - `total`: a header value that sums one stored decimal of its lines over
 *   one parent-scoped relation, computed on read (a subtotal). G13: or
 *   counts, or takes the smallest or largest, over its lines or the records
 *   that link to it, counting only those that meet `where` and fall inside
 *   `window` (open checks, driving hours in the last 14 hours).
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

/**
 * UNIVERSAL-CALCULATIONS-1: a condition of an if/else, over the same terms
 * (the canonical `DerivedCondition`).
 */
export type DerivedValueCondition =
  | {
      readonly kind: 'compare';
      readonly operator:
        | 'equal'
        | 'notEqual'
        | 'lessThan'
        | 'lessThanOrEqual'
        | 'greaterThan'
        | 'greaterThanOrEqual';
      readonly left: DerivedValueTerm;
      readonly right: DerivedValueTerm;
    }
  | {
      readonly kind: 'all' | 'any';
      readonly terms: readonly DerivedValueCondition[];
    }
  // FORMULAS-1: it does not hold; this yes/no is yes.
  | { readonly kind: 'not'; readonly term: DerivedValueCondition }
  | { readonly kind: 'yes'; readonly of: DerivedValueTerm };

export type DerivedValueTerm =
  // FORMULAS-1: functions, cases, text, yes/no and written dates.
  | CallTerm<DerivedValueTerm>
  | ChooseTerm<DerivedValueTerm>
  | TestTerm<DerivedValueTerm>
  | WrittenTextTerm
  | WrittenDateTerm
  | WrittenYesNoTerm
  // UNIVERSAL-CALCULATIONS-1: the calculation terms, placed as the canonical
  // terms (bindLineTotals types, orders and cycle-checks them).
  | {
      readonly kind: 'least' | 'greatest';
      readonly left: DerivedValueTerm;
      readonly right: DerivedValueTerm;
    }
  | {
      readonly kind: 'round';
      readonly operand: DerivedValueTerm;
      readonly scale: number;
      readonly rounding: CalculationRounding;
    }
  | {
      readonly kind: 'conditional';
      readonly when: DerivedValueCondition;
      readonly then: DerivedValueTerm;
      readonly else: DerivedValueTerm;
      readonly emptyIs?: 'no' | undefined;
    }
  | {
      readonly kind: 'dayCount';
      readonly days: 'weekdays' | 'weekendDays';
      readonly from: DerivedValueTerm;
      readonly to: DerivedValueTerm;
    }
  | {
      readonly kind: 'calendarCount';
      readonly count: 'months' | 'weeks' | 'days';
      readonly from: DerivedValueTerm;
      readonly to: DerivedValueTerm;
    }
  | {
      readonly kind: 'field';
      readonly fieldId: string;
      readonly as?: ReadAs | undefined;
    }
  | {
      readonly kind: 'value';
      readonly label: string;
      readonly as?: ReadAs | undefined;
    }
  | { readonly kind: 'decimalLiteral'; readonly value: string }
  | {
      readonly kind: 'arithmetic';
      readonly operator: 'add' | 'subtract' | 'multiply' | 'divide';
      readonly left: DerivedValueTerm;
      readonly right: DerivedValueTerm;
      /**
       * FAB-GAPS-2: a division's decimal places. Omitted: the value's own
       * places when the division is the whole value, otherwise the value's places plus the power of
       * ten of a literal multiplier above it. Only a division takes it.
       */
      readonly scale?: number | undefined;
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
    }
  // G16-LINKED-READS-S2: a number of the line's own header, through the line
  // table's parent link (one hop; re-derived when the header changes).
  | {
      readonly kind: 'path';
      readonly relationIds: readonly [string];
      readonly fieldId: string;
      readonly as?: ReadAs | undefined;
    };
const unit = z.enum(['days', 'hours', 'minutes']);
/** FAB-GAPS-2: a division inside a larger expression keeps six places. */
export const DEFAULT_NESTED_QUOTIENT_SCALE = 6;

const emptyIs = z.literal('no').optional();
const as = z.enum(READ_AS).optional();
/** FORMULAS-1: the formula as a person typed it, kept to be shown again. */
const typed = z.string().min(1).max(2_000).optional();

export const DerivedValueConditionSchema: z.ZodType<DerivedValueCondition> =
  z.lazy(() =>
    z.discriminatedUnion('kind', [
      z.strictObject({
        kind: z.literal('compare'),
        operator: z.enum([
          'equal',
          'notEqual',
          'lessThan',
          'lessThanOrEqual',
          'greaterThan',
          'greaterThanOrEqual',
        ]),
        left: DerivedValueTermSchema,
        right: DerivedValueTermSchema,
      }),
      z.strictObject({
        kind: z.enum(['all', 'any']),
        terms: z.array(DerivedValueConditionSchema).min(2).max(8),
      }),
      z.strictObject({
        kind: z.literal('not'),
        term: DerivedValueConditionSchema,
      }),
      z.strictObject({ kind: z.literal('yes'), of: DerivedValueTermSchema }),
    ]),
  );

export const DerivedValueTermSchema: z.ZodType<DerivedValueTerm> = z.lazy(() =>
  z.discriminatedUnion('kind', [
    z.strictObject({
      kind: z.enum(['least', 'greatest']),
      left: DerivedValueTermSchema,
      right: DerivedValueTermSchema,
    }),
    z.strictObject({
      kind: z.literal('round'),
      operand: DerivedValueTermSchema,
      scale: z.int().min(0).max(18),
      rounding: z.enum(CALCULATION_ROUNDINGS),
    }),
    z.strictObject({
      kind: z.literal('conditional'),
      when: DerivedValueConditionSchema,
      then: DerivedValueTermSchema,
      else: DerivedValueTermSchema,
      emptyIs,
    }),
    z.strictObject({
      kind: z.literal('call'),
      name: z.enum(FORMULA_FUNCTION_NAMES),
      args: z.array(DerivedValueTermSchema).max(MAXIMUM_FUNCTION_VALUES),
      scale: z.int().min(0).max(MAXIMUM_FUNCTION_SCALE).optional(),
    }),
    z.strictObject({
      kind: z.literal('choose'),
      cases: z
        .array(
          z.strictObject({
            when: DerivedValueConditionSchema,
            then: DerivedValueTermSchema,
          }),
        )
        .min(1)
        .max(MAXIMUM_CASES),
      else: DerivedValueTermSchema.optional(),
      emptyIs,
    }),
    z.strictObject({
      kind: z.literal('test'),
      when: DerivedValueConditionSchema,
    }),
    z.strictObject({
      kind: z.literal('textLiteral'),
      // 400 letters in a design; the assistant writes a whole formula in one
      // (`spokenFormula`, ai-draft.ts), which never reaches a design as text.
      value: z.string().max(2_000),
    }),
    z.strictObject({ kind: z.literal('dateLiteral'), value: z.iso.date() }),
    z.strictObject({ kind: z.literal('yesNoLiteral'), value: z.boolean() }),
    z.strictObject({
      kind: z.literal('dayCount'),
      days: z.enum(['weekdays', 'weekendDays']),
      from: DerivedValueTermSchema,
      to: DerivedValueTermSchema,
    }),
    z.strictObject({
      kind: z.literal('calendarCount'),
      count: z.enum(['months', 'weeks', 'days']),
      from: DerivedValueTermSchema,
      to: DerivedValueTermSchema,
    }),
    z.strictObject({ kind: z.literal('field'), fieldId: canonicalId, as }),
    z.strictObject({ kind: z.literal('value'), label, as }),
    z.strictObject({ kind: z.literal('decimalLiteral'), value: decimal }),
    z
      .strictObject({
        kind: z.literal('arithmetic'),
        operator: z.enum(['add', 'subtract', 'multiply', 'divide']),
        left: DerivedValueTermSchema,
        right: DerivedValueTermSchema,
        scale: z.int().min(0).max(18).optional(),
      })
      .refine(
        (term) => term.operator === 'divide' || term.scale === undefined,
        'Only a division takes decimal places.',
      ),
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
    z.strictObject({
      kind: z.literal('path'),
      relationIds: z.tuple([canonicalId]),
      fieldId: canonicalId,
      as,
    }),
  ]),
);

// G13: a total's filter, as conditions on the counted records' own fields
// (all must hold), and its window over one of their dates.
const AGGREGATE_CONDITIONS = [
  'equal',
  'notEqual',
  'lessThan',
  'lessThanOrEqual',
  'greaterThan',
  'greaterThanOrEqual',
  'present',
  'absent',
] as const;
export const AggregateConditionSchema = z.strictObject({
  fieldId: canonicalId,
  operator: z.enum(AGGREGATE_CONDITIONS),
  value: z.string().max(4_000).optional(),
  otherFieldId: canonicalId.optional(),
});
const windowEnd = z.strictObject({
  fieldId: canonicalId,
  shift: z
    .strictObject({
      unit: unit,
      amount: z.int().min(-527_040).max(527_040),
    })
    .optional(),
  inclusive: z.boolean().optional(),
});
export const AggregateWindowSchema = z.strictObject({
  fieldId: canonicalId,
  from: windowEnd.optional(),
  to: windowEnd.optional(),
});

/**
 * TOTALS-SHOWN-1: where people see a total: its record page, and the list of
 * its record type. Absent on a change drafted before the choice existed.
 */
export const TOTAL_PLACES = ['page', 'list'] as const;
const showOn = z
  .array(z.enum(TOTAL_PLACES))
  .max(2)
  .refine((places) => new Set(places).size === places.length, {
    message: 'Name each place once.',
  });

/** A drafted total with its places stated: both, unless the draft names them. */
export function withTotalPlaces(
  member: Readonly<Record<string, unknown>>,
): Readonly<Record<string, unknown>> {
  const value = member.value as Record<string, unknown> | null | undefined;
  return (value?.kind === 'total' || value?.kind === 'derivedTotal') &&
    value.showOn === undefined
    ? { ...member, value: { ...value, showOn: [...TOTAL_PLACES] } }
    : member;
}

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
      typed,
      absentAs,
      // PRICE-LIST-ANY-1: records saved already keep what was typed.
      savedRecords: z.literal('keep').optional(),
      // BILLING-RULES-REDO-1: pricing rules on a priced line's money amount
      // (canonical-model line-pricing.ts): the expression is the gross.
      pricing: z
        .strictObject({
          noChargeFieldId: canonicalId.optional(),
          percentOffFieldId: canonicalId.optional(),
          amountOffFieldId: canonicalId.optional(),
        })
        .optional(),
    }),
    z.strictObject({
      kind: z.literal('total'),
      label,
      // The records totalled: a line table's parent link or a link into
      // this record. TIME-TOTALS-1: omitted for `source` timeEntries.
      relationId: canonicalId.optional(),
      // TIME-TOTALS-1 (FAB-GAPS-3 F4): the time clocked on this record, in
      // place of relationId: sum = hours (closed entries), count = entries.
      // MADE-PLAN-1: or the records of a type that a button of THIS record
      // made: invoices by their amount, others by a number of theirs.
      // FACTS-OF-DATES-1: or the time of its own booking in one role.
      source: z
        .union([
          z.strictObject({ kind: z.literal('timeEntries') }),
          z.strictObject({ kind: z.literal('made'), entityId: canonicalId }),
          z.strictObject({
            kind: z.literal('booking'),
            slotId: canonicalId,
            count: z.enum(['months', 'weeks', 'days']),
          }),
        ])
        .optional(),
      // TIME-TOTALS-1: the hours' decimal places (default 2).
      scale: z.int().min(0).max(4).optional(),
      // G13: count names no field; sum, min and max name one.
      operator: z.enum(['sum', 'count', 'min', 'max']).optional(),
      aggregandFieldId: canonicalId.optional(),
      maximumLines: z.int().min(1).max(100_000).optional(),
      where: z.array(AggregateConditionSchema).min(1).max(8).optional(),
      // FAB-GAPS-3 F2: count only the records in these stages (labels of the
      // counted type's lifecycle; stored as its state IDs). ANDed with where.
      stages: z.array(label).min(1).max(12).optional(),
      window: AggregateWindowSchema.optional(),
      showOn: showOn.optional(),
    }),
    z.strictObject({
      kind: z.literal('derivedTotal'),
      label,
      expression: DerivedValueTermSchema,
      typed,
      // FORMULAS-1: what it gives, where that is no number.
      gives: z.enum(['text', 'yesNo', 'date']).optional(),
      scale: z.int().min(0).max(36),
      precision: z.int().min(1).max(38).optional(),
      absentAs,
      showOn: showOn.optional(),
    }),
    z.strictObject({
      kind: z.literal('createOnly'),
      fieldId: canonicalId,
      savedRecords: z.literal('keep').optional(),
    }),
    // A total that is live already, shown where it is not yet.
    z.strictObject({ kind: z.literal('show'), label, showOn: showOn.min(1) }),
  ]),
});
export type AddDerivedValuePatch = z.infer<typeof AddDerivedValueSchema>;

export const SPOKEN_FORMULA_GUIDANCE =
  'Write expression as { kind: "textLiteral", value: "=..." }, the formula as a person types it in Excel, fields by their label in brackets: "=[Quantity] * [Price]", "=IF([Due] < TODAY(), \"late\", \"\")", "=CONCAT([First], \" \", [Last])", "=EOMONTH([Date], 0) + 30", "=SUMIF([Lines].[Kind], \"x\", [Lines].[Amount])"; [Link].[Field] one step along a link, header[Field] on a line. It also fills a text, a yes/no (a condition), a date or a choice (by the option\'s name). Known: AVERAGE ABS MOD POWER SQRT INT ROUNDUP ROUNDDOWN AND OR NOT IFS SWITCH IFERROR ISBLANK SUMIFS COUNTIF COUNTIFS AVERAGEIF INDEX MATCH XLOOKUP YEAR MONTH DAY EDATE DATEDIF NETWORKDAYS LEFT RIGHT MID UPPER LOWER LEN TRIM FIND SUBSTITUTE TEXT VALUE. TODAY() stands only in a derivedTotal, which is worked out when somebody looks and then needs no total. A comparison with an empty value answers no: say so when it changes a result.';

export const DERIVED_VALUE_DRAFTER_GUIDANCE =
  'A value the system computes: a number, a total, a date moved by days, or the time between two dates. "derived": an EXISTING number or money field of the record computed from other number fields of the same record and other derived values (line amount = quantity x price; discount amount = amount x discount % x 0.01; net = amount - discount amount); the field is then never typed in. "total": a new value on a record that sums one number or money field of its lines (relationId is the line table\'s parent link), or of the records linking to it (relationId is their link), and aggregandFieldId may then be one of THEIR totals, declared earlier, to add a total of totals (project material cost = sum of every phase material cost); operator "count" (no aggregandFieldId), "min" or "max" instead; where: conditions on those records\' own fields, all must hold (operator present/absent need no value); stages: only the records in these stages of their lifecycle, by stage name (approved change orders: stages ["Approved"]), ANDed with where; source { kind: "timeEntries" } in place of relationId: the hours clocked on THIS record (a record type with Time entries; a clock that still runs counts up to now on the page; what is billed, paid or booked counts closed entries only), operator "sum" = hours with "scale" decimal places (default 2) or "count" = entries, no aggregandFieldId, where, stages or window; a parent adds its records\' clocked hours with a total over their link whose aggregandFieldId is that hours total (project actual hours = sum of every phase actual hours), and a derived total divides it (% of plan = actual hours / planned hours x 100); source { kind: "made", entityId } in place of relationId: the records of that type that THIS record\'s own button made (listed under "What a button makes"): for invoices the amounts billed so far, issued and not voided, with no aggregandFieldId; for other records aggregandFieldId is a listed number of theirs; or operator "count"; no relationId, where, stages or window (billed so far; left = order total - billed so far as a derivedTotal); window: { fieldId: their required date, from/to: { fieldId: this record\'s date, shift: { unit, amount }, inclusive } } (last 30 days = from start shift -30 days). "derivedTotal": a new value on a record computed from its totals and its own number fields (total = subtotal + freight); name a total or derived total by { kind: "value", label }. A total or derived total stands on the record page (under the lines it adds up) and in the list of its record type; send showOn ["page"], ["list"] or [] only when the request says where it is shown, and [] for a total that only feeds another formula. "show": a total that exists already but is not shown there yet: { kind: "show", label: its name, showOn } places it without making it again. "createOnly": a field fixed once the record is created; a total over amounts whose currency is a stored field needs that currency field createOnly and required. Where records are saved already, a field that people typed until now can still become "derived", and a field can still become "createOnly", with savedRecords "keep": saved records keep what they have until something it is made of is changed on them; without it the change is refused there, and pricing rules are always refused there. Put a whole chain in one changeSet, each value after the values it reads. Divide with operator "divide" (percent complete = earned hours / planned hours x 100; cost per unit = cost / quantity): the quotient is exact, rounded half away from zero to "scale" decimal places (omit scale to use the value\'s own places; inside a larger expression it defaults to the value\'s places plus the power of ten of a literal multiplier, so x 100 keeps two more), and a zero divisor leaves the value empty, never an error. Money / money of the same currency is a plain number, money / number is money, money / quantity is money, quantity / quantity of the same unit is a number; a number cannot be divided by money or a quantity. For a percent use a literal such as 0.01 or 100. Dates: { kind: "duration", unit, from, to, scale, rounding } is a number from one date or date-time field to another (days for dates; hours, minutes or civil days for date-times; rounding "ceiling" counts a part day as a whole); { kind: "shift", unit, from, amount } moves one by a whole number and fills a date or date-time field (warranty end = sold + 365 days). A line value may read a number of its OWN header: { kind: "path", relationIds: [the line table\'s parent link], fieldId: one of the record\'s "Header numbers" } (quantity required = quantity per x the work order quantity); every line updates when the header changes. A record\'s value may also read a number of a record one of its links points to: { kind: "path", relationIds: [that link], fieldId: one of the record\'s "Linked numbers" } (client discount = the client\'s discount percent); it is read when this record is saved, and a later change of the linked record alone does not recalculate it. A stored value is never computed from both a total of its lines and a linked record\'s value (nor from a value computed from such a total and a linked record\'s value): read the linked value into its own field first, then use that field with the total. Any other link, money and dates are refused: show that field as a column instead. Pricing on a line\'s money amount: "derived" with pricing { noChargeFieldId: a yes/no field (ticked = 0), percentOffFieldId: a plain number field 0 to 100, amountOffFieldId: a money field in the same currency }, each optional and each an EXISTING field of the same line; the expression is the gross (quantity x unit price); percent comes off first, then the amount, rounded once half to even to the currency\'s cents (a quotient in the gross is kept exact); a credit line keeps its sign; a percent outside 0 to 100, a negative amount off or a discount bigger than the line is refused when the line is saved. Calculations: { kind: "least" | "greatest", left, right } (minimum duration = greatest of days and 3; overtime = greatest of hours - 8 and 0); { kind: "round", operand, scale, rounding: "halfEven" | "halfAwayFromZero" | "ceiling" | "floor" } rounds once to at most the field\'s places (a division as its operand, or as a branch of an if/else or min/max there, is rounded straight to those places by that rounding; a division anywhere else under a round is refused: put it in its own field); { kind: "conditional", when: { kind: "compare", operator, left, right } or { kind: "all" | "any", terms }, then, else } picks one of two values of the same currency and unit (empty while a compared value is empty); { kind: "dayCount", days: "weekdays" | "weekendDays", from, to } counts the days from one date up to another that fall Monday-Friday or Saturday-Sunday; { kind: "calendarCount", count: "months" | "weeks" | "days", from, to } gives the whole calendar months from one date to another, or the whole weeks left after those months, or the days left after both (3 June to 20 July: 1, 2 and 3), a started day counting as a day, so an allowance is months x 160 + weeks x 40 + days x 8; its from and to, and those of a duration, may also be { kind: "path" } to a listed date of the header or of a linked record (read when this record is saved); total source { kind: "booking", slotId, count } gives the same three for the time a listed booking role was really charged, from hand-over until its charge ended (stopped, else collected, else back), empty while the charge goes on, no other key; compute the allowance from such totals as a derivedTotal. Nest at most four levels: put a longer formula in a chain of derived values, each after the values it reads.';
