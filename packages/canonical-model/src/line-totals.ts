import { mustBeGiven } from './older-may-lack.js';
import { canonicalize } from './canonicalize.js';
import { isItemEntity, itemAmountCurrency } from './item-costs.js';
import { itemFlowsOf } from './item-flow.js';
import { roleReadsOf } from './role-reads.js';
import { keptToOwn } from './role-reads-schema.js';
import {
  pricedValues,
  startingValueFields,
  type StartingCurrency,
  MAXIMUM_TOLD,
  startingValues,
  startsByPlaces,
  startingEvidence,
  type CompiledMemory,
  type CompiledStartingValue,
  type DeclaredPrices,
  type StartingPrices,
  type StartingValueDeclaration,
} from './starting-value-schema.js';
import {
  fieldIsWorkedWith,
  saysLineAccount,
  textOfPayment,
  holdsAnId,
  linkIsMoreThanAName,
  memoriesInOrder,
  moreThanAName,
  startingLinksInOrder,
} from './link-start.js';
import { createdLists, givesTimeBack } from './document-generation-schema.js';
import {
  displayArithmeticType,
  type DisplayArithmetic,
  type DisplayDecimalType,
} from './calculated-display.js';
import {
  logicalDecimals,
  validatesAggregates,
  zeroComparesStoredMoney,
} from './formula-validation-bindings.js';
import {
  civilDateText,
  DURATION_INTEGER_DIGITS,
  calendarCountBetween,
  durationBetween,
  readTemporal,
  sameTemporal,
  shiftTemporal,
  type TemporalRead,
  type TemporalValue,
} from './date-maths.js';
import {
  denominatorOf,
  dividedBy,
  negated,
  plus,
  roundedTo as roundedOnce,
  times,
  type ExactNumber,
} from './exact-fraction.js';
import { withoutTrailing } from './linear-text.js';
import { comparesDateTimes } from './formula-validation-bindings.js';
import { documentGenerationsOf } from './document-generation.js';
import {
  bindingMinorUnit,
  LINE_PRICING_ROUNDING,
  MAXIMUM_PERCENT_SCALE,
  parseLinePricing,
  priceLine,
  type Ratio,
  pricingFieldIds,
  type LinePricing,
} from './line-pricing.js';
import {
  calculationChildren,
  comparisonRefusal,
  conditionOperands,
  countDays,
  DAY_COUNT_TYPE,
  declaresFunctions,
  compareExact,
  comparisonHolds,
  evaluateCondition,
  formulaChildren,
  isFormulaTerm,
  parseFormulaTerm,
  termUsesFunctions,
  parseCalculationTerm,
  parseCalendarCount,
  parseDayCount,
  roundedType,
  roundExact,
  unifiedType,
} from './derived-calculation.js';
import type {
  CalculationRounding,
  DerivedCondition,
} from './line-totals-schema.js';
import {
  MAXIMUM_FORMULA_TEXT,
  workOut,
  writtenDay,
  type FormulaFault,
  type FormulaFunction,
  type FormulaType,
  type FormulaValue,
} from './formula-functions.js';
import {
  CHOICE_IN_TEXT,
  choiceRefusal,
  formulaTyper,
  TODAY_IN_STORED,
} from './formula-types.js';
import type { SavedDateTime } from './date-time-field.js';
import { unicodeCaseFold } from './unicode-case-fold.js';
import {
  DATE_MATHS_UNITS,
  DURATION_ROUNDINGS,
  MAXIMUM_DURATION_SCALE,
  MAXIMUM_QUOTIENT_SCALE,
  QUOTIENT_ROUNDINGS,
  READ_AS,
  type DerivedArithmetic,
  type ReadAs,
} from './line-totals-schema.js';
import {
  aggregateChildFieldIds,
  aggregateReadQuery,
  aggregateShape,
  aggregateStageField,
  bindAggregateFilter,
  bindAggregateWindow,
  directlyWrittenEntityIds,
  type CompiledAggregateFilter,
  type CompiledAggregateWindow,
} from './filtered-aggregates.js';
import { formulaFieldType } from './formula-validation-bindings.js';
import {
  BOOKED_TIME_COUNTS,
  BOOKED_TIME_DIGITS,
  BOOKED_TIME_SENTENCES,
  BOOKED_TIME_SOURCE,
  bookedTimeRoles,
  type BookedTimeCount,
} from './booked-time.js';
import {
  DEFAULT_TIME_TOTAL_SCALE,
  TIME_TOTAL_SENTENCES,
  TIME_TOTAL_WHOLE_DIGITS,
  TIME_TOTAL_SOURCE,
  timeTotalRead,
} from './time-totals.js';
import {
  AGGREGATE_OPERATORS,
  MAXIMUM_TIME_TOTAL_SCALE,
  MAXIMUM_WINDOW_SHIFT,
} from './line-totals-schema.js';
import {
  ValidationPredicateDefinitionSchema,
  type VersionedNormalizedApplicationPackage,
} from './schemas.js';
import type { FormulaValidationFieldType } from './formula-validation-bindings.js';
import type { ValidationPredicate } from './formula-validation.js';
import { byNameOnlyPermissions, selectionHolds } from './permission-by-name.js';
import {
  creditTypes,
  invoiceType,
  MADE_TOTAL_RECORDS,
  MADE_TOTAL_SENTENCES,
  MADE_TOTAL_SOURCE,
  madeBy,
  stagesOfType,
  type CompiledMadeSource,
} from './made-totals.js';

/**
 * ADR-0094: three optional v6 declarations, each the general form of a block.
 *
 * - A DERIVED STORED DECIMAL (`derivedDecimals`): a stored decimal, money or
 *   quantity field whose value the server computes on every write of its row
 *   from same-row exact arithmetic (add, subtract, multiply; depth at most 4),
 *   rounded half away from zero to the target's scale. A rental line's days x
 *   rate, a work order's hours x rate, an order line's quantity x price less a
 *   percent discount, a timesheet's hours x factor.
 * - A ROLLUP (`rollups`): a header value that sums one stored decimal of its
 *   lines over one declared parent-scoped relation, computed on read in slice
 *   1 (F5-a). Any document with lines: contracts, orders, invoices, quotes,
 *   timesheets, tax evidence.
 * - A CREATE-ONLY FIELD (`createOnlyFields`): any stored field that is written
 *   on create and refused on update: a document's currency, a contract type,
 *   anything fixed at creation.
 *
 * Omission emits nothing anywhere, so a release without these keys keeps the
 * bytes the preceding compiler produced.
 */
// Operation catalog reader 8: derived fields, create-only fields, the
// money-against-zero comparison, and a totalled relation's maximum and header
// lock (assigned at merge; MIGRATION-RULE capability rung rule).
export const LINE_TOTALS_OPERATION_READER = 8;
// Query catalog reader 7: a get's on-read rollup (assigned at merge).
export const ROLLUP_QUERY_READER = 7;
// Operation catalog reader 16 (X12): a derived value reads another derived
// value of its row, so the pinned order is the evaluation order. An older
// reader would evaluate a dependent against its operand's PRIOR value.
export const DERIVED_CHAIN_OPERATION_READER = 16;
export const RESOLVED_VALUE_OPERATION_READER = 34;
export const DATED_RESOLUTION_OPERATION_READER = 37;

export function declaresDatedResolution(definition: unknown): boolean {
  return (
    isRecord(definition) &&
    Array.isArray(definition.resolvedValues) &&
    definition.resolvedValues.some(
      (r: unknown) => isRecord(r) && r.selectionPolicy !== undefined,
    )
  );
}
// Query catalog reader 9 (X12): a get's derived totals, computed on read from
// its totals, stored decimals and other derived totals.
export const DERIVED_TOTAL_QUERY_READER = 9;
export { DATE_MATHS_OPERATION_READER } from './date-maths.js';
export { comparesDateTimes } from './formula-validation-bindings.js';
export {
  FILTERED_AGGREGATE_OPERATION_READER,
  FILTERED_AGGREGATE_QUERY_READER,
  NESTED_AGGREGATE_QUERY_READER,
} from './filtered-aggregates.js';
export {
  LINE_TIME_TOTAL_QUERY_READER,
  TIME_TOTAL_QUERY_READER,
} from './time-totals.js';
export { MADE_TOTAL_QUERY_READER } from './made-totals.js';
export { BOOKED_TIME_QUERY_READER } from './booked-time.js';
export { validatesAggregates } from './formula-validation-bindings.js';
/** The maximum a drafter offers when the author names none (owner Q3). */
export const DEFAULT_MAXIMUM_LINES = 1_000;
export const MAXIMUM_DERIVED_DEPTH = 4;
/** The largest result precision a rollup may declare (PostgreSQL numeric). */
export const MAXIMUM_ROLLUP_PRECISION = 38;

export {
  declaresDivision,
  DIVISION_OPERATION_READER,
} from './derived-division.js';
export {
  DERIVED_ARITHMETIC,
  MAXIMUM_QUOTIENT_SCALE,
  lineTotalsSchemas,
  compiledResolvedValuesSchema,
  type CompiledPricedValue,
  type CompiledResolvedValue,
  type CreateOnlyFieldDeclaration,
  type DerivedDecimalDeclaration,
  type DerivedTerm,
  type DerivedTotalDeclaration,
  type RollupDeclaration,
} from './line-totals-schema.js';
import type {
  CompiledPricedValue,
  CompiledResolvedValue,
  CreateOnlyFieldDeclaration,
  DerivedDecimalDeclaration,
  DerivedTerm,
  DerivedTotalDeclaration,
  RollupDeclaration,
} from './line-totals-schema.js';

// ---------------------------------------------------------------------------
// Compiled contract shapes (operation and query catalogs)
// ---------------------------------------------------------------------------

/** One derived target as a create or update input contract carries it. */
export interface CompiledDerivedField {
  readonly classification: 'INTERNAL' | 'PUBLIC';
  readonly fieldId: string;
  readonly precision: number;
  readonly scale: number;
  /** BILLING-RULES-REDO-1: `halfEven` exactly when `pricing` is pinned. */
  readonly rounding: 'halfAwayFromZero' | 'halfEven';
  readonly expression: DerivedTerm;
  readonly absentAs?: Readonly<Record<string, string>>;
  /**
   * BILLING-RULES-REDO-1: the line's pricing rules, applied to the
   * expression's exact value and rounded once, half to even, to `scale`
   * (line-pricing.ts). Absent for every other value, so earlier bytes are
   * unchanged.
   */
  readonly pricing?: LinePricing;
  /**
   * X7: a derived DATE or DATE-TIME target (a shift or a copy of a date
   * value). It has no decimal digits: its precision and scale are pinned as
   * the fixed 1 and 0, and its value is a civil date or a whole logical
   * date-time. Absent for a decimal target, so slice-1 bytes are unchanged.
   */
  readonly valueType?: 'date' | 'dateTime' | 'text' | 'yesNo' | 'choice';
  /** FORMULAS-1: the options of a choice it may fill, by ID. A text's
   * `precision` is the most letters its field keeps. */
  readonly options?: readonly string[];
  /**
   * UNIVERSAL-CALCULATIONS-2 ruling 3: the totals of the record's own lines
   * this stored formula reads. The runtime computes each at every save while
   * the document is a draft, and refreshes the stored value in the same
   * transaction as every line write; once posted or issued it is frozen.
   * Absent when the formula reads no total, so earlier bytes are unchanged.
   */
  readonly totals?: readonly CompiledRollup[];
}

/**
 * G16-LINKED-READS-S2: the lines whose stored derived values read this
 * header (one hop through `relationId`), and the header fields they read. A
 * header write that changes one of `fieldIds` re-derives every live line of
 * the header in the same transaction (`headerDependents` on the header's
 * update and transition contracts).
 */
export interface CompiledHeaderDependent {
  readonly lineEntityId: string;
  readonly relationId: string;
  readonly fieldIds: readonly string[];
}

/** The pinned `headerDependents` key, read exactly; `null` when malformed. */
export function parseCompiledHeaderDependents(
  value: unknown,
): readonly CompiledHeaderDependent[] | null {
  if (!Array.isArray(value) || value.length === 0) return null;
  const out: CompiledHeaderDependent[] = [];
  const seen = new Set<string>();
  for (const entry of value) {
    if (
      !isRecord(entry) ||
      !exactKeys(entry, ['fieldIds', 'lineEntityId', 'relationId']) ||
      !isId(entry.lineEntityId) ||
      !isId(entry.relationId) ||
      !Array.isArray(entry.fieldIds) ||
      entry.fieldIds.length === 0 ||
      !entry.fieldIds.every(isId) ||
      new Set(entry.fieldIds).size !== entry.fieldIds.length ||
      seen.has(`${entry.lineEntityId} ${entry.relationId}`)
    )
      return null;
    seen.add(`${entry.lineEntityId} ${entry.relationId}`);
    out.push(
      Object.freeze({
        lineEntityId: entry.lineEntityId,
        relationId: entry.relationId,
        fieldIds: Object.freeze([...(entry.fieldIds as string[])]),
      }),
    );
  }
  return Object.freeze(out);
}

/** A line write's totalled parent: the header lock and the line maximum. */
export interface CompiledTotalledRelation {
  readonly relationId: string;
  readonly maximumLines: number;
}

/** One on-read total a header get carries. */
export interface CompiledRollup {
  readonly fieldId: string;
  readonly lineEntityId: string;
  readonly relationId: string;
  /** Absent for a count (G13). */
  readonly aggregandFieldId?: string;
  readonly precision: number;
  readonly scale: number;
  /** The line list query whose policy decides whether the total is read. */
  readonly lineQueryId: string;
  /** G13: absent for a sum, so slice-1 bytes are unchanged. */
  readonly operator?: 'count' | 'min' | 'max';
  /**
   * G13: the children are the records that point here through a link.
   * TIME-TOTALS-1: `timeEntries` is the time clocked on the record itself;
   * `relationId` is then its time block, `lineEntityId` the record type,
   * `lineQueryId` its Time list read, and a count counts entries.
   */
  readonly source?: 'link' | 'timeEntries' | 'made' | 'booking';
  /**
   * FACTS-OF-DATES-1: months, weeks or days of the record's own booking;
   * `relationId` is then its booking role, `lineQueryId` its bookings read
   * and `timePermissionId` that read's permission.
   */
  readonly booked?: BookedTimeCount;
  /** MADE-PLAN-1: what this record's own button made, and how it counts. */
  readonly made?: CompiledMadeSource;
  /**
   * TIME-TOTALS-1: the Time list's read permission, checked in SQL in each
   * record's own company; from the release, never from a request.
   */
  readonly timePermissionId?: string;
  /**
   * TIME-TOTALS-1: a roll-up of clocked-time totals reads at most this many
   * records in its one time read (the relation's declared line maximum).
   */
  readonly maximumLines?: number;
  /** G13: a child counts only when this holds (TRUE, not unknown). */
  readonly filter?: CompiledAggregateFilter;
  /** G13: a child counts only when its date is inside this window. */
  readonly window?: CompiledAggregateWindow;
  /**
   * ROLLUPS-S1: the children's own total this one adds (or compares), in
   * place of `aggregandFieldId`; it is never itself nested.
   */
  readonly aggregandTotal?: CompiledRollup;
}

/**
 * One derived total a header get carries (X12), in evaluation order: each
 * reads the get's totals, its selected stored decimals and EARLIER derived
 * totals, and is rounded once to its own declared scale.
 */
export interface CompiledDerivedTotal {
  readonly fieldId: string;
  readonly precision: number;
  readonly scale: number;
  readonly rounding: 'halfAwayFromZero';
  readonly expression: DerivedTerm;
  readonly absentAs?: Readonly<Record<string, string>>;
  /** FORMULAS-1: what it gives, where that is no number. */
  readonly valueType?: 'text' | 'yesNo' | 'date';
}

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);
const exactKeys = (
  value: Record<string, unknown>,
  required: readonly string[],
  optional: readonly string[] = [],
) =>
  required.every((key) => Object.hasOwn(value, key)) &&
  Object.keys(value).every(
    (key) => required.includes(key) || optional.includes(key),
  );
const LOOKS_AT_ITSELF =
  "A derived total reads its own record; a stored value can only read this record's own header.";
const DECIMAL = /^(?:0|-?(?:[1-9]\d*(?:\.\d*[1-9])?|0\.\d*[1-9]))$/u;
const ID =
  /^[a-z][a-z0-9]*(?:\.[a-z][a-z0-9]*)+:[a-z][a-z0-9]*(?:[._-][a-z0-9]+)*$/u;
const isId = (value: unknown): value is string =>
  typeof value === 'string' && value.length <= 180 && ID.test(value);
const isScale = (value: unknown, maximum: number): value is number =>
  Number.isSafeInteger(value) && Number(value) >= 0 && Number(value) <= maximum;

const isReadAs = (value: unknown): value is ReadAs | undefined =>
  value === undefined || (READ_AS as readonly unknown[]).includes(value);

/** The one expression language; `null`: this is none. */
export function parseTerm(value: unknown, depth = 0): DerivedTerm | null {
  if (!isRecord(value) || depth >= MAXIMUM_DERIVED_DEPTH + 1) return null;
  // UNIVERSAL-CALCULATIONS-1: least, greatest, round, if/else, day counts.
  const calculation = parseCalculationTerm<DerivedTerm>(
    value,
    depth,
    parseTerm,
    MAXIMUM_DERIVED_DEPTH,
  );
  if (calculation !== undefined) return calculation;
  if (value.kind === 'dayCount') return parseDayCount(value, depth, parseTerm);
  // FORMULAS-1: functions, cases, text, yes/no and written dates.
  const formula = parseFormulaTerm<DerivedTerm>(
    value,
    depth,
    parseTerm,
    MAXIMUM_DERIVED_DEPTH,
  );
  if (formula !== undefined) return formula;
  if (value.kind === 'calendarCount')
    return parseCalendarCount(value, depth, parseTerm);
  // G16-LINKED-READS-S2: one hop to the line's own header.
  if (value.kind === 'path')
    return exactKeys(value, ['kind', 'relationIds', 'fieldId'], ['as']) &&
      Array.isArray(value.relationIds) &&
      value.relationIds.length === 1 &&
      isId(value.relationIds[0]) &&
      isId(value.fieldId) &&
      isReadAs(value.as)
      ? Object.freeze({
          kind: 'path',
          relationIds: Object.freeze([value.relationIds[0]]) as readonly [
            string,
          ],
          fieldId: value.fieldId,
          ...(value.as ? { as: value.as } : {}),
        })
      : null;
  if (value.kind === 'field')
    return exactKeys(value, ['kind', 'fieldId'], ['as']) &&
      isId(value.fieldId) &&
      isReadAs(value.as)
      ? Object.freeze({
          kind: 'field',
          fieldId: value.fieldId,
          ...(value.as ? { as: value.as } : {}),
        })
      : null;
  if (value.kind === 'decimalLiteral')
    return exactKeys(value, ['kind', 'value']) &&
      typeof value.value === 'string' &&
      DECIMAL.test(value.value)
      ? Object.freeze({ kind: 'decimalLiteral', value: value.value })
      : null;
  if (value.kind === 'duration') {
    if (
      !exactKeys(value, ['kind', 'unit', 'from', 'to', 'scale', 'rounding']) ||
      !(DATE_MATHS_UNITS as readonly unknown[]).includes(value.unit) ||
      !(DURATION_ROUNDINGS as readonly unknown[]).includes(value.rounding) ||
      !isScale(value.scale, MAXIMUM_DURATION_SCALE)
    )
      return null;
    const from = parseTerm(value.from, depth + 1);
    const to = parseTerm(value.to, depth + 1);
    return from && to
      ? Object.freeze({
          kind: 'duration',
          unit: value.unit as (typeof DATE_MATHS_UNITS)[number],
          from,
          to,
          scale: Number(value.scale),
          rounding: value.rounding as (typeof DURATION_ROUNDINGS)[number],
        })
      : null;
  }
  if (value.kind === 'shift') {
    if (
      !exactKeys(value, ['kind', 'unit', 'from', 'amount']) ||
      !(DATE_MATHS_UNITS as readonly unknown[]).includes(value.unit)
    )
      return null;
    const from = parseTerm(value.from, depth + 1);
    const amount = parseTerm(value.amount, depth + 1);
    return from && amount
      ? Object.freeze({
          kind: 'shift',
          unit: value.unit as (typeof DATE_MATHS_UNITS)[number],
          from,
          amount,
        })
      : null;
  }
  // FAB-GAPS-2: a quotient carries its declared scale and rounding; no other
  // operator does.
  const divide = value.operator === 'divide';
  if (
    value.kind !== 'arithmetic' ||
    !exactKeys(
      value,
      divide
        ? ['kind', 'operator', 'left', 'right', 'scale', 'rounding']
        : ['kind', 'operator', 'left', 'right'],
    ) ||
    (value.operator !== 'add' &&
      value.operator !== 'subtract' &&
      value.operator !== 'multiply' &&
      !divide) ||
    (divide &&
      (!isScale(value.scale, MAXIMUM_QUOTIENT_SCALE) ||
        !(QUOTIENT_ROUNDINGS as readonly unknown[]).includes(value.rounding)))
  )
    return null;
  const left = parseTerm(value.left, depth + 1);
  const right = parseTerm(value.right, depth + 1);
  return left && right
    ? Object.freeze({
        kind: 'arithmetic',
        operator: value.operator as DerivedArithmetic,
        left,
        right,
        ...(divide
          ? {
              scale: Number(value.scale),
              rounding: 'halfAwayFromZero' as const,
            }
          : {}),
      })
    : null;
}

const VALUE_TYPES: readonly unknown[] = [
  'date',
  'dateTime',
  'text',
  'yesNo',
  'choice',
];

/** The pinned `derivedFields` key, read exactly; `null` when malformed. */
export function parseCompiledDerivedFields(
  value: unknown,
): readonly CompiledDerivedField[] | null {
  if (!Array.isArray(value) || value.length === 0) return null;
  const seen = new Set<string>();
  const out: CompiledDerivedField[] = [];
  for (const entry of value) {
    if (
      !isRecord(entry) ||
      !exactKeys(
        entry,
        [
          'classification',
          'expression',
          'fieldId',
          'precision',
          'rounding',
          'scale',
        ],
        ['absentAs', 'options', 'pricing', 'totals', 'valueType'],
      ) ||
      (entry.valueType !== undefined &&
        (!VALUE_TYPES.includes(entry.valueType) ||
          (entry.valueType !== 'text' && entry.precision !== 1) ||
          entry.scale !== 0)) ||
      (entry.valueType === 'choice') !== (entry.options !== undefined) ||
      (entry.options !== undefined &&
        (!Array.isArray(entry.options) ||
          !entry.options.length ||
          !entry.options.every(isId))) ||
      (entry.classification !== 'INTERNAL' &&
        entry.classification !== 'PUBLIC') ||
      !isId(entry.fieldId) ||
      seen.has(entry.fieldId) ||
      !Number.isSafeInteger(entry.precision) ||
      Number(entry.precision) < 1 ||
      Number(entry.precision) >
        (entry.valueType === 'text'
          ? MAXIMUM_FORMULA_TEXT
          : MAXIMUM_ROLLUP_PRECISION) ||
      !isScale(entry.scale, Number(entry.precision)) ||
      entry.rounding !==
        (entry.pricing === undefined ? 'halfAwayFromZero' : 'halfEven') ||
      (entry.pricing !== undefined && entry.valueType !== undefined)
    )
      return null;
    const expression = parseTerm(entry.expression, 1);
    if (!expression) return null;
    const absentAs = parseAbsentAs(entry.absentAs);
    if (absentAs === null) return null;
    // UNIVERSAL-CALCULATIONS-2 ruling 3: the totals it reads, each a plain
    // total of the record's own lines (no window, no nested total).
    const totals =
      entry.totals === undefined
        ? undefined
        : parseCompiledRollups(entry.totals);
    if (
      totals === null ||
      (totals !== undefined &&
        (!totals.length ||
          totals.some(
            (total) =>
              total.source !== undefined ||
              total.window !== undefined ||
              total.aggregandTotal !== undefined,
          )))
    )
      return null;
    const pricing =
      entry.pricing === undefined
        ? undefined
        : parseLinePricing(entry.pricing, isId);
    if (pricing === null) return null;
    seen.add(entry.fieldId);
    out.push(
      Object.freeze({
        classification: entry.classification,
        fieldId: entry.fieldId,
        precision: Number(entry.precision),
        scale: Number(entry.scale),
        rounding: pricing ? 'halfEven' : 'halfAwayFromZero',
        expression,
        ...(absentAs ? { absentAs: Object.freeze(absentAs) } : {}),
        ...(pricing ? { pricing } : {}),
        ...(entry.valueType
          ? {
              valueType: entry.valueType as NonNullable<
                CompiledDerivedField['valueType']
              >,
            }
          : {}),
        ...(entry.options
          ? { options: Object.freeze([...(entry.options as string[])]) }
          : {}),
        ...(totals ? { totals } : {}),
      }),
    );
  }
  // X12: the pinned order is the evaluation order, so a derived operand is
  // evaluated before every value that reads it (and nothing reads itself).
  if (!inEvaluationOrder(out)) return null;
  return Object.freeze(out);
}

function parseAbsentAs(
  value: unknown,
): Readonly<Record<string, string>> | undefined | null {
  if (value === undefined) return undefined;
  if (!isRecord(value) || !Object.keys(value).length) return null;
  const absentAs: Record<string, string> = {};
  for (const [fieldId, literal] of Object.entries(value)) {
    if (!isId(fieldId) || typeof literal !== 'string') return null;
    if (!DECIMAL.test(literal)) return null;
    absentAs[fieldId] = literal;
  }
  return Object.freeze(absentAs);
}

/**
 * True when every operand that is itself a value of `entries` comes from an
 * EARLIER entry: evaluating in order then reads each operand's new value.
 */
function inEvaluationOrder(
  entries: readonly {
    readonly fieldId: string;
    readonly expression: DerivedTerm;
    readonly pricing?: LinePricing;
  }[],
): boolean {
  const ids = new Set(entries.map(({ fieldId }) => fieldId));
  const evaluated = new Set<string>();
  for (const entry of entries) {
    for (const operand of [
      ...termFields(entry.expression),
      ...(entry.pricing ? pricingFieldIds(entry.pricing) : []),
    ])
      if (ids.has(operand) && !evaluated.has(operand)) return false;
    evaluated.add(entry.fieldId);
  }
  return true;
}

/** True when a derived value reads another derived value of its row. */
export function chainsDerivedFields(
  entries: readonly {
    readonly fieldId: string;
    readonly expression: DerivedTerm;
  }[],
): boolean {
  const ids = new Set(entries.map(({ fieldId }) => fieldId));
  return entries.some((entry) =>
    [...termFields(entry.expression)].some((operand) => ids.has(operand)),
  );
}

const SHOWN_TYPES: readonly unknown[] = ['text', 'yesNo', 'date'];

/**
 * A get's pinned `derivedTotals` key, read exactly; `null` when malformed or
 * out of evaluation order. Every operand is one of the get's `rollupIds`, an
 * earlier derived total, or a stored field the get reads.
 */
export function parseCompiledDerivedTotals(
  value: unknown,
  rollupIds: ReadonlySet<string>,
): readonly CompiledDerivedTotal[] | null {
  if (!Array.isArray(value) || value.length === 0) return null;
  const seen = new Set<string>();
  const out: CompiledDerivedTotal[] = [];
  for (const entry of value) {
    if (
      !isRecord(entry) ||
      !exactKeys(
        entry,
        ['expression', 'fieldId', 'precision', 'rounding', 'scale'],
        ['absentAs', 'valueType'],
      ) ||
      (entry.valueType !== undefined &&
        (!SHOWN_TYPES.includes(entry.valueType) || entry.scale !== 0)) ||
      !isId(entry.fieldId) ||
      seen.has(entry.fieldId) ||
      rollupIds.has(entry.fieldId) ||
      !Number.isSafeInteger(entry.precision) ||
      Number(entry.precision) < 1 ||
      Number(entry.precision) >
        (entry.valueType === 'text'
          ? MAXIMUM_FORMULA_TEXT
          : MAXIMUM_ROLLUP_PRECISION) ||
      !isScale(entry.scale, Number(entry.precision)) ||
      entry.rounding !== 'halfAwayFromZero'
    )
      return null;
    const expression = parseTerm(entry.expression, 1);
    // X7: a plain derived total reads numbers only; date maths is a stored
    // value's, or (FORMULAS-1) that of a value about the day somebody looks.
    if (
      !expression ||
      (termHasDateMaths(expression) &&
        entry.valueType === undefined &&
        !termUsesFunctions(expression))
    )
      return null;
    const absentAs = parseAbsentAs(entry.absentAs);
    if (absentAs === null) return null;
    seen.add(entry.fieldId);
    out.push(
      Object.freeze({
        fieldId: entry.fieldId,
        precision: Number(entry.precision),
        scale: Number(entry.scale),
        rounding: 'halfAwayFromZero',
        expression,
        ...(absentAs ? { absentAs } : {}),
        ...(entry.valueType
          ? {
              valueType: entry.valueType as NonNullable<
                CompiledDerivedTotal['valueType']
              >,
            }
          : {}),
      }),
    );
  }
  if (!inEvaluationOrder(out)) return null;
  return Object.freeze(out);
}

/** The pinned `totalledRelations` key, read exactly; `null` when malformed. */
export function parseCompiledTotalledRelations(
  value: unknown,
): readonly CompiledTotalledRelation[] | null {
  if (!Array.isArray(value) || value.length === 0) return null;
  const seen = new Set<string>();
  const out: CompiledTotalledRelation[] = [];
  for (const entry of value) {
    if (
      !isRecord(entry) ||
      !exactKeys(entry, ['maximumLines', 'relationId']) ||
      !isId(entry.relationId) ||
      seen.has(entry.relationId) ||
      !Number.isSafeInteger(entry.maximumLines) ||
      Number(entry.maximumLines) < 1
    )
      return null;
    seen.add(entry.relationId);
    out.push(
      Object.freeze({
        relationId: entry.relationId,
        maximumLines: Number(entry.maximumLines),
      }),
    );
  }
  return Object.freeze(out);
}

/** The pinned `createOnlyFieldIds` key, read exactly; `null` when malformed. */
export function parseCreateOnlyFieldIds(
  value: unknown,
): readonly string[] | null {
  if (
    !Array.isArray(value) ||
    value.length === 0 ||
    !value.every(isId) ||
    new Set(value).size !== value.length
  )
    return null;
  return Object.freeze([...(value as string[])]);
}

/** MADE-PLAN-1: the pinned `made` of a total, read exactly. */
function parseMadeSource(value: unknown): CompiledMadeSource | null {
  if (!isRecord(value)) return null;
  const ids = (list: unknown): list is string[] =>
    Array.isArray(list) && list.length > 0 && list.every(isId);
  if (value.kind === 'raised') {
    const staged = Object.hasOwn(value, 'stateFieldId');
    return exactKeys(
      value,
      staged ? ['kind', 'stateFieldId', 'leftOut'] : ['kind'],
    ) &&
      (!staged || (isId(value.stateFieldId) && ids(value.leftOut)))
      ? Object.freeze({
          kind: 'raised',
          ...(staged && {
            stateFieldId: value.stateFieldId as string,
            leftOut: Object.freeze([...(value.leftOut as string[])]),
          }),
        })
      : null;
  }
  const { currency } = value;
  return value.kind === 'billed' &&
    exactKeys(value, [
      'kind',
      'documentEntityId',
      'documentQueryId',
      'documentCurrencyFieldId',
      'creditQueryIds',
      'stateFieldId',
      'states',
      'currency',
    ]) &&
    isId(value.documentEntityId) &&
    isId(value.documentQueryId) &&
    isId(value.documentCurrencyFieldId) &&
    isId(value.stateFieldId) &&
    ids(value.states) &&
    Array.isArray(value.creditQueryIds) &&
    value.creditQueryIds.every(isId) &&
    isRecord(currency) &&
    ((exactKeys(currency, ['code']) &&
      typeof currency.code === 'string' &&
      /^[A-Z]{3}$/u.test(currency.code)) ||
      (exactKeys(currency, ['fieldId']) && isId(currency.fieldId)))
    ? Object.freeze({
        kind: 'billed',
        documentEntityId: value.documentEntityId,
        documentQueryId: value.documentQueryId,
        documentCurrencyFieldId: value.documentCurrencyFieldId,
        stateFieldId: value.stateFieldId,
        states: Object.freeze([...value.states]),
        creditQueryIds: Object.freeze([...value.creditQueryIds]),
        currency: Object.freeze({ ...currency }) as
          { readonly code: string } | { readonly fieldId: string },
      })
    : null;
}

