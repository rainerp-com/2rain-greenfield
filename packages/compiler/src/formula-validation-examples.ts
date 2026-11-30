import {
  BUSINESS_DATE_FIELD_ID,
  type BoundFormulaValidation,
} from '../../canonical-model/src/formula-validation-bindings.js';
import {
  adjacentCalendarDates,
  type ValidationPredicate,
  type ValidationScalar,
} from '../../canonical-model/src/formula-validation.js';
import type { VersionedNormalizedApplicationPackage } from '../../canonical-model/src/schemas.js';
import type { ValidationRelatedValues } from './formula-validation-witness.js';

type Field = Extract<
  VersionedNormalizedApplicationPackage,
  { languageVersion: 'v6' }
>['fields'][number];
type FieldType = BoundFormulaValidation['watchedFields'][string];
type Values = Readonly<Record<string, ValidationScalar | null>>;

type Bound = {
  readonly select: 'value' | 'textLength';
  readonly value: ValidationScalar;
};

const MAXIMUM_SYNTHESIZED_ROWS = 512;
const DATE_TIME_WITNESS = '2026-01-01T12:34';

function collectBounds(
  predicate: ValidationPredicate,
  businessDate: string,
  bounds: Map<string, Bound[]>,
): void {
  switch (predicate.kind) {
    case 'not':
      collectBounds(predicate.term, businessDate, bounds);
      return;
    case 'all':
    case 'any':
      for (const term of predicate.terms)
        collectBounds(term, businessDate, bounds);
      return;
    case 'comparison': {
      const { left, right } = predicate;
      if (left.kind !== 'field') return;
      // X7: two fields compared with each other. A date-time compared with
      // another gets witnesses a day apart on both sides (the marker's
      // value is unused; a non-date-time field ignores it).
      if (right.kind === 'field' && right.fieldId !== BUSINESS_DATE_FIELD_ID) {
        for (const fieldId of [left.fieldId, right.fieldId]) {
          const fieldBounds = bounds.get(fieldId) ?? [];
          fieldBounds.push({
            select: 'value',
            value: { kind: 'dateTime', value: DATE_TIME_WITNESS },
          });
          bounds.set(fieldId, fieldBounds);
        }
        return;
      }
      const value =
        right.kind === 'literal'
          ? right.scalar
          : right.kind === 'field' && right.fieldId === BUSINESS_DATE_FIELD_ID
            ? { kind: 'date' as const, value: businessDate }
            : null;
      if (!value) return;
      const fieldBounds = bounds.get(left.fieldId) ?? [];
      fieldBounds.push({ select: left.select, value });
      bounds.set(left.fieldId, fieldBounds);
      return;
    }
    case 'required':
      return;
  }
}

function coefficientAtScale(value: string, scale: number): bigint {
  const negative = value.startsWith('-');
  const [whole = '0', fraction = ''] = (
    negative ? value.slice(1) : value
  ).split('.');
  const digits = whole + fraction.slice(0, scale).padEnd(scale, '0');
  return (negative ? -1n : 1n) * BigInt(digits);
}

function coefficientText(value: bigint, scale: number): string {
  const negative = value < 0n;
  const digits = String(negative ? -value : value).padStart(scale + 1, '0');
  if (scale === 0) return (negative ? '-' : '') + digits;
  const fraction = digits.slice(-scale).replace(/0+$/u, '');
  return (
    (negative ? '-' : '') +
    digits.slice(0, -scale) +
    (fraction ? '.' + fraction : '')
  );
}

/** CUSTOMIZE-6: a text field's declared allowed values, by field ID. */
export type AllowedTexts = ReadonlyMap<string, readonly string[]>;
const NO_ALLOWED_TEXTS: AllowedTexts = new Map();

