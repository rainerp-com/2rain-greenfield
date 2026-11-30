import {
  displayArithmeticType,
  type DisplayDecimalType,
} from './calculated-display.js';
import {
  logicalDecimals,
  zeroComparesStoredMoney,
} from './formula-validation-bindings.js';
import { inspectPredicateForExecution } from './predicate-kernel.js';
import type { VersionedNormalizedApplicationPackage } from './schemas.js';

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
export const RESOLVED_VALUE_OPERATION_READER = 17;
export const DATED_RESOLUTION_OPERATION_READER = 20;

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
/** The maximum a drafter offers when the author names none (owner Q3). */
export const DEFAULT_MAXIMUM_LINES = 1_000;
export const MAXIMUM_DERIVED_DEPTH = 4;
/** The largest result precision a rollup may declare (PostgreSQL numeric). */
export const MAXIMUM_ROLLUP_PRECISION = 38;

export {
  lineTotalsSchemas,
  compiledResolvedValuesSchema,
  type CompiledResolvedValue,
  type CreateOnlyFieldDeclaration,
  type DerivedDecimalDeclaration,
  type DerivedTerm,
  type DerivedTotalDeclaration,
  type RollupDeclaration,
} from './line-totals-schema.js';
import type {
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
  readonly rounding: 'halfAwayFromZero';
  readonly expression: DerivedTerm;
  readonly absentAs?: Readonly<Record<string, string>>;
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
  readonly aggregandFieldId: string;
  readonly precision: number;
  readonly scale: number;
  /** The line list query whose policy decides whether the total is read. */
  readonly lineQueryId: string;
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
const DECIMAL = /^(?:0|-?(?:[1-9]\d*(?:\.\d*[1-9])?|0\.\d*[1-9]))$/u;
const ID =
  /^[a-z][a-z0-9]*(?:\.[a-z][a-z0-9]*)+:[a-z][a-z0-9]*(?:[._-][a-z0-9]+)*$/u;
const isId = (value: unknown): value is string =>
  typeof value === 'string' && value.length <= 180 && ID.test(value);
const isScale = (value: unknown, maximum: number): value is number =>
  Number.isSafeInteger(value) && Number(value) >= 0 && Number(value) <= maximum;

function parseTerm(value: unknown, depth: number): DerivedTerm | null {
  if (!isRecord(value) || depth > MAXIMUM_DERIVED_DEPTH) return null;
  if (value.kind === 'field')
    return exactKeys(value, ['kind', 'fieldId']) && isId(value.fieldId)
      ? Object.freeze({ kind: 'field', fieldId: value.fieldId })
      : null;
  if (value.kind === 'decimalLiteral')
    return exactKeys(value, ['kind', 'value']) &&
      typeof value.value === 'string' &&
      DECIMAL.test(value.value)
      ? Object.freeze({ kind: 'decimalLiteral', value: value.value })
      : null;
  if (
    value.kind !== 'arithmetic' ||
    !exactKeys(value, ['kind', 'operator', 'left', 'right']) ||
    (value.operator !== 'add' &&
      value.operator !== 'subtract' &&
      value.operator !== 'multiply')
  )
    return null;
  const left = parseTerm(value.left, depth + 1);
  const right = parseTerm(value.right, depth + 1);
  return left && right
    ? Object.freeze({
        kind: 'arithmetic',
        operator: value.operator,
        left,
        right,
      })
    : null;
}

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
        ['absentAs'],
      ) ||
      (entry.classification !== 'INTERNAL' &&
        entry.classification !== 'PUBLIC') ||
      !isId(entry.fieldId) ||
      seen.has(entry.fieldId) ||
      !Number.isSafeInteger(entry.precision) ||
      Number(entry.precision) < 1 ||
      Number(entry.precision) > MAXIMUM_ROLLUP_PRECISION ||
      !isScale(entry.scale, Number(entry.precision)) ||
      entry.rounding !== 'halfAwayFromZero'
    )
      return null;
    const expression = parseTerm(entry.expression, 1);
    if (!expression) return null;
    const absentAs = parseAbsentAs(entry.absentAs);
    if (absentAs === null) return null;
    seen.add(entry.fieldId);
    out.push(
      Object.freeze({
        classification: entry.classification,
        fieldId: entry.fieldId,
        precision: Number(entry.precision),
        scale: Number(entry.scale),
        rounding: 'halfAwayFromZero',
        expression,
        ...(absentAs ? { absentAs: Object.freeze(absentAs) } : {}),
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
  }[],
): boolean {
  const ids = new Set(entries.map(({ fieldId }) => fieldId));
  const evaluated = new Set<string>();
  for (const entry of entries) {
    for (const operand of termFields(entry.expression))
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
        ['absentAs'],
      ) ||
      !isId(entry.fieldId) ||
      seen.has(entry.fieldId) ||
      rollupIds.has(entry.fieldId) ||
      !Number.isSafeInteger(entry.precision) ||
      Number(entry.precision) < 1 ||
      Number(entry.precision) > MAXIMUM_ROLLUP_PRECISION ||
      !isScale(entry.scale, Number(entry.precision)) ||
      entry.rounding !== 'halfAwayFromZero'
    )
      return null;
    const expression = parseTerm(entry.expression, 1);
    if (!expression) return null;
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

/** A get's pinned `rollups` key, read exactly; `null` when malformed. */
export function parseCompiledRollups(
  value: unknown,
): readonly CompiledRollup[] | null {
  if (!Array.isArray(value) || value.length === 0) return null;
  const seen = new Set<string>();
  const out: CompiledRollup[] = [];
  for (const entry of value) {
    if (
      !isRecord(entry) ||
      !exactKeys(entry, [
        'aggregandFieldId',
        'fieldId',
        'lineEntityId',
        'lineQueryId',
        'precision',
        'relationId',
        'scale',
      ]) ||
      !isId(entry.fieldId) ||
      seen.has(entry.fieldId) ||
      !isId(entry.lineEntityId) ||
      !isId(entry.relationId) ||
      !isId(entry.aggregandFieldId) ||
      !isId(entry.lineQueryId) ||
      !Number.isSafeInteger(entry.precision) ||
      Number(entry.precision) < 1 ||
      Number(entry.precision) > MAXIMUM_ROLLUP_PRECISION ||
      !isScale(entry.scale, Number(entry.precision))
    )
      return null;
    seen.add(entry.fieldId);
    out.push(
      Object.freeze({
        fieldId: entry.fieldId,
        lineEntityId: entry.lineEntityId,
        relationId: entry.relationId,
        aggregandFieldId: entry.aggregandFieldId,
        precision: Number(entry.precision),
        scale: Number(entry.scale),
        lineQueryId: entry.lineQueryId,
      }),
    );
  }
  return Object.freeze(out);
}

// ---------------------------------------------------------------------------
// The evaluator: the one rounding site
// ---------------------------------------------------------------------------

interface Exact {
  readonly coefficient: bigint;
  readonly scale: number;
}

function exactOf(text: string): Exact | null {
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
  if (value.scale <= scale) return align(value, scale);
  const divisor = 10n ** BigInt(value.scale - scale);
  const negative = value.coefficient < 0n;
  const magnitude = negative ? -value.coefficient : value.coefficient;
  let quotient = magnitude / divisor;
  if ((magnitude % divisor) * 2n >= divisor) quotient += 1n;
  return negative ? -quotient : quotient;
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
  const fraction = digits.slice(-scale).replace(/0+$/u, '');
  const text = digits.slice(0, -scale) + (fraction ? `.${fraction}` : '');
  return text === '0' ? '0' : sign + text;
}

export type DerivedOutcome =
  | {
      readonly kind: 'value';
      readonly value: string;
      readonly coefficient: bigint;
    }
  | { readonly kind: 'absent' }
  | { readonly kind: 'overflow' };

/**
 * Evaluate one derived target over a row's values. Intermediate results are
 * exact; the result is rounded once, here, and refused when its integer part
 * does not fit the target's precision. An absent operand (after `absentAs`)
 * makes the result absent.
 */
export function evaluateDerivedField(
  field: Pick<
    CompiledDerivedField,
    'expression' | 'precision' | 'scale' | 'absentAs'
  >,
  values: Readonly<Record<string, unknown>>,
): DerivedOutcome {
  const read = (fieldId: string): Exact | null | undefined => {
    const raw = values[fieldId];
    const value =
      raw === null || raw === undefined ? field.absentAs?.[fieldId] : raw;
    if (value === null || value === undefined) return null;
    const text =
      typeof value === 'number' && Number.isSafeInteger(value)
        ? String(value)
        : value;
    return typeof text === 'string' ? (exactOf(text) ?? undefined) : undefined;
  };
  const evaluate = (term: DerivedTerm): Exact | null => {
    switch (term.kind) {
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
      case 'arithmetic': {
        const left = evaluate(term.left);
        const right = evaluate(term.right);
        if (!left || !right) return null;
        if (term.operator === 'multiply')
          return {
            coefficient: left.coefficient * right.coefficient,
            scale: left.scale + right.scale,
          };
        const scale = Math.max(left.scale, right.scale);
        const a = align(left, scale);
        const b = align(right, scale);
        return {
          coefficient: term.operator === 'add' ? a + b : a - b,
          scale,
        };
      }
    }
  };
  const exact = evaluate(field.expression);
  if (!exact) return { kind: 'absent' };
  const coefficient = roundHalfAwayFromZero(exact, field.scale);
  const magnitude = coefficient < 0n ? -coefficient : coefficient;
  if (magnitude >= 10n ** BigInt(field.precision)) return { kind: 'overflow' };
  return {
    kind: 'value',
    value: canonicalDecimalText(coefficient, field.scale),
    coefficient,
  };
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
    'expression' | 'precision' | 'scale' | 'absentAs'
  > & { readonly fieldId: string })[],
  values: Readonly<Record<string, unknown>>,
): {
  readonly values: Readonly<Record<string, string | null>>;
  readonly outcomes: ReadonlyMap<string, DerivedOutcome>;
} {
  const current: Record<string, unknown> = { ...values };
  const derived: Record<string, string | null> = {};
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
  readonly declared: boolean;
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
  if (logical?.logicalType !== 'money') return null;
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

function storedBindingField(binding: string | null): {
  readonly via: readonly string[];
  readonly fieldId: string;
} | null {
  if (!binding?.startsWith('stored:')) return null;
  const parts = binding.slice('stored:'.length).split('>');
  return { via: parts.slice(0, -1), fieldId: parts.at(-1)! };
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

function termDepth(term: DerivedTerm): number {
  return term.kind === 'arithmetic'
    ? 1 + Math.max(termDepth(term.left), termDepth(term.right))
    : 1;
}

function termFields(term: DerivedTerm, out = new Set<string>()): Set<string> {
  if (term.kind === 'field') out.add(term.fieldId);
  if (term.kind === 'arithmetic') {
    termFields(term.left, out);
    termFields(term.right, out);
  }
  return out;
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
    declared: false,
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
  const owned = new Set([
    ...derivedTargets,
    ...createOnlyIds,
    ...coreWritten.keys(),
  ]);
  const frozenDateSources = new Map<string, string>();
  const resolvedReads = new Set<string>();
  for (const binding of v6.resolvedValues ?? []) {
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
    const match: CompiledResolvedValue['tables']['match'] = [];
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
  for (const id of resolvedReads)
    if (owned.has(id))
      return refuse(
        '$.resolvedValues',
        id,
        'A resolver input must be independent of stored computations.',
      );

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
    const targetType = decimalTypeOf(v6, target);
    if (!targetType)
      return refuse(
        path,
        id,
        'A derived value is a stored decimal, money or quantity field with a declared currency.',
      );
    if (target.presence === 'required')
      return refuse(
        path,
        id,
        'A derived value is optional: it is absent while an operand is absent.',
      );
    if (termDepth(declaration.expression) > MAXIMUM_DERIVED_DEPTH)
      return refuse(path, id, 'Nest a derivation at most four levels deep.');
    const operands = termFields(declaration.expression);
    // X12: a stored derived value reads stored inputs and other derived
    // values of its row (in evaluation order), never a total: a total changes
    // when its lines change, which never rewrites this row. Read a total in a
    // derived total, which is computed on read.
    for (const operand of operands) {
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
    let refusal: string | null = null;
    const typeOf = (term: DerivedTerm): DisplayDecimalType | null => {
      if (refusal) return null;
      if (term.kind === 'decimalLiteral') return literalType(term.value);
      if (term.kind === 'field') {
        const field = fieldOf(declaration.entityId, term.fieldId);
        const type = field && decimalTypeOf(v6, field);
        if (!type)
          refusal =
            'An operand is a decimal, money or quantity field of the same record with a declared currency.';
        return type ?? null;
      }
      const left = typeOf(term.left);
      const right = typeOf(term.right);
      if (!left || !right) return null;
      const result = displayArithmeticType(term.operator, left, right);
      if (!result)
        refusal =
          term.operator === 'multiply'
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
      return result;
    };
    const resultType = typeOf(declaration.expression);
    if (refusal || !resultType)
      return refuse(path, id, refusal ?? 'Invalid derivation.');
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
    const frozen = requireFrozenCurrency(path, id, targetType.binding, true);
    if (frozen) return frozen;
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
        rounding: 'halfAwayFromZero',
        expression: declaration.expression,
        ...(absentAs ? { absentAs: Object.freeze(absentAs) } : {}),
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
      const order = evaluationOrder(list, (entry) =>
        termFields(entry.expression),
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

  // No validation watches a derived target: its witnesses would have to be
  // sent as input, and a derived value is nobody's input.
  for (const rule of v6.formulaRules ?? [])
    for (const fieldId of predicateFieldIds(rule.predicate))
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

  // Rollups.
  const rollups = new Map<string, CompiledRollup[]>();
  const rollupTypes = new Map<string, Typed & { readonly entityId: string }>();
  const totalled = new Map<string, CompiledTotalledRelation[]>();
  const declaredIds = new Set<string>([
    ...v6.fields.map((field) => field.fieldId),
    ...(v6.calculatedDisplayFields ?? []).map((field) => field.fieldId),
  ]);
  for (const declaration of declarations.rollups) {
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
    const relation = v6.relations.find(
      (candidate) =>
        candidate.relationId === declaration.relationId &&
        candidate.lifecycle === 'active',
    );
    if (
      !relation ||
      relation.ownership !== 'parentScopedChild' ||
      relation.targetEntity.targetId !== declaration.entityId
    )
      return refuse(
        path,
        id,
        'A total sums the lines of one declared parent-scoped relation of its record type.',
      );
    const lineEntityId = relation.sourceEntity.targetId;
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
    const aggregand = fieldOf(lineEntityId, declaration.aggregandFieldId);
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
        'A total sums a derived value or a required stored decimal of its lines.',
      );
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
    const precision =
      aggregandType.precision + String(declaration.maximumLines).length;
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
    const lineLists = v6.queries.filter(
      (query) =>
        query.lifecycle === 'active' &&
        query.queryType === 'list' &&
        query.tier === 'q0' &&
        !('readModel' in query && query.readModel) &&
        query.sourceEntity.targetId === lineEntityId &&
        query.selections.some(
          (selection) => selection.field.targetId === aggregand.fieldId,
        ),
    );
    // The total sums every live line, so the query that authorizes it must
    // show every live line: a filtered one would let a reader see a sum over
    // lines no query they hold can show (owner Q4).
    const lineQuery = lineLists.find(
      (query) =>
        inspectPredicateForExecution(query.filter).outcome === 'accepted',
    );
    const lineQueryId = lineQuery?.queryId;
    if (!lineQueryId)
      return refuse(
        path,
        id,
        lineLists.length > 0
          ? 'A total is read under an unfiltered list query of its lines, so it never sums a line that query hides.'
          : "A total is read under its lines' list query, which selects the summed field.",
      );
    const relations = totalled.get(lineEntityId) ?? [];
    const prior = relations.find(
      (entry) => entry.relationId === declaration.relationId,
    );
    if (prior && prior.maximumLines !== declaration.maximumLines)
      return refuse(
        path,
        id,
        'Every total over one relation declares the same line maximum.',
      );
    if (!prior) {
      relations.push(
        Object.freeze({
          relationId: declaration.relationId,
          maximumLines: declaration.maximumLines,
        }),
      );
      totalled.set(lineEntityId, relations);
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
        ).body?.parentRelationId === declaration.relationId,
    );
    if (templated && declaration.maximumLines < 200)
      return refuse(
        path,
        id,
        'A record template can create up to 200 lines, more than this line maximum.',
      );
    // At the header, a total's currency is the header field its lines read.
    const headerCurrency = stored
      ? `stored:${stored.fieldId}`
      : aggregandType.currency;
    rollupTypes.set(id, {
      entityId: declaration.entityId,
      precision,
      scale: aggregandType.scale,
      currency: headerCurrency,
      unit: aggregandType.unit,
      binding: headerCurrency,
    });
    const list = rollups.get(declaration.entityId) ?? [];
    list.push(
      Object.freeze({
        fieldId: id,
        lineEntityId,
        relationId: declaration.relationId,
        aggregandFieldId: aggregand.fieldId,
        precision,
        scale: aggregandType.scale,
        lineQueryId,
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
    if (MAXIMUM_DERIVED_DEPTH < termDepth(declaration.expression))
      return refuse(path, id, 'Nest a derivation at most four levels deep.');
    const operands = termFields(declaration.expression);
    if (operands.has(id))
      return refuse(
        path,
        id,
        `A derived total cannot read itself: ${id} -> ${id}.`,
      );
    if (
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
      const field = fieldOf(declaration.entityId, fieldId);
      const type = field && decimalTypeOf(v6, field);
      if (!type)
        return 'An operand of a derived total is a total, a derived total or a decimal, money or quantity field of the same record with a declared currency.';
      if (
        !gets.every(
          (query) =>
            'selections' in query &&
            query.selections.some(
              (selection) => selection.field.targetId === fieldId,
            ),
        )
      )
        return 'Every get that reads a derived total selects the stored fields it reads.';
      return type;
    };
    const expressionType = (
      owner: DerivedTotalDeclaration,
      seen: ReadonlySet<string>,
    ): DisplayDecimalType | string => {
      const cached = derivedTotalTypes.get(owner.fieldId);
      if (cached) return cached;
      const walk = (term: DerivedTerm): DisplayDecimalType | string => {
        if (term.kind === 'decimalLiteral') return literalType(term.value);
        if (term.kind === 'field') return operandType(term.fieldId, seen);
        const left = walk(term.left);
        if (typeof left === 'string') return left;
        const right = walk(term.right);
        if (typeof right === 'string') return right;
        return (
          displayArithmeticType(term.operator, left, right) ??
          (term.operator === 'multiply'
            ? left.currency && right.currency
              ? 'Money cannot be multiplied by money.'
              : left.unit && right.unit
                ? 'A quantity cannot be multiplied by a quantity.'
                : 'The exact intermediate result is larger than 76 digits or scale 36.'
            : left.currency !== right.currency
              ? 'Add or subtract amounts of the same currency, read through the same field.'
              : left.unit !== right.unit
                ? 'Add or subtract quantities of the same unit.'
                : 'The exact intermediate result is larger than 76 digits or scale 36.')
        );
      };
      const result = walk(owner.expression);
      if (typeof result !== 'string')
        derivedTotalTypes.set(owner.fieldId, result);
      return result;
    };
    const resultType = expressionType(declaration, new Set([id]));
    if (typeof resultType === 'string' && resultType !== 'cycle')
      return refuse(path, id, resultType);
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
  return {
    status: 'bound',
    binding: {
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
      declared: true,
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
} | null {
  const bound = bindLineTotals(definition);
  if (bound.status !== 'bound') return null;
  const { binding } = bound;
  return {
    resolved: binding.resolved.size > 0,
    chained: binding.chained,
    derivedTotals: binding.derivedTotals.size > 0,
    operation:
      binding.resolved.size > 0 ||
      binding.derived.size > 0 ||
      binding.createOnly.size > 0 ||
      binding.totalled.size > 0 ||
      zeroComparesStoredMoney(definition),
    query: binding.rollups.size > 0,
  };
}