/** MADE-PLAN-1: one total over what the record's own button made. */
function bindMadeTotal(
  v6: PackageV6,
  declaration: RollupDeclaration,
  derived: ReadonlySet<string>,
): string | { readonly type: Typed; readonly total: CompiledRollup } {
  const { source, operator } = declaration;
  if (
    source?.kind !== MADE_TOTAL_SOURCE ||
    declaration.relationId !== undefined ||
    declaration.scale !== undefined ||
    declaration.filter !== undefined ||
    declaration.window !== undefined
  )
    return MADE_TOTAL_SENTENCES.shape;
  if (operator !== 'sum' && operator !== 'count')
    return MADE_TOTAL_SENTENCES.operator;
  const label = (id: string) =>
    String(v6.entities.find((e) => e.entityId === id)?.label ?? id);
  const buttons = madeBy(v6, declaration.entityId, source.entityId);
  if (!buttons.length)
    return MADE_TOTAL_SENTENCES.none(label(declaration.entityId));
  if (
    !v6.queries.some(
      (query) =>
        query.sourceEntity.targetId === declaration.entityId &&
        readsRollups(query),
    )
  )
    return 'A total is read by an active direct get of its record type.';
  const count = operator === 'count';
  const counted: Typed = {
    precision: String(MADE_TOTAL_RECORDS).length,
    scale: 0,
    currency: null,
    unit: null,
    binding: null,
  };
  const digits = String(MADE_TOTAL_RECORDS).length;
  const invoice = invoiceType(v6, source.entityId);
  if (invoice) {
    if (declaration.aggregandFieldId !== undefined)
      return MADE_TOTAL_SENTENCES.billedField;
    const bindings = new Set(
      buttons.flatMap(({ target }) =>
        target.kind === 'bill'
          ? [
              'code' in target.currency
                ? `fixed:${target.currency.code}`
                : `stored:${target.currency.fieldId}`,
            ]
          : [],
      ),
    );
    if (bindings.size !== 1) return MADE_TOTAL_SENTENCES.currency;
    const [binding] = bindings as unknown as [string];
    const lines = aggregateReadQuery(v6, invoice.lines.entityId, [
      invoice.lines.amountFieldId,
    ]);
    const document = aggregateReadQuery(v6, invoice.entityId, []);
    if ('status' in lines) return lines.message;
    if ('status' in document) return document.message;
    const credits: string[] = [];
    for (const type of creditTypes(v6, invoice.entityId)) {
      const read = aggregateReadQuery(v6, type, []);
      if ('status' in read) return read.message;
      credits.push(read.queryId);
    }
    const amount = v6.fields.find(
      (f) => f.fieldId === invoice.lines.amountFieldId,
    );
    const type = amount && decimalTypeOf(v6, amount);
    if (!type) return MADE_TOTAL_SENTENCES.billedField;
    const typed: Typed = count
      ? counted
      : {
          precision: Math.min(
            type.precision + digits,
            MAXIMUM_ROLLUP_PRECISION,
          ),
          scale: type.scale,
          currency: binding,
          unit: null,
          binding,
        };
    return {
      type: typed,
      total: Object.freeze({
        fieldId: declaration.fieldId,
        lineEntityId: invoice.lines.entityId,
        relationId: invoice.lines.relationId,
        ...(count
          ? { operator: 'count' as const }
          : { aggregandFieldId: invoice.lines.amountFieldId }),
        precision: typed.precision,
        scale: typed.scale,
        lineQueryId: lines.queryId,
        source: MADE_TOTAL_SOURCE,
        made: Object.freeze({
          kind: 'billed',
          documentEntityId: invoice.entityId,
          documentQueryId: document.queryId,
          documentCurrencyFieldId: invoice.currencyFieldId,
          creditQueryIds: Object.freeze(credits),
          stateFieldId: invoice.stateFieldId,
          states: Object.freeze(
            [
              invoice.states.open,
              invoice.states.partiallySettled,
              invoice.states.settled,
            ].sort(),
          ),
          currency: binding.startsWith('fixed:')
            ? { code: binding.slice(6) }
            : { fieldId: binding.slice(7) },
        }),
      }),
    };
  }
  const field =
    declaration.aggregandFieldId === undefined
      ? undefined
      : v6.fields.find(
          (f) =>
            f.fieldId === declaration.aggregandFieldId &&
            f.lifecycle === 'active' &&
            f.entity.targetId === source.entityId,
        );
  const type = field && decimalTypeOf(v6, field);
  if (
    count
      ? declaration.aggregandFieldId !== undefined
      : !field ||
        !type ||
        (field.presence !== 'required' && !derived.has(field.fieldId)) ||
        storedBindingField(type.binding) !== null
  )
    return MADE_TOTAL_SENTENCES.raisedField;
  const read = aggregateReadQuery(
    v6,
    source.entityId,
    field ? [field.fieldId] : [],
  );
  if ('status' in read) return read.message;
  const stages = stagesOfType(v6, source.entityId);
  const typed: Typed =
    count || !type
      ? counted
      : {
          ...type,
          precision: Math.min(
            type.precision + digits,
            MAXIMUM_ROLLUP_PRECISION,
          ),
        };
  return {
    type: typed,
    total: Object.freeze({
      fieldId: declaration.fieldId,
      lineEntityId: source.entityId,
      // The button, for a record it raised need not link back.
      relationId: buttons[0]!.operationId,
      ...(count
        ? { operator: 'count' as const }
        : { aggregandFieldId: declaration.aggregandFieldId! }),
      precision: typed.precision,
      scale: typed.scale,
      lineQueryId: read.queryId,
      source: MADE_TOTAL_SOURCE,
      made: Object.freeze({
        kind: 'raised',
        ...(stages?.cancelled.length && {
          stateFieldId: stages.fieldId,
          leftOut: Object.freeze([...stages.cancelled]),
        }),
      }),
    }),
  };
}

/** A get's pinned `rollups` key, read exactly; `null` when malformed. */
export function parseCompiledRollups(
  value: unknown,
): readonly CompiledRollup[] | null {
  if (!Array.isArray(value) || value.length === 0) return null;
  const seen = new Set<string>();
  const out: CompiledRollup[] = [];
  const required = [
    'fieldId',
    'lineEntityId',
    'lineQueryId',
    'precision',
    'relationId',
    'scale',
  ];
  const optional = new Set([
    'aggregandFieldId',
    'aggregandTotal',
    'booked',
    'filter',
    'made',
    'maximumLines',
    'operator',
    'source',
    'timePermissionId',
    'window',
  ]);
  for (const entry of value) {
    if (
      !isRecord(entry) ||
      !required.every((key) => Object.hasOwn(entry, key)) ||
      !Object.keys(entry).every(
        (key) => required.includes(key) || optional.has(key),
      ) ||
      !isId(entry.fieldId) ||
      seen.has(entry.fieldId) ||
      !isId(entry.lineEntityId) ||
      !isId(entry.relationId) ||
      !isId(entry.lineQueryId) ||
      !Number.isSafeInteger(entry.precision) ||
      Number(entry.precision) < 1 ||
      Number(entry.precision) > MAXIMUM_ROLLUP_PRECISION ||
      !isScale(entry.scale, Number(entry.precision))
    )
      return null;
    // G13: a count names no aggregand; every other operator names one. A
    // sum is spelled by omission, so slice-1 entries read as before.
    const operator = entry.operator;
    if (
      operator !== undefined &&
      (operator === 'sum' ||
        !(AGGREGATE_OPERATORS as readonly unknown[]).includes(operator))
    )
      return null;
    // FACTS-OF-DATES-1: the time of the record's own booking.
    if (entry.source === BOOKED_TIME_SOURCE || entry.booked !== undefined) {
      if (
        entry.source !== BOOKED_TIME_SOURCE ||
        !(BOOKED_TIME_COUNTS as readonly unknown[]).includes(entry.booked) ||
        !isId(entry.timePermissionId) ||
        entry.precision !== BOOKED_TIME_DIGITS ||
        entry.scale !== 0 ||
        operator !== undefined ||
        [
          'aggregandFieldId',
          'aggregandTotal',
          'filter',
          'made',
          'maximumLines',
          'window',
        ].some((key) => Object.hasOwn(entry, key))
      )
        return null;
      seen.add(entry.fieldId);
      out.push(
        Object.freeze({
          fieldId: entry.fieldId,
          lineEntityId: entry.lineEntityId,
          relationId: entry.relationId,
          precision: BOOKED_TIME_DIGITS,
          scale: 0,
          lineQueryId: entry.lineQueryId,
          source: BOOKED_TIME_SOURCE,
          booked: entry.booked as BookedTimeCount,
          timePermissionId: entry.timePermissionId,
        }),
      );
      continue;
    }
    // TIME-TOTALS-1: the time clocked on the record itself: hours (a sum,
    // spelled by omission) or entries (count), under a pinned permission,
    // reading no field, condition, window or inner total.
    if (
      entry.source === TIME_TOTAL_SOURCE ||
      entry.timePermissionId !== undefined
    ) {
      if (
        entry.source !== TIME_TOTAL_SOURCE ||
        !isId(entry.timePermissionId) ||
        (operator !== undefined && operator !== 'count') ||
        (operator === 'count' && entry.scale !== 0) ||
        Number(entry.scale) > MAXIMUM_TIME_TOTAL_SCALE ||
        [
          'aggregandFieldId',
          'aggregandTotal',
          'filter',
          'maximumLines',
          'window',
        ].some((key) => Object.hasOwn(entry, key))
      )
        return null;
      seen.add(entry.fieldId);
      out.push(
        Object.freeze({
          fieldId: entry.fieldId,
          lineEntityId: entry.lineEntityId,
          relationId: entry.relationId,
          precision: Number(entry.precision),
          scale: Number(entry.scale),
          lineQueryId: entry.lineQueryId,
          ...(operator === 'count' ? { operator: 'count' as const } : {}),
          source: TIME_TOTAL_SOURCE,
          timePermissionId: entry.timePermissionId,
        }),
      );
      continue;
    }
    // MADE-PLAN-1: what a button of the record made; read by the stored link.
    if (entry.source === MADE_TOTAL_SOURCE || entry.made !== undefined) {
      const made = parseMadeSource(entry.made);
      if (
        entry.source !== MADE_TOTAL_SOURCE ||
        !made ||
        (operator !== undefined && operator !== 'count') ||
        (operator === 'count') !== (entry.aggregandFieldId === undefined) ||
        (entry.aggregandFieldId !== undefined &&
          !isId(entry.aggregandFieldId)) ||
        ['aggregandTotal', 'filter', 'maximumLines', 'window'].some((key) =>
          Object.hasOwn(entry, key),
        )
      )
        return null;
      seen.add(entry.fieldId);
      out.push(
        Object.freeze({
          fieldId: entry.fieldId,
          lineEntityId: entry.lineEntityId,
          relationId: entry.relationId,
          ...(entry.aggregandFieldId !== undefined && {
            aggregandFieldId: entry.aggregandFieldId as string,
          }),
          precision: Number(entry.precision),
          scale: Number(entry.scale),
          lineQueryId: entry.lineQueryId,
          ...(operator === 'count' ? { operator: 'count' as const } : {}),
          source: MADE_TOTAL_SOURCE,
          made,
        }),
      );
      continue;
    }
    // ROLLUPS-S1: a total of totals names the inner total in place of a
    // field, reads it through a link, and is never nested twice.
    let aggregandTotal: CompiledRollup | undefined;
    if (entry.aggregandTotal !== undefined) {
      if (
        operator === 'count' ||
        entry.aggregandFieldId !== undefined ||
        // LINE-HOST-1: the lines' clocked time is the one total of totals
        // read over a record's own lines.
        (entry.source !== 'link' &&
          !(
            entry.source === undefined &&
            isRecord(entry.aggregandTotal) &&
            entry.aggregandTotal.source === TIME_TOTAL_SOURCE
          )) ||
        !isRecord(entry.aggregandTotal) ||
        Object.hasOwn(entry.aggregandTotal, 'aggregandTotal')
      )
        return null;
      const inner = parseCompiledRollups([entry.aggregandTotal]);
      // A self-link (a phase under a phase) is admitted: the read joins the
      // two levels under distinct aliases (rollup_line_N, rollup_line_N_inner).
      if (inner?.length !== 1) return null;
      aggregandTotal = inner[0];
      // TIME-TOTALS-1: clocked-time totals are added, never compared.
      if (
        aggregandTotal?.source === TIME_TOTAL_SOURCE &&
        (operator !== undefined ||
          !Number.isSafeInteger(entry.maximumLines) ||
          Number(entry.maximumLines) < 1)
      )
        return null;
    } else if (
      operator === 'count'
        ? entry.aggregandFieldId !== undefined
        : !isId(entry.aggregandFieldId)
    )
      return null;
    if (entry.source !== undefined && entry.source !== 'link') return null;
    if (
      entry.maximumLines !== undefined &&
      aggregandTotal?.source !== TIME_TOTAL_SOURCE
    )
      return null;
    const filter =
      entry.filter === undefined
        ? undefined
        : parseAggregateFilter(entry.filter);
    const window =
      entry.window === undefined
        ? undefined
        : parseAggregateWindow(entry.window);
    if (filter === null || window === null) return null;
    seen.add(entry.fieldId);
    out.push(
      Object.freeze({
        fieldId: entry.fieldId,
        lineEntityId: entry.lineEntityId,
        relationId: entry.relationId,
        ...(operator === 'count' || aggregandTotal
          ? {}
          : { aggregandFieldId: entry.aggregandFieldId as string }),
        ...(aggregandTotal ? { aggregandTotal } : {}),
        ...(aggregandTotal?.source === TIME_TOTAL_SOURCE
          ? { maximumLines: Number(entry.maximumLines) }
          : {}),
        precision: Number(entry.precision),
        scale: Number(entry.scale),
        lineQueryId: entry.lineQueryId,
        ...(operator !== undefined
          ? { operator: operator as 'count' | 'min' | 'max' }
          : {}),
        ...(entry.source === 'link' ? { source: 'link' as const } : {}),
        ...(filter ? { filter } : {}),
        ...(window ? { window } : {}),
      }),
    );
  }
  return Object.freeze(out);
}

export function isMadeRollup(
  total: CompiledRollup,
): total is CompiledRollup & { readonly made: CompiledMadeSource } {
  return total.source === MADE_TOTAL_SOURCE && total.made !== undefined;
}

export const isBookedTimeRollup = (total: CompiledRollup): boolean =>
  total.source === BOOKED_TIME_SOURCE;

export function isTimeEntryRollup(total: CompiledRollup): boolean {
  return total.source === TIME_TOTAL_SOURCE;
}

/**
 * G13: every child field a compiled aggregate reads (its aggregand, filter
 * fields and window field); the dependent read is authorized for all of them.
 */
export function rollupChildFieldIds(
  rollup: CompiledRollup,
): ReadonlySet<string> {
  return new Set([
    ...(rollup.aggregandFieldId !== undefined ? [rollup.aggregandFieldId] : []),
    ...Object.keys(rollup.filter?.fields ?? {}),
    ...(rollup.window ? [rollup.window.fieldId] : []),
  ]);
}

const FILTER_FIELD_KINDS = new Set([
  'text',
  'boolean',
  'integer',
  'date',
  'dateTime',
]);

function parseAggregateFilter(value: unknown): CompiledAggregateFilter | null {
  if (!isRecord(value) || !exactKeys(value, ['fields', 'predicate']))
    return null;
  const predicate = ValidationPredicateDefinitionSchema.safeParse(
    value.predicate,
  );
  if (!predicate.success || !isRecord(value.fields)) return null;
  const fields: Record<string, FormulaValidationFieldType> = {};
  for (const [fieldId, type] of Object.entries(value.fields)) {
    if (!isId(fieldId) || !isRecord(type)) return null;
    if (type.kind === 'decimal') {
      if (
        !exactKeys(type, ['currency', 'kind', 'precision', 'scale', 'unit']) ||
        !Number.isSafeInteger(type.precision) ||
        Number(type.precision) < 1 ||
        Number(type.precision) > 38 ||
        !isScale(type.scale, Number(type.precision)) ||
        (type.currency !== null && typeof type.currency !== 'string') ||
        (type.unit !== null && typeof type.unit !== 'string')
      )
        return null;
      fields[fieldId] = Object.freeze({
        kind: 'decimal',
        precision: Number(type.precision),
        scale: Number(type.scale),
        currency: type.currency as string | null,
        unit: type.unit as string | null,
      });
      continue;
    }
    if (
      !exactKeys(type, ['kind']) ||
      !FILTER_FIELD_KINDS.has(String(type.kind))
    )
      return null;
    fields[fieldId] = Object.freeze({
      kind: type.kind as 'text' | 'boolean' | 'integer' | 'date' | 'dateTime',
    });
  }
  // Every field the predicate reads is typed, and nothing else is.
  const read = new Set<string>();
  const visit = (term: ValidationPredicate): boolean => {
    switch (term.kind) {
      case 'not':
        return visit(term.term);
      case 'all':
      case 'any':
        return term.terms.every(visit);
      case 'required':
        if (term.operand.kind !== 'field') return false;
        read.add(term.operand.fieldId);
        return true;
      case 'comparison':
        for (const operand of [term.left, term.right]) {
          if (operand.kind === 'path') return false;
          if (operand.kind === 'field') read.add(operand.fieldId);
        }
        return term.left.kind === 'field';
    }
  };
  if (
    !visit(predicate.data) ||
    read.size !== Object.keys(fields).length ||
    ![...read].every((fieldId) => Object.hasOwn(fields, fieldId))
  )
    return null;
  return Object.freeze({
    predicate: predicate.data,
    fields: Object.freeze(fields),
  });
}

function parseWindowBound(value: unknown) {
  if (!isRecord(value)) return null;
  const keys = Object.hasOwn(value, 'shift')
    ? ['fieldId', 'inclusive', 'shift']
    : ['fieldId', 'inclusive'];
  if (
    !exactKeys(value, keys) ||
    !isId(value.fieldId) ||
    typeof value.inclusive !== 'boolean'
  )
    return null;
  let shift: { unit: 'days' | 'hours' | 'minutes'; amount: number } | null =
    null;
  if (value.shift !== undefined) {
    const raw = value.shift;
    if (
      !isRecord(raw) ||
      !exactKeys(raw, ['amount', 'unit']) ||
      !(DATE_MATHS_UNITS as readonly unknown[]).includes(raw.unit) ||
      !Number.isSafeInteger(raw.amount) ||
      raw.amount === 0 ||
      Math.abs(Number(raw.amount)) > MAXIMUM_WINDOW_SHIFT
    )
      return null;
    shift = {
      unit: raw.unit as 'days' | 'hours' | 'minutes',
      amount: Number(raw.amount),
    };
  }
  return Object.freeze({
    fieldId: value.fieldId,
    ...(shift ? { shift: Object.freeze(shift) } : {}),
    inclusive: value.inclusive,
  });
}

function parseAggregateWindow(value: unknown): CompiledAggregateWindow | null {
  if (
    !isRecord(value) ||
    !isId(value.fieldId) ||
    (value.valueType !== 'date' && value.valueType !== 'dateTime') ||
    !Object.keys(value).every((key) =>
      ['fieldId', 'from', 'to', 'valueType'].includes(key),
    ) ||
    (value.from === undefined && value.to === undefined)
  )
    return null;
  const from =
    value.from === undefined ? undefined : parseWindowBound(value.from);
  const to = value.to === undefined ? undefined : parseWindowBound(value.to);
  if (from === null || to === null) return null;
  for (const bound of [from, to])
    if (
      bound?.shift &&
      (value.valueType === 'date'
        ? bound.shift.unit !== 'days'
        : bound.shift.unit === 'days')
    )
      return null;
  return Object.freeze({
    fieldId: value.fieldId,
    valueType: value.valueType,
    ...(from ? { from } : {}),
    ...(to ? { to } : {}),
  });
}

// ---------------------------------------------------------------------------
// The evaluator: the one rounding site
// ---------------------------------------------------------------------------

export type Exact = ExactNumber;

export function exactOf(text: string): Exact | null {
  const match = /^(-?)(\d+)(?:\.(\d+))?$/u.exec(text);
  if (!match) return null;
  const [, sign = '', whole = '', fraction = ''] = match;
  return {
    coefficient: BigInt(`${sign}${whole}${fraction}`),
    scale: fraction.length,
  };
}

function align(value: Exact, scale: number): bigint {
  return value.coefficient * 10n ** BigInt(scale - value.scale);
}

/**
 * Half away from zero, to `scale`: `0.495` -> `0.50`, `-0.125` -> `-0.13`.
 * The result is a coefficient AT the target scale.
 */
export function roundHalfAwayFromZero(value: Exact, scale: number): bigint {
  if (value.over !== undefined) return roundedOnce(value, scale);
  if (value.scale <= scale) return align(value, scale);
  const divisor = 10n ** BigInt(value.scale - scale);
  const negative = value.coefficient < 0n;
  const magnitude = negative ? -value.coefficient : value.coefficient;
  let quotient = magnitude / divisor;
  if ((magnitude % divisor) * 2n >= divisor) quotient += 1n;
  return negative ? -quotient : quotient;
}

/**
 * FAB-GAPS-2: `left / right` rounded ONCE, half away from zero, to `scale`
 * digits: `2 / 3` at scale 2 is `0.67`, `-1 / 8` at scale 2 is `-0.13`. A
 * zero divisor is `null` (the derived value is absent), never an error or an
 * infinity. The quotient is computed from the exact operands: no float and
 * no intermediate rounding.
 */
export function exactQuotient(
  left: Exact,
  right: Exact,
  scale: number,
  mode: CalculationRounding = 'halfAwayFromZero',
): Exact | null {
  if (right.coefficient === 0n) return null;
  // left/right = (lc / 10^ls) / (rc / 10^rs) = lc * 10^rs / (rc * 10^ls);
  // at `scale` digits the coefficient is that times 10^scale.
  const numerator =
    left.coefficient * 10n ** BigInt(right.scale + scale) * (right.over ?? 1n);
  const denominator =
    right.coefficient * 10n ** BigInt(left.scale) * (left.over ?? 1n);
  const negative = numerator < 0n !== denominator < 0n;
  const n = numerator < 0n ? -numerator : numerator;
  const d = denominator < 0n ? -denominator : denominator;
  let quotient = n / d;
  const remainder = n % d;
  // UNIVERSAL-CALCULATIONS-1 fix round (S1): the exact remainder decides the
  // owner's mode in one step; a tie is exactly twice the remainder.
  if (remainder !== 0n) {
    const twice = remainder * 2n;
    const up =
      mode === 'ceiling'
        ? !negative
        : mode === 'floor'
          ? negative
          : mode === 'awayFromZero'
            ? true
            : mode === 'towardZero'
              ? false
              : mode === 'halfAwayFromZero'
                ? twice >= d
                : twice > d || (twice === d && quotient % 2n === 1n);
    if (up) quotient += 1n;
  }
  return { coefficient: negative ? -quotient : quotient, scale };
}

/** A coefficient at `scale` in canonical spelling (no trailing zeros). */
export function canonicalDecimalText(
  coefficient: bigint,
  scale: number,
): string {
  const sign = coefficient < 0n ? '-' : '';
  const digits = String(coefficient < 0n ? -coefficient : coefficient).padStart(
    scale + 1,
    '0',
  );
  if (!scale) return sign + digits;
  const fraction = withoutTrailing(digits.slice(-scale), '0');
  const text = digits.slice(0, -scale) + (fraction ? `.${fraction}` : '');
  return text === '0' ? '0' : sign + text;
}

export type DerivedOutcome =
  | {
      readonly kind: 'value';
      readonly value: string;
      readonly coefficient: bigint;
    }
  | {
      /** X7: a derived date (civil text) or date-time (a whole value). */
      readonly kind: 'value';
      readonly value: TemporalValue;
      readonly coefficient: null;
    }
  | {
      /** FORMULAS-1: a derived yes/no; a text or an option is a string. */
      readonly kind: 'value';
      readonly value: boolean;
      readonly coefficient: null;
    }
  | {
      readonly kind: 'absent';
      /** FORMULAS-1: what went wrong; absent: a value it reads is empty. */
      readonly why?: FormulaFault;
    }
  | { readonly kind: 'overflow' }
  /** X7: a civil-day duration between date-times captured in two zones. */
  | { readonly kind: 'zoneMismatch' }
  /** BILLING-RULES-REDO-1: a priced line's rule inputs, refused by name. */
  | { readonly kind: 'pricingInvalid'; readonly reason: string };

/** FORMULAS-1: under which key TODAY stands among the values: the day of the
 * company, where a value is worked out when somebody looks. */
export const TODAY_KEY = 'northstar.runtime:field.business_date';

/** The division keeps every place a division can have: nobody asked for fewer. */
const isWhole = (term: Extract<DerivedTerm, { kind: 'arithmetic' }>): boolean =>
  term.scale === MAXIMUM_QUOTIENT_SCALE;

/** Two worked-out values of one kind, in order; 1 where they only differ. */
function orderOf(left: FormulaValue, right: FormulaValue): number {
  if (left.kind === 'date' && right.kind === 'date')
    return Math.sign(left.day - right.day);
  if (left.kind === 'dateTime' && right.kind === 'dateTime') {
    const [a, b] = [left, right].map(({ value }) =>
      Date.parse((value as SavedDateTime).instant),
    ) as [number, number];
    return Math.sign(a - b);
  }
  if (left.kind === 'text' && right.kind === 'text')
    // As people know it from Excel: capitals make no difference.
    return left.text === right.text ||
      unicodeCaseFold(left.text) === unicodeCaseFold(right.text)
      ? 0
      : 1;
  if (left.kind === 'yesNo' && right.kind === 'yesNo')
    return left.yes === right.yes ? 0 : 1;
  throw new TypeError('a condition compares two kinds of value');
}

/** The term is about a text, a choice or a yes/no, whatever it holds. */
function readsText(term: DerivedTerm): boolean {
  switch (term.kind) {
    case 'textLiteral':
    case 'yesNoLiteral':
    case 'test':
      return true;
    case 'field':
    case 'path':
      return term.as !== undefined && term.as !== 'date';
    case 'conditional':
      return readsText(term.then) || readsText(term.else);
    case 'choose':
      return term.cases.some(({ then }) => readsText(then));
    case 'call':
      return (
        [
          'concat',
          'left',
          'right',
          'mid',
          'upper',
          'lower',
          'trim',
          'substitute',
          'text',
          'isblank',
        ].includes(term.name) ||
        (term.name === 'iferror' && term.args.some(readsText))
      );
    default:
      return false;
  }
}

/**
 * Evaluate one derived target over a row's values. Intermediate results are
 * exact; the result is rounded once, here, and refused when its integer part
 * does not fit the target's precision. An absent operand (after `absentAs`)
 * makes the result absent. X7: a duration is rounded once, to its own
 * declared scale, from the exact elapsed time; a shift moves a date or
 * date-time by a whole number of units; an absent date or date-time is
 * absent (never zero, never an epoch).
 */