function syntheticScalars(
  field: Field,
  type: FieldType,
  bounds: readonly Bound[],
  businessDate: string,
  allowedTexts: AllowedTexts = NO_ALLOWED_TEXTS,
): readonly ValidationScalar[] {
  switch (type.kind) {
    case 'address':
      return [{ kind: 'text', value: '1 Main Street' }];
    case 'dateTime':
      // Written as typed entry by the verifier (ADR-0087). X7: compared with
      // another date-time, it takes a day either side as well. Two zones
      // differ by under a day, so civil order is instant order whichever
      // zone each field resolves in.
      return bounds.some(({ value }) => value.kind === 'dateTime')
        ? ['2026-01-01T12:34', '2025-12-31T12:34', '2026-01-02T12:34'].map(
            (value) => ({ kind: 'dateTime', value }),
          )
        : [{ kind: 'text', value: DATE_TIME_WITNESS }];
    case 'boolean':
      return [true, false].map((value) => ({ kind: 'boolean', value }));
    case 'date': {
      const dates = [businessDate];
      for (const { value } of bounds)
        if (value.kind === 'date') dates.push(value.value);
      return [...new Set(dates.flatMap(adjacentCalendarDates))].map(
        (value) => ({
          kind: 'date',
          value,
        }),
      );
    }
    case 'integer': {
      const centers = [65_531n, -65_531n, 0n, 1n];
      for (const { value } of bounds) {
        if (value.kind === 'integer' && value.value.length <= 40)
          centers.push(BigInt(value.value));
      }
      const minimum = -(1n << 63n);
      const maximum = (1n << 63n) - 1n;
      return [
        ...new Set(centers.flatMap((value) => [value, value - 1n, value + 1n])),
      ]
        .filter((value) => value >= minimum && value <= maximum)
        .map((value) => ({ kind: 'integer', value: String(value) }));
    }
    case 'decimal': {
      const centers = [0n, 10n ** BigInt(type.scale)];
      for (const { value } of bounds) {
        if (value.kind === 'decimal')
          centers.push(coefficientAtScale(value.value, type.scale));
      }
      const maximum = 10n ** BigInt(type.precision) - 1n;
      return [
        ...new Set(centers.flatMap((value) => [value + 1n, value - 1n, value])),
      ]
        .filter((value) => value >= -maximum && value <= maximum)
        .map((value) => ({
          ...type,
          value: coefficientText(value, type.scale),
        }));
    }
    case 'text': {
      if (field.fieldType.kind !== 'textFieldType') return [];
      // A field with declared allowed values is only ever written with one
      // of them, so its witnesses are drawn from that list alone.
      const allowed = allowedTexts.get(field.fieldId);
      if (allowed) return allowed.map((value) => ({ kind: 'text', value }));
      const limit = field.fieldType.maximumLength;
      const candidates = ['◇', 'A', '', 'B'];
      for (const { select, value } of bounds) {
        if (value.kind === 'text' && select === 'value')
          candidates.push(value.value);
        if (value.kind === 'integer' && select === 'textLength') {
          const length = Number(value.value);
          if (!Number.isSafeInteger(length)) continue;
          for (const size of [length, length - 1, length + 1]) {
            if (size >= 0 && size <= limit) candidates.push('A'.repeat(size));
          }
        }
      }
      return [...new Set(candidates)]
        .filter((value) => value.length <= limit)
        .map((value) => ({ kind: 'text', value }));
    }
  }
}

/** Enumerate typed fixture values near the admitted literal and contextual bounds. */
export function synthesizeLiteralRows(
  bindings: readonly BoundFormulaValidation[],
  fields: readonly Field[],
  businessDate: string,
  allowedTexts: AllowedTexts = NO_ALLOWED_TEXTS,
): readonly Values[] {
  const bounds = new Map<string, Bound[]>();
  const watchedFields = new Map<string, FieldType>();
  for (const binding of bindings) {
    collectBounds(binding.rule.predicate, businessDate, bounds);
    for (const [id, type] of Object.entries(binding.watchedFields))
      watchedFields.set(id, type);
  }
  return synthesizeRows(
    watchedFields,
    fields,
    bounds,
    businessDate,
    allowedTexts,
  );
}

export function synthesizeRelatedRows(
  bindings: readonly BoundFormulaValidation[],
  fields: readonly Field[],
  businessDate: string,
  allowedTexts: AllowedTexts = NO_ALLOWED_TEXTS,
): readonly ValidationRelatedValues[] {
  const related = new Map<string, Map<string, FieldType>>();
  for (const { paths } of bindings) {
    for (const path of paths ?? []) {
      const watched =
        related.get(path.relationId) ?? new Map<string, FieldType>();
      watched.set(path.fieldId, path.fieldType);
      related.set(path.relationId, watched);
    }
  }
  if (!related.size) return [];
  let rows: ValidationRelatedValues[] = [{}];
  for (const relationId of [...related.keys()].sort()) {
    const candidates = synthesizeRows(
      related.get(relationId)!,
      fields,
      new Map(),
      businessDate,
      allowedTexts,
    );
    const expanded: ValidationRelatedValues[] = [];
    for (const row of rows) {
      for (const values of candidates) {
        expanded.push({ ...row, [relationId]: values });
        if (expanded.length === MAXIMUM_SYNTHESIZED_ROWS) break;
      }
      if (expanded.length === MAXIMUM_SYNTHESIZED_ROWS) break;
    }
    rows = expanded;
  }
  return rows;
}

function synthesizeRows(
  watchedFields: ReadonlyMap<string, FieldType>,
  fields: readonly Field[],
  bounds: ReadonlyMap<string, readonly Bound[]>,
  businessDate: string,
  allowedTexts: AllowedTexts,
): readonly Values[] {
  const fieldById = new Map<string, Field>(
    fields.map((field) => [field.fieldId, field]),
  );
  let rows: Values[] = [{}];
  for (const fieldId of [...watchedFields.keys()].sort()) {
    const field = fieldById.get(fieldId);
    const type = watchedFields.get(fieldId);
    if (!field || !type) return [];
    const scalars = syntheticScalars(
      field,
      type,
      bounds.get(fieldId) ?? [],
      businessDate,
      allowedTexts,
    );
    const options =
      field.presence === 'optional' ? [...scalars, null] : scalars;
    const expanded: Values[] = [];
    for (const row of rows) {
      for (const value of options) {
        expanded.push({ ...row, [fieldId]: value });
        if (expanded.length === MAXIMUM_SYNTHESIZED_ROWS) break;
      }
      if (expanded.length === MAXIMUM_SYNTHESIZED_ROWS) break;
    }
    rows = expanded;
  }
  return rows;
}
