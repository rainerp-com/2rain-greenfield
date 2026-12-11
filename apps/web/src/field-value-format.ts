import { SavedAddressSchema } from '@north-star/canonical-model';
import { timeOfDayText } from '../../../packages/canonical-model/src/time-of-day.js';
import { readCivilDate } from '../../../packages/runtime/src/civil-date.js';
import type {
  ImmutableJsonValue,
  RequestRuntimeView,
} from '../../../packages/runtime/src/request-runtime-view.js';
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
  // SDG-S4: a time of day reads HH:MM.
  if (logical?.logicalType === 'timeOfDay' && typeof value === 'string')
    return timeOfDayText(value);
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
    return displayInstant(result, 'UTC') + ' UTC';
  return result;
}