export function evaluateDerivedField(
  field: Pick<
    CompiledDerivedField,
    'expression' | 'precision' | 'scale' | 'absentAs' | 'valueType'
  > &
    Partial<Pick<CompiledDerivedField, 'pricing' | 'options'>>,
  values: Readonly<Record<string, unknown>>,
): DerivedOutcome {
  // FORMULAS-1: without the company's day TODAY would read as empty and a
  // comparison answer "no": whoever asks for the value gives the day.
  if (typeof values[TODAY_KEY] !== 'string' && asksForToday(field.expression))
    throw new TypeError('a formula asks TODAY and no day was given');
  // FORMULAS-1: what went wrong in the value that is worked out now. A value
  // that is only empty leaves it `null`.
  let fault: FormulaFault | null = null;
  let overflow = false;
  let zoneMismatch = false;
  const read = (
    key: string,
    fieldId: string = key,
  ): Exact | null | undefined => {
    const raw = values[key];
    const value =
      raw === null || raw === undefined ? field.absentAs?.[fieldId] : raw;
    if (value === null || value === undefined) return null;
    const text =
      typeof value === 'number' && Number.isSafeInteger(value)
        ? String(value)
        : value;
    return typeof text === 'string' ? (exactOf(text) ?? undefined) : undefined;
  };
  const temporal = (term: DerivedTerm): TemporalRead => {
    if (
      term.kind === 'call' ||
      term.kind === 'choose' ||
      term.kind === 'conditional' ||
      term.kind === 'dateLiteral'
    ) {
      const value = valueOf(term, true);
      if (value.kind === 'date') return { kind: 'date', day: value.day };
      if (value.kind === 'dateTime')
        return { kind: 'dateTime', value: value.value as SavedDateTime };
      if (value.kind === 'fault') fault = value.why;
      else if (value.kind !== 'empty')
        throw new TypeError('a date operand is not a date or date-time');
      return { kind: 'absent' };
    }
    if (term.kind === 'field') return readTemporal(values[term.fieldId]);
    if (term.kind === 'path')
      return readTemporal(
        values[pathOperandKey(term.relationIds[0], term.fieldId)],
      );
    if (term.kind !== 'shift')
      throw new TypeError('a date operand is not a date or date-time');
    const from = temporal(term.from);
    const amount = evaluate(term.amount, false);
    let whole: bigint | null = null;
    if (amount) {
      const unit = 10n ** BigInt(amount.scale);
      if (amount.coefficient % unit !== 0n)
        throw new TypeError('a shift moves by a whole number');
      whole = amount.coefficient / unit;
    }
    const shifted = shiftTemporal(from, term.unit, whole);
    if (shifted.kind === 'overflow') overflow = true;
    return shifted.kind === 'value'
      ? readTemporal(shifted.value)
      : { kind: 'absent' };
  };
  /**
   * FORMULAS-1: any value a term gives. A number and a date go through the
   * evaluators below, so a figure is worked out in one place; what went wrong
   * inside is part of the value (IFERROR and ISBLANK ask for it).
   *
   * `whole`: a division that keeps every place a division can have
   * (`MAXIMUM_QUOTIENT_SCALE`) is not rounded at all but stays the exact
   * fraction. So it is inside a function, a condition of a formula typed from
   * now on, and a rounding; every other division is rounded where it stands,
   * as it always was.
   */
  const valueOf = (term: DerivedTerm, whole: boolean): FormulaValue => {
    switch (term.kind) {
      case 'textLiteral':
        return term.value === ''
          ? { kind: 'empty' }
          : { kind: 'text', text: term.value };
      case 'yesNoLiteral':
        return { kind: 'yesNo', yes: term.value };
      case 'dateLiteral':
        return { kind: 'date', day: writtenDay(term.value)! };
      case 'test': {
        const holds = asked(term.when, true, true);
        return typeof holds === 'boolean'
          ? { kind: 'yesNo', yes: holds }
          : holds;
      }
      case 'conditional': {
        const holds = asked(term.when, term.emptyIs === 'no', whole);
        return typeof holds === 'boolean'
          ? valueOf(holds ? term.then : term.else, whole)
          : holds;
      }
      case 'choose': {
        const found = caseOf(term, whole);
        return found.kind === 'empty' || found.kind === 'fault'
          ? found
          : valueOf(found, whole);
      }
      case 'call':
        // INT of a division: from the exact fraction, never of a rounded one.
        if (term.name === 'int') break;
        return term.name === 'today'
          ? valueOf({ kind: 'field', fieldId: TODAY_KEY, as: 'date' }, whole)
          : workOut(
              term.name,
              term.args.map((arg) => valueOf(arg, true)),
              term.scale,
            );
      case 'field':
      case 'path': {
        if (!term.as) break;
        const raw =
          values[
            term.kind === 'field'
              ? term.fieldId
              : pathOperandKey(term.relationIds[0], term.fieldId)
          ];
        if (term.as === 'date') {
          const read = readTemporal(raw);
          return read.kind === 'absent' ? { kind: 'empty' } : read;
        }
        if (raw === null || raw === undefined || raw === '')
          return { kind: 'empty' };
        if (term.as === 'yesNo') {
          if (typeof raw !== 'boolean')
            throw new TypeError(`${term.fieldId} is not yes or no`);
          return { kind: 'yesNo', yes: raw };
        }
        if (typeof raw !== 'string')
          throw new TypeError(`${term.fieldId} is not a text`);
        return { kind: 'text', text: raw };
      }
      case 'shift': {
        const before = fault;
        fault = null;
        const read = temporal(term);
        const why = fault as FormulaFault | null;
        fault = before;
        return read.kind !== 'absent'
          ? read
          : why
            ? { kind: 'fault', why }
            : { kind: 'empty' };
      }
    }
    const before = fault;
    fault = null;
    const exact = evaluate(term, whole);
    const why = fault as FormulaFault | null;
    fault = before;
    return exact
      ? { kind: 'number', exact }
      : why
        ? { kind: 'fault', why }
        : { kind: 'empty' };
  };
  /**
   * FORMULAS-1: whether a condition holds, or the empty or wrong value that
   * leaves it open. A text, choice or yes/no that is empty answers "no"; an
   * empty number or date does so only where `emptyIsNo`, so that a missing
   * amount never becomes a figure in silence. Such a condition compares exact
   * fractions, too: a third three times is 1.
   */
  const asked = (
    condition: DerivedCondition<DerivedTerm>,
    emptyIsNo: boolean,
    whole: boolean,
  ): boolean | Extract<FormulaValue, { kind: 'empty' | 'fault' }> => {
    const exactly = whole || emptyIsNo;
    let why: FormulaFault | null = null;
    const holds = evaluateCondition(condition, (leaf) => {
      const open = (value: FormulaValue): boolean | null => {
        if (value.kind === 'fault') why ??= value.why;
        return value.kind !== 'fault' && emptyIsNo ? false : null;
      };
      if (leaf.kind === 'yes') {
        const value = valueOf(leaf.of, exactly);
        if (value.kind === 'yesNo') return value.yes;
        return value.kind === 'empty' ? false : open(value);
      }
      const left = valueOf(leaf.left, exactly);
      const right = valueOf(leaf.right, exactly);
      if (left.kind === 'number' && right.kind === 'number')
        return comparisonHolds(
          leaf.operator,
          compareExact(left.exact, right.exact),
        );
      if (left.kind === 'fault') return open(left);
      if (right.kind === 'fault') return open(right);
      if (left.kind === 'empty' || right.kind === 'empty') {
        const other = left.kind === 'empty' ? right : left;
        const about =
          other.kind === 'empty'
            ? readsText(leaf.left) || readsText(leaf.right)
            : other.kind === 'text' || other.kind === 'yesNo';
        // An unanswered yes/no is "not yes", as a rule reads it.
        if (other.kind === 'yesNo')
          return comparisonHolds(leaf.operator, other.yes ? 1 : 0);
        return about ? false : open({ kind: 'empty' });
      }
      return comparisonHolds(leaf.operator, orderOf(left, right));
    });
    if (holds !== null) return holds;
    return why ? { kind: 'fault', why } : { kind: 'empty' };
  };
  /** The case of a choice that holds, or why there is none. */
  const caseOf = (
    term: Extract<DerivedTerm, { kind: 'choose' }>,
    whole: boolean,
  ): DerivedTerm | Extract<FormulaValue, { kind: 'empty' | 'fault' }> => {
    for (const { when, then } of term.cases) {
      const holds = asked(when, term.emptyIs === 'no', whole);
      if (typeof holds !== 'boolean') return holds;
      if (holds) return then;
    }
    return term.else ?? { kind: 'fault', why: 'noCase' };
  };
  /** The number a value is; none, and why, where it is empty or wrong. */
  const numberIn = (value: FormulaValue): Exact | null => {
    if (value.kind === 'number') return value.exact;
    if (value.kind === 'fault') fault = value.why;
    else if (value.kind !== 'empty')
      throw new TypeError('a derived operand is not a number');
    return null;
  };
  /** FORMULAS-1: a number beyond the one limit (`exact-fraction.ts`). */
  const within = (value: Exact | null): Exact | null => {
    if (!value) fault = 'tooLarge';
    return value;
  };
  const evaluate = (term: DerivedTerm, whole: boolean): Exact | null => {
    switch (term.kind) {
      case 'call':
        if (term.name === 'int') {
          const coefficient = roundedTo(term.args[0]!, 0, 'floor', true);
          return coefficient === null ? null : { coefficient, scale: 0 };
        }
      // falls through
      case 'choose':
      case 'textLiteral':
      case 'yesNoLiteral':
      case 'dateLiteral':
      case 'test':
        return numberIn(valueOf(term, whole));
      case 'field': {
        const value = read(term.fieldId);
        if (value === undefined)
          throw new TypeError(
            `derived operand ${term.fieldId} is not a decimal`,
          );
        return value;
      }
      case 'decimalLiteral':
        return exactOf(term.value);
      // G16-LINKED-READS-S2: the header's value, read under the header lock.
      // UNIVERSAL-CALCULATIONS-2 fix (S1): keyed by the LINK and the field
      // (`pathOperandKey`), so two links to one record type, a link to the
      // header's own type and a link to the record's own type each read
      // their own record, never another link's value or the record's own.
      case 'path': {
        const value = read(
          pathOperandKey(term.relationIds[0], term.fieldId),
          term.fieldId,
        );
        if (value === undefined)
          throw new TypeError(
            `derived operand ${term.fieldId} is not a decimal`,
          );
        return value;
      }
      case 'shift':
        throw new TypeError('a shifted date is not a decimal');
      // UNIVERSAL-CALCULATIONS-1: exact, absent when an operand is absent.
      case 'least':
      case 'greatest': {
        const left = evaluate(term.left, whole);
        const right = evaluate(term.right, whole);
        if (!left || !right) return null;
        if (left.over !== undefined || right.over !== undefined)
          return compareExact(left, right) <= 0 === (term.kind === 'least')
            ? left
            : right;
        const scale = Math.max(left.scale, right.scale);
        const a = align(left, scale);
        const b = align(right, scale);
        return {
          coefficient: (term.kind === 'least' ? a <= b : a >= b) ? a : b,
          scale,
        };
      }
      case 'round': {
        const coefficient = roundedTo(
          term.operand,
          term.scale,
          term.rounding,
          whole,
        );
        return coefficient === null ? null : { coefficient, scale: term.scale };
      }
      case 'conditional': {
        const holds = answered(term, whole);
        return holds === null
          ? null
          : evaluate(holds ? term.then : term.else, whole);
      }
      case 'dayCount': {
        const from = temporal(term.from);
        const to = temporal(term.to);
        if (from.kind !== 'date' || to.kind !== 'date') {
          if (from.kind === 'absent' || to.kind === 'absent') return null;
          throw new TypeError('a day count reads two dates');
        }
        return {
          coefficient: BigInt(countDays(from.day, to.day, term.days)),
          scale: 0,
        };
      }
      case 'calendarCount': {
        const outcome = calendarCountBetween(
          temporal(term.from),
          temporal(term.to),
        );
        if (outcome.kind === 'zoneMismatch') zoneMismatch = true;
        return outcome.kind === 'value'
          ? { coefficient: BigInt(outcome.count[term.count]), scale: 0 }
          : null;
      }
      case 'duration': {
        const outcome = durationBetween(
          temporal(term.from),
          temporal(term.to),
          term.unit,
          term.scale,
          term.rounding,
        );
        if (outcome.kind === 'zoneMismatch') zoneMismatch = true;
        return outcome.kind === 'value'
          ? { coefficient: outcome.coefficient, scale: term.scale }
          : null;
      }
      case 'arithmetic': {
        const left = evaluate(term.left, whole);
        const right = evaluate(term.right, whole);
        if (!left || !right) return null;
        if (term.operator === 'divide') {
          if (whole && isWhole(term) && right.coefficient !== 0n)
            return within(dividedBy(left, right));
          if (right.coefficient === 0n) fault = 'dividedByNothing';
          return exactQuotient(left, right, term.scale ?? 0);
        }
        return within(
          term.operator === 'multiply'
            ? times(left, right)
            : plus(left, term.operator === 'add' ? right : negated(right)),
        );
      }
    }
  };
  /** An if/else's condition, for a number: `null` leaves it empty. */
  const answered = (
    term: Extract<DerivedTerm, { kind: 'conditional' }>,
    whole: boolean,
  ): boolean | null => {
    const holds = asked(term.when, term.emptyIs === 'no', whole);
    if (typeof holds === 'boolean') return holds;
    if (holds.kind === 'fault') fault = holds.why;
    return null;
  };
  const absent = (): DerivedOutcome =>
    fault ? { kind: 'absent', why: fault } : { kind: 'absent' };
  /**
   * UNIVERSAL-CALCULATIONS-1 fix round (S1): `round(x, scale, mode)` as a
   * coefficient at `scale`. A quotient in the rounded position (the operand,
   * or a branch of an if/else or min/max under it) is computed straight to
   * the round's places by the round's mode from the exact operands: it is
   * never first rounded half away from zero (`round([A] / 8, 2, half_even)`
   * of 1.00 is 0.12, not 0.13). Every mode is monotone, so rounding the
   * smaller or larger value equals the smaller or larger rounded value. A
   * quotient declared coarser than the round keeps its own places. FORMULAS-1:
   * a quotient deeper under the round stays an exact fraction, and a root or
   * a power right under it is worked out straight to its places. What would
   * still be rounded twice the binder refuses (`roundsAQuotientTwice`).
   * `whole` is how a condition on the way is asked (`valueOf`).
   */
  const roundedTo = (
    term: DerivedTerm,
    scale: number,
    mode: CalculationRounding,
    whole: boolean,
  ): bigint | null => {
    if (
      term.kind === 'arithmetic' &&
      term.operator === 'divide' &&
      (term.scale ?? 0) >= scale
    ) {
      const left = evaluate(term.left, true);
      const right = evaluate(term.right, true);
      if (!left || !right) return null;
      if (right.coefficient === 0n) fault = 'dividedByNothing';
      return exactQuotient(left, right, scale, mode)?.coefficient ?? null;
    }
    if (term.kind === 'conditional') {
      const holds = answered(term, whole);
      return holds === null
        ? null
        : roundedTo(holds ? term.then : term.else, scale, mode, whole);
    }
    if (term.kind === 'choose') {
      const found = caseOf(term, whole);
      if (found.kind !== 'empty' && found.kind !== 'fault')
        return roundedTo(found, scale, mode, whole);
      if (found.kind === 'fault') fault = found.why;
      return null;
    }
    if (term.kind === 'call' && term.name === 'iferror') {
      const before = fault;
      fault = null;
      const first = roundedTo(term.args[0]!, scale, mode, true);
      const wrong = (fault as FormulaFault | null) !== null;
      fault = before;
      return wrong ? roundedTo(term.args[1]!, scale, mode, true) : first;
    }
    if (term.kind === 'least' || term.kind === 'greatest') {
      const left = roundedTo(term.left, scale, mode, whole);
      const right = roundedTo(term.right, scale, mode, whole);
      if (left === null || right === null) return null;
      return (term.kind === 'least' ? left <= right : left >= right)
        ? left
        : right;
    }
    const value =
      term.kind === 'call' && (term.name === 'sqrt' || term.name === 'power')
        ? numberIn(
            workOut(
              term.name,
              term.args.map((arg) => valueOf(arg, true)),
              scale,
              mode,
            ),
          )
        : evaluate(term, true);
    return value ? roundExact(value, scale, mode) : null;
  };
  if (
    field.valueType === 'text' ||
    field.valueType === 'yesNo' ||
    field.valueType === 'choice'
  ) {
    const result = valueOf(field.expression, false);
    if (zoneMismatch) return { kind: 'zoneMismatch' };
    if (overflow) return { kind: 'overflow' };
    if (result.kind === 'fault') return { kind: 'absent', why: result.why };
    if (result.kind === 'empty') return { kind: 'absent' };
    if (field.valueType === 'yesNo') {
      if (result.kind !== 'yesNo')
        throw new TypeError('a derived yes/no has the wrong logical type');
      return { kind: 'value', value: result.yes, coefficient: null };
    }
    if (result.kind !== 'text')
      throw new TypeError('a derived text has the wrong logical type');
    if (field.valueType === 'choice' && !field.options?.includes(result.text))
      return { kind: 'absent', why: 'notAnOption' };
    // `precision` is the most letters the field keeps.
    return field.valueType === 'text' && result.text.length > field.precision
      ? { kind: 'absent', why: 'tooLong' }
      : { kind: 'value', value: result.text, coefficient: null };
  }
  if (field.valueType) {
    const result = temporal(field.expression);
    if (zoneMismatch) return { kind: 'zoneMismatch' };
    if (overflow) return { kind: 'overflow' };
    if (result.kind === 'absent') return absent();
    if (result.kind !== field.valueType)
      throw new TypeError('a derived date has the wrong logical type');
    if (result.kind === 'dateTime')
      return { kind: 'value', value: result.value, coefficient: null };
    const text = civilDateText(result.day);
    return text === null
      ? { kind: 'overflow' }
      : { kind: 'value', value: text, coefficient: null };
  }
  // BILLING-RULES-REDO-1 fix lane: a priced gross is carried as an exact
  // ratio, so a quotient in it is never rounded before the line is.
  const unrounded = (term: DerivedTerm): Exact | null => {
    if (term.kind !== 'arithmetic') return evaluate(term, false);
    const left = unrounded(term.left);
    const right = unrounded(term.right);
    if (!left || !right) return null;
    if (term.operator === 'divide')
      return right.coefficient === 0n ? null : within(dividedBy(left, right));
    return within(
      term.operator === 'multiply'
        ? times(left, right)
        : plus(left, term.operator === 'add' ? right : negated(right)),
    );
  };
  const ratio = (term: DerivedTerm): Ratio | null => {
    const value = unrounded(term);
    return (
      value && {
        numerator: value.coefficient,
        denominator: denominatorOf(value),
      }
    );
  };
  const exact = field.pricing ? null : evaluate(field.expression, false);
  const gross = field.pricing ? ratio(field.expression) : null;
  if (zoneMismatch) return { kind: 'zoneMismatch' };
  if (overflow) return { kind: 'overflow' };
  let coefficient: bigint;
  if (field.pricing) {
    // BILLING-RULES-REDO-1: the rules read the exact gross and round once,
    // half to even (line-pricing.ts); a blank input counts as no rule.
    const priced = priceLine(
      gross,
      field.pricing,
      (fieldId) => {
        const value = read(fieldId);
        if (value === undefined)
          throw new TypeError(`pricing operand ${fieldId} is not a decimal`);
        return value;
      },
      (fieldId) => {
        const value = values[fieldId];
        if (value === null || value === undefined || value === false)
          return false;
        if (value === true) return true;
        throw new TypeError(`pricing operand ${fieldId} is not yes or no`);
      },
      field.scale,
    );
    if (priced.kind === 'absent') return absent();
    if (priced.kind === 'invalid')
      return { kind: 'pricingInvalid', reason: priced.reason };
    coefficient = priced.coefficient;
  } else {
    if (!exact) return absent();
    coefficient = roundHalfAwayFromZero(exact, field.scale);
  }
  const magnitude = coefficient < 0n ? -coefficient : coefficient;
  if (magnitude >= 10n ** BigInt(field.precision)) return { kind: 'overflow' };
  return {
    kind: 'value',
    value: canonicalDecimalText(coefficient, field.scale),
    coefficient,
  };
}

/**
 * A stored derived value is unchanged: decimals as numbers ("0.50" is
 * "0.5"), dates by text, date-times by instant, civil time, offset and zone.
 */
export function sameDerivedValue(
  field: Pick<CompiledDerivedField, 'valueType'>,
  left: unknown,
  right: unknown,
): boolean {
  if (field.valueType === 'date' || field.valueType === 'dateTime')
    return sameTemporal(left, right);
  return field.valueType
    ? (left ?? null) === (right ?? null)
    : sameDecimal(left, right);
}

/**
 * X7 fix round (F2): two stored operand values are the same value. A date or
 * date-time compares as `sameTemporal` (a new tz database version alone is
 * not a change), a decimal by its exact value at the finer scale, anything
 * else by its JSON text.
 */
export function sameStoredOperand(left: unknown, right: unknown): boolean {
  if ((left ?? null) === null || (right ?? null) === null)
    return (left ?? null) === (right ?? null);
  if (typeof left === 'object' || typeof right === 'object')
    return typeof left === 'object' && typeof right === 'object'
      ? sameTemporal(left, right) ||
          JSON.stringify(left) === JSON.stringify(right)
      : false;
  return sameDecimal(left, right);
}

/**
 * X7 fix round (F2): on an update, a stored derived value is recomputed only
 * when one of the values it reads (its operands and absence-default keys)
 * changed in this write; `changed` holds the field IDs this write changed,
 * derived values recomputed before it included. Otherwise the stored value is
 * kept, so a tz database upgrade never moves a deadline on an unrelated edit.
 */
export function derivedOperandsChanged(
  field: Pick<CompiledDerivedField, 'expression' | 'absentAs'> &
    Partial<Pick<CompiledDerivedField, 'pricing'>>,
  changed: ReadonlySet<string>,
): boolean {
  // S1: a path is named by its link and field (`pathOperandKey`), so an edit
  // of the record's own field never marks a linked read of the same field
  // ID changed, nor the other way round.
  for (const id of termOperandKeys(field.expression))
    if (changed.has(id)) return true;
  // BILLING-RULES-REDO-1: a changed pricing input re-prices the line.
  for (const id of field.pricing ? pricingFieldIds(field.pricing) : [])
    if (changed.has(id)) return true;
  return Object.keys(field.absentAs ?? {}).some((id) => changed.has(id));
}

/** FORMULAS-1: the term asks what day it is. */
export function termReadsToday(term: DerivedTerm): boolean {
  return someTerm(term, (one) => one.kind === 'call' && one.name === 'today');
}

/** The same, looked up once for each formula: asked at every evaluation. */
const askingToday = new WeakMap<DerivedTerm, boolean>();
function asksForToday(term: DerivedTerm): boolean {
  let asks = askingToday.get(term);
  if (asks === undefined) {
    asks = termReadsToday(term);
    askingToday.set(term, asks);
  }
  return asks;
}

/** X7: the term reads or moves a date or date-time. */
export function termHasDateMaths(term: DerivedTerm): boolean {
  switch (term.kind) {
    case 'duration':
    case 'shift':
    case 'dayCount':
    case 'calendarCount':
      return true;
    default:
      return termChildren(term).some(termHasDateMaths);
  }
}

/**
 * X12: evaluate derived values IN ORDER (the pinned evaluation order), each
 * reading the values before it as they are now, not as they were. Every
 * value is evaluated exactly once per call and rounded once, to its own
 * scale; a dependent reads its operand's rounded, stored value. An overflow
 * makes the value absent for its dependents, and is reported by name.
 */
export function evaluateDerivedChain(
  fields: readonly (Pick<
    CompiledDerivedField,
    'expression' | 'precision' | 'scale' | 'absentAs' | 'valueType'
  > &
    Partial<Pick<CompiledDerivedField, 'pricing' | 'options'>> & {
      readonly fieldId: string;
    })[],
  values: Readonly<Record<string, unknown>>,
): {
  readonly values: Readonly<Record<string, TemporalValue | boolean | null>>;
  readonly outcomes: ReadonlyMap<string, DerivedOutcome>;
} {
  const current: Record<string, unknown> = { ...values };
  const derived: Record<string, TemporalValue | boolean | null> = {};
  const outcomes = new Map<string, DerivedOutcome>();
  for (const field of fields) {
    const outcome = evaluateDerivedField(field, current);
    outcomes.set(field.fieldId, outcome);
    const value = outcome.kind === 'value' ? outcome.value : null;
    current[field.fieldId] = value;
    derived[field.fieldId] = value;
  }
  return { values: Object.freeze(derived), outcomes };
}

/** Two stored decimals equal as numbers ("0.50" equals "0.5"). */
export function sameDecimal(left: unknown, right: unknown): boolean {
  if (
    left === null ||
    left === undefined ||
    right === null ||
    right === undefined
  )
    return (left ?? null) === (right ?? null);
  const a = typeof left === 'string' ? exactOf(left) : null;
  const b = typeof right === 'string' ? exactOf(right) : null;
  if (!a || !b) return left === right;
  const scale = Math.max(a.scale, b.scale);
  return align(a, scale) === align(b, scale);
}

// ---------------------------------------------------------------------------
// The binder: every compile refusal of ADR-0094
// ---------------------------------------------------------------------------

type PackageV6 = Extract<
  VersionedNormalizedApplicationPackage,
  { languageVersion: 'v6' }
>;
type Field = PackageV6['fields'][number];

export interface BoundLineTotals {
  readonly resolved: ReadonlyMap<string, readonly CompiledResolvedValue[]>;
  /** Derived targets by entity, as the create and update contracts carry them. */
  readonly derived: ReadonlyMap<string, readonly CompiledDerivedField[]>;
  /** Totalled relations by line entity. */
  readonly totalled: ReadonlyMap<string, readonly CompiledTotalledRelation[]>;
  /** On-read totals by header entity. */
  readonly rollups: ReadonlyMap<string, readonly CompiledRollup[]>;
  /** Create-only field IDs by entity. */
  readonly createOnly: ReadonlyMap<string, readonly string[]>;
  /** X12: derived totals by header entity, in evaluation order. */
  readonly derivedTotals: ReadonlyMap<string, readonly CompiledDerivedTotal[]>;
  /** X12: some derived value reads another derived value of its row. */
  readonly chained: boolean;
  /**
   * G16-LINKED-READS-S2: by header entity, the lines that read it (absent
   * when nothing reads a header, so earlier bytes are unchanged).
   */
  readonly headerDependents?: ReadonlyMap<
    string,
    readonly CompiledHeaderDependent[]
  >;
  /** X7: some derived value reads or writes a date or date-time. */
  readonly dateMaths: boolean;
  /**
   * G13: child transitions that lock their parent, by child entity (only
   * relations under a widened aggregate).
   */
  readonly transitionLocked: ReadonlyMap<
    string,
    readonly CompiledTotalledRelation[]
  >;
  /** G13: some aggregate counts, filters, windows or reads through a link. */
  readonly filteredAggregates: boolean;
  /** ROLLUPS-S1: some total reads a total of the records it counts. */
  readonly nestedAggregates?: boolean;
  /** TIME-TOTALS-1: some total reads clocked time (reader rung). */
  readonly timeAggregates?: boolean;
  /** MADE-PLAN-1: some total reads what a button made (reader rung). */
  readonly madeAggregates?: boolean;
  /** FACTS-OF-DATES-1: some total reads a booking's time (reader rung). */
  readonly bookedTimes?: boolean;
  /** LINE-HOST-1: some total adds the clocked time of a record's lines. */
  readonly lineTimeAggregates?: boolean;
  readonly declared: boolean;
  /**
   * FAB-GAPS-2: the type of each total and derived total (currency as the
   * binding it reads through), for a screen to offer them as operands.
   */
  readonly totalTypes: ReadonlyMap<string, DisplayDecimalType>;
}

export type LineTotalsBinding =
  | { readonly status: 'bound'; readonly binding: BoundLineTotals }
  | {
      readonly status: 'refused';
      readonly path: string;
      readonly subjectId: string;
      readonly message: string;
    };

type Typed = DisplayDecimalType & { readonly binding: string | null };

function declarationsOf(revision: VersionedNormalizedApplicationPackage) {
  if (revision.languageVersion !== 'v6')
    return { derived: [], rollups: [], createOnly: [], derivedTotals: [] };
  const v6 = revision as PackageV6 & {
    derivedDecimals?: readonly DerivedDecimalDeclaration[];
    rollups?: readonly RollupDeclaration[];
    createOnlyFields?: readonly CreateOnlyFieldDeclaration[];
    derivedTotals?: readonly DerivedTotalDeclaration[];
  };
  return {
    derived: v6.derivedDecimals ?? [],
    rollups: v6.rollups ?? [],
    createOnly: v6.createOnlyFields ?? [],
    derivedTotals: v6.derivedTotals ?? [],
  };
}

/**
 * X12: the evaluation order of one record type's derived values: a value
 * after every value it reads, ties broken by field ID (so values that read
 * none keep the field-ID order slice 1 pinned). A cycle is returned by name,
 * as the path that closes it (`a -> b -> a`).
 */
export function evaluationOrder<T extends { readonly fieldId: string }>(
  entries: readonly T[],
  readsOf: (entry: T) => ReadonlySet<string>,
):
  | { readonly status: 'ordered'; readonly order: readonly T[] }
  | { readonly status: 'cycle'; readonly cycle: readonly string[] } {
  const byId = new Map(entries.map((entry) => [entry.fieldId, entry]));
  const reads = new Map(
    entries.map((entry) => [
      entry.fieldId,
      [...readsOf(entry)].filter((id) => byId.has(id)).sort(),
    ]),
  );
  const state = new Map<string, 'visiting' | 'done'>();
  const stack: string[] = [];
  let cycle: string[] | null = null;
  const visit = (id: string): void => {
    if (cycle || state.get(id) === 'done') return;
    if (state.get(id) === 'visiting') {
      cycle = [...stack.slice(stack.indexOf(id)), id];
      return;
    }
    state.set(id, 'visiting');
    stack.push(id);
    for (const operand of reads.get(id) ?? []) visit(operand);
    stack.pop();
    state.set(id, 'done');
  };
  for (const id of [...byId.keys()].sort()) visit(id);
  if (cycle) return { status: 'cycle', cycle };
  // Kahn's order with the smallest ready field ID first. The cycle check
  // above is the one guard; this loop always terminates (with none ready it
  // takes the smallest remaining ID).
  const remaining = new Map(
    [...reads].map(([id, operands]) => [id, new Set(operands)]),
  );
  const order: T[] = [];
  while (remaining.size) {
    const ids = [...remaining.keys()].sort();
    const ready = ids.find((id) => remaining.get(id)!.size === 0) ?? ids[0]!;
    remaining.delete(ready);
    for (const operands of remaining.values()) operands.delete(ready);
    order.push(byId.get(ready)!);
  }
  return { status: 'ordered', order };
}

/** True when the revision declares any ADR-0094 key. */
export function declaresLineTotals(
  revision: VersionedNormalizedApplicationPackage,
): boolean {
  const { derived, rollups, createOnly, derivedTotals } =
    declarationsOf(revision);
  return (
    (revision.languageVersion === 'v6'
      ? (revision.resolvedValues?.length ?? 0)
      : 0) +
      derived.length +
      rollups.length +
      createOnly.length +
      derivedTotals.length >
    0
  );
}

/**
 * A money field's currency as a BINDING: the field it reads, through the
 * relations it reads it through. Two operands share a currency only when they
 * resolve to the same field through the same path, not when their codes look
 * equal. `undefined` when the field has no declared currency.
 */
export function currencyBindingOf(
  revision: PackageV6,
  field: Field,
): string | null | undefined {
  if (field.fieldType.kind === 'moneyFieldType')
    return `fixed:${field.fieldType.currencyCode}`;
  const logical = logicalDecimals(revision).get(field.fieldId);
  if (logical?.logicalType !== 'money')
    return namedCurrencyOf(revision, field.fieldId);
  for (const entity of revision.entities as readonly {
    reportSource?: {
      amounts?: readonly {
        fieldId: string;
        currency:
          | { kind: 'fixed'; currencyCode: string }
          | { kind: 'stored'; fieldId: string; via?: readonly string[] };
      }[];
    };
  }[])
    for (const amount of entity.reportSource?.amounts ?? [])
      if (amount.fieldId === field.fieldId)
        return amount.currency.kind === 'fixed'
          ? `fixed:${amount.currency.currencyCode}`
          : `stored:${[...(amount.currency.via ?? []), amount.currency.fieldId].join('>')}`;
  return undefined;
}

/**
 * PRICE-LIST-ANY-1: a plain number that starts from a price is an amount in the
 * currency its rule names, so quantity times it may be an amount of money.
 */
function namedCurrencyOf(revision: PackageV6, fieldId: string): string | null {
  const { currency } =
    startingValues(
      (
        revision as {
          readonly resolvedValues?: readonly StartingValueDeclaration[];
        }
      ).resolvedValues,
    ).find((one) => [one.fieldId, one.referenceValueFieldId].includes(fieldId))
      ?.prices ?? {};
  return currency
    ? `stored:${[...currency.via, currency.fieldId].join('>')}`
    : null;
}

function storedBindingField(binding: string | null): {
  readonly via: readonly string[];
  readonly fieldId: string;
} | null {
  if (!binding?.startsWith('stored:')) return null;
  const parts = binding.slice('stored:'.length).split('>');
  return { via: parts.slice(0, -1), fieldId: parts.at(-1)! };
}

/**
 * FAB-GAPS-2: a stored decimal, money or quantity field's type as the
 * binder types an operand (currency as the binding it reads through), or
 * null when the field is none or has no declared currency.
 */
export function decimalOperandType(
  revision: PackageV6,
  field: Field,
): DisplayDecimalType | null {
  const typed = decimalTypeOf(revision, field);
  return typed
    ? {
        precision: typed.precision,
        scale: typed.scale,
        currency: typed.currency,
        unit: typed.unit,
      }
    : null;
}

function decimalTypeOf(
  revision: PackageV6,
  field: Field,
): Typed | null | undefined {
  const type = field.fieldType;
  if (
    type.kind !== 'exactDecimalFieldType' &&
    type.kind !== 'quantityFieldType' &&
    type.kind !== 'moneyFieldType'
  )
    return null;
  const binding = currencyBindingOf(revision, field);
  if (binding === undefined) return undefined;
  return {
    precision: type.precision,
    scale: type.scale,
    currency: binding,
    unit: type.kind === 'quantityFieldType' ? type.baseUnit.targetId : null,
    binding,
  };
}

/**
 * FAB-GAPS-2: the type of `left / right` at the quotient's declared scale,
 * or the owner-facing reason it has none. Money divided by money of the same
 * currency (read through the same field) is a plain number, as is a quantity
 * divided by a quantity of the same unit; money or a quantity divided by a
 * plain number keeps its currency or unit, and money divided by a quantity is
 * money (a price per unit). A plain number divided by money or a quantity has
 * no meaning here. The integer part is bounded by dividing by the smallest
 * non-zero divisor the right operand's scale can hold.
 */
export function quotientType(
  left: DisplayDecimalType,
  right: DisplayDecimalType,
  scale: number,
): DisplayDecimalType | string {
  let currency: string | null;
  let unit: string | null;
  if (right.currency) {
    if (left.currency !== right.currency)
      return left.currency
        ? 'Divide amounts of the same currency, read through the same field.'
        : 'A number or quantity cannot be divided by money.';
    currency = null;
    unit = null;
  } else if (right.unit) {
    if (left.currency) {
      currency = left.currency;
      unit = null;
    } else if (left.unit !== right.unit)
      return left.unit
        ? 'Divide quantities of the same unit.'
        : 'A number cannot be divided by a quantity.';
    else {
      currency = null;
      unit = null;
    }
  } else {
    currency = left.currency;
    unit = left.unit;
  }
  const precision = left.precision - left.scale + right.scale + scale;
  if (precision > 76 || scale > 36)
    return 'The exact intermediate result is larger than 76 digits or scale 36.';
  return { precision: Math.max(precision, 1), scale, currency, unit };
}

/**
 * UNIVERSAL-CALCULATIONS-1: the type of a least / greatest / round /
 * conditional term, or the owner-facing reason it has none. `typeOf` types
 * one operand (null when it already refused).
 */
function calculationType(
  term: Extract<
    DerivedTerm,
    { kind: 'least' | 'greatest' | 'round' | 'conditional' }
  >,
  typeOf: (term: DerivedTerm) => DisplayDecimalType | null,
  /** FORMULAS-1: why a condition about anything but numbers has no meaning. */
  asks: (condition: DerivedCondition<DerivedTerm>) => string | null,
): DisplayDecimalType | string | null {
  if (term.kind === 'round') {
    const operand = typeOf(term.operand);
    return operand && roundedType(operand, term.scale);
  }
  if (term.kind === 'conditional') {
    const check = (condition: DerivedCondition<DerivedTerm>): string | null => {
      if (condition.kind === 'not') return check(condition.term);
      if (condition.kind === 'yes' || aboutOtherKinds(condition))
        return asks(condition);
      if (condition.kind !== 'compare') {
        for (const entry of condition.terms) {
          const found = check(entry);
          if (found) return found;
        }
        return null;
      }
      const pair = adopted(condition.left, condition.right, typeOf);
      if (!pair) return '';
      return comparisonRefusal(pair[0], pair[1]);
    };
    const condition = check(term.when);
    if (condition !== null) return condition || null;
    // FORMULAS-1: an answer left blank ("") takes the type of the other.
    if (isBlank(term.then)) return typeOf(term.else);
    if (isBlank(term.else)) return typeOf(term.then);
    const branches = adopted(term.then, term.else, typeOf);
    return branches && unifiedType(branches[0], branches[1], 'conditional');
  }
  const pair = adopted(term.left, term.right, typeOf);
  return pair && unifiedType(pair[0], pair[1], term.kind);
}

const isBlank = (term: DerivedTerm): boolean =>
  term.kind === 'textLiteral' && term.value === '';

/** FORMULAS-1: a comparison of dates, texts, yes/no or a choice. */
function aboutOtherKinds(condition: DerivedCondition<DerivedTerm>): boolean {
  const other = (term: DerivedTerm): boolean =>
    readsText(term) ||
    ((term.kind === 'field' || term.kind === 'path') &&
      term.as !== undefined) ||
    term.kind === 'dateLiteral' ||
    term.kind === 'shift' ||
    (term.kind === 'call' &&
      (['today', 'edate', 'eomonth'].includes(term.name) ||
        (['smallest', 'largest', 'iferror'].includes(term.name) &&
          term.args.some(other)))) ||
    (term.kind === 'conditional' && (other(term.then) || other(term.else))) ||
    (term.kind === 'choose' && term.cases.some(({ then }) => other(then)));
  return (
    condition.kind === 'compare' &&
    (other(condition.left) || other(condition.right))
  );
}

/**
 * UNIVERSAL-CALCULATIONS-1: both sides' types, where a plain literal
 * (`0`, `8`) facing money or a quantity is read in that side's currency and
 * unit: `greatest(margin, 0)` is zero of the margin's currency, never a
 * conversion. Two typed sides keep their own measures (and are refused when
 * they differ).
 */
function adopted(
  left: DerivedTerm,
  right: DerivedTerm,
  typeOf: (term: DerivedTerm) => DisplayDecimalType | null,
): readonly [DisplayDecimalType, DisplayDecimalType] | null {
  const a = typeOf(left);
  const b = typeOf(right);
  if (!a || !b) return null;
  const measure = (type: DisplayDecimalType, from: DisplayDecimalType) => ({
    ...type,
    currency: from.currency,
    unit: from.unit,
  });
  if (left.kind === 'decimalLiteral' && right.kind !== 'decimalLiteral')
    return [measure(a, b), b];
  if (right.kind === 'decimalLiteral' && left.kind !== 'decimalLiteral')
    return [a, measure(b, a)];
  return [a, b];
}

