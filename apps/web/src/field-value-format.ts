import { SavedAddressSchema } from '@north-star/canonical-model';
import type { DerivedTerm } from '../../../packages/canonical-model/src/line-totals-schema.js';
import { readCivilDate } from '../../../packages/runtime/src/civil-date.js';
import type {
  ImmutableJsonValue,
  RequestRuntimeView,
} from '../../../packages/runtime/src/request-runtime-view.js';
import {
  billedCustomer,
  priceProposalFields,
  priceProposalWords,
} from '../../../packages/customization/src/rate-price-words.js';
import type { SemanticRecordDto } from '../../../packages/runtime/src/semantic-query-gateway.js';
import { displayInstant, recordZoneText } from './date-time-field.js';
import { moneyText } from './list-declaration.js';
import {
  readCompiledSurfaceManifest,
  type CompiledLogicalField,
  type CompiledSurfaceField,
} from './surface-contract.js';

export const text = (value: ImmutableJsonValue): string =>
  value === null ? '—' : String(value);

const presentedFields = new WeakMap<
  RequestRuntimeView,
  Map<string, CompiledSurfaceField>
>();
export function presentedField(
  view: RequestRuntimeView,
  fieldId: string,
): CompiledSurfaceField | undefined {
  let fields = presentedFields.get(view);
  if (!fields) {
    fields = new Map(
      readCompiledSurfaceManifest(view).surfaces.flatMap((surface) =>
        (surface.fields ?? []).map((field) => [field.fieldId, field] as const),
      ),
    );
    presentedFields.set(view, fields);
  }
  return fields.get(fieldId);
}

const dateOnlyFields = new WeakMap<RequestRuntimeView, ReadonlySet<string>>();
/**
 * UI-POLISH-1: a date-time field some document editor declares `dateOnly`
 * (an order date: a calendar day stored as an instant) reads as that day
 * alone, with no clock and no zone, wherever its value is shown. Only the
 * field's declared type says so, never a List's display format: a counted-at
 * or effective-at instant keeps its clock.
 */
export function isDateOnlyField(
  view: RequestRuntimeView,
  fieldId: string,
): boolean {
  let fields = dateOnlyFields.get(view);
  if (!fields) {
    fields = new Set(
      readCompiledSurfaceManifest(view).surfaces.flatMap((surface) => [
        ...(surface.documentEditor?.headerFields ?? []).flatMap((field) =>
          field.dateOnly ? [field.fieldId] : [],
        ),
      ]),
    );
    dateOnlyFields.set(view, fields);
  }
  return fields.has(fieldId);
}

/**
 * What follows a logical field's value: a money field's currency (its fixed
 * code, or the record's own currency field when one is read) and a
 * quantity's unit. Nothing for other kinds, or for a stored currency the
 * record does not carry.
 */
export function logicalSuffix(
  logical: CompiledLogicalField,
  record?: { readonly values: Readonly<Record<string, unknown>> },
  /**
   * CUSTOMIZE-6 slice 2: the line's header, when the page holds it. A line
   * amount whose currency the header stores reads it there; without the
   * header it says so rather than guessing a code.
   */
  header?: { readonly values: Readonly<Record<string, unknown>> },
): string | null {
  if (logical.logicalType === 'quantity') return logical.unit?.label ?? null;
  if (logical.logicalType !== 'money' || !logical.currency) return null;
  if (logical.currency.kind === 'fixed') return logical.currency.currencyCode;
  if (logical.currency.via && !header) return '(header currency)';
  const stored = (logical.currency.via ? header : record)?.values[
    logical.currency.fieldId
  ];
  if (stored === undefined || stored === null) return null;
  // Only a listed code is shown as a currency: a report sums anything else
  // as "No currency", and the list says the same.
  return typeof stored === 'string' &&
    (logical.currency.codes as readonly string[]).includes(stored)
    ? stored
    : '(no listed currency)';
}

type Measured = CompiledLogicalField | 'number';
/** The totals of one pinned query, as far as their measure depends on them. */
export interface PinnedTotals {
  readonly rollups?: readonly {
    readonly fieldId: string;
    readonly operator?: string;
    readonly aggregandFieldId?: string;
  }[];
  readonly derivedTotals?: readonly {
    readonly fieldId: string;
    readonly expression: DerivedTerm;
  }[];
}

/**
 * TOTALS-SHOWN-1: what each total, or formula over totals, is measured in: the
 * currency or unit of the values it adds up, as each of them reads on its own
 * page. A count, a ratio and anything else without one measure is a number;
 * a currency is never guessed.
 */
export function measuresOfTotals(
  queries: readonly PinnedTotals[],
  logicalOf: (fieldId: string) => CompiledLogicalField | undefined,
): ReadonlyMap<string, Measured> {
  const found = new Map<string, Measured>();
  const of = (id: string): Measured => {
    const logical = found.get(id) ?? logicalOf(id);
    return typeof logical === 'object' &&
      (logical.logicalType === 'money' || logical.logicalType === 'quantity')
      ? logical
      : 'number';
  };
  const either = (left: DerivedTerm, right: DerivedTerm): Measured => {
    const [a, b] = [term(left), term(right)];
    if (a === 'number') return b;
    return b !== 'number' && b.logicalType === 'money' ? b : a;
  };
  const term = (value: DerivedTerm): Measured => {
    switch (value.kind) {
      case 'field':
        return of(value.fieldId);
      case 'round':
        return term(value.operand);
      case 'conditional':
        return either(value.then, value.else);
      case 'least':
      case 'greatest':
        return either(value.left, value.right);
      case 'arithmetic': {
        if (value.operator !== 'divide') return either(value.left, value.right);
        const [left, right] = [term(value.left), term(value.right)];
        // Money by a quantity is a price; like by like is a plain number.
        return right === 'number' ||
          (left !== 'number' && left.logicalType !== right.logicalType)
          ? left
          : 'number';
      }
      default:
        return 'number';
    }
  };
  for (const { rollups = [], derivedTotals = [] } of queries) {
    for (const total of rollups)
      found.set(
        total.fieldId,
        total.operator === 'count' || !total.aggregandFieldId
          ? 'number'
          : of(total.aggregandFieldId),
      );
    // In evaluation order: each reads the ones before it.
    for (const total of derivedTotals)
      found.set(total.fieldId, term(total.expression));
  }
  return found;
}

