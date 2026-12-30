import { SavedAddressSchema } from '@north-star/canonical-model';
import { UNREAD_TOTALS } from '../../../packages/canonical-model/src/made-totals.js';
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
import type { OutsideAnswer } from './outside-parts.js';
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

const chosenWords = new WeakMap<
  RequestRuntimeView,
  ReadonlyMap<string, ReadonlyMap<string, string>>
>();
/**
 * SMALL-CURES-1 (G): a text field that some form offers as a choice reads
 * everywhere as the words of that choice, never as the value it is kept by. A
 * value its own words begin with ("CAD · Canadian dollar") is no code: it
 * stays short.
 */
function choiceWords(
  view: RequestRuntimeView,
  fieldId: string,
  value: ImmutableJsonValue,
): string | undefined {
  let words = chosenWords.get(view);
  if (!words) {
    words = new Map(
      readCompiledSurfaceManifest(view).surfaces.flatMap(
        ({ documentEditor: editor }) =>
          [...(editor?.headerFields ?? []), ...(editor?.lineFields ?? [])]
            .filter(({ presentation }) => presentation?.kind === 'choice')
            .map(
              ({ fieldId: id, presentation }) =>
                [
                  id,
                  new Map(
                    presentation?.kind === 'choice'
                      ? presentation.options.map(
                          (one) => [one.value, one.label] as const,
                        )
                      : [],
                  ),
                ] as const,
            ),
      ),
    );
    chosenWords.set(view, words);
  }
  const said =
    typeof value === 'string' ? words.get(fieldId)?.get(value) : undefined;
  return said?.startsWith(`${String(value)} `) ? undefined : said;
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

/** What a figure counts in. `unknown`: it cannot be told, so nothing is said. */
type Measured = CompiledLogicalField | 'number' | 'unknown';
interface PinnedRollup {
  readonly fieldId: string;
  readonly operator?: string;
  readonly source?: string;
  readonly aggregandFieldId?: string;
  /** MADE-PLAN-1: the currency of what the record's button bills. */
  readonly made?: {
    readonly kind: string;
    readonly currency?:
      { readonly code: string } | { readonly fieldId: string };
  };
  /** ROLLUPS-S1: the total this one adds, in place of `aggregandFieldId`. */
  readonly aggregandTotal?: PinnedRollup;
}
/** The totals of one pinned query, as far as their measure depends on them. */
export interface PinnedTotals {
  readonly rollups?: readonly PinnedRollup[];
  readonly derivedTotals?: readonly {
    readonly fieldId: string;
    readonly expression: DerivedTerm;
  }[];
}

/**
 * TOTALS-SHOWN-1: what each total, or formula over totals, is measured in: the
 * currency or unit of the values it adds up, as each of them reads on its own
 * page, through every total between them. A count, clocked time and a ratio
 * are numbers. A currency is never guessed: where the measure of one value
 * cannot be told, neither can that of anything worked out from it.
 *
 * `measureOf` answers for a stored field: its logical kind, `number` for a
 * plain one, or undefined when this release does not say.
 */
export function measuresOfTotals(
  queries: readonly PinnedTotals[],
  measureOf: (fieldId: string) => CompiledLogicalField | 'number' | undefined,
): ReadonlyMap<string, Measured> {
  const found = new Map<string, Measured>();
  const of = (id: string): Measured => {
    const measure = found.get(id) ?? measureOf(id) ?? 'unknown';
    return typeof measure === 'string' ||
      measure.logicalType === 'money' ||
      measure.logicalType === 'quantity'
      ? measure
      : 'number';
  };
  const ofRollup = (total: PinnedRollup): Measured => {
    if (total.operator === 'count' || total.source === 'timeEntries')
      return 'number';
    if (total.made?.currency) {
      // The invoice lines' amount, in the currency the button copied from here.
      const { currency } = total.made;
      const line = of(total.aggregandFieldId ?? '');
      if (typeof line === 'string') return 'unknown';
      return 'code' in currency
        ? ({
            ...line,
            currency: { kind: 'fixed', currencyCode: currency.code },
          } as Measured)
        : line.currency?.kind === 'stored'
          ? ({
              ...line,
              currency: {
                kind: 'stored',
                fieldId: currency.fieldId,
                codes: line.currency.codes,
              },
            } as Measured)
          : 'unknown';
    }
    if (!total.aggregandTotal)
      return total.aggregandFieldId ? of(total.aggregandFieldId) : 'unknown';
    const inner = ofRollup(total.aggregandTotal);
    // The inner amount reads a stored currency on ITS record, not on this one.
    return typeof inner === 'object' &&
      inner.logicalType === 'money' &&
      inner.currency?.kind !== 'fixed'
      ? 'unknown'
      : inner;
  };
  const either = (a: Measured, b: Measured): Measured => {
    if (a === 'unknown' || b === 'unknown') return 'unknown';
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
        return either(term(value.then), term(value.else));
      case 'least':
      case 'greatest':
        return either(term(value.left), term(value.right));
      case 'arithmetic': {
        const [left, right] = [term(value.left), term(value.right)];
        if (
          value.operator !== 'divide' ||
          left === 'unknown' ||
          right === 'unknown'
        )
          return either(left, right);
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
    for (const total of rollups) found.set(total.fieldId, ofRollup(total));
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
    measures = measuresOfTotals(payload?.queries ?? [], (id) => {
      const field = presentedField(view, id);
      // Money whose currency the page does not know is not a plain number.
      return field?.kind === 'moneyFieldType'
        ? field.logical
        : field && (field.logical ?? 'number');
    });
    totalMeasures.set(view, measures);
  }
  return measures.get(fieldId);
}

/** TOTALS-SHOWN-1: the field is a total, or a formula over totals. */
export const isTotal = (view: RequestRuntimeView, fieldId: string): boolean =>
  totalMeasure(view, fieldId) !== undefined;

/** A total's figure with its currency or unit, read on its own record. */
export function totalText(
  measure: Measured,
  value: string,
  record: { readonly values: Readonly<Record<string, unknown>> },
): string {
  // A plain number stays as it was worked out ("0.0" hours).
  if (typeof measure === 'string') return value;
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
  // MADE-PLAN-1: a total that has no value says why.
  const unread = value === null ? record.unreadTotals?.[fieldId] : undefined;
  if (unread) return UNREAD_TOTALS[unread];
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
  const chosen = choiceWords(view, fieldId, value);
  if (chosen !== undefined) return chosen;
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

/** In what an amount or a quantity is counted, as the record itself says it;
 * null where it says nothing, and `kept` where this person may not see it. */
function unitOf(
  { logicalType, unit, currency }: CompiledLogicalField,
  record: SemanticRecordDto,
  header: SemanticRecordDto | undefined,
): string | null | 'kept' {
  if (logicalType === 'quantity') return unit?.label ?? null;
  if (!currency) return null;
  if (currency.kind === 'fixed') return currency.currencyCode;
  const stored = (currency.via ? header : record)?.values[currency.fieldId];
  if (stored === undefined) return 'kept';
  return typeof stored === 'string' ? stored : null;
}

/**
 * OUTSIDE-1: a value that staff read, as the readers for people outside would
 * answer it: its kind, what it holds and in what that is counted. The preview
 * puts it into words by `outsideText`, as the public site does. A choice or a
 * stage that this release does not know has no value here, never its ID.
 */
export function outsideAnswerOf(
  view: RequestRuntimeView,
  record: SemanticRecordDto,
  fieldId: string,
  value: ImmutableJsonValue,
  /** Of a line: the record it is a line of. */
  header?: SemanticRecordDto,
): OutsideAnswer | 'kept' {
  if (value === null) return { value };
  const field = presentedField(view, fieldId);
  const { payload } = view.projections.surface;
  const rule = priceProposalFields(payload).get(fieldId);
  const said =
    recordZoneText(value) ??
    (rule && typeof value === 'string' && value
      ? priceProposalWords(rule, value, billedCustomer(payload, rule, record))
      : choiceWords(view, fieldId, value));
  if (said !== undefined) return { kind: 'text', value: said };
  if (field?.kind === 'addressFieldType')
    return {
      kind: 'address',
      value: SavedAddressSchema.safeParse(value).data?.text ?? null,
    };
  if (field?.kind === 'enumFieldType')
    return {
      kind: 'enum',
      value: field.options.find(({ optionId }) => optionId === value)?.label,
    };
  if (typeof value === 'boolean') return { kind: 'boolean', value };
  // A total has no field of its own; a plain number stays as it was worked out.
  const total = field ? undefined : totalMeasure(view, fieldId);
  const logical =
    field?.logical ?? (typeof total === 'object' ? total : undefined);
  if (
    typeof value === 'string' &&
    (logical?.logicalType === 'money' || logical?.logicalType === 'quantity')
  ) {
    // The rows a total adds up read their currency on this record.
    const unit = unitOf(logical, record, field ? header : record);
    return unit === 'kept' ? unit : { kind: logical.logicalType, value, unit };
  }
  const plain = record.displayValues?.[fieldId] ?? text(value);
  if (
    field?.kind === 'dateTimeFieldType' &&
    isDateOnlyField(view, fieldId) &&
    Number.isFinite(Date.parse(plain))
  )
    return { kind: 'date', value: new Date(plain).toISOString().slice(0, 10) };
  return {
    // Its currency is not in what a page of staff is given: said without one.
    kind:
      field?.kind === 'moneyFieldType'
        ? 'exactDecimal'
        : (field?.kind.replace(/FieldType$/u, '') ?? 'text'),
    value: plain,
  };
}

/** A value as a file of a list carries it, so that a file that comes in finds
 * the same one. A field that is a choice leaves as its own label, whatever a
 * form calls it; a text that is kept by the value of a choice leaves as that
 * value, for nothing reads its words back. */
export function valueInFile(
  view: RequestRuntimeView,
  record: SemanticRecordDto,
  fieldId: string,
  value: ImmutableJsonValue,
): string {
  if (typeof value !== 'string') return JSON.stringify(value);
  const field = presentedField(view, fieldId);
  if (field?.kind === 'enumFieldType') {
    const own = field.options.find(({ optionId }) => optionId === value);
    if (own) return own.label;
  } else if (choiceWords(view, fieldId, value) !== undefined) return value;
  const presented = displayFieldValue(view, record, fieldId, value);
  return presented !== value &&
    !Number.isFinite(Date.parse(value)) &&
    !/^-?\d+(\.\d+)?$/u.test(value)
    ? presented
    : value;
}