function arithmeticRefusal(
  operator: DisplayArithmetic,
  left: DisplayDecimalType,
  right: DisplayDecimalType,
): string {
  return operator === 'multiply'
    ? left.currency && right.currency
      ? 'Money cannot be multiplied by money.'
      : left.unit && right.unit
        ? 'A quantity cannot be multiplied by a quantity.'
        : 'The exact intermediate result is larger than 76 digits or scale 36.'
    : left.currency !== right.currency
      ? 'Add or subtract amounts of the same currency, read through the same field.'
      : left.unit !== right.unit
        ? 'Add or subtract quantities of the same unit.'
        : 'The exact intermediate result is larger than 76 digits or scale 36.';
}

/** FAB-GAPS-2: the type of one arithmetic step, or why it has none. */
function arithmeticType(
  term: Extract<DerivedTerm, { kind: 'arithmetic' }>,
  left: DisplayDecimalType,
  right: DisplayDecimalType,
): DisplayDecimalType | string {
  if (term.operator === 'divide')
    return quotientType(left, right, term.scale ?? 0);
  return (
    displayArithmeticType(term.operator, left, right) ??
    arithmeticRefusal(term.operator, left, right)
  );
}

/**
 * FORMULAS-1: the type of a number a rule works out, by the rules of a stored
 * value: one currency, one unit, 76 digits. `kindOf` types what stands in it.
 */
export function numberTypeOf(
  term: DerivedTerm,
  reads: {
    readonly kindOf: (term: DerivedTerm) => FormulaType | string;
    readonly dateOf: (term: DerivedTerm) => FormulaType | string;
    readonly asks: (condition: DerivedCondition<DerivedTerm>) => string | null;
  },
): DisplayDecimalType | string {
  let refusal: string | null = null;
  const typeOf = (one: DerivedTerm): DisplayDecimalType | null => {
    const type = reads.kindOf(one);
    if (typeof type === 'string') refusal ??= type;
    else if (type.kind === 'number') return type.type;
    else refusal ??= NOT_A_NUMBER[type.kind];
    return null;
  };
  switch (term.kind) {
    case 'decimalLiteral':
      return literalType(term.value);
    case 'least':
    case 'greatest':
    case 'round':
    case 'conditional': {
      const type = calculationType(term, typeOf, reads.asks);
      return type ?? refusal ?? 'Invalid derivation.';
    }
    case 'duration':
    case 'dayCount':
    case 'calendarCount': {
      for (const end of [term.from, term.to]) {
        const type = reads.dateOf(end);
        if (typeof type === 'string') return type;
        if (type.kind !== 'date') return 'Days are counted between two dates.';
      }
      if (term.kind !== 'duration') return DAY_COUNT_TYPE;
      return term.unit === 'days'
        ? {
            precision: DURATION_INTEGER_DIGITS.days + term.scale,
            scale: term.scale,
            currency: null,
            unit: null,
          }
        : 'A date has no time of day: measure between dates in days.';
    }
    case 'arithmetic': {
      const left = typeOf(term.left);
      const right = left && typeOf(term.right);
      return left && right
        ? arithmeticType(term, left, right)
        : (refusal ?? 'Invalid derivation.');
    }
    default:
      return 'Invalid derivation.';
  }
}

/** FAB-GAPS-2: the term divides somewhere. */
export function termHasDivision(term: DerivedTerm): boolean {
  return (
    (term.kind === 'arithmetic' && term.operator === 'divide') ||
    termChildren(term).some(termHasDivision)
  );
}

/** FORMULAS-1: what stands where a number is wanted. */
export const NOT_A_NUMBER = {
  text: 'A text is not a number: make one of it with VALUE.',
  yesNo: 'A yes/no is not a number: say with IF what each counts for.',
  choice:
    'A choice is not a number: say with SWITCH what each option counts for.',
  date: 'A date or date-time is not a number: measure it with a duration.',
  dateTime: 'A date or date-time is not a number: measure it with a duration.',
} as const;

export const ROUNDED_QUOTIENT_SENTENCE =
  'A rounding is applied once: round the division itself (round([Amount] / 8, 2, half_even)), or put the division in a field of its own and round that field. The same goes for a root or a power.';

/** The functions whose answer is made of the numbers they take; what another
 * one takes (a text, a count of letters) is no figure that is rounded. */
const GIVES_ITS_NUMBERS: ReadonlySet<string> = new Set<FormulaFunction>([
  'abs',
  'average',
  'largest',
  'mean',
  'mod',
  'only',
  'power',
  'smallest',
  'sqrt',
  'total',
]);

/** The term or any term inside it satisfies `test`. */
function someTerm(
  term: DerivedTerm,
  test: (term: DerivedTerm) => boolean,
): boolean {
  return (
    test(term) || termChildren(term).some((child) => someTerm(child, test))
  );
}

/**
 * UNIVERSAL-CALCULATIONS-1 fix round (S1): a round whose operand holds a
 * quotient outside the rounded position (under +, -, x or another division)
 * would round that quotient twice: first half away from zero at its own
 * places, then by the owner's mode (which then does nothing). The evaluator
 * rounds a quotient in the rounded position once (`roundedTo`); any other
 * quotient under a round is refused at compile, unless it keeps every place a
 * division can have: the evaluator then holds the exact fraction.
 *
 * FORMULAS-1: INT rounds too. A root, and a power that is not a whole one, has
 * no exact value to hold: it stands right under the rounding or not at all.
 * `whole` says whether the exponent is a whole number, for whoever knows what
 * a field holds.
 */
export function roundsAQuotientTwice(
  term: DerivedTerm,
  whole: (exponent: DerivedTerm) => boolean = (exponent) =>
    exponent.kind === 'decimalLiteral' && !exponent.value.includes('.'),
): boolean {
  // `rounded`: the term is in the rounded position of the nearest round.
  const walk = (
    term: DerivedTerm,
    rounded: boolean,
    inRound: boolean,
  ): boolean => {
    if (term.kind === 'round') return walk(term.operand, true, true);
    if (term.kind === 'arithmetic') {
      if (term.operator === 'divide' && inRound && !rounded && !isWhole(term))
        return true;
      return (
        walk(term.left, false, inRound) || walk(term.right, false, inRound)
      );
    }
    if (term.kind === 'conditional')
      return (
        conditionOperands(term.when).some((operand) =>
          walk(operand, false, false),
        ) ||
        walk(term.then, rounded, inRound) ||
        walk(term.else, rounded, inRound)
      );
    if (term.kind === 'least' || term.kind === 'greatest')
      return (
        walk(term.left, rounded, inRound) || walk(term.right, rounded, inRound)
      );
    if (term.kind === 'choose')
      return (
        term.cases.some(
          ({ when, then }) =>
            conditionOperands(when).some((one) => walk(one, false, false)) ||
            walk(then, rounded, inRound),
        ) ||
        (term.else !== undefined && walk(term.else, rounded, inRound))
      );
    if (term.kind === 'test')
      return termChildren(term).some((child) => walk(child, false, false));
    if (term.kind === 'call') {
      if (term.name === 'int') return walk(term.args[0]!, true, true);
      if (term.name === 'iferror')
        return term.args.some((arg) => walk(arg, rounded, inRound));
      const root =
        term.name === 'sqrt' ||
        (term.name === 'power' && !whole(term.args[1]!));
      if (root && inRound && !rounded) return true;
      const passes = inRound && GIVES_ITS_NUMBERS.has(term.name);
      return term.args.some((arg) => walk(arg, false, passes));
    }
    return termChildren(term).some((child) => walk(child, false, inRound));
  };
  return walk(term, false, false);
}

/** Whether a term is always a whole number, by what its fields hold. */
const wholeNumber =
  (typer: { readonly kindOf: (term: DerivedTerm) => FormulaType | string }) =>
  (term: DerivedTerm): boolean => {
    const type = typer.kindOf(term);
    return (
      typeof type !== 'string' && type.kind === 'number' && !type.type.scale
    );
  };

function literalType(value: string): DisplayDecimalType {
  const digits = value.replace(/^-/u, '').replace('.', '');
  const scale = value.includes('.') ? value.split('.')[1]!.length : 0;
  return {
    precision: Math.max(digits.replace(/^0+(?=\d)/u, '').length, scale, 1),
    scale,
    currency: null,
    unit: null,
  };
}

export const childrenOf = (term: DerivedTerm): readonly DerivedTerm[] =>
  termChildren(term);
function termChildren(term: DerivedTerm): readonly DerivedTerm[] {
  switch (term.kind) {
    case 'arithmetic':
      return [term.left, term.right];
    case 'duration':
      return [term.from, term.to];
    case 'shift':
      return [term.from, term.amount];
    case 'least':
    case 'greatest':
    case 'round':
    case 'conditional':
    case 'dayCount':
    case 'calendarCount':
      return calculationChildren(term);
    case 'call':
    case 'choose':
    case 'test':
      return formulaChildren(term);
    default:
      return [];
  }
}

/**
 * UNIVERSAL-CALCULATIONS-1: a condition nests one level per `all` / `any`
 * and one for its comparison, exactly as the pinned parser reads it, so the
 * binder never admits a term the runtime's parser would refuse.
 */
function conditionDepth(condition: DerivedCondition<DerivedTerm>): number {
  switch (condition.kind) {
    case 'compare':
      return (
        1 + Math.max(termDepth(condition.left), termDepth(condition.right))
      );
    case 'not':
      return 0.25 + conditionDepth(condition.term);
    case 'yes':
      return 0.25 + termDepth(condition.of);
    default:
      return 1 + Math.max(...condition.terms.map(conditionDepth));
  }
}

/**
 * FAB-GAPS-2: a quotient inside a larger expression keeps no more places than
 * the value plus the power of ten of each literal multiplier above it (x 100
 * turns two places into four), so the value is rounded once. Returns the
 * places allowed at the first quotient finer than that, or null.
 */
export function nestedQuotientTooFine(
  term: DerivedTerm,
  places: number,
  top = true,
  // FORMULAS-1: under a rounding, where a deeper division stays exact.
  underRound = false,
): number | null {
  if (term.kind === 'arithmetic') {
    if (term.operator === 'divide' && !top && (term.scale ?? 0) > places)
      return places;
    const power = (side: DerivedTerm): number =>
      side.kind === 'decimalLiteral' && /^10*$/u.test(side.value)
        ? side.value.length - 1
        : 0;
    const extra =
      term.operator === 'multiply'
        ? Math.max(power(term.left), power(term.right))
        : 0;
    const into = underRound
      ? MAXIMUM_QUOTIENT_SCALE
      : term.operator === 'divide'
        ? places
        : places + extra;
    return (
      nestedQuotientTooFine(term.left, into, false, underRound) ??
      nestedQuotientTooFine(term.right, into, false, underRound)
    );
  }
  // FORMULAS-1: a function works on a value that is not rounded yet, so a
  // division inside one keeps every place a division can have.
  if (term.kind === 'call' || term.kind === 'test')
    places = MAXIMUM_QUOTIENT_SCALE;
  const under = underRound || term.kind === 'round';
  for (const child of termChildren(term)) {
    const found = nestedQuotientTooFine(child, places, false, under);
    if (found !== null) return found;
  }
  return null;
}

function termDepth(term: DerivedTerm): number {
  if (term.kind === 'conditional')
    return (
      1 +
      Math.max(
        conditionDepth(term.when),
        termDepth(term.then),
        termDepth(term.else),
      )
    );
  // FORMULAS-1: as the pinned parser counts them.
  if (term.kind === 'choose')
    return (
      1 +
      Math.max(
        ...term.cases.flatMap(({ when, then }) => [
          conditionDepth(when),
          termDepth(then),
        ]),
        term.else ? termDepth(term.else) : 0,
      )
    );
  if (term.kind === 'test') return 0.25 + conditionDepth(term.when);
  if (term.kind === 'call' && term.args.length)
    return 0.25 + Math.max(...term.args.map(termDepth));
  const children = termChildren(term);
  // Its ends nest no level (`parseCalendarCount`).
  if (term.kind === 'calendarCount')
    return Math.max(...children.map(termDepth));
  return children.length ? 1 + Math.max(...children.map(termDepth)) : 1;
}

function termFields(term: DerivedTerm, out = new Set<string>()): Set<string> {
  // G16-LINKED-READS-S2: a header operand is named by its own field ID, so
  // X12's staleness refusals (a total, a derived total, a core-written
  // figure) apply across the hop exactly as on the row.
  if (term.kind === 'field' || term.kind === 'path') out.add(term.fieldId);
  for (const child of termChildren(term)) termFields(child, out);
  return out;
}

/**
 * UNIVERSAL-CALCULATIONS-2 fix (S1): the key a value read through a link
 * (a header or a linked record) is held under in a row's values: the link
 * and the field together. No field ID contains a space, so it never equals
 * a field ID of the row.
 */
export function pathOperandKey(relationId: string, fieldId: string): string {
  return `${relationId} ${fieldId}`;
}

/** S1: the operand keys a derivation reads: a field by ID, a path by link. */
export function termOperandKeys(
  term: DerivedTerm,
  out = new Set<string>(),
): Set<string> {
  if (term.kind === 'field') out.add(term.fieldId);
  if (term.kind === 'path')
    out.add(pathOperandKey(term.relationIds[0], term.fieldId));
  for (const child of termChildren(term)) termOperandKeys(child, out);
  return out;
}

/**
 * UNIVERSAL-CALCULATIONS-2 ruling 3: some declaration of the package names
 * the record type as the document it drafts or bills into (billing drafts, a
 * generation's bill target): the server then writes its lines itself.
 */
function namesDocumentEntity(
  value: unknown,
  entityId: string,
  depth = 0,
): boolean {
  if (depth > 24 || typeof value !== 'object' || value === null) return false;
  if (Array.isArray(value))
    return value.some((item) => namesDocumentEntity(item, entityId, depth + 1));
  return Object.entries(value).some(([key, item]) =>
    key === 'documentEntityId'
      ? item === entityId
      : namesDocumentEntity(item, entityId, depth + 1),
  );
}

/**
 * UNIVERSAL-CALCULATIONS-2 re-review (B1): the field IDs a derivation reads
 * through more than one route (its own field and a link, or two links). An
 * absence default is keyed by field ID, so on such a field it would apply to
 * every route; the binder refuses it there.
 */
export function fieldsReadByManyRoutes(term: DerivedTerm): Set<string> {
  const routes = new Map<string, number>();
  for (const key of termOperandKeys(term)) {
    const fieldId = key.includes(' ') ? key.slice(key.indexOf(' ') + 1) : key;
    routes.set(fieldId, (routes.get(fieldId) ?? 0) + 1);
  }
  return new Set(
    [...routes].filter(([, count]) => count > 1).map(([fieldId]) => fieldId),
  );
}

/** G16-LINKED-READS-S2: the header operands a derivation reads, by relation. */
export function termHeaderReads(
  term: DerivedTerm,
  out: { relationId: string; fieldId: string }[] = [],
): { relationId: string; fieldId: string }[] {
  if (
    term.kind === 'path' &&
    !out.some(
      (read) =>
        read.relationId === term.relationIds[0] &&
        read.fieldId === term.fieldId,
    )
  )
    out.push({ relationId: term.relationIds[0], fieldId: term.fieldId });
  for (const child of termChildren(term)) termHeaderReads(child, out);
  return out;
}

/**
 * G16-LINKED-READS-S2 fix round (finding 2): a query filter that compares
 * the field (by its field reference) reads it.
 */
function queryFilterReads(value: unknown, fieldId: string): boolean {
  if (Array.isArray(value))
    return value.some((entry) => queryFilterReads(entry, fieldId));
  if (!isRecord(value)) return false;
  if (value.kind === 'fieldReference' && value.targetId === fieldId)
    return true;
  return Object.values(value).some((entry) => queryFilterReads(entry, fieldId));
}

/** The field IDs a derivation reads. */
export function derivedOperandIds(term: DerivedTerm): ReadonlySet<string> {
  return termFields(term);
}

/** Every field a predicate reads (validation-rule and floor checks). */
export function predicateFieldIds(
  value: unknown,
  out = new Set<string>(),
): Set<string> {
  if (Array.isArray(value)) {
    for (const entry of value) predicateFieldIds(entry, out);
    return out;
  }
  if (!isRecord(value)) return out;
  if (
    (value.kind === 'field' || value.kind === 'path') &&
    typeof value.fieldId === 'string'
  )
    out.add(value.fieldId);
  for (const [key, entry] of Object.entries(value))
    if (key !== 'fieldId') predicateFieldIds(entry, out);
  return out;
}

/**
 * The queries that carry a record type's on-read totals: its active, direct
 * (q0, no read model) gets. One predicate for the compiler's emission and the
 * binder's refusal, so nothing compiles that the reader would refuse.
 */
export function readsRollups(query: {
  readonly queryType: string;
  readonly lifecycle: string;
  readonly tier: string;
}): boolean {
  return (
    query.queryType === 'get' &&
    query.lifecycle === 'active' &&
    query.tier === 'q0' &&
    !('readModel' in query && (query as { readModel?: unknown }).readModel)
  );
}

/**
 * Binds every ADR-0094 declaration of a revision, refusing by name anything
 * the runtime could not honour. A revision without declarations binds to an
 * empty result, and nothing is emitted for it.
 */
/** ROLLUPS-S1 fix round 1: most lines one total of totals may visit per read. */
export const NESTED_LINE_CEILING = 1_000_000;

/** What the query says that finds a record by its name or number. */
interface NamingQuery {
  readonly sourceEntity?: { readonly targetId: string };
  readonly resolveMatchKeys?: readonly {
    readonly field: { readonly targetId: string };
  }[];
}