const totalMeasures = new WeakMap<
  RequestRuntimeView,
  ReadonlyMap<string, Measured>
>();
function totalMeasure(
  view: RequestRuntimeView,
  fieldId: string,
): Measured | undefined {
  let measures = totalMeasures.get(view);
  if (!measures) {
    // A view's query projection always carries its queries; a page rendered
    // from a partial view (a preview) has none and shows plain values.
    const payload = view.projections.query?.payload as unknown as
      { readonly queries?: readonly PinnedTotals[] } | undefined;
    measures = measuresOfTotals(
      payload?.queries ?? [],
      (id) => presentedField(view, id)?.logical,
    );
    totalMeasures.set(view, measures);
  }
  return measures.get(fieldId);
}

/** A total's figure with its currency or unit, read on its own record. */
export function totalText(
  measure: Measured,
  value: string,
  record: { readonly values: Readonly<Record<string, unknown>> },
): string {
  // A plain number stays as it was worked out ("0.0" hours).
  if (measure === 'number') return value;
  // The rows added up read their currency on this record, their header.
  const suffix = logicalSuffix(measure, record, record);
  const shown =
    measure.logicalType === 'money'
      ? moneyText(value)
      : value.replace(/(\.\d*?[1-9])0+$|\.0+$/u, '$1');
  return suffix ? `${shown} ${suffix}` : shown;
}

/** Presents a stored value by its compiled field kind; shared with declared Lists. */
export function displayFieldValue(
  view: RequestRuntimeView,
  record: SemanticRecordDto,
  fieldId: string,
  value: ImmutableJsonValue,
  /** The line's header record, when a line is shown under it. */
  header?: SemanticRecordDto,
): string {
  // A logical dateTime prints its capture in record zone (ADR-0087).
  const recorded = recordZoneText(value);
  if (recorded !== null) return recorded;
  // PRICE-FORMS-2: a price rule's stored proposal reads as a price.
  const rule = priceProposalFields(view.projections.surface.payload).get(
    fieldId,
  );
  if (rule && typeof value === 'string' && value)
    return priceProposalWords(
      rule,
      value,
      billedCustomer(view.projections.surface.payload, rule, record),
    );
  const field = presentedField(view, fieldId);
  if (field?.kind === 'addressFieldType')
    return SavedAddressSchema.safeParse(value).data?.text ?? '';
  if (field?.kind === 'enumFieldType')
    return (
      field.options.find((option) => option.optionId === value)?.label ??
      // LINE-ROWS-1: a state this release does not declare (a row moved
      // under a later release, read after a rollback) says so, never the
      // bare id.
      (value === null
        ? text(value)
        : fieldId.includes(':derived_state_field.')
          ? 'Unknown status'
          : `Unknown choice (${text(value)})`)
    );
  // A flag reads as a word, such as a counter sale's.
  if (field?.kind === 'booleanFieldType' && typeof value === 'boolean')
    return value ? 'Yes' : 'No';
  // CUSTOMIZE-6: money reads with its currency, a quantity with its unit.
  const logical = field?.logical;
  if (
    logical &&
    typeof value === 'string' &&
    (logical.logicalType === 'money' || logical.logicalType === 'quantity')
  ) {
    const suffix = logicalSuffix(logical, record, header);
    const shown =
      logical.logicalType === 'money'
        ? moneyText(value)
        : value.replace(/(\.\d*?[1-9])0+$|\.0+$/u, '$1');
    return suffix ? `${shown} ${suffix}` : shown;
  }
  const measure = field ? undefined : totalMeasure(view, fieldId);
  if (measure && typeof value === 'string')
    return totalText(measure, value, record);
  const result = record.displayValues?.[fieldId] ?? text(value);
  if (
    field &&
    ['exactDecimalFieldType', 'quantityFieldType'].includes(field.kind) &&
    /^-?\d+\.\d+$/.test(result)
  )
    return result.replace(/(\.\d*?[1-9])0+$|\.0+$/, '$1');
  const civil = readCivilDate(field?.kind, result);
  if (civil)
    return new Intl.DateTimeFormat('en', {
      dateStyle: 'medium',
      timeZone: 'UTC',
    }).format(civil);
  if (
    field?.kind === 'dateTimeFieldType' &&
    Number.isFinite(Date.parse(result))
  )
    return isDateOnlyField(view, fieldId)
      ? new Intl.DateTimeFormat('en', {
          dateStyle: 'medium',
          timeZone: 'UTC',
        }).format(new Date(result))
      : displayInstant(result, 'UTC') + ' UTC';
  return result;
}