export function bindLineTotals(
  revision: VersionedNormalizedApplicationPackage,
): LineTotalsBinding {
  const empty: BoundLineTotals = {
    resolved: new Map(),
    derived: new Map(),
    totalled: new Map(),
    rollups: new Map(),
    createOnly: new Map(),
    derivedTotals: new Map(),
    chained: false,
    dateMaths: false,
    transitionLocked: new Map(),
    filteredAggregates: false,
    declared: false,
    totalTypes: new Map(),
  };
  if (revision.languageVersion !== 'v6' || !declaresLineTotals(revision))
    return { status: 'bound', binding: empty };
  const v6 = revision as PackageV6;
  const declarations = declarationsOf(revision);
  const refuse = (
    path: string,
    subjectId: string,
    message: string,
  ): LineTotalsBinding => ({ status: 'refused', path, subjectId, message });
  const fields = new Map<string, Field>(
    v6.fields.map((field) => [field.fieldId, field]),
  );
  const entities = new Map<string, PackageV6['entities'][number]>(
    v6.entities.map((entity) => [entity.entityId, entity]),
  );
  const activeEntity = (entityId: string) =>
    entities.get(entityId)?.lifecycle === 'active';
  const fieldOf = (entityId: string, fieldId: string) => {
    const field = fields.get(fieldId);
    return field &&
      field.entity.targetId === entityId &&
      field.lifecycle === 'active'
      ? field
      : undefined;
  };
  const numbered = (field: Field) =>
    'numbering' in field && field.numbering !== undefined;
  const derivedTargets = new Set(declarations.derived.map((d) => d.fieldId));
  const rollupFields = new Set(declarations.rollups.map((r) => r.fieldId));
  const derivedTotalIds = new Set(
    declarations.derivedTotals.map((d) => d.fieldId),
  );
  // UNIVERSAL-CALCULATIONS-2 ruling 3: the totals a stored formula reads,
  // typed before the totals themselves are bound (checked against them at
  // the end), and the stored formulas reading each.
  const provisionalTotals = new Map<string, DisplayDecimalType>();
  const totalReads = new Map<string, Set<string>>();
  // Ruling 3 admits only a total of the record's own lines read as its own
  // value; a total of another record (a header's, or one through a link)
  // keeps X12's refusal.
  const ownTotal = (entityId: string, totalId: string) =>
    declarations.rollups.some(
      (entry) => entry.fieldId === totalId && entry.entityId === entityId,
    );
  const pathFieldIds = (term: DerivedTerm) =>
    new Set(
      [...termOperandKeys(term)]
        .filter((key) => key.includes(' '))
        .map((key) => key.slice(key.indexOf(' ') + 1)),
    );
  const storedTotalRead = (
    entityId: string,
    target: Field,
    totalId: string,
  ): DisplayDecimalType | string => {
    const total = declarations.rollups.find(
      (entry) => entry.fieldId === totalId,
    );
    const lineRelation =
      total?.relationId === undefined
        ? undefined
        : v6.relations.find(
            (relation) =>
              relation.relationId === total.relationId &&
              relation.lifecycle === 'active',
          );
    if (
      !total ||
      total.entityId !== entityId ||
      total.source !== undefined ||
      !lineRelation ||
      lineRelation.ownership !== 'parentScopedChild' ||
      lineRelation.cardinality !== 'manyToOne' ||
      lineRelation.targetEntity.targetId !== entityId
    )
      return "A stored value reads a total of this record's own lines only; compute it as a derived total of the record instead.";
    if (total.window)
      return 'A stored value cannot read a total with a date window; compute it as a derived total of the record instead.';
    const lineEntityId = lineRelation.sourceEntity.targetId;
    // Every write of these lines refreshes the stored value; a line the
    // server, a line fill, a record template or a generation writes would
    // not, so such lines are refused by name (deny by default).
    // (G13 already refuses a total over lines the server inserts, open-item
    // lines included; this names the stored case by its own sentence.)
    written ??= directlyWrittenEntityIds(v6);
    const fills = (v6 as { lineFills?: readonly { targetLines?: string }[] })
      .lineFills;
    const generations = documentGenerationsOf(revision);
    if (
      written.has(lineEntityId) ||
      namesDocumentEntity(v6, entityId) ||
      fills?.some((fill) => fill.targetLines === total.relationId) ||
      generations.some(
        (generation) =>
          (generation.target.kind === 'bill' &&
            generation.target.documentEntityId === entityId) ||
          ((generation.target.kind === 'credit' ||
            givesTimeBack(generation.target)) &&
            generation.target.documentEntityId === entityId) ||
          (generation.target.kind === 'collect' &&
            generation.sourceEntityId === entityId) ||
          (generation.target.kind !== 'bill' &&
            generation.target.kind !== 'collect' &&
            generation.target.kind !== 'credit' &&
            generation.target.kind !== 'takeBack' &&
            generation.target.kind !== 'moveLines' &&
            !givesTimeBack(generation.target) &&
            createdLists(generation.target).some(
              ({ toRelationId }) => toRelationId === total.relationId,
            )),
      ) ||
      v6.surfaces.some(
        (surface) =>
          'recordTemplateBinding' in surface &&
          (
            surface.recordTemplateBinding as
              { body?: { parentRelationId?: string } } | undefined
          )?.body?.parentRelationId === total.relationId,
      )
    )
      return 'A stored value cannot read a total of lines the server, a line fill, a record template or a generation writes; compute it as a derived total of the record instead.';
    // Fix round 3 (1b): an edit or archive of a progress measure's source
    // line is written after the receipt (the floor), so after the refresh.
    if (
      (
        v6 as { progressMeasures?: readonly { sourceLineType: string }[] }
      ).progressMeasures?.some(
        (measure) => measure.sourceLineType === lineEntityId,
      )
    )
      return 'A stored value cannot read a total of lines a progress measure counts; compute it as a derived total of the record instead.';
    // Fix round 3 (2b): the refresh is the record's own edit action.
    if (
      !v6.operations.some(
        (operation) =>
          operation.lifecycle === 'active' &&
          operation.effect.kind === 'updateRecordEffect' &&
          operation.effect.entity.targetId === entityId,
      )
    )
      return 'A record whose stored value reads a total of its lines needs an edit action, so a line write can refresh it.';
    // Fix round 3 (1d): a line value computed, through its own chain, from
    // a total of the line's own lines changes by a refresh that never
    // refreshes this record in turn.
    const fromLineTotal = (fieldId: string, seen: Set<string>): boolean => {
      if (rollupFields.has(fieldId) || derivedTotalIds.has(fieldId))
        return true;
      if (seen.has(fieldId)) return false;
      seen.add(fieldId);
      const declaration = declarations.derived.find(
        (entry) => entry.fieldId === fieldId && entry.entityId === lineEntityId,
      );
      return (
        declaration !== undefined &&
        [...termFields(declaration.expression)].some((operand) =>
          fromLineTotal(operand, seen),
        )
      );
    };
    if (
      total.aggregandFieldId !== undefined &&
      fromLineTotal(total.aggregandFieldId, new Set())
    )
      return 'A stored value cannot total a value its lines compute from a total of their own lines; compute it as a derived total of the record instead.';
    if (total.operator === 'count')
      return {
        precision: String(total.maximumLines).length,
        scale: 0,
        currency: null,
        unit: null,
      };
    const aggregand =
      total.aggregandFieldId === undefined
        ? undefined
        : fieldOf(lineEntityId, total.aggregandFieldId);
    const type =
      aggregand && !temporalTypeOf(aggregand)
        ? decimalTypeOf(v6, aggregand)
        : null;
    if (!type)
      return 'A stored value reads a total of a number its lines store; compute it as a derived total of the record instead.';
    // Whoever reads the stored value reads the lines' number it totals.
    const lineEntity = entities.get(lineEntityId);
    const exposed =
      lineEntity && exposureRefusal(entityId, target, aggregand!, lineEntity);
    if (exposed) return exposed;
    // At the header, a total's currency is the header field its lines read
    // (as the total's own binding types it).
    const stored = storedBindingField(type.binding);
    return {
      precision:
        total.operator === 'sum'
          ? type.precision + String(total.maximumLines).length
          : type.precision,
      scale: type.scale,
      currency: stored ? `stored:${stored.fieldId}` : type.currency,
      unit: type.unit,
    };
  };
  // Figures the core writes by direct update on an open item (OPEN-ITEM-1)
  // and a taxed document (TAX-2), by field, with the role's name.
  const coreWritten = new Map<string, string>();
  {
    const roles = v6 as PackageV6 & {
      openItems?: readonly {
        readonly numberFieldId: string;
        readonly subtotalFieldId: string;
        readonly totalFieldId: string;
        readonly appliedFieldId: string;
        readonly balanceFieldId: string;
      }[];
      documentTaxes?: readonly { readonly taxTotalFieldId: string }[];
    };
    for (const item of roles.openItems ?? []) {
      coreWritten.set(item.numberFieldId, 'number');
      coreWritten.set(item.subtotalFieldId, 'subtotal');
      coreWritten.set(item.totalFieldId, 'total');
      coreWritten.set(item.appliedFieldId, 'applied amount');
      coreWritten.set(item.balanceFieldId, 'balance');
    }
    for (const tax of roles.documentTaxes ?? [])
      coreWritten.set(tax.taxTotalFieldId, 'tax total');
  }

  // Create-only fields.
  const createOnly = new Map<string, string[]>();
  const createOnlyIds = new Set<string>();
  for (const declaration of declarations.createOnly) {
    const path = '$.createOnlyFields';
    if (createOnlyIds.has(declaration.fieldId))
      return refuse(
        path,
        declaration.fieldId,
        'Declare a field create-only once.',
      );
    if (rollupFields.has(declaration.fieldId))
      return refuse(
        path,
        declaration.fieldId,
        'A total is not a create-only field.',
      );
    if (derivedTargets.has(declaration.fieldId))
      return refuse(
        path,
        declaration.fieldId,
        'A derived value is written by the server, so it is not a create-only input.',
      );
    const field = fieldOf(declaration.entityId, declaration.fieldId);
    if (!activeEntity(declaration.entityId) || !field)
      return refuse(
        path,
        declaration.fieldId,
        'A create-only field is an active stored field of its record type.',
      );
    if (numbered(field))
      return refuse(
        path,
        declaration.fieldId,
        'A document number is assigned by the server, so it is not a create-only input.',
      );
    createOnlyIds.add(declaration.fieldId);
    const list = createOnly.get(declaration.entityId) ?? [];
    list.push(declaration.fieldId);
    createOnly.set(declaration.entityId, list);
  }
  // A currency a derived value or a total binds through a relation must be
  // fixed for the life of the record: create-only and required (gap a).
  const requireFrozenCurrency = (
    path: string,
    subjectId: string,
    binding: string | null,
    allowSameRow: boolean,
  ): LineTotalsBinding | null => {
    const stored = storedBindingField(binding);
    if (!stored || (allowSameRow && stored.via.length === 0)) return null;
    const currency = fields.get(stored.fieldId);
    if (
      !currency ||
      !createOnlyIds.has(stored.fieldId) ||
      currency.presence !== 'required'
    )
      return refuse(
        path,
        subjectId,
        'The currency field this value reads must be declared create-only and required.',
      );
    return null;
  };

  const resolved = new Map<string, CompiledResolvedValue[]>();
  // LOOKUP-KEEP-1: bound below, once what a value shows can be asked.
  const starts = startingValues(v6.resolvedValues);
  const owned = new Set([
    ...derivedTargets,
    ...createOnlyIds,
    ...coreWritten.keys(),
  ]);
  const frozenDateSources = new Map<string, string>();
  const resolvedReads = new Set<string>();
  for (const binding of pricedValues(v6.resolvedValues)) {
    const { entityId, tiers, referenceQueryId } = binding;
    const invalid = (message: string) =>
      refuse('$.resolvedValues', binding.fieldId, message);
    const source = (id: string, kind: 'list' | 'get') =>
      v6.queries.find(
        (q) =>
          q.queryId === id &&
          q.lifecycle === 'active' &&
          q.queryType === kind &&
          q.filter.kind === 'booleanPredicate' &&
          q.filter.value &&
          !('readModel' in q && q.readModel),
      );
    const table = source(tiers.tables.queryId, 'list');
    const assignment = source(tiers.tables.assignment.queryId, 'list');
    const row = source(tiers.rows.queryId, 'list');
    const reference = source(referenceQueryId, 'get');
    const relation = (id: string) =>
      v6.relations.find(
        (r) =>
          r.relationId === id &&
          r.lifecycle === 'active' &&
          r.ownership === 'parentScopedChild',
      );
    const parent = relation(binding.parentRelationId);
    if (
      !parent ||
      !parent.required ||
      parent.sourceEntity.targetId !== entityId ||
      !table ||
      !assignment ||
      !row ||
      !reference
    )
      return invalid(
        'A resolved value requires a parent and stored row queries for its ranked sources.',
      );
    const tableId = table.sourceEntity.targetId;
    const assignmentId = assignment.sourceEntity.targetId;
    const rowId = row.sourceEntity.targetId;
    const referenceId = reference.sourceEntity.targetId;
    const headerId = parent.targetEntity.targetId;
    const links = (id: string, from: string) => {
      const r = relation(id);
      return (
        r?.sourceEntity.targetId === from && r.targetEntity.targetId === tableId
      );
    };
    if (
      !links(tiers.tables.assignment.relationId, assignmentId) ||
      !links(tiers.rows.relationId, rowId)
    )
      return invalid(
        'The assignment and ranked row must belong to their declared table.',
      );
    const targets = [
      binding.fieldId,
      binding.basisFieldId,
      binding.actorFieldId,
      binding.sourceRowFieldId,
      ...(binding.selectionPolicy?.sourceRevisionFieldId
        ? [binding.selectionPolicy.sourceRevisionFieldId]
        : []),
      binding.referenceValueFieldId,
      binding.tableFieldId,
    ];
    const basisValues = Object.values(binding.basis);
    if (
      new Set(basisValues).size !== 3 ||
      new Set(targets).size !== targets.length ||
      targets.some(
        (id) =>
          owned.has(id) ||
          !fieldOf(entityId, id) ||
          numbered(fieldOf(entityId, id)!),
      )
    )
      return invalid(
        'Declare distinct basis values and distinct stored outputs, each with one writer.',
      );
    for (const id of targets) owned.add(id);
    const isText = (entity: string, id: string) =>
      fieldOf(entity, id)?.fieldType.kind === 'textFieldType';
    const amount = fieldOf(entityId, binding.fieldId)?.fieldType;
    const fits = (entity: string, id: string) => {
      const type = fieldOf(entity, id)?.fieldType;
      return (
        amount?.kind === 'exactDecimalFieldType' &&
        type?.kind === amount.kind &&
        type.scale <= amount.scale &&
        type.precision - type.scale <= amount.precision - amount.scale
      );
    };
    const refAmount = fieldOf(
      entityId,
      binding.referenceValueFieldId,
    )?.fieldType;
    const rank = fieldOf(tableId, tiers.tables.rankFieldId);
    const minimum = fieldOf(rowId, tiers.rows.minimumFieldId);
    if (
      amount?.kind !== 'exactDecimalFieldType' ||
      refAmount?.kind !== amount.kind ||
      refAmount.precision !== amount.precision ||
      refAmount.scale !== amount.scale ||
      ![
        binding.basisFieldId,
        binding.actorFieldId,
        binding.sourceRowFieldId,
        binding.tableFieldId,
        binding.referenceFieldId,
      ].every((id) => isText(entityId, id)) ||
      !isText(headerId, binding.sourceByHeader.headerFieldId) ||
      !isText(headerId, tiers.tables.assignment.headerFieldId) ||
      !isText(assignmentId, tiers.tables.assignment.fieldId) ||
      !isText(rowId, tiers.rows.referenceFieldId) ||
      fieldOf(entityId, tiers.rows.quantityFieldId)?.fieldType.kind !==
        'exactDecimalFieldType' ||
      minimum?.fieldType.kind !== 'exactDecimalFieldType' ||
      minimum.presence !== 'required' ||
      !rank ||
      !['integerFieldType', 'exactDecimalFieldType'].includes(
        rank.fieldType.kind,
      ) ||
      rank.presence !== 'required' ||
      !fits(rowId, tiers.rows.valueFieldId) ||
      fieldOf(rowId, tiers.rows.valueFieldId)?.presence !== 'required' ||
      !binding.sourceByHeader.cases.every((c) =>
        fits(referenceId, c.sourceFieldId),
      ) ||
      new Set(binding.sourceByHeader.cases.map((c) => c.value)).size !==
        binding.sourceByHeader.cases.length
    )
      return invalid(
        'Resolved value inputs, evidence and source fields must have compatible stored types.',
      );
    const policy = binding.selectionPolicy;
    if (policy) {
      const date = (owner: string, id: string) =>
        fieldOf(owner, id)?.fieldType.kind === 'dateFieldType';
      const validRange = (owner: string, range: typeof policy.rowRange) =>
        range.fromFieldId !== range.toFieldId &&
        date(owner, range.fromFieldId) &&
        date(owner, range.toFieldId);
      const headerDate = fieldOf(headerId, policy.headerDateFieldId);
      if (
        !headerDate ||
        headerDate.presence !== 'required' ||
        !(
          headerDate.fieldType.kind === 'dateFieldType' ||
          (headerDate.fieldType.kind === 'dateTimeFieldType' &&
            headerDate.fieldType.timezoneSemantics === 'utcInstant')
        ) ||
        !date(headerId, policy.frozenDateFieldId) ||
        fieldOf(headerId, policy.frozenDateFieldId)?.presence !== 'optional' ||
        mustBeGiven(fieldOf(headerId, policy.frozenDateFieldId)) ||
        policy.frozenDateFieldId === policy.headerDateFieldId ||
        (owned.has(policy.frozenDateFieldId) &&
          frozenDateSources.get(policy.frozenDateFieldId) !==
            policy.headerDateFieldId) ||
        (policy.sourceRevisionFieldId !== undefined &&
          (fieldOf(entityId, policy.sourceRevisionFieldId)?.fieldType.kind !==
            'integerFieldType' ||
            fieldOf(entityId, policy.sourceRevisionFieldId)?.presence !==
              'optional')) ||
        !validRange(rowId, policy.rowRange) ||
        !validRange(assignmentId, policy.assignmentRange) ||
        fieldOf(policy.companyEntityId, policy.restrictFallbackFieldId)
          ?.fieldType.kind !== 'booleanFieldType' ||
        !v6.permissions.some(
          (p) =>
            p.permissionId === policy.overridePermissionId &&
            p.resource.targetId === entityId &&
            p.action === 'update',
        )
      )
        return invalid(
          'Dated selection requires civil date ranges, a company switch and a declared override permission.',
        );
      owned.add(policy.frozenDateFieldId);
      frozenDateSources.set(policy.frozenDateFieldId, policy.headerDateFieldId);
    }
    const match: CompiledPricedValue['tables']['match'] = [];
    for (const m of tiers.tables.match) {
      const type = fieldOf(tableId, m.fieldId)?.fieldType;
      if (
        !type ||
        (type.kind !== 'textFieldType' && type.kind !== 'enumFieldType')
      )
        return invalid('Match a stored text or enumeration field.');
      if ('headerFieldId' in m && !isText(headerId, m.headerFieldId))
        return invalid(
          'A header match requires a stored text field on the parent.',
        );
      if (
        'value' in m &&
        type.kind === 'enumFieldType' &&
        !type.options.some((o) => o.optionId === m.value)
      )
        return invalid('A fixed match must name an option of its enumeration.');
      if (
        'allowedValues' in m &&
        m.allowedValues &&
        (!policy || new Set(m.allowedValues).size !== m.allowedValues.length)
      )
        return invalid(
          'Stored code choices require dated selection and distinct values.',
        );
      if (policy && 'headerFieldId' in m && type.kind !== 'textFieldType')
        return invalid('Dated selection matches stored codes on both sides.');
      match.push(
        'headerFieldId' in m && type.kind === 'enumFieldType'
          ? {
              ...m,
              options: type.options.map(({ label, optionId }) => ({
                label,
                optionId,
              })),
            }
          : m,
      );
    }
    const selected = (query: typeof table, ids: string[]) =>
      'selections' in query &&
      ids.every((id) => query.selections.some((s) => s.field.targetId === id));
    if (
      !selected(table, [
        tiers.tables.rankFieldId,
        ...match.map((m) => m.fieldId),
      ]) ||
      !selected(assignment, [
        tiers.tables.assignment.fieldId,
        ...(policy ? Object.values(policy.assignmentRange) : []),
      ]) ||
      !selected(row, [
        ...(policy ? Object.values(policy.rowRange) : []),
        tiers.rows.referenceFieldId,
        tiers.rows.minimumFieldId,
        tiers.rows.valueFieldId,
      ]) ||
      !selected(
        reference,
        binding.sourceByHeader.cases.map((c) => c.sourceFieldId),
      )
    )
      return invalid(
        'Each source field must be selected by the declared query.',
      );
    resolvedReads.add(binding.referenceFieldId);
    resolvedReads.add(tiers.rows.quantityFieldId);
    const entries = resolved.get(entityId) ?? [];
    entries.push({
      ...(policy ? { selectionPolicy: policy } : {}),
      fieldId: binding.fieldId,
      parentRelationId: binding.parentRelationId,
      referenceFieldId: binding.referenceFieldId,
      referenceEntityId: referenceId,
      sourceByHeader: binding.sourceByHeader,
      basis: binding.basis,
      basisFieldId: binding.basisFieldId,
      actorFieldId: binding.actorFieldId,
      sourceRowFieldId: binding.sourceRowFieldId,
      referenceValueFieldId: binding.referenceValueFieldId,
      tableFieldId: binding.tableFieldId,
      tables: {
        entityId: tableId,
        rankFieldId: tiers.tables.rankFieldId,
        match,
        assignment: {
          entityId: assignmentId,
          fieldId: tiers.tables.assignment.fieldId,
          headerFieldId: tiers.tables.assignment.headerFieldId,
          relationId: tiers.tables.assignment.relationId,
        },
      },
      rows: {
        entityId: rowId,
        relationId: tiers.rows.relationId,
        referenceFieldId: tiers.rows.referenceFieldId,
        minimumFieldId: tiers.rows.minimumFieldId,
        quantityFieldId: tiers.rows.quantityFieldId,
        valueFieldId: tiers.rows.valueFieldId,
      },
    });
    resolved.set(entityId, entries);
  }
  // LOOKUP-KEEP-1: a starting value and its evidence have one writer too.
  for (const start of starts)
    for (const id of startingValueFields(start)) {
      if (
        owned.has(id) &&
        // LINK-START-1: a currency may, once: `placesBinding` says which.
        !(
          id === start.fieldId &&
          createOnlyIds.has(id) &&
          startsByPlaces(start) &&
          !derivedTargets.has(id) &&
          !coreWritten.has(id)
        )
      )
        return refuse(
          '$.resolvedValues',
          id,
          'A field that starts from a linked record is not also computed, numbered or fixed at creation.',
        );
      owned.add(id);
    }
  for (const id of resolvedReads)
    if (owned.has(id))
      return refuse(
        '$.resolvedValues',
        id,
        'A resolver input must be independent of stored computations.',
      );

  // X7: a logical date-time field's zone source, by field.
  const dateTimeZones = new Map<string, string>(
    (
      (
        v6 as PackageV6 & {
          dateTimeFields?: readonly {
            readonly fieldId: string;
            readonly zoneSource: { readonly kind: string };
          }[];
        }
      ).dateTimeFields ?? []
    ).map((d) => [d.fieldId, d.zoneSource.kind]),
  );
  type Temporal =
    | { readonly kind: 'date' }
    | { readonly kind: 'dateTime'; readonly zoneSource: string };
  const temporalTypeOf = (field: Field): Temporal | null =>
    field.fieldType.kind === 'dateFieldType'
      ? { kind: 'date' }
      : dateTimeZones.has(field.fieldId)
        ? { kind: 'dateTime', zoneSource: dateTimeZones.get(field.fieldId)! }
        : null;
  let dateMaths = false;
  // FORMULAS-1: what a text, yes/no or choice field holds.
  const stageFields = new Set(
    v6.stateMachines.flatMap((machine) =>
      machine.stateField ? [String(machine.stateField.fieldId)] : [],
    ),
  );
  const heldKind = (
    field: Pick<Field, 'fieldType'>,
  ): Extract<FormulaType, { kind: 'text' | 'yesNo' | 'choice' }> | null =>
    field.fieldType.kind === 'textFieldType'
      ? { kind: 'text' }
      : field.fieldType.kind === 'booleanFieldType'
        ? { kind: 'yesNo' }
        : field.fieldType.kind === 'enumFieldType'
          ? {
              kind: 'choice',
              options: field.fieldType.options.map((option) =>
                String(option.optionId),
              ),
            }
          : null;

  // G16-LINKED-READS-S2: a stored derived value on a line may read a field
  // of the line's own header, one hop through the line table's parent
  // relation, and nothing else. The same function refuses at apply
  // (customization `addDerivedValue`), so compile and apply cannot drift.
  const headerReads = new Map<string, Map<string, Set<string>>>();
  let written: ReadonlySet<string> | null = null;
  // G16-LINKED-READS-S2 fix round (findings 1, 2): what a stored value that
  // shows a header field owes, whether it reads the field directly or
  // through other stored values of its row (`headerExposed` below).
  const exposureRefusal = (
    lineEntityId: string,
    target: Pick<Field, 'classification'> & {
      readonly fieldId: string;
      readonly label: string;
    },
    // LINK-START-1: a link has no `fieldId` here: each read of its record
    // states it.
    source: Pick<Field, 'classification'> & {
      readonly fieldId?: string;
      readonly label: string;
    },
    header: PackageV6['entities'][number],
    // LOOKUP-KEEP-1: a total is no selected field; every read of the record
    // it is on is asked instead.
    everyRead = false,
  ): string | null => {
    const name = String(source.label);
    // I6: the stored copy is classified no lower than its source.
    if (
      source.classification === 'internal' &&
      target.classification === 'public'
    )
      return `${String(target.label)} would show ${name}, which is internal; classify ${String(target.label)} as internal too.`;
    const headerId = header.entityId;
    // Amendment 6: whoever reads the stored copy reads the header field:
    // every role that holds a read of the line's value holds a full read of
    // the header that shows the field.
    const permissionOf = (query: PackageV6['queries'][number]) =>
      query.permission.targetId;
    // Fix round (finding 2): a sum of the value, and a filter that reads it,
    // read it as surely as a selection does.
    const lineReads = v6.queries
      .filter(
        (query) =>
          query.lifecycle === 'active' &&
          query.sourceEntity.targetId === lineEntityId &&
          (everyRead ||
            ('selections' in query &&
              query.selections.some(
                (selection) => selection.field.targetId === target.fieldId,
              )) ||
            ('aggregate' in query &&
              query.aggregate.field.targetId === target.fieldId) ||
            queryFilterReads(query.filter, target.fieldId)),
      )
      .map(permissionOf);
    const headerReadPermissions = new Set(
      v6.queries
        .filter(
          (query) =>
            query.lifecycle === 'active' &&
            query.tier === 'q0' &&
            query.sourceEntity.targetId === headerId &&
            !('readModel' in query && query.readModel) &&
            query.filter?.kind === 'booleanPredicate' &&
            query.filter.value &&
            'selections' in query &&
            (source.fieldId === undefined ||
              query.selections.some(
                (selection) => selection.field.targetId === source.fieldId,
              )),
        )
        .map(permissionOf),
    );
    const roles = (
      v6 as PackageV6 & {
        staffRoles?: readonly {
          readonly applicationPermissions: 'all' | readonly string[];
        }[];
      }
    ).staffRoles;
    // LABOUR-COST-1: "all" holds every read except one given by name only,
    // so an "all" role reads the lines only through an unmarked line read
    // and the header only through an unmarked header read.
    const byName = byNameOnlyPermissions(v6);
    const holds = roles
      ? roles.every(
          ({ applicationPermissions: granted }) =>
            !lineReads.some((id) => selectionHolds(granted, id, byName)) ||
            [...headerReadPermissions].some((id) =>
              selectionHolds(granted, id, byName),
            ),
        )
      : lineReads.every((id) => headerReadPermissions.has(id));
    if (!holds || !headerReadPermissions.size)
      return `Everyone who can see ${String(target.label)} must be able to see ${name} on ${String(header.label)}; give every role that reads the lines a read of ${String(header.label)} first.`;
    return null;
  };
  const linkReadRefusal = (
    entityId: string,
    target: Field,
    source: Field | undefined,
    name: string,
    relation: PackageV6['relations'][number],
  ): string | null => {
    const linkedId = relation.targetEntity.targetId;
    const linked = entities.get(linkedId);
    if (
      !linked ||
      linked.lifecycle !== 'active' ||
      !source ||
      source.entity.targetId !== linkedId ||
      source.lifecycle !== 'active'
    )
      return `${name} is not a field of the record this link points to.`;
    if (
      source.classification !== 'public' &&
      source.classification !== 'internal'
    )
      return `${name} is restricted, so a stored value cannot read it.`;
    const dated = temporalTypeOf(source) !== null;
    const type = dated ? null : decimalTypeOf(v6, source);
    if (!dated && !type)
      return `A stored value reads a number, a quantity or a date from a linked record; ${name} is not one.`;
    // EXT-FIELDS-1: money that is in one currency on every record keeps its
    // currency through the link; money whose record names its own does not.
    if (type && storedBindingField(type.binding))
      return `A stored value reads money from a linked record only when it is always in one currency; ${name} keeps its currency in another field.`;
    written ??= directlyWrittenEntityIds(v6);
    if (written.has(entityId))
      return `A stored value cannot read a linked record when the server writes this record itself; show ${name} as a column instead.`;
    // UNIVERSAL-CALCULATIONS-2 fix (L3): the link must stay as created. A
    // link that already has a set-later operation (whichever was declared
    // first) is refused here, so the stored value and the link never
    // disagree; the dependents registry refuses the other order.
    if (
      v6.operations.some(
        (operation) =>
          operation.lifecycle === 'active' &&
          operation.effect.kind === 'setRelationEffect' &&
          operation.effect.relationId === relation.relationId,
      )
    )
      return `${name} is read through a link that can be changed after the record is created; a stored value reads only a link fixed when the record is created.`;
    return exposureRefusal(entityId, target, source, linked);
  };
  const headerReadRefusal = (
    lineEntityId: string,
    target: Field,
    read: { readonly relationId: string; readonly fieldId: string },
  ): string | null => {
    const source = fields.get(read.fieldId);
    const name = source ? String(source.label) : read.fieldId;
    const headerOnly = `Show ${name} as a column instead; a stored value can only read this record's own header.`;
    const relation = v6.relations.find(
      (candidate) =>
        candidate.relationId === read.relationId &&
        candidate.lifecycle === 'active',
    );
    // UNIVERSAL-CALCULATIONS-2 (a): a number of a record this record links
    // to (a reference link, fixed once created: a link a formula reads has no
    // set-later operation, `link-set-dependents.ts` deny by default), read
    // in the record's company when the record is written. A later change of
    // the linked record alone does not recalculate it (no fan-out).
    // UNIVERSAL-CALCULATIONS-2 re-review (C): the header is ONLY the line
    // table's parent relation, decided first and positively; every other
    // relation is a link (read as a linked record, never as the header: no
    // header lock, no re-derive fan-out from the linked record) or refused.
    const parent =
      relation?.ownership === 'parentScopedChild' &&
      relation.cardinality === 'manyToOne' &&
      relation.sourceEntity.targetId === lineEntityId &&
      relation.targetEntity.targetId !== lineEntityId;
    if (
      !parent &&
      relation &&
      relation.ownership === 'reference' &&
      relation.cardinality === 'manyToOne' &&
      relation.sourceEntity.targetId === lineEntityId
    )
      return linkReadRefusal(lineEntityId, target, source, name, relation);
    if (!relation || !parent) return headerOnly;
    const headerId = relation.targetEntity.targetId;
    const header = entities.get(headerId);
    if (
      !header ||
      header.lifecycle !== 'active' ||
      !source ||
      source.entity.targetId !== headerId ||
      source.lifecycle !== 'active'
    )
      return headerOnly;
    if (
      source.classification !== 'public' &&
      source.classification !== 'internal'
    )
      return `${name} is restricted, so a stored value cannot read it.`;
    const dated = temporalTypeOf(source) !== null;
    const type = dated ? null : decimalTypeOf(v6, source);
    if (!dated && !type)
      return `A stored value reads a number, a quantity or a date from its header; ${name} is not one.`;
    if (type && type.currency !== null)
      return `A stored value cannot read money from its header yet; ${name} is money. Show it as a column instead.`;
    // Amendment 3: every header writer must re-derive and every line
    // inserter read the header; a server writer does neither.
    written ??= directlyWrittenEntityIds(v6);
    if (written.has(headerId) || written.has(lineEntityId))
      return `A stored value cannot read its header when the server writes ${String(header.label)} or its lines itself; show ${name} as a column instead.`;
    if (
      !v6.operations.some(
        (operation) =>
          operation.lifecycle === 'active' &&
          operation.effect.kind === 'updateRecordEffect' &&
          operation.effect.entity.targetId === lineEntityId,
      )
    )
      return 'A line whose stored value reads its header needs an edit action, so a header change can re-derive it.';
    const exposed = exposureRefusal(lineEntityId, target, source, header);
    if (exposed) return exposed;
    const byLine = headerReads.get(headerId) ?? new Map<string, Set<string>>();
    const key = `${lineEntityId} ${read.relationId}`;
    byLine.set(key, (byLine.get(key) ?? new Set()).add(read.fieldId));
    headerReads.set(headerId, byLine);
    return null;
  };

  const invoiceTypes = new Set<string>([
    ...(v6.openItems ?? []).flatMap((item) => [
      item.entityId,
      ...v6.relations
        .filter((one) => one.relationId === item.lines?.relationId)
        .map((one) => one.sourceEntity.targetId),
    ]),
    ...(v6.openItemApplications ?? []).map((one) => one.entityId),
  ]);
  /** Whether a stored value is worked out from one of these fields. */
  const worksOutFrom = (
    fieldId: string,
    of: ReadonlySet<string>,
    seen = new Set<string>(),
  ): boolean => {
    if (of.has(fieldId)) return true;
    if (seen.has(fieldId)) return false;
    seen.add(fieldId);
    return declarations.derived.some(
      (one) =>
        one.fieldId === fieldId &&
        [
          ...termFields(one.expression),
          ...(one.pricing ? pricingFieldIds(one.pricing) : []),
        ].some((operand) => worksOutFrom(operand, of, seen)),
    );
  };
  /**
   * PRICE-LIST-ANY-1: a price looked up in the price lists or in a supplier's
   * prices, bound to its fields, or why not. `shown` are the field and its
   * evidence: every role that reads them reads what they were made of.
   */
  const priceBinding = (
    start: StartingValueDeclaration,
    prices: DeclaredPrices,
    target: Field,
    shown: readonly Field[],
  ):
    | string
    | {
        readonly compiled: StartingPrices;
        readonly shows: ReadonlyMap<string, string>;
      } => {
    const { entityId } = start;
    const { source } = prices;
    const name = String(target.label);
    const amount = decimalTypeOf(v6, target);
    if (!amount || amount.unit !== null)
      return `${name} holds no amount, so it cannot start from a price.`;
    if (
      start.otherwise ||
      start.bands ||
      start.percent !== undefined ||
      start.atLeastFieldId !== undefined
    )
      return 'A price from a list is taken as it is: no mark-up, no lowest value and no other source beside it.';
    const linkOf = (id: string | undefined) =>
      v6.relations.find(
        (one) => one.relationId === id && one.lifecycle === 'active',
      );
    const reference = (id: string | undefined, from: string) => {
      const link = linkOf(id);
      return link?.ownership === 'reference' &&
        link.cardinality === 'manyToOne' &&
        link.sourceEntity.targetId === from
        ? link.targetEntity.targetId
        : null;
    };
    const itemId = reference(start.relationId, entityId);
    if (!itemId || !isItemEntity(itemId))
      return `${name} starts from the price of an item, so choose a link to an item.`;
    /** The record itself, or the one its lines belong to. */
    const standsOn = (via: readonly string[]): string | null => {
      if (!via.length) return entityId;
      const parent = linkOf(via[0]);
      return parent?.ownership === 'parentScopedChild' &&
        parent.required &&
        parent.sourceEntity.targetId === entityId
        ? parent.targetEntity.targetId
        : null;
    };
    const type = (owner: string | null, id: string | undefined) =>
      owner && id ? fieldOf(owner, id)?.fieldType.kind : undefined;
    const holder = standsOn(prices.party.via);
    const partyId = holder && reference(prices.party.relationId, holder);
    if (!partyId || !/:entity\.party$/u.test(partyId))
      return `Choose whose price it is: a link to a customer or supplier.`;
    if (
      prices.day &&
      type(standsOn(prices.day.via), prices.day.fieldId) !== 'dateFieldType'
    )
      return 'The day that counts is a date of the record or of the one its lines belong to.';
    const quantity = fieldOf(entityId, prices.quantityFieldId);
    const count = quantity && decimalTypeOf(v6, quantity);
    if (
      !quantity ||
      (quantity.fieldType.kind !== 'integerFieldType' &&
        (!count || count.currency !== null))
    )
      return 'The quantity is a number of the same record.';
    if (worksOutFrom(quantity.fieldId, new Set(startingValueFields(start))))
      return `${String(quantity.label)} is worked out from ${name}, so the price cannot ask for it.`;
    if (
      prices.unitFieldId !== undefined &&
      type(entityId, prices.unitFieldId) !== 'textFieldType'
    )
      return 'The unit is a text of the same record.';
    // Of a record that belongs to no company nobody can say whether it sells at
    // list prices only, whose supplier price counts, or which day today is.
    if (
      (entities.get(entityId) as { companyOwnership?: string } | undefined)
        ?.companyOwnership !== 'entityOwned'
    )
      return `${String(entities.get(entityId)!.label)} are shared by all companies, and a price is looked up for one company. Use a record type that belongs to a company.`;
    // The currency: the one of the money, or for a plain number a named one.
    const money =
      v6.logicalFields?.find((one) => one.fieldId === target.fieldId)
        ?.logicalType === 'money';
    if (money && prices.currency) return `${name} names its currency itself.`;
    const where = storedBindingField(amount.binding);
    if (amount.currency === null)
      return `${name} is a plain number, so say which field names its currency.`;
    if (where) {
      const owner = where.via.length > 1 ? null : standsOn(where.via);
      const field = owner ? fieldOf(owner, where.fieldId) : undefined;
      if (field?.fieldType.kind !== 'textFieldType')
        return `${name} needs a currency on the record or on the one its lines belong to.`;
      if (!createOnlyIds.has(field.fieldId) || field.presence !== 'required')
        return 'The currency field this value reads must be declared create-only and required.';
    }
    const currency: StartingCurrency = where
      ? { via: [...where.via], fieldId: where.fieldId }
      : { code: amount.currency!.slice('fixed:'.length) };

    const shows = new Map<string, string>();
    const priceField = fields.get(start.sourceFieldId);
    const rowId = priceField?.entity.targetId;
    const child = (id: string, from: string | undefined, to?: string) => {
      const link = linkOf(id);
      return (
        !!link &&
        link.sourceEntity.targetId === from &&
        (to === undefined || link.targetEntity.targetId === to)
      );
    };
    const isDecimal = (owner: string, id: string) =>
      type(owner, id) === 'exactDecimalFieldType';
    const isRange = (
      owner: string,
      range: { readonly fromFieldId: string; readonly toFieldId: string },
    ) =>
      range.fromFieldId !== range.toFieldId &&
      [range.fromFieldId, range.toFieldId].every(
        (id) => type(owner, id) === 'dateFieldType',
      );
    const broken = 'The prices it names are not complete in this design.';
    if (!priceField || !rowId || !activeEntity(rowId)) return broken;
    if (
      !isDecimal(rowId, start.sourceFieldId) ||
      !isDecimal(rowId, source.minimumFieldId) ||
      !isRange(rowId, source.range)
    )
      return broken;
    const reads: [string, string][] = [
      [rowId, start.sourceFieldId],
      [rowId, source.minimumFieldId],
      [rowId, source.range.fromFieldId],
    ];
    if (source.kind === 'lists') {
      const listId = linkOf(source.relationId)?.targetEntity.targetId;
      const assigned = linkOf(source.assignment.relationId)?.sourceEntity
        .targetId;
      if (
        !listId ||
        !assigned ||
        !child(source.relationId, rowId, listId) ||
        !child(source.assignment.relationId, assigned, listId) ||
        type(rowId, source.itemFieldId) !== 'textFieldType' ||
        type(listId, source.currencyFieldId) !== 'textFieldType' ||
        type(listId, source.nameFieldId) !== 'textFieldType' ||
        !fieldOf(listId, source.rankFieldId) ||
        !source.match.every(({ fieldId }) => fieldOf(listId, fieldId)) ||
        type(assigned, source.assignment.partyFieldId) !== 'textFieldType' ||
        !isRange(assigned, source.assignment.range) ||
        !source.own.every(({ fieldId }) => isDecimal(itemId, fieldId)) ||
        type(source.onlyLists.entityId, source.onlyLists.fieldId) !==
          'booleanFieldType'
      )
        return broken;
      reads.push(
        [listId, source.nameFieldId],
        [assigned, source.assignment.partyFieldId],
        ...source.own.map(({ fieldId }): [string, string] => [itemId, fieldId]),
      );
    } else {
      if (
        reference(source.itemRelationId, rowId) !== itemId ||
        reference(source.partyRelationId, rowId) !== partyId ||
        type(rowId, source.currencyFieldId) !== 'textFieldType' ||
        type(rowId, source.numberFieldId) !== 'textFieldType' ||
        type(rowId, source.daysFieldId) !== 'integerFieldType'
      )
        return broken;
      const company = (id: string) =>
        (entities.get(id) as { companyOwnership?: string } | undefined)
          ?.companyOwnership;
      if (
        company(rowId) === 'entityOwned' &&
        company(entityId) !== 'entityOwned'
      )
        return `${String(entities.get(rowId)!.label)} belong to one company, and ${String(entities.get(entityId)!.label)} are shared by all of them.`;
      if (source.lastPaid) {
        const lines = itemFlowsOf(v6).some(
          (flow) =>
            flow.direction === 'supply' &&
            linkOf(flow.parentRelationId)?.sourceEntity.targetId === entityId,
        );
        if (!lines || !prices.party.via.length)
          return `The last price paid is known only where the lines of ${String(entities.get(entityId)!.label)} count as on order.`;
        // Somebody else's order would tell its price here.
        const own = roleReadsOf(v6).find(
          (one) =>
            keptToOwn(one) &&
            (one.entityId === entityId || one.entityId === holder),
        );
        if (own)
          return `A role sees only its own ${String(entities.get(holder)!.label)}, and the last price paid would tell it somebody else’s. Leave the last price out.`;
      }
      reads.push([rowId, source.numberFieldId], [rowId, source.daysFieldId]);
    }
    for (const [ownerId, fieldId] of reads) {
      for (const one of shown) {
        const problem = exposureRefusal(
          entityId,
          one,
          fields.get(fieldId)!,
          entities.get(ownerId)!,
        );
        if (problem) return problem;
      }
      shows.set(fieldId, ownerId);
    }
    return {
      shows,
      compiled: {
        source,
        quantityFieldId: prices.quantityFieldId,
        ...(prices.unitFieldId === undefined
          ? {}
          : { unitFieldId: prices.unitFieldId }),
        party: prices.party,
        day: prices.day,
        currency,
      },
    };
  };
  /**
   * LOOKUP-KEEP-1: one starting value, bound to its fields, or why not. Every
   * amount is in the currency (and unit) of the target, on every record; every
   * role that reads the target reads each field it is made of.
   */
  const startBinding = (
    start: StartingValueDeclaration,
    target: Field,
  ):
    | string
    | {
        readonly compiled: CompiledStartingValue;
        readonly shows: ReadonlyMap<string, string>;
      } => {
    const { entityId } = start;
    const live = (id: string) =>
      activeEntity(id) ? entities.get(id) : undefined;
    const company = (one: PackageV6['entities'][number]) =>
      (one as { companyOwnership?: string }).companyOwnership;
    const owner = live(entityId);
    const basis = fieldOf(entityId, start.basisFieldId);
    const kept = fieldOf(entityId, start.referenceValueFieldId ?? '');
    if (!owner || numbered(target))
      return 'A field that starts from a linked record is an active stored field a person may fill.';
    if (
      basis?.fieldType.kind !== 'textFieldType' ||
      basis?.presence !== 'optional' ||
      mustBeGiven(basis) ||
      !kept ||
      kept?.presence !== 'optional' ||
      mustBeGiven(kept) ||
      canonicalize(kept.fieldType) !== canonicalize(target.fieldType) ||
      new Set(startingValueFields(start)).size !== 3
    )
      return 'What was looked up is kept in an optional field of the same kind, and where it came from in an optional text field.';
    // A button or a step that makes a record makes it through the record
    // type's own create, which looks the value up. An invoice and its lines
    // are written by the platform, from what is billed.
    if (invoiceTypes.has(entityId))
      return `${String(owner.label)} are made from what is billed; let the field start on the record that is billed.`;
    if (temporalTypeOf(target) && target.fieldType.kind !== 'dateFieldType')
      return 'A date with a time does not start from a linked record.';
    const shows = new Map<string, string>();
    const amountOf = (field: Field) => {
      const type = decimalTypeOf(v6, field);
      const currency = itemAmountCurrency(field.entity.targetId, field.fieldId);
      return type && currency && type.currency === null
        ? { ...type, currency: `fixed:${currency}`, binding: null }
        : type;
    };
    const amount = amountOf(target);
    if (
      amount === undefined ||
      amount?.binding !== amountOf(kept)?.binding ||
      (amount === null) !== (amountOf(kept) === null)
    )
      return `${String(target.label)} and what was looked up for it are not in one currency.`;
    /** Money whose record names its currency: compared at each save. */
    const inStored = !!amount && !!storedBindingField(amount.binding);
    const mixed = (type: Typed) =>
      !!amount?.currency &&
      !!type.currency &&
      (inStored || !!storedBindingField(type.binding));
    const currencyAt = (
      type: Typed,
      through: readonly string[] = [],
    ): StartingCurrency => {
      const stored = storedBindingField(type.binding);
      return stored
        ? { via: [...through, ...stored.via], fieldId: stored.fieldId }
        : { code: type.currency!.slice('fixed:'.length) };
    };
    const COPIED = [
      'textFieldType',
      'integerFieldType',
      'dateFieldType',
      'booleanFieldType',
    ];
    if (!amount && !COPIED.includes(target.fieldType.kind))
      return `${String(target.label)} is a kind of field that cannot start from a linked record; use text, a number, money, a date or a yes/no.`;
    // One line of text, long text and a currency code are three kinds.
    const logical = (field: Field) =>
      v6.logicalFields?.find((one) => one.fieldId === field.fieldId)
        ?.logicalType ?? null;
    const linkedField = (
      relationId: string,
      fieldId: string,
    ): string | null => {
      const relation = v6.relations.find(
        (one) => one.relationId === relationId && one.lifecycle === 'active',
      );
      if (
        !relation ||
        // LINK-START-1: or the record a line stands on.
        !['reference', 'parentScopedChild'].includes(relation.ownership) ||
        relation.cardinality !== 'manyToOne' ||
        relation.sourceEntity.targetId !== entityId
      )
        return `${String(target.label)} can only start from a record this one links to.`;
      const from = live(relation.targetEntity.targetId);
      const source = from && fieldOf(from.entityId, fieldId);
      if (!from || !source)
        return `${fieldId} is not a field of the record this link points to.`;
      return sourceProblem(source, from);
    };
    // One with more decimal places is rounded once, to the target's (an item's
    // own price keeps eighteen); one too large is refused when it is read.
    const sourceProblem = (
      source: Field,
      from: PackageV6['entities'][number],
    ): string | null => {
      const name = String(source.label);
      if (
        source.classification !== 'public' &&
        source.classification !== 'internal'
      )
        return `${name} is restricted, so nothing can start from it.`;
      if (amount) {
        const type = amountOf(source);
        if (
          !type ||
          (type.currency !== amount.currency && !mixed(type)) ||
          type.unit !== amount.unit
        )
          return `${name} is not in the currency or unit of ${String(target.label)}; nothing is converted.`;
      } else if (
        source.fieldType.kind !== target.fieldType.kind ||
        logical(source) !== logical(target)
      )
        return `${name} and ${String(target.label)} are different kinds of field.`;
      for (const shown of [target, basis, kept]) {
        const problem = exposureRefusal(entityId, shown, source, from);
        if (problem) return problem;
      }
      shows.set(source.fieldId, from.entityId);
      return null;
    };
    if (start.prices) {
      const prices = priceBinding(start, start.prices, target, [
        target,
        basis,
        kept,
      ]);
      if (typeof prices === 'string') return prices;
      return {
        shows: prices.shows,
        compiled: {
          kind: start.kind,
          fieldId: start.fieldId,
          relationId: start.relationId!,
          sourceFieldId: start.sourceFieldId,
          basisFieldId: start.basisFieldId,
          referenceValueFieldId: start.referenceValueFieldId,
          names: start.names,
          prices: prices.compiled,
          decimal: { precision: amount!.precision, scale: amount!.scale },
        },
      };
    }
    const { otherwise, bands, percent, relationId } = start;
    /** MARKUP-1: a cost on the record itself, typed or worked out from what
     * is typed, or itself looked up through a link. */
    const ownField = (fieldId: string): string | null => {
      const source = fieldOf(entityId, fieldId);
      const own = new Set(startingValueFields(start));
      if (!source || own.has(fieldId))
        return `${String(target.label)} starts from another field of this record.`;
      const name = String(source.label);
      if (!amount || (!bands && percent === undefined))
        return `${String(target.label)} would be the same as ${name}. Choose a percentage or a mark-up table.`;
      if (
        rollupFields.has(fieldId) ||
        derivedTotalIds.has(fieldId) ||
        coreWritten.has(fieldId)
      )
        return `${name} is added up by the system, so nothing can start from it.`;
      if (
        pricedValues(v6.resolvedValues).some((one) => one.fieldId === fieldId)
      )
        return `${name} is looked up in a price list, so nothing can start from it.`;
      if (
        starts.some(
          (one) =>
            (one.fieldId === fieldId && one.relationId === undefined) ||
            (one !== start &&
              startingValueFields(one).slice(1).includes(fieldId)),
        )
      )
        return `${name} starts from another field of this record itself. Let ${String(target.label)} start from that one.`;
      if (worksOutFrom(fieldId, own))
        return `${name} is worked out from ${String(target.label)}, so it cannot be its start.`;
      return sourceProblem(source, owner);
    };
    const from = (fieldId: string) =>
      relationId === undefined
        ? ownField(fieldId)
        : linkedField(relationId, fieldId);
    let problem = from(start.sourceFieldId);
    if (!problem && percent !== undefined && (!amount || bands))
      problem = amount
        ? 'Choose a percentage or a mark-up table, not both.'
        : 'Only a number or an amount has a mark-up.';
    if (!problem && start.atLeastFieldId !== undefined)
      problem = amount
        ? (from(start.atLeastFieldId) ??
          (amountOf(fields.get(start.atLeastFieldId)!)!.binding ===
          amountOf(fields.get(start.sourceFieldId)!)!.binding
            ? null
            : 'The lowest value is in the currency of what it starts from.'))
        : 'Only a number or an amount has a lowest value.';
    if (!problem && inStored && otherwise)
      problem = `${String(target.label)} is in the currency its record names, so it is not known in which currency the amount for “where there is none” would be. Leave that out.`;
    if (
      !problem &&
      otherwise?.kind === 'linked' &&
      storedBindingField(
        (fields.get(otherwise.fieldId) &&
          amountOf(fields.get(otherwise.fieldId)!)?.binding) ??
          null,
      )
    )
      problem =
        'Where there is none, choose an amount that is always in one currency.';
    if (!problem && otherwise?.kind === 'linked')
      problem = linkedField(otherwise.relationId, otherwise.fieldId);
    if (!problem && otherwise?.kind === 'fixed') {
      const literal = literalType(otherwise.value);
      if (
        !amount ||
        !literal ||
        literal.scale > amount.scale ||
        literal.precision - literal.scale > amount.precision - amount.scale
      )
        problem = `The set amount does not fit ${String(target.label)}.`;
    }
    if (!problem && bands) {
      const table = live(bands.entityId);
      const upTo = table && fieldOf(table.entityId, bands.upToFieldId);
      const percent = table && fieldOf(table.entityId, bands.percentFieldId);
      const rate = percent && decimalTypeOf(v6, percent);
      if (!amount || !table || !upTo || !percent)
        problem =
          'A mark-up table is a record type with an amount “up to” and a percentage, for a field that holds an amount.';
      else if (storedBindingField(amountOf(upTo)?.binding ?? null))
        problem = `${String(upTo.label)} must always be in one currency.`;
      else if (upTo?.presence !== 'optional' || mustBeGiven(upTo))
        problem = `${String(upTo.label)} must be optional: the record without it is for everything above.`;
      else if (!rate || rate.currency !== null || rate.unit !== null)
        problem = `${String(percent.label)} must be a plain number.`;
      else if (
        company(table) === 'entityOwned' &&
        company(owner) !== 'entityOwned'
      )
        problem = `${String(table.label)} belongs to one company, and ${String(owner.label)} is shared by all of them.`;
      else {
        problem = sourceProblem(upTo, table);
        if (!problem)
          for (const shown of [target, basis, kept])
            problem ??= exposureRefusal(entityId, shown, percent, table);
        shows.set(percent.fieldId, table.entityId);
      }
    }
    if (problem) return problem;
    const source = amount && amountOf(fields.get(start.sourceFieldId)!);
    const upTo = bands && amountOf(fields.get(bands.upToFieldId)!);
    // One field names the currency of both: they cannot differ.
    const oneField =
      relationId === undefined && source?.binding === amount?.binding;
    const currencies =
      amount && source && (mixed(source) || (upTo && mixed(upTo)))
        ? {
            own: currencyAt(amount),
            ...(oneField
              ? {}
              : {
                  source: currencyAt(
                    source,
                    relationId === undefined ? [] : [relationId],
                  ),
                }),
            ...(upTo ? { bands: currencyAt(upTo) } : {}),
          }
        : null;
    return {
      shows,
      compiled: {
        kind: start.kind,
        fieldId: start.fieldId,
        ...(relationId === undefined ? {} : { relationId }),
        sourceFieldId: start.sourceFieldId,
        ...(otherwise ? { otherwise } : {}),
        ...(bands ? { bands } : {}),
        ...(percent === undefined ? {} : { percent }),
        ...(currencies && (currencies.source || currencies.bands)
          ? { currencies }
          : {}),
        ...(start.atLeastFieldId === undefined
          ? {}
          : { atLeastFieldId: start.atLeastFieldId }),
        basisFieldId: start.basisFieldId,
        referenceValueFieldId: start.referenceValueFieldId!,
        names: start.names,
        ...(amount
          ? { decimal: { precision: amount.precision, scale: amount.scale } }
          : {}),
      },
    };
  };

  /** FIRST-GUESS-1: what is restricted or confidential goes to no model. */
  const open = (one: Pick<Field, 'classification'> | undefined) =>
    one?.classification === 'public' || one?.classification === 'internal';
  /** The same of what records of a type are called by. */
  const openNames = (entityId: string) =>
    (v6.queries as readonly NamingQuery[]).every(
      ({ sourceEntity, resolveMatchKeys }) =>
        sourceEntity?.targetId !== entityId ||
        (resolveMatchKeys ?? []).every((key) =>
          open(fields.get(key.field.targetId)),
        ),
    );
  /** FIRST-GUESS-1: what of a record, and of the one its lines stand on, may be
   * told for a guess: what its form asks and nothing that is restricted. */
  const toldFor = (
    entityId: string,
    fieldId: string,
    evidence: ReadonlySet<string>,
  ): NonNullable<CompiledMemory['guess']> => {
    const parent = v6.relations.find(
      (one) =>
        one.lifecycle === 'active' &&
        one.ownership === 'parentScopedChild' &&
        one.sourceEntity.targetId === entityId,
    )?.targetEntity.targetId;
    return [entityId, ...(parent === undefined ? [] : [parent])]
      .flatMap((on) => {
        const above = on === entityId ? {} : { above: true as const };
        return [
          ...v6.relations
            .filter(
              (one) =>
                one.lifecycle === 'active' &&
                one.ownership === 'reference' &&
                one.cardinality === 'manyToOne' &&
                one.sourceEntity.targetId === on &&
                openNames(one.targetEntity.targetId),
            )
            .map((one) => ({
              ...above,
              fieldId: one.relationId as string,
              name: String(
                entities.get(one.targetEntity.targetId)?.label ?? 'Link',
              ),
              linkTo: one.targetEntity.targetId as string,
            })),
          ...v6.fields
            .filter(
              (one) =>
                one.lifecycle === 'active' &&
                one.entity.targetId === on &&
                open(one) &&
                !numbered(one),
            )
            .map((one) => ({
              ...above,
              fieldId: one.fieldId as string,
              name: String(one.label),
              ...(one.fieldType.kind === 'enumFieldType'
                ? {
                    options: Object.fromEntries(
                      one.fieldType.options.map(({ optionId, label }) => [
                        optionId,
                        label,
                      ]),
                    ),
                  }
                : {}),
            })),
        ];
      })
      .filter((one) => one.fieldId !== fieldId && !evidence.has(one.fieldId))
      .slice(0, MAXIMUM_TOLD);
  };

  /** CHOICE-MEMORY-1: by which fields a choice is remembered, or why not. */
  const memoryOf = (
    start: StartingValueDeclaration,
    {
      same,
      notIn,
      day,
      guess,
    }: NonNullable<StartingValueDeclaration['remembers']>,
    owner: PackageV6['entities'][number],
  ): string | CompiledMemory => {
    const { entityId, fieldId, names } = start;
    if (start.sourceFieldId !== fieldId || names.same?.length !== same.length)
      return 'What was chosen before is a choice in the field itself, and every field it goes by has a name.';
    const evidence = new Set(starts.flatMap(startingEvidence));
    const optionsOf = (type: {
      readonly options: readonly {
        readonly optionId: string;
        readonly label: string;
      }[];
    }) =>
      Object.fromEntries(
        type.options.map(({ optionId, label }) => [optionId, label]),
      );
    const found: CompiledMemory['same'] = [];
    for (const [at, { via: way, fieldId: id }] of same.entries()) {
      const name = names.same[at]!;
      const [via] = way;
      const parent =
        via === undefined
          ? undefined
          : v6.relations.find(
              (one) =>
                one.relationId === via &&
                one.lifecycle === 'active' &&
                one.ownership === 'parentScopedChild' &&
                one.sourceEntity.targetId === entityId,
            );
      if (via !== undefined && !parent)
        return `“${name}” is no field of the record these lines belong to.`;
      const on = parent ? parent.targetEntity.targetId : entityId;
      if (
        !activeEntity(on) ||
        id === fieldId ||
        evidence.has(id) ||
        found.some((one) => one.fieldId === id && one.via === via)
      )
        return `“${name}” cannot be what has to be the same: choose another field, each once.`;
      const link = v6.relations.find(
        (one) =>
          one.relationId === id &&
          one.lifecycle === 'active' &&
          one.ownership === 'reference' &&
          one.cardinality === 'manyToOne' &&
          one.sourceEntity.targetId === on,
      );
      const field = link ? undefined : fieldOf(on, id);
      if (
        !link &&
        (!field ||
          ![
            'textFieldType',
            'enumFieldType',
            'booleanFieldType',
            'integerFieldType',
            'exactDecimalFieldType',
            'dateFieldType',
          ].includes(field.fieldType.kind) ||
          v6.logicalFields?.some(
            (one) =>
              one.fieldId === id && String(one.logicalType) === 'longText',
          ))
      )
        return `“${name}” is a kind of field that cannot be compared here. Choose a link, one line of text, a choice, a number, an amount, a date, a currency or a yes/no.`;
      if (
        field &&
        field.classification !== 'public' &&
        field.classification !== 'internal'
      )
        return `“${name}” is restricted, so nothing is remembered by it.`;
      // Added up at each read: no column holds it.
      if (
        rollupFields.has(id) ||
        derivedTotalIds.has(id) ||
        derivedTargets.has(id)
      )
        return `“${name}” is worked out by the system, so nothing is remembered by it.`;
      found.push({
        ...(via === undefined ? {} : { via }),
        entityId: on,
        fieldId: id,
        name,
        kind: link
          ? 'link'
          : field!.fieldType.kind === 'textFieldType'
            ? 'text'
            : 'value',
        ...(link ? { linkTo: link.targetEntity.targetId } : {}),
        ...(field?.fieldType.kind === 'enumFieldType'
          ? { options: optionsOf(field.fieldType) }
          : {}),
      });
    }
    const target = fieldOf(entityId, fieldId);
    const allowed = (
      v6.logicalFields?.find((one) => one.fieldId === fieldId) as
        { readonly allowedValues?: readonly string[] } | undefined
    )?.allowedValues;
    const choices =
      target?.fieldType.kind === 'enumFieldType'
        ? { choices: optionsOf(target.fieldType) }
        : allowed
          ? { choices: Object.fromEntries(allowed.map((one) => [one, one])) }
          : {};
    // FIRST-GUESS-1: a value is only ever guessed from a list.
    if (
      guess &&
      (target
        ? !choices.choices &&
          (target.fieldType.kind !== 'textFieldType' ||
            v6.logicalFields?.some(
              (one) =>
                one.fieldId === fieldId &&
                String(one.logicalType) === 'longText',
            ))
        : false)
    )
      return `No guess is made for ${String(target!.label)}: only a link, a choice, a currency or one line of text has a list to guess from. An amount, a number, a day or a yes/no is never guessed.`;
    const chosenLink = v6.relations.find((one) => one.relationId === fieldId);
    if (
      guess &&
      !(target
        ? open(target)
        : chosenLink && openNames(chosenLink.targetEntity.targetId))
    )
      return `No guess is made for “${String(target?.label ?? entities.get(chosenLink?.targetEntity.targetId ?? '')?.label ?? 'this link')}”: it is restricted, and for a guess its values would be sent to the AI provider.`;
    const [onLine] = day?.via ?? [];
    const dayOn =
      onLine === undefined
        ? entityId
        : v6.relations.find(
            (one) =>
              one.relationId === onLine &&
              one.lifecycle === 'active' &&
              one.ownership === 'parentScopedChild' &&
              one.sourceEntity.targetId === entityId,
          )?.targetEntity.targetId;
    if (
      day &&
      (dayOn === undefined ||
        day.fieldId === fieldId ||
        ((one) =>
          one?.fieldType.kind !== 'dateFieldType' ||
          (one.classification !== 'public' &&
            one.classification !== 'internal'))(fieldOf(dayOn, day.fieldId)))
    )
      return `The day a record of ${String(owner.label)} was is a date of it, or of the record its lines belong to.`;
    const more = {
      ...(day
        ? {
            day: {
              ...(onLine === undefined ? {} : { via: onLine }),
              entityId: dayOn!,
              fieldId: day.fieldId,
            },
          }
        : {}),
      ...(guess ? { guess: toldFor(entityId, fieldId, evidence) } : {}),
    };
    if (!notIn) return { same: found, ...choices, ...more };
    const machine = v6.stateMachines.find(
      (one) => one.entity.targetId === entityId,
    );
    if (
      !machine ||
      new Set(notIn).size !== notIn.length ||
      notIn.some((id) => !machine.states.some(({ stateId }) => stateId === id))
    )
      return `Choose stages of ${String(owner.label)} in which a record does not count.`;
    return {
      same: found,
      ...choices,
      notIn: { fieldId: machine.stateField.fieldId, stateIds: [...notIn] },
      ...more,
    };
  };

  /**
   * LINK-START-1: a link, a choice, a text and the like, or a value from
   * several places or from one link further on. Every place holds the same
   * kind of value; every role that reads the target reads each record on the
   * way. A link starts only while it is no more than a name.
   */
  const placesBinding = (
    start: StartingValueDeclaration,
  ):
    | string
    | {
        readonly compiled: CompiledStartingValue;
        readonly shows: ReadonlyMap<string, string>;
      } => {
    const { entityId, fieldId, names } = start;
    const live = (id: string) =>
      activeEntity(id) ? entities.get(id) : undefined;
    const link = (id: string, of: string, ownership = ['reference']) =>
      v6.relations.find(
        (one) =>
          one.relationId === id &&
          one.lifecycle === 'active' &&
          ownership.includes(one.ownership) &&
          one.cardinality === 'manyToOne' &&
          one.sourceEntity.targetId === of,
      );
    const owned = (one: PackageV6['entities'][number]) =>
      (one as { companyOwnership?: string }).companyOwnership === 'entityOwned';
    const owner = live(entityId);
    const target = fieldOf(entityId, fieldId);
    const own = target ? undefined : link(fieldId, entityId);
    if (!owner || (!target && !own) || (target && numbered(target)))
      return 'A field that starts from a linked record is an active field or link a person may fill.';
    // BILL-ACCOUNT-1: only the account a line says, which no button writes.
    // BILL-CONTROL-1: or a line of text on a payment.
    if (
      invoiceTypes.has(entityId) &&
      !saysLineAccount(v6, fieldId) &&
      !textOfPayment(v6, entityId, fieldId)
    )
      return `${String(owner.label)} are made from what is billed; let the field start on the record that is billed.`;
    const label = target
      ? String(target.label)
      : `The link to ${String(live(own!.targetEntity.targetId)?.label ?? 'another record')}`;
    const more =
      own && !start.suggest ? linkIsMoreThanAName(v6, fieldId) : null;
    if (more)
      return moreThanAName(`${label}, which starts as ${names.source}`, more);
    const { remembers } = start;
    if (start.suggest && !own && !remembers)
      return `${label} is no link, and only a link is suggested on the form.`;
    const worked =
      target &&
      start.referenceValueFieldId === undefined &&
      !(remembers && start.suggest)
        ? (fieldIsWorkedWith(v6, fieldId) ??
          // CHOICE-MEMORY-1: a habit is no rule of the company.
          (remembers && saysLineAccount(v6, fieldId)
            ? 'the books go by it, and what was chosen before is only a proposal'
            : null))
        : null;
    if (worked)
      return `${label}, which starts as ${names.source}, is given by a person and cannot be filled in by itself, because ${worked}. Take that rule off (“What a field starts as”), or leave this change out.`;
    if (own && owned(live(own.targetEntity.targetId) ?? owner) && !owned(owner))
      return `${label} belongs to one company, and ${String(owner.label)} is shared by all of them.`;
    if (target && 'businessKey' in target && target.businessKey !== undefined)
      return `${label} must be different on every record, so it cannot start as the value of another one.`;
    const logical = (field: Field) =>
      v6.logicalFields?.find((one) => one.fieldId === field.fieldId);
    /** Two fields with one text hold the same kind of value. */
    const kindOf = (field: Field): string | null => {
      const type = decimalTypeOf(v6, field);
      if (type === undefined || storedBindingField(type?.binding ?? null))
        return null;
      if (type) return `amount ${String(type.currency)} ${String(type.unit)}`;
      if (field.fieldType.kind === 'dateTimeFieldType') {
        const zone = dateTimeZones.get(field.fieldId);
        return zone === undefined ? null : `dateTime ${zone}`;
      }
      return `${field.fieldType.kind} ${logical(field)?.logicalType ?? ''}`;
    };
    const currencyCode =
      !!target && logical(target)?.logicalType === 'currencyCode';
    const fixed = !!target && createOnlyIds.has(fieldId);
    if (fixed && !currencyCode)
      return 'A field that starts from a linked record is not also computed, numbered or fixed at creation.';
    const kind = target ? kindOf(target) : `link ${own!.targetEntity.targetId}`;
    if (
      remembers &&
      (kind === null ||
        ['addressFieldType', 'dateTimeFieldType'].includes(
          String(target?.fieldType.kind),
        ))
    )
      return `${label} is a kind of field of which no choice is remembered: an amount in more than one currency, an address or a date with a time.`;
    if (kind === null)
      return `${label} keeps its currency in another field. Let it start from one linked record, with nothing after it.`;
    const amount = target ? decimalTypeOf(v6, target) : null;
    const basis = fieldOf(entityId, start.basisFieldId);
    const kept =
      start.referenceValueFieldId === undefined
        ? undefined
        : fieldOf(entityId, start.referenceValueFieldId);
    if (
      basis?.fieldType.kind !== 'textFieldType' ||
      basis?.presence !== 'optional' ||
      mustBeGiven(basis) ||
      (start.referenceValueFieldId !== undefined &&
        (!target ||
          !kept ||
          kept?.presence !== 'optional' ||
          mustBeGiven(kept) ||
          canonicalize(kept.fieldType) !== canonicalize(target.fieldType) ||
          kindOf(kept) !== kind)) ||
      new Set(startingValueFields(start)).size !==
        startingValueFields(start).length
    )
      return 'Where it came from is kept in an optional text field, and what was looked up in an optional field of the same kind.';
    if (start.bands || start.percent !== undefined || start.atLeastFieldId)
      return 'A mark-up or a lowest value fits a value from one record this one links to. Leave out the other places.';
    if ((start.relationId === undefined) !== (remembers !== undefined))
      return `${label} starts from a linked record, or from what was chosen before.`;
    if (remembers && start.otherwise?.kind === 'fixed')
      return 'Where nothing was chosen before, choose a field of a linked record, or leave it empty.';
    const memory = remembers && memoryOf(start, remembers, owner);
    if (typeof memory === 'string') return memory;
    if (start.next && start.names.next?.length !== start.next.length)
      return 'Every place has a name.';

    const shows = new Map<string, string>();
    const seen = new Set<string>();
    const places: NonNullable<CompiledStartingValue['places']> = [];
    let longer = false;
    const words = (text: string) =>
      text.normalize('NFC').trim().replace(/\s+/gu, ' ').toLowerCase();
    for (const [place, name] of [
      ...(start.relationId === undefined
        ? []
        : [
            [
              {
                relationId: start.relationId,
                through: start.through,
                fieldId: start.sourceFieldId,
              },
              names.source,
            ] as const,
          ]),
      ...(start.next ?? []).map(
        (one, at) => [one, start.names.next![at]!] as const,
      ),
      ...(start.otherwise?.kind === 'linked'
        ? [[start.otherwise, names.otherwise ?? ''] as const]
        : []),
    ]) {
      const { relationId, through } = place;
      const key = `${relationId} ${through ?? ''} ${place.fieldId}`;
      if (seen.has(key)) return `“${name}” is named twice.`;
      seen.add(key);
      const first = link(relationId, entityId, [
        'reference',
        'parentScopedChild',
      ]);
      const via = first && live(first.targetEntity.targetId);
      if (!first || !via || relationId === fieldId)
        return `${label} can only start from a record this one links to.`;
      const second =
        through === undefined ? undefined : link(through, via.entityId);
      const last =
        through === undefined
          ? via
          : second && live(second.targetEntity.targetId);
      if (!last)
        return `“${name}”: ${String(via.label)} has no such link to follow.`;
      if ((owned(via) || owned(last)) && !owned(owner))
        return `“${name}” belongs to one company, and ${String(owner.label)} is shared by all of them.`;
      const from = fieldOf(last.entityId, place.fieldId);
      const fromLink = from ? undefined : link(place.fieldId, last.entityId);
      if (!from && !fromLink)
        return `“${name}” is not a field of the record this link points to.`;
      if (
        from
          ? kindOf(from) !== kind
          : `link ${fromLink!.targetEntity.targetId}` !== kind
      )
        return own
          ? `“${name}” does not point to the same record type as ${label}.`
          : amount
            ? `“${name}” is not in the currency or unit of ${label}; nothing is converted.`
            : `“${name}” and ${label} are different kinds of field.`;
      if (from && holdsAnId(v6, from.fieldId))
        return `“${name}” holds the ID of a record, not a text.`;
      if (
        from &&
        from.classification !== 'public' &&
        from.classification !== 'internal'
      )
        return `“${name}” is restricted, so nothing can start from it.`;
      // A list the source has and the target has not.
      let options: Record<string, string> | undefined;
      if (
        from?.fieldType.kind === 'enumFieldType' &&
        target?.fieldType.kind === 'enumFieldType'
      ) {
        const mine = new Map(
          target.fieldType.options.map((one) => [
            words(String(one.label)),
            one.optionId as string,
          ]),
        );
        options = {};
        for (const one of from.fieldType.options) {
          const same = mine.get(words(String(one.label)));
          if (same === undefined)
            return `${label} does not have the choice “${String(one.label)}” of “${name}”. Add it to ${label} first.`;
          options[one.optionId] = same;
        }
      }
      const allowed = (field: Field | undefined) =>
        field &&
        (logical(field) as { allowedValues?: readonly string[] })
          ?.allowedValues;
      const mine = allowed(target);
      const missing = allowed(from)?.find((one) => !mine?.includes(one));
      if (mine && (!allowed(from) || missing !== undefined))
        return `${label} takes only some values, and “${name}” may hold another one.`;
      const at = from ?? {
        label: name,
        classification: 'internal' as const,
      };
      // What is only suggested is read by who fills in the form.
      for (const shown of start.suggest ? [] : [target, basis, kept]) {
        if (!shown) continue;
        const problem =
          exposureRefusal(entityId, shown, at, last) ??
          (second
            ? exposureRefusal(
                entityId,
                shown,
                { label: name, classification: 'internal' },
                via,
              )
            : null);
        if (problem) return problem;
      }
      // Every read of the record states its links.
      if (own && !start.suggest) {
        const reader = { fieldId, label, classification: 'internal' as const };
        const problem =
          exposureRefusal(entityId, reader, at, last, true) ??
          (second ? exposureRefusal(entityId, reader, at, via, true) : null);
        if (problem) return problem;
      }
      if (from) shows.set(from.fieldId, last.entityId);
      longer ||=
        from?.fieldType.kind === 'textFieldType' &&
        target?.fieldType.kind === 'textFieldType' &&
        from.fieldType.maximumLength > target.fieldType.maximumLength;
      places.push({
        relationId,
        ...(through === undefined ? {} : { through }),
        viaEntityId: via.entityId,
        entityId: last.entityId,
        fieldId: place.fieldId,
        name,
        ...(options ? { options } : {}),
      });
    }
    if (start.otherwise?.kind === 'fixed') {
      const literal = literalType(start.otherwise.value);
      if (
        !amount ||
        !literal ||
        literal.scale > amount.scale ||
        literal.precision - literal.scale > amount.precision - amount.scale
      )
        return `The set amount does not fit ${label}.`;
    }
    return {
      shows,
      compiled: {
        kind: start.kind,
        fieldId,
        ...(start.relationId === undefined
          ? {}
          : { relationId: start.relationId }),
        ...(memory ? { remembers: memory } : {}),
        ...(start.through === undefined ? {} : { through: start.through }),
        sourceFieldId: start.sourceFieldId,
        ...(start.next ? { next: start.next } : {}),
        ...(start.otherwise ? { otherwise: start.otherwise } : {}),
        places,
        ...(own ? { linkTo: own.targetEntity.targetId } : {}),
        ...(currencyCode ? { once: true as const } : {}),
        ...(start.suggest ? { suggest: true as const } : {}),
        ...(longer && target?.fieldType.kind === 'textFieldType'
          ? { longest: target.fieldType.maximumLength }
          : {}),
        basisFieldId: start.basisFieldId,
        ...(start.referenceValueFieldId === undefined
          ? {}
          : { referenceValueFieldId: start.referenceValueFieldId }),
        names,
        ...(amount
          ? { decimal: { precision: amount.precision, scale: amount.scale } }
          : {}),
      },
    };
  };

  // BILLING-RULES-REDO-1: a priced line's rules (line-pricing.ts). The
  // value is money rounded to its currency's minor unit; each rule reads a
  // plain stored field of the same line that nothing derives, totals or the
  // core writes, so a rule input is always a person's entry.
  const pricingRefusal = (
    entityId: string,
    targetId: string,
    targetType: Typed,
    pricing: NonNullable<DerivedDecimalDeclaration['pricing']>,
  ): string | null => {
    const minor = bindingMinorUnit(targetType.currency);
    if (minor === null || targetType.unit !== null)
      return 'A priced line amount is a money field with a declared currency.';
    if (targetType.scale !== minor)
      return `A priced line amount keeps its currency's ${String(minor)} decimal places, so it is rounded once to the minor unit.`;
    const ids = pricingFieldIds(pricing);
    if (!ids.length)
      return 'Choose at least one pricing rule: no charge, percent off or amount off.';
    if (new Set([...ids, targetId]).size !== ids.length + 1)
      return 'Each pricing rule reads its own field, other than the amount it prices.';
    for (const fieldId of ids) {
      const field = fieldOf(entityId, fieldId);
      if (!field)
        return 'A pricing rule reads an active field of the same line.';
      if (
        derivedTargets.has(fieldId) ||
        rollupFields.has(fieldId) ||
        derivedTotalIds.has(fieldId) ||
        coreWritten.has(fieldId)
      )
        return 'A pricing rule reads a value a person enters on the line, not a computed one.';
    }
    if (pricing.noChargeFieldId !== undefined) {
      const field = fieldOf(entityId, pricing.noChargeFieldId)!;
      if (field.fieldType.kind !== 'booleanFieldType')
        return 'No charge reads a yes/no field of the line.';
    }
    if (pricing.percentOffFieldId !== undefined) {
      const type = decimalTypeOf(
        v6,
        fieldOf(entityId, pricing.percentOffFieldId)!,
      );
      if (!type || type.currency !== null || type.unit !== null)
        return 'Percent off reads a plain number field of the line (no currency or unit).';
      if (type.scale > MAXIMUM_PERCENT_SCALE)
        return `Percent off keeps at most ${String(MAXIMUM_PERCENT_SCALE)} decimal places.`;
    }
    if (pricing.amountOffFieldId !== undefined) {
      const type = decimalTypeOf(
        v6,
        fieldOf(entityId, pricing.amountOffFieldId)!,
      );
      if (!type || type.currency !== targetType.currency)
        return 'Amount off reads a money field of the line in the same currency as the amount it prices.';
    }
    return null;
  };

  // LOOKUP-KEEP-1: values that start from a linked record. The sources each
  // one shows, by field, for the formulas and totals made of it.
  const startShows = new Map<string, ReadonlyMap<string, string>>();
  // A cost may itself be looked up through a link: that one comes first.
  // LINK-START-1: and before it a link that starts, which others look through.
  const linksFirst = startingLinksInOrder(starts, (id) =>
    v6.relations.some(({ relationId }) => relationId === id),
  );
  if ('circle' in linksFirst)
    return refuse(
      '$.resolvedValues',
      linksFirst.circle[0]!.fieldId,
      `These wait for each other, round in a circle: ${linksFirst.circle.map(({ names }) => `what starts as “${names.source}”`).join(', ')}. Take one of the rules off.`,
    );
  const isLink = new Set(linksFirst);
  // A currency before the amounts that are in it.
  const isCurrency = (one: StartingValueDeclaration) =>
    createOnlyIds.has(one.fieldId);
  for (const start of [
    ...linksFirst,
    ...starts.filter((one) => !isLink.has(one) && isCurrency(one)),
    ...starts.filter(
      (one) =>
        one.relationId !== undefined &&
        !isLink.has(one) &&
        !isCurrency(one) &&
        !one.prices,
    ),
    // BATCH-277: a price is asked for a quantity, a unit and a day that may
    // start from a record themselves, so it comes after them.
    ...starts.filter((one) => one.prices && !isCurrency(one)),
    ...starts.filter(
      ({ relationId, remembers }) => relationId === undefined && !remembers,
    ),
    // CHOICE-MEMORY-1: by what may itself have been filled in just now.
    ...memoriesInOrder(
      starts.filter(
        (one) => one.remembers && !isLink.has(one) && !isCurrency(one),
      ),
    ),
  ]) {
    const { entityId } = start;
    const target = fieldOf(entityId, start.fieldId);
    const bound = startsByPlaces(start)
      ? placesBinding(start)
      : target && startBinding(start, target);
    if (typeof bound !== 'object')
      return refuse(
        '$.resolvedValues',
        start.fieldId,
        bound ??
          'A field that starts from a linked record is an active stored field of its record type.',
      );
    // An amount taken over in one currency must not become one in another: the
    // field that names it is fixed at creation.
    const loose =
      bound.compiled.currencies &&
      requireFrozenCurrency(
        '$.resolvedValues',
        start.fieldId,
        decimalTypeOf(v6, target!)?.binding ?? null,
        false,
      );
    if (loose) return loose;
    startShows.set(start.fieldId, bound.shows);
    if (start.referenceValueFieldId !== undefined)
      startShows.set(start.referenceValueFieldId, bound.shows);
    resolved.set(entityId, [...(resolved.get(entityId) ?? []), bound.compiled]);
  }

  // Derived decimals.
  let derived = new Map<string, CompiledDerivedField[]>();
  const derivedTypes = new Map<string, Typed>();
  for (const declaration of declarations.derived) {
    const path = '$.derivedDecimals';
    const id = declaration.fieldId;
    if (derived.get(declaration.entityId)?.some((d) => d.fieldId === id))
      return refuse(path, id, 'Derive a field once.');
    const target = fieldOf(declaration.entityId, id);
    if (!activeEntity(declaration.entityId) || !target)
      return refuse(
        path,
        id,
        'A derived value is an active stored field of its record type.',
      );
    if (numbered(target))
      return refuse(path, id, 'A document number cannot be derived.');
    // X7: a derived date or date-time fills a date or date-time field.
    const targetTemporal = temporalTypeOf(target);
    const targetType = targetTemporal ? null : decimalTypeOf(v6, target);
    // FORMULAS-1: a formula fills a text, a yes/no or a choice too. A stage is
    // no choice of the company: actions move it.
    const targetOther =
      targetTemporal || targetType || stageFields.has(id)
        ? null
        : heldKind(target);
    if (!targetTemporal && !targetType && !targetOther)
      return refuse(
        path,
        id,
        'A derived value is a stored decimal, money or quantity field with a declared currency, or a date or date-time field.',
      );
    if (mustBeGiven(target))
      return refuse(
        path,
        id,
        'A derived value is optional: it is absent while an operand is absent.',
      );
    if (termDepth(declaration.expression) >= MAXIMUM_DERIVED_DEPTH + 1)
      return refuse(path, id, 'Nest a derivation at most four levels deep.');
    // BILLING-RULES-REDO-1: half to even is the priced line's rounding, and
    // only a priced line's (line-pricing.ts).
    if (
      (declaration.rounding === LINE_PRICING_ROUNDING) !==
      (declaration.pricing !== undefined)
    )
      return refuse(
        path,
        id,
        declaration.pricing
          ? 'A priced line is rounded half to even.'
          : 'Only a priced line is rounded half to even.',
      );
    if (targetTemporal && declaration.pricing)
      return refuse(path, id, 'A priced line is a money amount, not a date.');
    if (targetOther && declaration.pricing)
      return refuse(path, id, 'A priced line is a money amount.');
    if (targetOther && target.businessKey)
      return refuse(
        path,
        id,
        'A value no two records may share is typed by a person, not worked out.',
      );
    const operands = termFields(declaration.expression);
    // X12: a stored derived value reads stored inputs and other derived
    // values of its row (in evaluation order), never a total: a total changes
    // when its lines change, which never rewrites this row. Read a total in a
    // derived total, which is computed on read.
    for (const operand of operands) {
      // UNIVERSAL-CALCULATIONS-2 ruling 3: a total of the record's own lines
      // is storable (recomputed at every draft save and line write, frozen
      // at post or issue); every other total stays a derived total.
      if (
        rollupFields.has(operand) &&
        !derivedTotalIds.has(operand) &&
        ownTotal(declaration.entityId, operand) &&
        !pathFieldIds(declaration.expression).has(operand)
      ) {
        const read = storedTotalRead(declaration.entityId, target, operand);
        if (typeof read === 'string') return refuse(path, id, read);
        provisionalTotals.set(operand, read);
        const reads = totalReads.get(id) ?? new Set<string>();
        totalReads.set(id, reads.add(operand));
        continue;
      }
      if (rollupFields.has(operand) || derivedTotalIds.has(operand))
        return refuse(
          path,
          id,
          'A stored derived value cannot read a total; compute it as a derived total of the record instead.',
        );
      // X12 fix round: nor a figure the core writes on an open item or a
      // taxed document (it writes them directly and never re-derives this
      // row, so the stored value would go stale).
      const written = coreWritten.get(operand);
      if (written)
        return refuse(
          path,
          id,
          `A stored derived value cannot read the document's ${written}, which the server writes; compute it as a derived total of the record instead.`,
        );
      if (operand === id)
        return refuse(
          path,
          id,
          `A derivation cannot read itself: ${id} -> ${id}.`,
        );
    }
    // G16-LINKED-READS-S2: a header operand is checked before its type is
    // read, so a path through any other link is refused by name. X12 above
    // is the one refusal of a total, on the row and across the hop alike
    // (`termFields` names a header operand by its own field ID).
    for (const read of termHeaderReads(declaration.expression)) {
      const message = headerReadRefusal(declaration.entityId, target, read);
      if (message) return refuse(path, id, message);
    }
    let refusal: string | null = null;
    // X7: a date or date-time operand: a date or logical date-time field, or
    // one moved by a whole number of days, hours or minutes.
    const temporalOf = (term: DerivedTerm): Temporal | null => {
      if (refusal) return null;
      if (
        term.kind === 'call' ||
        term.kind === 'choose' ||
        term.kind === 'conditional' ||
        term.kind === 'dateLiteral'
      ) {
        const type = typer.kindOf(term);
        if (typeof type !== 'string') {
          if (type.kind === 'date' || type.kind === 'dateTime') return type;
          refusal =
            'A duration or a moved date reads a date or date-time, not a number.';
        } else refusal ??= type;
        return null;
      }
      if (term.kind === 'field') {
        const field = fieldOf(declaration.entityId, term.fieldId);
        const type = field && temporalTypeOf(field);
        if (!type)
          refusal =
            'A duration or a moved date reads a date or date-time field of the same record.';
        return type ?? null;
      }
      // FACTS-OF-DATES-1: a date of the header or of a linked record, admitted
      // by `headerReadRefusal` above.
      if (term.kind === 'path') {
        const source = fields.get(term.fieldId);
        const type = source && temporalTypeOf(source);
        if (!type)
          refusal = `${source ? String(source.label) : term.fieldId} is not a date or a date with a time.`;
        return type ?? null;
      }
      if (term.kind !== 'shift') {
        refusal =
          'A duration or a moved date reads a date or date-time, not a number.';
        return null;
      }
      const from = temporalOf(term.from);
      if (!from) return null;
      const amount = typeOf(term.amount);
      if (!amount) return null;
      if (amount.scale !== 0 || amount.currency || amount.unit) {
        refusal =
          'Move a date by a whole number: a whole-number field or literal, with no currency or unit.';
        return null;
      }
      if (from.kind === 'date' && term.unit !== 'days') {
        refusal =
          'A date moves by whole days; hours and minutes need a date-time.';
        return null;
      }
      if (
        from.kind === 'dateTime' &&
        term.unit === 'days' &&
        from.zoneSource !== 'companyBusinessCalendar'
      ) {
        refusal =
          'Moving a per-record-zone date-time by civil days is a named gap; use hours.';
        return null;
      }
      return from;
    };
    // FORMULAS-1: what is said around numbers and dates.
    const said = <T>(answer: T | null): T | string => {
      const why = refusal;
      refusal = null;
      return answer ?? why ?? 'Invalid derivation.';
    };
    const typer = formulaTyper({
      today: TODAY_IN_STORED,
      number: (term) => {
        const type = said(typeOf(term));
        return typeof type === 'string' ? type : { kind: 'number', type };
      },
      moved: (term) => said(temporalOf(term)),
      held: (term) => {
        const field =
          term.kind === 'path'
            ? fields.get(term.fieldId)
            : fieldOf(declaration.entityId, term.fieldId);
        return (
          (field && (temporalTypeOf(field) ?? heldKind(field))) ??
          'A formula reads a field of the same record.'
        );
      },
    });
    const typeOf = (term: DerivedTerm): DisplayDecimalType | null => {
      if (refusal) return null;
      if (term.kind === 'decimalLiteral') return literalType(term.value);
      if (
        term.kind === 'call' ||
        term.kind === 'choose' ||
        term.kind === 'test' ||
        term.kind === 'textLiteral' ||
        term.kind === 'yesNoLiteral' ||
        term.kind === 'dateLiteral' ||
        ((term.kind === 'field' || term.kind === 'path') && term.as)
      ) {
        const type = typer.kindOf(term);
        if (typeof type === 'string') refusal ??= type;
        else if (type.kind === 'number') return type.type;
        else refusal ??= NOT_A_NUMBER[type.kind];
        return null;
      }
      if (term.kind === 'shift') {
        refusal =
          'A moved date is a date, not a number; measure it with a duration.';
        return null;
      }
      if (term.kind === 'duration') {
        const from = temporalOf(term.from);
        const to = temporalOf(term.to);
        if (!from || !to) return null;
        if (from.kind !== to.kind) {
          refusal =
            'A duration reads two dates or two date-times; a date and a date-time are never converted.';
          return null;
        }
        if (from.kind === 'date' && term.unit !== 'days') {
          refusal = 'A date has no time of day: measure between dates in days.';
          return null;
        }
        if (
          from.kind === 'dateTime' &&
          term.unit === 'days' &&
          (from.zoneSource !== 'companyBusinessCalendar' ||
            to.kind !== 'dateTime' ||
            to.zoneSource !== 'companyBusinessCalendar')
        ) {
          refusal =
            'Civil days between per-record-zone date-times is a named gap; use hours.';
          return null;
        }
        return {
          precision: DURATION_INTEGER_DIGITS[term.unit] + term.scale,
          scale: term.scale,
          currency: null,
          unit: null,
        };
      }
      // G16-LINKED-READS-S2: admitted by `headerReadRefusal` above.
      if (term.kind === 'path') {
        const source = fields.get(term.fieldId);
        const type =
          source && !temporalTypeOf(source) && decimalTypeOf(v6, source);
        if (!type)
          refusal =
            source && temporalTypeOf(source)
              ? 'A date or date-time is not a number: measure it with a duration.'
              : 'A stored value reads a number or quantity from its header.';
        return type || null;
      }
      if (term.kind === 'field') {
        const total = provisionalTotals.get(term.fieldId);
        if (total) return total;
        const field = fieldOf(declaration.entityId, term.fieldId);
        if (field && temporalTypeOf(field)) {
          refusal =
            'A date or date-time is not a number: measure it with a duration.';
          return null;
        }
        const type = field && decimalTypeOf(v6, field);
        if (!type)
          refusal =
            'An operand is a decimal, money or quantity field of the same record with a declared currency.';
        return type ?? null;
      }
      if (term.kind === 'calendarCount') {
        const from = temporalOf(term.from);
        const to = temporalOf(term.to);
        if (!from || !to) return null;
        if (from.kind !== to.kind) {
          refusal =
            'Months, weeks and days are counted between two dates, or between two dates with a time; the two kinds are never mixed.';
          return null;
        }
        if (
          [from, to].some(
            (end) =>
              end.kind === 'dateTime' &&
              end.zoneSource !== 'companyBusinessCalendar',
          )
        ) {
          refusal =
            'Months, weeks and days are counted on the company’s own clock, so both dates with a time use the company’s calendar.';
          return null;
        }
        return DAY_COUNT_TYPE;
      }
      // UNIVERSAL-CALCULATIONS-1: a day count reads two dates.
      if (term.kind === 'dayCount') {
        const from = temporalOf(term.from);
        const to = temporalOf(term.to);
        if (!from || !to) return null;
        if (from.kind !== 'date' || to.kind !== 'date') {
          refusal =
            'Weekdays and weekend days are counted between two dates, not date-times.';
          return null;
        }
        return DAY_COUNT_TYPE;
      }
      if (
        term.kind === 'least' ||
        term.kind === 'greatest' ||
        term.kind === 'round' ||
        term.kind === 'conditional'
      ) {
        const result = calculationType(term, typeOf, typer.condition);
        if (typeof result === 'string') {
          refusal = result;
          return null;
        }
        return result;
      }
      const left = typeOf(term.left);
      const right = typeOf(term.right);
      if (!left || !right) return null;
      const result = arithmeticType(term, left, right);
      if (typeof result === 'string') {
        refusal = result;
        return null;
      }
      return result;
    };
    // X7: an absence default is a number for a number operand; an absent
    // date or date-time stays absent (never zero, never an epoch).
    for (const entry of declaration.absentAs ?? []) {
      const operand = fieldOf(declaration.entityId, entry.fieldId);
      if (
        operand &&
        (temporalTypeOf(operand) ||
          (heldKind(operand) && operands.has(entry.fieldId)))
      )
        return refuse(
          path,
          id,
          'An absence default is a number; an absent date or date-time stays absent.',
        );
      // X7 fix round (F4): a number default fits its operand's declared type,
      // so a fractional default on a whole-number operand (a shift amount)
      // refuses here, at compile, not on the first row that omits it.
      const operandType = operand && decimalTypeOf(v6, operand);
      if (!operandType) continue;
      const literal = literalType(entry.value);
      if (
        literal.scale > operandType.scale ||
        literal.precision - literal.scale >
          operandType.precision - operandType.scale
      )
        return refuse(
          path,
          id,
          `An absence default fits its operand: ${String(entry.value)} needs at most ${String(operandType.scale)} decimal places and ${String(operandType.precision - operandType.scale)} whole digits.`,
        );
    }
    if (termHasDateMaths(declaration.expression)) dateMaths = true;
    if (targetTemporal) {
      dateMaths = true;
      const resultTemporal = temporalOf(declaration.expression);
      if (refusal || !resultTemporal)
        return refuse(path, id, refusal ?? 'Invalid derivation.');
      if (resultTemporal.kind !== targetTemporal.kind)
        return refuse(
          path,
          id,
          'A derived date fills a date field, and a derived date-time a date-time field.',
        );
      if (
        resultTemporal.kind === 'dateTime' &&
        targetTemporal.kind === 'dateTime' &&
        resultTemporal.zoneSource !== targetTemporal.zoneSource
      )
        return refuse(
          path,
          id,
          "A derived date-time keeps its operand's zone; declare both fields with the same zone source.",
        );
      let temporalAbsentAs: Record<string, string> | undefined;
      for (const entry of declaration.absentAs ?? []) {
        if (
          !operands.has(String(entry.fieldId)) ||
          temporalAbsentAs?.[entry.fieldId] !== undefined
        )
          return refuse(
            path,
            id,
            'An absence default names one operand of this derivation once.',
          );
        (temporalAbsentAs ??= {})[entry.fieldId] = entry.value;
      }
      const list = derived.get(declaration.entityId) ?? [];
      list.push(
        Object.freeze({
          classification:
            target.classification === 'public' ? 'PUBLIC' : 'INTERNAL',
          fieldId: id,
          precision: 1,
          scale: 0,
          rounding: 'halfAwayFromZero',
          expression: declaration.expression,
          ...(temporalAbsentAs
            ? { absentAs: Object.freeze(temporalAbsentAs) }
            : {}),
          valueType: resultTemporal.kind,
        }),
      );
      derived.set(declaration.entityId, list);
      continue;
    }
    if (targetOther) {
      const type = typer.kindOf(declaration.expression);
      if (typeof type === 'string') return refuse(path, id, type);
      const unfit =
        targetOther.kind === 'choice'
          ? choiceRefusal(declaration.expression, targetOther.options, type)
          : type.kind === targetOther.kind
            ? null
            : targetOther.kind === 'text'
              ? type.kind === 'choice'
                ? CHOICE_IN_TEXT
                : 'This field is a text: make a text of the answer with TEXT or CONCAT.'
              : 'This field is a yes/no: fill it with a condition, such as [Amount] > 0.';
      if (unfit) return refuse(path, id, unfit);
      const defaults: Record<string, string> = {};
      for (const entry of declaration.absentAs ?? []) {
        if (
          !operands.has(entry.fieldId) ||
          defaults[entry.fieldId] !== undefined ||
          fieldsReadByManyRoutes(declaration.expression).has(entry.fieldId)
        )
          return refuse(
            path,
            id,
            'An absence default names one operand of this derivation once.',
          );
        defaults[entry.fieldId] = entry.value;
      }
      const list = derived.get(declaration.entityId) ?? [];
      list.push(
        Object.freeze({
          classification:
            target.classification === 'public' ? 'PUBLIC' : 'INTERNAL',
          fieldId: id,
          precision:
            target.fieldType.kind === 'textFieldType'
              ? Math.min(target.fieldType.maximumLength, MAXIMUM_FORMULA_TEXT)
              : 1,
          scale: 0,
          rounding: 'halfAwayFromZero',
          expression: declaration.expression,
          ...(declaration.absentAs
            ? { absentAs: Object.freeze(defaults) }
            : {}),
          valueType: targetOther.kind,
          ...(targetOther.kind === 'choice'
            ? { options: Object.freeze([...targetOther.options]) }
            : {}),
        }),
      );
      derived.set(declaration.entityId, list);
      continue;
    }
    if (!targetType) return refuse(path, id, 'Invalid derivation.');
    const resultType = typeOf(declaration.expression);
    if (refusal || !resultType)
      return refuse(path, id, refusal ?? 'Invalid derivation.');
    // UNIVERSAL-CALCULATIONS-1: an explicit rounding finer than the field
    // would be rounded a second time when stored.
    const finerRound = (term: DerivedTerm): boolean =>
      (term.kind === 'round' && term.scale > targetType.scale) ||
      termChildren(term).some(finerRound);
    if (finerRound(declaration.expression))
      return refuse(
        path,
        id,
        `A rounding is applied once: round to no more than the ${String(targetType.scale)} decimal places of the field it fills.`,
      );
    if (roundsAQuotientTwice(declaration.expression, wholeNumber(typer)))
      return refuse(path, id, ROUNDED_QUOTIENT_SENTENCE);
    // X7: a duration is rounded once, to its own scale; a finer duration
    // feeding a coarser field would be rounded twice.
    const finer = (term: DerivedTerm): boolean =>
      (term.kind === 'duration' && term.scale > targetType.scale) ||
      termChildren(term).some(finer);
    if (finer(declaration.expression))
      return refuse(
        path,
        id,
        'A duration is rounded once: declare its scale no finer than the field it fills.',
      );
    // FAB-GAPS-2: a quotient that IS the value is rounded once, to the
    // field; a finer quotient would be rounded twice.
    const nestedFine = nestedQuotientTooFine(
      declaration.expression,
      targetType.scale,
    );
    if (nestedFine !== null)
      return refuse(
        path,
        id,
        `A division is rounded once: a division inside a larger expression keeps no more than ${String(nestedFine)} decimal places here (the value's places plus the power of ten it is multiplied by).`,
      );
    if (
      declaration.expression.kind === 'arithmetic' &&
      declaration.expression.operator === 'divide' &&
      (declaration.expression.scale ?? 0) > targetType.scale
    )
      return refuse(
        path,
        id,
        `A division is rounded once: declare its scale no finer than the field it fills (${String(targetType.scale)} decimal places).`,
      );
    if (resultType.currency !== targetType.currency)
      return refuse(
        path,
        id,
        'The derivation and its target read their currency through the same field.',
      );
    if (resultType.unit !== targetType.unit)
      return refuse(
        path,
        id,
        'The derivation and its target have the same unit.',
      );
    if (declaration.pricing) {
      const message = pricingRefusal(
        declaration.entityId,
        id,
        targetType,
        declaration.pricing,
      );
      if (message) return refuse(path, id, message);
    }
    const frozen = requireFrozenCurrency(path, id, targetType.binding, true);
    if (frozen) return frozen;
    const routedTwice = fieldsReadByManyRoutes(declaration.expression);
    let absentAs: Record<string, string> | undefined;
    for (const entry of declaration.absentAs ?? []) {
      if (
        !operands.has(entry.fieldId) ||
        absentAs?.[entry.fieldId] !== undefined
      )
        return refuse(
          path,
          id,
          'An absence default names one operand of this derivation once.',
        );
      if (routedTwice.has(entry.fieldId))
        return refuse(
          path,
          id,
          'An absence default names an operand read through one route; this field is read through more than one link.',
        );
      (absentAs ??= {})[entry.fieldId] = entry.value;
    }
    const list = derived.get(declaration.entityId) ?? [];
    list.push(
      Object.freeze({
        classification:
          target.classification === 'public' ? 'PUBLIC' : 'INTERNAL',
        fieldId: id,
        precision: targetType.precision,
        scale: targetType.scale,
        rounding: declaration.pricing
          ? LINE_PRICING_ROUNDING
          : 'halfAwayFromZero',
        expression: declaration.expression,
        ...(absentAs ? { absentAs: Object.freeze(absentAs) } : {}),
        ...(declaration.pricing
          ? { pricing: parseLinePricing(declaration.pricing, () => true)! }
          : {}),
      }),
    );
    derived.set(declaration.entityId, list);
    derivedTypes.set(id, targetType);
  }

  // X12: each record type's derived values in evaluation order; a cycle is
  // refused by name.
  let chained = false;
  {
    const ordered = new Map<string, CompiledDerivedField[]>();
    for (const [entityId, list] of derived) {
      const order = evaluationOrder(
        list,
        (entry) =>
          new Set([
            ...termFields(entry.expression),
            ...(entry.pricing ? pricingFieldIds(entry.pricing) : []),
          ]),
      );
      if (order.status === 'cycle')
        return refuse(
          '$.derivedDecimals',
          order.cycle[0]!,
          `Derived values cannot read each other in a circle: ${order.cycle.join(' -> ')}.`,
        );
      ordered.set(entityId, [...order.order]);
      if (chainsDerivedFields(list)) chained = true;
    }
    derived = ordered;
  }

  // G16-LINKED-READS-S2 fix round (finding 1): a stored value that reads
  // another stored value of its row which shows a header field shows that
  // field too. Walk each line type's values in evaluation order, carrying the
  // header fields each one shows; every value in that closure owes I6 and the
  // reader proof, by the same sentence as a direct read.
  // UNIVERSAL-CALCULATIONS-2 (a): each carried source keeps the record type
  // it lives on (a header or a linked record), so a chain through both is
  // checked against the right one.
  const exposedSources = new Map<string, ReadonlyMap<string, string>>();
  // The first header or linked record a value shows, by relation: a total of
  // such a value is shown only on that record, over its own lines.
  const headerExposed = new Map<
    string,
    { readonly headerId: string; readonly relationId: string }
  >();
  for (const [entityId, list] of derived)
    for (const entry of list) {
      let shown: { headerId: string; relationId: string } | undefined;
      const sources = new Map<string, string>();
      for (const read of termHeaderReads(entry.expression)) {
        const relation = v6.relations.find(
          (candidate) => candidate.relationId === read.relationId,
        );
        if (!relation)
          return refuse(
            '$.derivedDecimals',
            entry.fieldId,
            'Invalid derivation.',
          );
        sources.set(read.fieldId, relation.targetEntity.targetId);
        shown ??= {
          headerId: relation.targetEntity.targetId,
          relationId: read.relationId,
        };
      }
      for (const operand of termFields(entry.expression)) {
        for (const [sourceId, ownerId] of exposedSources.get(operand) ??
          startShows.get(operand) ??
          [])
          sources.set(sourceId, ownerId);
        shown ??= headerExposed.get(operand);
      }
      if (!sources.size) continue;
      const target = fieldOf(entityId, entry.fieldId);
      if (!target)
        return refuse(
          '$.derivedDecimals',
          entry.fieldId,
          'Invalid derivation.',
        );
      for (const [sourceId, ownerId] of sources) {
        const source = fields.get(sourceId);
        const owner = entities.get(ownerId);
        if (!owner)
          return refuse(
            '$.derivedDecimals',
            entry.fieldId,
            'Invalid derivation.',
          );
        const message =
          source && exposureRefusal(entityId, target, source, owner);
        if (message) return refuse('$.derivedDecimals', entry.fieldId, message);
      }
      exposedSources.set(entry.fieldId, sources);
      if (shown) headerExposed.set(entry.fieldId, shown);
    }

  // No validation watches a derived target: its witnesses would have to be
  // sent as input, and a derived value is nobody's input.
  // A limit on what is taken has no example that is sent (TOTALS-RULE-1), so it
  // may read a stored value that is worked out ("agreed, and five percent").
  for (const rule of v6.formulaRules ?? [])
    for (const fieldId of [...predicateFieldIds(rule.predicate)].filter(
      (id) => !rule.taken || !derivedTargets.has(id),
    ))
      if (derivedTargets.has(fieldId) || derivedTotalIds.has(fieldId))
        return refuse(
          '$.formulaRules',
          rule.ruleId,
          'Validate the operands of a derived value, not the derived value.',
        );
  // Nothing offers a derived value for entry.
  for (const surface of v6.surfaces) {
    const editor =
      'documentEditor' in surface ? surface.documentEditor : undefined;
    for (const value of editor?.createValues ?? [])
      if (derivedTargets.has(String(value.fieldId)))
        return refuse(
          '$.surfaces',
          String(value.fieldId),
          'A derived value is not a create value.',
        );
    const composition =
      'composition' in surface ? surface.composition : undefined;
    for (const action of composition?.actions ?? [])
      for (const step of action.steps)
        for (const binding of step.bindings)
          if (binding.path.some((segment) => derivedTargets.has(segment)))
            return refuse(
              '$.surfaces',
              String(action.actionId),
              'A derived value is not a composition input.',
            );
  }

  // Rollups (G13: aggregates -- count, sum, min or max over a record's
  // lines or the records that link to it, filtered and windowed).
  const rollups = new Map<string, CompiledRollup[]>();
  const rollupTypes = new Map<string, Typed & { readonly entityId: string }>();
  const totalTypes = new Map<string, DisplayDecimalType>();
  const totalled = new Map<string, CompiledTotalledRelation[]>();
  // G13: child transitions lock the parent under a widened aggregate.
  const transitionLocked = new Map<string, CompiledTotalledRelation[]>();
  let filteredAggregates = false;
  let nestedAggregates = false;
  let timeAggregates = false;
  let madeAggregates = false;
  let bookedTimes = false;
  let lineTimeAggregates = false;
  const declaredIds = new Set<string>([
    ...v6.fields.map((field) => field.fieldId),
    ...(v6.calculatedDisplayFields ?? []).map((field) => field.fieldId),
  ]);
  const dateTimeFieldIds = new Set(
    (
      (v6 as { dateTimeFields?: readonly { fieldId: string }[] })
        .dateTimeFields ?? []
    ).map(({ fieldId }) => fieldId),
  );
  const fieldsOfEntity = (entityId: string) =>
    new Map(
      v6.fields
        .filter(
          (field) =>
            field.entity.targetId === entityId &&
            field.lifecycle === 'active' &&
            (field.classification === 'public' ||
              field.classification === 'internal'),
        )
        .map((field) => [field.fieldId, field]),
    );
  // ROLLUPS-S1: a total of totals binds after every plain total, so its
  // inner total is found whatever the IDs' sort order (normalize sorts).
  const readsTotal = (declaration: RollupDeclaration) =>
    declaration.aggregandFieldId !== undefined &&
    rollupFields.has(declaration.aggregandFieldId);
  const exposedTotals = new Map<
    string,
    { readonly headerId: string; readonly relationId: string }
  >();
  for (const declaration of [
    ...declarations.rollups.filter((entry) => !readsTotal(entry)),
    ...declarations.rollups.filter(readsTotal),
  ]) {
    const path = '$.rollups';
    const id = declaration.fieldId;
    if (declaredIds.has(id))
      return refuse(
        path,
        id,
        'A total has its own field ID, used by nothing else.',
      );
    declaredIds.add(id);
    if (declaration.materialize === 'stored')
      return refuse(
        path,
        id,
        'A stored total is not available yet: slice 1 computes a total on read (ADR-0094, plan §5.11 step 4).',
      );
    if (!activeEntity(declaration.entityId))
      return refuse(path, id, 'A total belongs to an active record type.');
    // MADE-PLAN-1: what this record's own button made, in place of a relation.
    if (declaration.source?.kind === MADE_TOTAL_SOURCE) {
      const bound = bindMadeTotal(v6, declaration, derivedTargets);
      if (typeof bound === 'string') return refuse(path, id, bound);
      const frozen = requireFrozenCurrency(path, id, bound.type.binding, false);
      if (frozen) return frozen;
      madeAggregates = true;
      rollupTypes.set(id, { entityId: declaration.entityId, ...bound.type });
      totalTypes.set(id, bound.type);
      rollups.set(declaration.entityId, [
        ...(rollups.get(declaration.entityId) ?? []),
        bound.total,
      ]);
      continue;
    }
    // FACTS-OF-DATES-1: the time of the record's own booking in one role.
    if (declaration.source?.kind === BOOKED_TIME_SOURCE) {
      const { slotId, count } = declaration.source;
      if (
        declaration.relationId !== undefined ||
        declaration.aggregandFieldId !== undefined ||
        declaration.filter !== undefined ||
        declaration.window !== undefined ||
        declaration.scale !== undefined ||
        declaration.operator !== 'sum'
      )
        return refuse(path, id, BOOKED_TIME_SENTENCES.shape);
      const read = bookedTimeRoles(v6, declaration.entityId).find(
        (one) => one.slotId === slotId,
      );
      if (!read)
        return refuse(
          path,
          id,
          BOOKED_TIME_SENTENCES.none(
            String(
              entities.get(declaration.entityId)?.label ?? declaration.entityId,
            ),
          ),
        );
      if (
        !v6.queries.some(
          (query) =>
            query.sourceEntity.targetId === declaration.entityId &&
            readsRollups(query),
        )
      )
        return refuse(
          path,
          id,
          'A total is read by an active direct get of its record type.',
        );
      const whole: Typed = {
        precision: BOOKED_TIME_DIGITS,
        scale: 0,
        currency: null,
        unit: null,
        binding: null,
      };
      bookedTimes = true;
      rollupTypes.set(id, { entityId: declaration.entityId, ...whole });
      totalTypes.set(id, whole);
      rollups.set(declaration.entityId, [
        ...(rollups.get(declaration.entityId) ?? []),
        Object.freeze({
          fieldId: id,
          lineEntityId: declaration.entityId,
          relationId: slotId,
          precision: whole.precision,
          scale: 0,
          lineQueryId: read.queryId,
          source: BOOKED_TIME_SOURCE,
          booked: count,
          timePermissionId: read.permissionId,
        }),
      ]);
      continue;
    }
    // TIME-TOTALS-1: the time clocked on the record itself, in place of a
    // relation. Hours (sum) or entries (count), read in SQL under the Time
    // list's permission; it reads no field, so it takes no filter or window.
    if (
      declaration.source !== undefined ||
      declaration.relationId === undefined ||
      declaration.scale !== undefined
    ) {
      if (
        declaration.source?.kind !== TIME_TOTAL_SOURCE ||
        declaration.relationId !== undefined
      )
        return refuse(path, id, TIME_TOTAL_SENTENCES.source);
      if (
        declaration.aggregandFieldId !== undefined ||
        declaration.filter !== undefined ||
        declaration.window !== undefined ||
        (declaration.operator === 'count' && declaration.scale !== undefined)
      )
        return refuse(path, id, TIME_TOTAL_SENTENCES.shape);
      if (declaration.operator !== 'sum' && declaration.operator !== 'count')
        return refuse(path, id, TIME_TOTAL_SENTENCES.operator);
      const read = timeTotalRead(v6, declaration.entityId);
      if (!read)
        return refuse(
          path,
          id,
          TIME_TOTAL_SENTENCES.noClock(
            String(
              entities.get(declaration.entityId)?.label ?? declaration.entityId,
            ),
          ),
        );
      if (
        !v6.queries.some(
          (query) =>
            query.sourceEntity.targetId === declaration.entityId &&
            readsRollups(query),
        )
      )
        return refuse(
          path,
          id,
          'A total is read by an active direct get of its record type.',
        );
      const count = declaration.operator === 'count';
      const timeScale = count
        ? 0
        : (declaration.scale ?? DEFAULT_TIME_TOTAL_SCALE);
      const timeType: Typed = {
        precision: TIME_TOTAL_WHOLE_DIGITS + timeScale,
        scale: timeScale,
        currency: null,
        unit: null,
        binding: null,
      };
      timeAggregates = true;
      rollupTypes.set(id, { entityId: declaration.entityId, ...timeType });
      totalTypes.set(id, timeType);
      const list = rollups.get(declaration.entityId) ?? [];
      list.push(
        Object.freeze({
          fieldId: id,
          lineEntityId: declaration.entityId,
          relationId: read.blockId,
          precision: timeType.precision,
          scale: timeScale,
          lineQueryId: read.queryId,
          ...(count ? { operator: 'count' as const } : {}),
          source: TIME_TOTAL_SOURCE,
          timePermissionId: read.permissionId,
        }),
      );
      rollups.set(declaration.entityId, list);
      continue;
    }
    const relationId = declaration.relationId;
    const shape = aggregateShape(v6, declaration);
    if ('status' in shape) return refuse(path, id, shape.message);
    if (shape.widened) filteredAggregates = true;
    const lineEntityId = shape.childEntityId;
    // G16-LINKED-READS-S2 fix round (finding 2): a total of a value that
    // shows a header field (or of such a total) shows it to whoever reads
    // the record it is on; only that header, through its own lines, is read
    // by the readers the proof already holds to the header read.
    const shown =
      declaration.aggregandFieldId === undefined
        ? undefined
        : (headerExposed.get(declaration.aggregandFieldId) ??
          exposedTotals.get(declaration.aggregandFieldId));
    if (shown) {
      if (
        declaration.relationId !== shown.relationId ||
        declaration.entityId !== shown.headerId
      ) {
        const header = String(entities.get(shown.headerId)?.label);
        return refuse(
          path,
          id,
          `A total of a value that shows ${header}'s numbers can only be shown on ${header}, over its own lines.`,
        );
      }
      exposedTotals.set(id, shown);
    }
    // LOOKUP-KEEP-1: a total of values that started from a linked record, or
    // of what is worked out from them, may stand on any record whose readers
    // may all read what they started from.
    const startedFrom =
      declaration.aggregandFieldId === undefined || shown
        ? undefined
        : (exposedSources.get(declaration.aggregandFieldId) ??
          startShows.get(declaration.aggregandFieldId));
    for (const [sourceId, ownerId] of startedFrom ?? []) {
      const problem = exposureRefusal(
        declaration.entityId,
        fieldOf(lineEntityId, declaration.aggregandFieldId!)!,
        fields.get(sourceId)!,
        entities.get(ownerId)!,
        true,
      );
      if (problem) return refuse(path, id, problem);
    }
    if (startedFrom) startShows.set(id, startedFrom);
    const lineEntity = entities.get(lineEntityId);
    if (!lineEntity || lineEntity.lifecycle !== 'active')
      return refuse(
        path,
        id,
        'The lines of a total are an active record type.',
      );
    const ownership = (entity: unknown) =>
      (entity as { companyOwnership?: string }).companyOwnership ?? null;
    if (ownership(entities.get(declaration.entityId)) !== ownership(lineEntity))
      return refuse(
        path,
        id,
        'A record and the lines it totals have the same company ownership.',
      );
    const operator = declaration.operator;
    let precision: number;
    let resultType: Typed;
    let aggregandId: string | undefined;
    let aggregandTotal: CompiledRollup | undefined;
    if (operator === 'count') {
      if (declaration.aggregandFieldId !== undefined)
        return refuse(
          path,
          id,
          'A count counts lines; it names no field to sum.',
        );
      precision = String(declaration.maximumLines).length;
      resultType = {
        precision,
        scale: 0,
        currency: null,
        unit: null,
        binding: null,
      };
    } else if (
      declaration.aggregandFieldId !== undefined &&
      rollupFields.has(declaration.aggregandFieldId) &&
      !fieldOf(lineEntityId, declaration.aggregandFieldId)
    ) {
      // ROLLUPS-S1: a total of the counted records' own total (a project
      // adds its phases' material cost), computed on read, one level deep.
      const inner = rollups
        .get(lineEntityId)
        ?.find((entry) => entry.fieldId === declaration.aggregandFieldId);
      const innerType = rollupTypes.get(declaration.aggregandFieldId);
      if (!inner || !innerType || innerType.entityId !== lineEntityId)
        return refuse(
          path,
          id,
          'A total of totals reads a total of the records it counts.',
        );
      // Its window's ends are the child's own dates, which neither list
      // that authorizes the total selects: a reader could learn them.
      if (inner.window)
        return refuse(
          path,
          id,
          'A total of totals reads an inner total without a date window.',
        );
      if (inner.source === BOOKED_TIME_SOURCE)
        return refuse(path, id, BOOKED_TIME_SENTENCES.nested);
      if (inner.source === MADE_TOTAL_SOURCE)
        return refuse(path, id, MADE_TOTAL_SENTENCES.nested);
      if (inner.aggregandTotal)
        return refuse(
          path,
          id,
          'A total of totals reads a total of plain lines or records, one level deep.',
        );
      // TIME-TOTALS-1: a roll-up of clocked time adds its records' seconds
      // and divides once; a smallest or largest would compare rounded hours.
      if (inner.source === TIME_TOTAL_SOURCE && operator !== 'sum')
        return refuse(path, id, TIME_TOTAL_SENTENCES.rollupOperator);
      if (
        typeof innerType.currency === 'string' &&
        innerType.currency.startsWith('stored:')
      )
        return refuse(
          path,
          id,
          'A total of totals adds fixed-currency amounts only.',
        );
      // LINE-HOST-1: a line can carry a clock, so its hours may be added on
      // its record; no other total stands on a line.
      if (shape.source !== 'link' && inner.source !== TIME_TOTAL_SOURCE)
        return refuse(
          path,
          id,
          'A total of totals reads the records that link to it; lines have no totals of their own.',
        );
      // Cost: each counted record runs its own inner total, so one read
      // visits up to outer x inner lines. Refuse a product past the ceiling.
      const innerMaximum =
        totalled
          .get(inner.lineEntityId)
          ?.find((entry) => entry.relationId === inner.relationId)
          ?.maximumLines ?? 1;
      if (declaration.maximumLines * innerMaximum > NESTED_LINE_CEILING)
        return refuse(
          path,
          id,
          `A total of totals may read at most ${String(NESTED_LINE_CEILING)} lines in all (its records times each record's lines): lower the maximum lines of this total or of the total it adds.`,
        );
      nestedAggregates = true;
      if (shape.source !== 'link') lineTimeAggregates = true;
      aggregandTotal = inner;
      precision =
        operator === 'sum'
          ? innerType.precision + String(declaration.maximumLines).length
          : innerType.precision;
      resultType = {
        precision,
        scale: innerType.scale,
        currency: innerType.currency,
        unit: innerType.unit,
        binding: innerType.binding,
      };
    } else {
      const aggregand =
        declaration.aggregandFieldId === undefined
          ? undefined
          : fieldOf(lineEntityId, declaration.aggregandFieldId);
      const aggregandType = aggregand && decimalTypeOf(v6, aggregand);
      if (
        !aggregand ||
        !aggregandType ||
        (!derivedTargets.has(aggregand.fieldId) &&
          aggregand.presence !== 'required')
      )
        return refuse(
          path,
          id,
          operator === 'sum'
            ? 'A total sums a derived value or a required stored decimal of its lines.'
            : 'A smallest or largest value reads a derived value or a required stored decimal of its lines.',
        );
      aggregandId = aggregand.fieldId;
      const stored = storedBindingField(aggregandType.binding);
      if (
        stored &&
        (stored.via.length !== 1 ||
          stored.via[0] !== declaration.relationId ||
          fields.get(stored.fieldId)?.entity.targetId !== declaration.entityId)
      )
        return refuse(
          path,
          id,
          "A total's amounts read their currency from a field of the totalled record, through the totalled relation.",
        );
      const frozen = requireFrozenCurrency(
        path,
        id,
        aggregandType.binding,
        false,
      );
      if (frozen) return frozen;
      precision =
        operator === 'sum'
          ? aggregandType.precision + String(declaration.maximumLines).length
          : aggregandType.precision;
      // At the header, a total's currency is the header field its lines read.
      const headerCurrency = stored
        ? `stored:${stored.fieldId}`
        : aggregandType.currency;
      resultType = {
        precision,
        scale: aggregandType.scale,
        currency: headerCurrency,
        unit: aggregandType.unit,
        binding: headerCurrency,
      };
    }
    if (precision > MAXIMUM_ROLLUP_PRECISION)
      return refuse(
        path,
        id,
        'A total holds at most 38 digits: lower the line maximum or the amount precision.',
      );
    if (
      !v6.queries.some(
        (query) =>
          query.sourceEntity.targetId === declaration.entityId &&
          readsRollups(query),
      )
    )
      return refuse(
        path,
        id,
        'A total is read by an active direct get of its record type.',
      );
    // G13: the filter and the window, over the children's own fields.
    const childFields = fieldsOfEntity(lineEntityId);
    let filter: CompiledAggregateFilter | undefined;
    if (declaration.filter) {
      const bound = bindAggregateFilter(
        declaration.filter,
        childFields,
        dateTimeFieldIds,
        (field) => formulaFieldType(field, v6),
        aggregateStageField(v6, lineEntityId, declaration.label),
      );
      if (bound.status === 'refused') return refuse(path, id, bound.message);
      filter = bound.filter;
    }
    let window: CompiledAggregateWindow | undefined;
    if (declaration.window) {
      const bound = bindAggregateWindow(
        declaration.window,
        childFields,
        fieldsOfEntity(declaration.entityId),
        dateTimeFieldIds,
      );
      if (bound.status === 'refused') return refuse(path, id, bound.message);
      window = bound.window;
      // Every get that carries the aggregate selects its window's ends.
      const ends = [window.from?.fieldId, window.to?.fieldId].filter(
        (end): end is string => end !== undefined,
      );
      if (
        !v6.queries
          .filter(
            (query) =>
              query.sourceEntity.targetId === declaration.entityId &&
              readsRollups(query),
          )
          .every((query) =>
            ends.every(
              (end) =>
                'selections' in query &&
                query.selections.some(
                  (selection) => selection.field.targetId === end,
                ),
            ),
          )
      )
        return refuse(
          path,
          id,
          'Every get that reads a windowed total selects the dates its window runs between.',
        );
    }
    // The total counts every live line that passes its filter and window, so
    // the query that authorizes it must show every live line and every field
    // it reads (owner Q4; G13: the filter and window fields too).
    const lineQuery = aggregateReadQuery(
      v6,
      lineEntityId,
      aggregateChildFieldIds(declaration).filter(
        (fieldId) => fieldId !== aggregandTotal?.fieldId,
      ),
    );
    if ('status' in lineQuery) return refuse(path, id, lineQuery.message);
    const lineQueryId = lineQuery.queryId;
    const relations = totalled.get(lineEntityId) ?? [];
    const prior = relations.find((entry) => entry.relationId === relationId);
    if (prior && prior.maximumLines !== declaration.maximumLines)
      return refuse(
        path,
        id,
        'Every total over one relation declares the same line maximum.',
      );
    if (!prior) {
      relations.push(
        Object.freeze({
          relationId: relationId,
          maximumLines: declaration.maximumLines,
        }),
      );
      totalled.set(lineEntityId, relations);
    }
    // G13: a child's state move can change a filtered count, so a child
    // transition takes the parent lock too (a widened aggregate only, so
    // slice-1 releases keep their bytes).
    if (shape.widened) {
      const locked = transitionLocked.get(lineEntityId) ?? [];
      if (!locked.some((entry) => entry.relationId === relationId))
        locked.push(
          Object.freeze({
            relationId: relationId,
            maximumLines: declaration.maximumLines,
          }),
        );
      transitionLocked.set(lineEntityId, locked);
    }
    // A record template creates at most 100 members plus 100 entered lines
    // (record-template-content.ts; the create's templateLines). Template
    // content is tenant data, so the compiler refuses on that bound.
    const templated = v6.surfaces.some(
      (surface) =>
        'recordTemplateBinding' in surface &&
        surface.recordTemplateBinding !== undefined &&
        (
          surface.recordTemplateBinding as {
            body?: { parentRelationId?: string };
          }
        ).body?.parentRelationId === relationId,
    );
    if (templated && declaration.maximumLines < 200)
      return refuse(
        path,
        id,
        'A record template can create up to 200 lines, more than this line maximum.',
      );
    rollupTypes.set(id, { entityId: declaration.entityId, ...resultType });
    totalTypes.set(id, resultType);
    const list = rollups.get(declaration.entityId) ?? [];
    list.push(
      Object.freeze({
        fieldId: id,
        lineEntityId,
        relationId: relationId,
        ...(aggregandId !== undefined ? { aggregandFieldId: aggregandId } : {}),
        ...(aggregandTotal ? { aggregandTotal } : {}),
        ...(aggregandTotal?.source === TIME_TOTAL_SOURCE
          ? { maximumLines: declaration.maximumLines }
          : {}),
        precision,
        scale: resultType.scale,
        lineQueryId,
        ...(operator !== 'sum' ? { operator } : {}),
        ...(shape.source === 'link' ? { source: 'link' as const } : {}),
        ...(filter ? { filter } : {}),
        ...(window ? { window } : {}),
      }),
    );
    rollups.set(declaration.entityId, list);
  }
  // X12: derived totals, computed on read from a header's totals, its
  // stored decimals and its other derived totals.
  const derivedTotalDeclarations = new Map(
    declarations.derivedTotals.map((d) => [d.fieldId, d]),
  );
  const derivedTotalsByEntity = new Map<string, CompiledDerivedTotal[]>();
  for (const declaration of declarations.derivedTotals) {
    const path = '$.derivedTotals';
    const id = declaration.fieldId;
    if (declaredIds.has(declaration.fieldId))
      return refuse(
        path,
        id,
        'A derived total has its own field ID, used by nothing else.',
      );
    declaredIds.add(id);
    if (!activeEntity(declaration.entityId))
      return refuse(
        path,
        id,
        'A derived total belongs to an active record type.',
      );
    if (declaration.scale > declaration.precision)
      return refuse(
        path,
        id,
        'A derived total keeps at most as many decimal places as digits.',
      );
    if (MAXIMUM_DERIVED_DEPTH + 1 <= termDepth(declaration.expression))
      return refuse(path, id, 'Nest a derivation at most four levels deep.');
    const operands = termFields(declaration.expression);
    if (operands.has(id))
      return refuse(
        path,
        id,
        `A derived total cannot read itself: ${id} -> ${id}.`,
      );
    if (
      // FORMULAS-1: a value about the day somebody looks, or one that is no
      // number, stands without a total.
      declaration.gives === undefined &&
      !termReadsToday(declaration.expression) &&
      ![...operands].some(
        (operand) =>
          rollupTypes.get(operand)?.entityId === declaration.entityId ||
          derivedTotalDeclarations.get(operand)?.entityId ===
            declaration.entityId,
      )
    )
      return refuse(
        path,
        id,
        'A derived total reads a total or another derived total; a value of stored fields alone is a derived value.',
      );
    const gets = v6.queries.filter(
      (query) =>
        query.sourceEntity.targetId === declaration.entityId &&
        readsRollups(query),
    );
    // Each operand's type; null with a refusal message when it is none.
    const derivedTotalTypes = new Map<string, DisplayDecimalType | null>();
    const operandType = (
      fieldId: string,
      seen: ReadonlySet<string>,
    ): DisplayDecimalType | string => {
      const rollup = rollupTypes.get(fieldId);
      if (rollup && rollup.entityId === declaration.entityId) return rollup;
      const other = derivedTotalDeclarations.get(fieldId);
      if (other && other.entityId === declaration.entityId) {
        // A cycle is refused by name below; here it has no type.
        if (seen.has(fieldId)) return 'cycle';
        const result = expressionType(other, new Set([...seen, fieldId]));
        return typeof result === 'string'
          ? result
          : {
              precision: other.precision,
              scale: other.scale,
              currency: result.currency,
              unit: result.unit,
            };
      }
      if (other?.gives !== undefined) return `“${other.label}” is no number.`;
      const field = fieldOf(declaration.entityId, fieldId);
      const type = field && decimalTypeOf(v6, field);
      if (!type)
        return 'An operand of a derived total is a total, a derived total or a decimal, money or quantity field of the same record with a declared currency.';
      return selectedByGets(fieldId) ?? type;
    };
    const selectedByGets = (fieldId: string): string | null =>
      gets.every(
        (query) =>
          'selections' in query &&
          query.selections.some(
            (selection) => selection.field.targetId === fieldId,
          ),
      )
        ? null
        : 'Every get that reads a derived total selects the stored fields it reads.';
    // FORMULAS-1: a value of text, yes/no or a date may be read by the next.
    const shownKind = (fieldId: string): FormulaType | string => {
      const other = derivedTotalDeclarations.get(fieldId);
      if (other?.entityId === declaration.entityId && other.gives)
        return { kind: other.gives };
      const field = fieldOf(declaration.entityId, fieldId);
      const held = field && (temporalTypeOf(field) ?? heldKind(field));
      return held
        ? (selectedByGets(fieldId) ?? held)
        : 'A formula reads a field of the same record.';
    };
    const shownDate = (term: DerivedTerm): FormulaType | string => {
      if (term.kind === 'field') {
        const held = shownKind(term.fieldId);
        return typeof held === 'string' ||
          held.kind === 'date' ||
          held.kind === 'dateTime'
          ? held
          : 'A duration or a moved date reads a date or date-time field of the same record.';
      }
      if (term.kind === 'path') return LOOKS_AT_ITSELF;
      if (term.kind !== 'shift') return shownTyper.kindOf(term);
      const from = shownDate(term.from);
      const amount = shownTyper.kindOf(term.amount);
      if (typeof from === 'string') return from;
      if (typeof amount === 'string') return amount;
      if (
        amount.kind !== 'number' ||
        amount.type.scale !== 0 ||
        amount.type.currency ||
        amount.type.unit
      )
        return 'Move a date by a whole number: a whole-number field or literal, with no currency or unit.';
      return from.kind === 'date' && term.unit === 'days'
        ? from
        : 'A value worked out at the look moves a date by whole days.';
    };
    const shownTyper = formulaTyper({
      today: null,
      number: (term) => {
        const type = shownNumber(term);
        return typeof type === 'string' ? type : { kind: 'number', type };
      },
      moved: shownDate,
      held: (term) =>
        term.kind === 'path' ? LOOKS_AT_ITSELF : shownKind(term.fieldId),
    });
    let shownNumber: (term: DerivedTerm) => DisplayDecimalType | string = () =>
      'Invalid derivation.';
    const expressionType = (
      owner: DerivedTotalDeclaration,
      seen: ReadonlySet<string>,
    ): DisplayDecimalType | string => {
      // A part of a formula that gives no number has no ID of its own.
      const cached = owner.fieldId
        ? derivedTotalTypes.get(owner.fieldId)
        : undefined;
      if (cached) return cached;
      const walk = (term: DerivedTerm): DisplayDecimalType | string => {
        if (term.kind === 'decimalLiteral') return literalType(term.value);
        // FORMULAS-1: a function, cases or a field that is no number.
        if (isFormulaTerm(term) || (term.kind === 'field' && term.as)) {
          const type = shownTyper.kindOf(term);
          return typeof type === 'string'
            ? type
            : type.kind === 'number'
              ? type.type
              : NOT_A_NUMBER[type.kind];
        }
        if (
          (term.kind === 'duration' ||
            term.kind === 'dayCount' ||
            term.kind === 'calendarCount') &&
          termUsesFunctions(owner.expression)
        ) {
          const from = shownDate(term.from);
          const to = shownDate(term.to);
          if (typeof from === 'string') return from;
          if (typeof to === 'string') return to;
          if (
            from.kind !== 'date' ||
            to.kind !== 'date' ||
            (term.kind === 'duration' && term.unit !== 'days')
          )
            return 'A value worked out at the look counts between two dates, in days.';
          return term.kind === 'duration'
            ? {
                precision: DURATION_INTEGER_DIGITS.days + term.scale,
                scale: term.scale,
                currency: null,
                unit: null,
              }
            : DAY_COUNT_TYPE;
        }
        if (
          term.kind === 'duration' ||
          term.kind === 'shift' ||
          term.kind === 'dayCount' ||
          term.kind === 'calendarCount'
        )
          return 'A derived total reads totals and numbers; compute a duration or a moved date as a stored derived value of the record.';
        // UNIVERSAL-CALCULATIONS-1: the same calculation terms as a value.
        if (
          term.kind === 'least' ||
          term.kind === 'greatest' ||
          term.kind === 'round' ||
          term.kind === 'conditional'
        ) {
          let failed: string | null = null;
          const result = calculationType(
            term,
            (inner) => {
              if (failed) return null;
              const typed = walk(inner);
              if (typeof typed === 'string') {
                failed = typed;
                return null;
              }
              return typed;
            },
            shownTyper.condition,
          );
          return failed ?? result ?? 'Invalid derivation.';
        }
        if (term.kind === 'field') return operandType(term.fieldId, seen);
        if (term.kind === 'path') return LOOKS_AT_ITSELF;
        const left = walk(term.left);
        if (typeof left === 'string') return left;
        const right = walk(term.right);
        if (typeof right === 'string') return right;
        return arithmeticType(
          term as Extract<DerivedTerm, { kind: 'arithmetic' }>,
          left,
          right,
        );
      };
      const before = shownNumber;
      shownNumber = walk;
      const result = walk(owner.expression);
      shownNumber = before;
      if (typeof result !== 'string' && owner.fieldId) {
        derivedTotalTypes.set(owner.fieldId, result);
        totalTypes.set(owner.fieldId, result);
      }
      return result;
    };
    shownNumber = (term) =>
      expressionType(
        { ...declaration, expression: term, fieldId: '' },
        new Set([id]),
      );
    if (declaration.gives !== undefined) {
      const type = shownTyper.kindOf(declaration.expression);
      if (typeof type === 'string' && type !== 'cycle')
        return refuse(path, id, type);
      if (
        typeof type !== 'string' &&
        (type.kind === 'choice' ? 'text' : type.kind) !== declaration.gives
      )
        return refuse(
          path,
          id,
          `This formula gives ${{ number: 'a number', text: 'a text', yesNo: 'a yes/no', date: 'a date', dateTime: 'a date with a time', choice: 'a choice' }[type.kind]}, not ${{ text: 'a text', yesNo: 'a yes/no', date: 'a date' }[declaration.gives]}.`,
        );
      if (typeof type !== 'string' && type.kind === 'choice')
        return refuse(path, id, CHOICE_IN_TEXT);
    }
    const resultType =
      declaration.gives === undefined
        ? expressionType(declaration, new Set([id]))
        : 'cycle';
    if (typeof resultType === 'string' && resultType !== 'cycle')
      return refuse(path, id, resultType);
    // UNIVERSAL-CALCULATIONS-1 fix round (L1): a derived total is stored at
    // its own places; a finer explicit rounding would be rounded twice.
    // FORMULAS-1: a text, a yes/no or a date has no places to round to.
    if (
      declaration.gives === undefined &&
      someTerm(
        declaration.expression,
        (term) => term.kind === 'round' && term.scale > declaration.scale,
      )
    )
      return refuse(
        path,
        id,
        `A rounding is applied once: round to no more than the ${String(declaration.scale)} decimal places of the value it fills.`,
      );
    if (roundsAQuotientTwice(declaration.expression, wholeNumber(shownTyper)))
      return refuse(path, id, ROUNDED_QUOTIENT_SENTENCE);
    const nestedFine = nestedQuotientTooFine(
      declaration.expression,
      declaration.scale,
    );
    if (nestedFine !== null)
      return refuse(
        path,
        id,
        `A division is rounded once: a division inside a larger expression keeps no more than ${String(nestedFine)} decimal places here (the value's places plus the power of ten it is multiplied by).`,
      );
    if (
      declaration.expression.kind === 'arithmetic' &&
      declaration.expression.operator === 'divide' &&
      (declaration.expression.scale ?? 0) > declaration.scale
    )
      return refuse(
        path,
        id,
        `A division is rounded once: declare its scale no finer than the value it fills (${String(declaration.scale)} decimal places).`,
      );
    const totalRoutedTwice = fieldsReadByManyRoutes(declaration.expression);
    let absentAs: Record<string, string> | undefined;
    for (const entry of declaration.absentAs ?? []) {
      if (
        operands.has(entry.fieldId) === false ||
        absentAs?.[entry.fieldId] !== undefined
      )
        return refuse(
          path,
          id,
          'An absence default names one operand of this derivation once.',
        );
      if (totalRoutedTwice.has(entry.fieldId))
        return refuse(
          path,
          id,
          'An absence default names an operand read through one route; this field is read through more than one link.',
        );
      // X12 fix round: a total is absent only when a live line has no amount
      // (or it is withheld), never a number; a default would turn that into
      // a partial sum.
      if (
        rollupTypes.get(entry.fieldId)?.entityId === declaration.entityId ||
        derivedTotalDeclarations.get(entry.fieldId)?.entityId ===
          declaration.entityId
      )
        return refuse(
          path,
          id,
          'An absence default cannot name a total or a derived total: an absent total stays absent, it never counts as a number.',
        );
      (absentAs ??= {})[entry.fieldId] = entry.value;
    }
    const list = derivedTotalsByEntity.get(declaration.entityId) ?? [];
    list.push(
      Object.freeze({
        fieldId: id,
        precision: declaration.precision,
        scale: declaration.scale,
        rounding: 'halfAwayFromZero',
        expression: declaration.expression,
        ...(absentAs ? { absentAs: Object.freeze(absentAs) } : {}),
        ...(declaration.gives ? { valueType: declaration.gives } : {}),
      }),
    );
    derivedTotalsByEntity.set(declaration.entityId, list);
  }
  const derivedTotals = new Map<string, readonly CompiledDerivedTotal[]>();
  for (const [entityId, list] of derivedTotalsByEntity) {
    const order = evaluationOrder(list, (entry) =>
      termFields(entry.expression),
    );
    if (order.status === 'cycle')
      return refuse(
        '$.derivedTotals',
        order.cycle[0]!,
        `Derived totals cannot read each other in a circle: ${order.cycle.join(' -> ')}.`,
      );
    derivedTotals.set(entityId, Object.freeze([...order.order]));
  }

  const sortById = <T extends { fieldId: string }>(map: Map<string, T[]>) =>
    new Map(
      [...map].map(([key, list]) => [
        key,
        Object.freeze(
          [...list].sort((a, b) =>
            a.fieldId < b.fieldId ? -1 : a.fieldId > b.fieldId ? 1 : 0,
          ),
        ),
      ]),
    );
  // G16-LINKED-READS-S2 (amendment 1): a line that reads its header locks
  // it on every write and counts its live lines, as a totalled line does;
  // the bound is the relation's declared maximum (a total's), else 1,000.
  const headerDependents = new Map<string, CompiledHeaderDependent[]>();
  for (const [headerId, byLine] of [...headerReads].sort(([a], [b]) =>
    a < b ? -1 : a > b ? 1 : 0,
  )) {
    const list: CompiledHeaderDependent[] = [];
    for (const [key, fieldIds] of [...byLine].sort(([a], [b]) =>
      a < b ? -1 : a > b ? 1 : 0,
    )) {
      const [lineEntityId = '', relationId = ''] = key.split(' ');
      list.push(
        Object.freeze({
          lineEntityId,
          relationId,
          fieldIds: Object.freeze([...fieldIds].sort()),
        }),
      );
      const relations = totalled.get(lineEntityId) ?? [];
      if (!relations.some((entry) => entry.relationId === relationId))
        totalled.set(lineEntityId, [
          ...relations,
          Object.freeze({ relationId, maximumLines: DEFAULT_MAXIMUM_LINES }),
        ]);
    }
    headerDependents.set(headerId, list);
  }
  // UNIVERSAL-CALCULATIONS-2 ruling 3: each stored formula reading a total
  // carries the bound total (its SQL plan at runtime), typed as it was read;
  // a line never reads such a value through its header (the line write that
  // refreshes it would re-derive the line writing it).
  for (const [entityId, list] of derived) {
    let changedList = false;
    const attached = list.map((field) => {
      const reads = totalReads.get(field.fieldId);
      if (!reads) return field;
      const totals: CompiledRollup[] = [];
      for (const totalId of reads) {
        const total = rollups
          .get(entityId)
          ?.find((entry) => entry.fieldId === totalId);
        const bound = rollupTypes.get(totalId);
        const assumed = provisionalTotals.get(totalId);
        if (
          !total ||
          !bound ||
          !assumed ||
          bound.scale !== assumed.scale ||
          bound.currency !== assumed.currency ||
          bound.unit !== assumed.unit ||
          bound.precision > assumed.precision
        )
          return null;
        totals.push(total);
      }
      changedList = true;
      return Object.freeze({ ...field, totals: Object.freeze(totals) });
    });
    if (attached.some((field) => field === null))
      return refuse(
        '$.derivedDecimals',
        entityId,
        'A stored value reads a total of a number its lines store; compute it as a derived total of the record instead.',
      );
    if (changedList) derived.set(entityId, attached as CompiledDerivedField[]);
  }
  // Fix round 3 (1c): nor a header value derived from such a value through
  // the header's own chain (the refresh rewrites it with no line re-derive).
  const fromTotals = new Set(totalReads.keys());
  for (let grew = fromTotals.size > 0; grew;) {
    grew = false;
    for (const declaration of declarations.derived)
      if (
        !fromTotals.has(declaration.fieldId) &&
        [...termFields(declaration.expression)].some((operand) =>
          fromTotals.has(operand),
        )
      ) {
        fromTotals.add(declaration.fieldId);
        grew = true;
      }
  }
  // CALCULATIONS-JOINT-1 (orchestrator ruling): nor does a stored value read
  // a total of the record's lines (itself, or through a value of the record
  // computed from one) together with a linked record's value. A line write
  // recalculates it with the linked record as it is now, beside the copies
  // the record's last save stored. The record's own operands only
  // (`termOperandKeys`): another record's total read through a link is a
  // linked value, not a total of these lines.
  const ownFromTotals = new Set(totalReads.keys());
  for (let grew = ownFromTotals.size > 0; grew;) {
    grew = false;
    for (const declaration of declarations.derived)
      if (
        !ownFromTotals.has(declaration.fieldId) &&
        [...termOperandKeys(declaration.expression)].some((operand) =>
          ownFromTotals.has(operand),
        )
      ) {
        ownFromTotals.add(declaration.fieldId);
        grew = true;
      }
  }
  for (const declaration of declarations.derived)
    if (
      ownFromTotals.has(declaration.fieldId) &&
      termHeaderReads(declaration.expression).some((read) =>
        v6.relations.some(
          (relation) =>
            relation.relationId === read.relationId &&
            relation.ownership === 'reference',
        ),
      )
    )
      return refuse(
        '$.derivedDecimals',
        declaration.fieldId,
        `${String(fields.get(declaration.fieldId)?.label ?? declaration.fieldId)} cannot be calculated from a total of this record's lines and a linked record's value together: adding or changing a line updates the total, but the linked value is only read again when the record is saved. Read the linked value into its own field first, then use that field.`,
      );
  for (const [headerId, byLine] of headerReads)
    for (const fieldIds of byLine.values())
      for (const fieldId of fieldIds)
        if (fromTotals.has(fieldId))
          return refuse(
            '$.derivedDecimals',
            fieldId,
            `A line cannot read a value of ${String(entities.get(headerId)?.label ?? headerId)} computed from its own lines; show it as a column instead.`,
          );
  return {
    status: 'bound',
    binding: {
      ...(headerDependents.size
        ? {
            headerDependents: headerDependents as ReadonlyMap<
              string,
              readonly CompiledHeaderDependent[]
            >,
          }
        : {}),
      // X12: in evaluation order (field-ID order when nothing chains).
      resolved,
      derived: new Map(
        [...derived].map(([key, list]) => [key, Object.freeze([...list])]),
      ),
      totalled: new Map(
        [...totalled].map(([key, list]) => [
          key,
          Object.freeze(
            [...list].sort((a, b) =>
              a.relationId < b.relationId
                ? -1
                : a.relationId > b.relationId
                  ? 1
                  : 0,
            ),
          ),
        ]),
      ),
      rollups: sortById(rollups),
      createOnly: new Map(
        [...createOnly].map(([key, list]) => [
          key,
          Object.freeze([...list].sort()),
        ]),
      ),
      derivedTotals,
      chained,
      dateMaths,
      transitionLocked: new Map(
        [...transitionLocked].map(([key, list]) => [
          key,
          Object.freeze(
            [...list].sort((a, b) =>
              a.relationId < b.relationId
                ? -1
                : a.relationId > b.relationId
                  ? 1
                  : 0,
            ),
          ),
        ]),
      ),
      filteredAggregates,
      ...(nestedAggregates ? { nestedAggregates } : {}),
      ...(timeAggregates ? { timeAggregates } : {}),
      ...(madeAggregates ? { madeAggregates } : {}),
      ...(bookedTimes ? { bookedTimes } : {}),
      ...(lineTimeAggregates ? { lineTimeAggregates } : {}),
      declared: true,
      totalTypes,
    },
  };
}

/**
 * Which reader floors a definition's ADR-0094 declarations raise: the
 * operation catalog's (a derived decimal, a create-only field, a totalled
 * relation's maximum and header lock, or the money-against-zero comparison)
 * and the query catalog's (a get's on-read rollup). One function, read by the
 * compiler's invariant, release registration and the runtime view load.
 * `null` when the declarations do not bind.
 */
export function lineTotalsReaderFloors(
  definition: VersionedNormalizedApplicationPackage,
): {
  readonly resolved: boolean;
  readonly operation: boolean;
  readonly query: boolean;
  readonly chained: boolean;
  readonly derivedTotals: boolean;
  /** FORMULAS-1: a value worked out at the look says more than a number. */
  readonly shownFunctions: boolean;
  readonly dateMaths: boolean;
  readonly filteredAggregates: boolean;
  readonly nestedAggregates: boolean;
  readonly timeAggregates: boolean;
  readonly madeAggregates: boolean;
  readonly bookedTimes: boolean;
  readonly lineTimeAggregates: boolean;
  readonly aggregateGates: boolean;
} | null {
  const bound = bindLineTotals(definition);
  if (bound.status !== 'bound') return null;
  const { binding } = bound;
  // X7: date maths in a derived value, or a validation comparing two
  // date-times, takes operation reader 19 (it tops the ladder).
  const dateMaths = binding.dateMaths || comparesDateTimes(definition);
  // G13: a widened aggregate tops the query ladder (reader 10); it, or a
  // validation reading any total, tops the operation ladder (reader 20).
  const aggregateGates =
    binding.filteredAggregates || validatesAggregates(definition);
  return {
    resolved: binding.resolved.size > 0,
    chained: binding.chained,
    dateMaths,
    derivedTotals: binding.derivedTotals.size > 0,
    shownFunctions: declaresFunctions(definition, 'derivedTotals'),
    filteredAggregates: binding.filteredAggregates,
    nestedAggregates: binding.nestedAggregates === true,
    timeAggregates: binding.timeAggregates === true,
    madeAggregates: binding.madeAggregates === true,
    bookedTimes: binding.bookedTimes === true,
    lineTimeAggregates: binding.lineTimeAggregates === true,
    aggregateGates,
    operation:
      binding.resolved.size > 0 ||
      aggregateGates ||
      dateMaths ||
      binding.derived.size > 0 ||
      binding.createOnly.size > 0 ||
      binding.totalled.size > 0 ||
      zeroComparesStoredMoney(definition),
    query: binding.rollups.size > 0 || binding.derivedTotals.size > 0,
  };
}
