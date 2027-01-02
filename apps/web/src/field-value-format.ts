import {
  SavedAddressSchema,
  SavedDateTimeSchema,
} from '@north-star/canonical-model';
import { dayOnlyFieldsOf } from '../../../packages/canonical-model/src/form-words.js';
import { UNREAD_TOTALS } from '../../../packages/canonical-model/src/made-totals.js';
import { FORMULA_FAULT_SENTENCES } from '../../../packages/canonical-model/src/formula-functions.js';
import {
  evaluateDerivedField,
  termOperandKeys,
  termReadsToday,
  type CompiledDerivedField,
  type CompiledDerivedTotal,
  type DerivedTerm,
} from '../../../packages/canonical-model/src/line-totals.js';
import { readCivilDate } from '../../../packages/runtime/src/civil-date.js';
import {
  dayCell,
  figureCell,
  momentCell,
  type FileCell,
} from '../../../packages/runtime/src/excel-file.js';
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
import {
  choiceWords,
  offeredWords,
  valueWords,
} from '../../../packages/runtime/src/value-words.js';
import {
  dateTimeBindings,
  displayInstant,
  recordZoneText,
} from './date-time-field.js';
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
    fields = dayOnlyFieldsOf(readCompiledSurfaceManifest(view).surfaces);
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

const totalScales = new WeakMap<
  RequestRuntimeView,
  ReadonlyMap<string, number>
>();
/**
 * TOTALS-LINE-1: a figure with all the decimals its total declares: 50.00, not
 * 50. A formula over totals is worked out without its last zeros.
 */
export function withDeclaredDecimals(
  view: RequestRuntimeView,
  fieldId: string,
  value: string,
): string {
  let scales = totalScales.get(view);
  if (!scales) {
    const payload = view.projections.query?.payload as unknown as
      | {
          readonly queries?: readonly {
            readonly derivedTotals?: readonly {
              readonly fieldId: string;
              readonly scale: number;
            }[];
          }[];
        }
      | undefined;
    scales = new Map(
      (payload?.queries ?? []).flatMap(({ derivedTotals = [] }) =>
        derivedTotals.map((total) => [total.fieldId, total.scale] as const),
      ),
    );
    totalScales.set(view, scales);
  }
  const scale = scales.get(fieldId) ?? 0;
  const [, whole, decimals = ''] = /^(-?\d+)(?:\.(\d+))?$/u.exec(value) ?? [];
  return whole === undefined || decimals.length >= scale
    ? value
    : `${whole}.${decimals.padEnd(scale, '0')}`;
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

type Worked = Pick<
  CompiledDerivedField,
  | 'expression'
  | 'precision'
  | 'scale'
  | 'absentAs'
  | 'valueType'
  | 'options'
  | 'pricing'
>;
const workedByView = new WeakMap<
  RequestRuntimeView,
  ReadonlyMap<string, Worked>
>();
/** FORMULAS-1: every value this release works out, by its field. */
function workedIn(view: RequestRuntimeView): ReadonlyMap<string, Worked> {
  let worked = workedByView.get(view);
  if (!worked) {
    const { operations = [] } = (view.projections.operation?.payload ??
      {}) as unknown as {
      readonly operations?: readonly {
        readonly inputContract?: {
          readonly derivedFields?: readonly CompiledDerivedField[];
        };
      }[];
    };
    const { queries = [] } = (view.projections.query?.payload ??
      {}) as unknown as {
      readonly queries?: readonly {
        readonly derivedTotals?: readonly CompiledDerivedTotal[];
      }[];
    };
    worked = new Map<string, Worked>([
      ...operations
        .flatMap(({ inputContract }) => inputContract?.derivedFields ?? [])
        .map((one) => [one.fieldId, one] as const),
      ...queries
        .flatMap(({ derivedTotals }) => derivedTotals ?? [])
        .map((one) => [one.fieldId, one] as const),
    ]);
    workedByView.set(view, worked);
  }
  return worked;
}

/**
 * FORMULAS-1: why a worked-out value is empty, where something went wrong and
 * the page itself holds every value the formula reads. Whoever is not shown
 * one of them is told nothing, and neither is anybody where the formula reads
 * a linked record or the day: the page did not read those.
 */
function whyEmpty(
  view: RequestRuntimeView,
  record: SemanticRecordDto,
  fieldId: string,
): string | null {
  const worked = workedIn(view).get(fieldId);
  if (
    !worked ||
    worked.pricing ||
    termReadsToday(worked.expression) ||
    ![...termOperandKeys(worked.expression)].every((key) =>
      Object.hasOwn(record.values, key),
    )
  )
    return null;
  try {
    const outcome = evaluateDerivedField(worked, record.values);
    if (outcome.kind === 'overflow')
      return FORMULA_FAULT_SENTENCES[worked.valueType ? 'badDate' : 'tooLarge'];
    return outcome.kind === 'absent' && outcome.why
      ? FORMULA_FAULT_SENTENCES[outcome.why]
      : null;
  } catch {
    return null;
  }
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
  if (value === null) {
    const why = whyEmpty(view, record, fieldId);
    if (why) return `Cannot be worked out. ${why}`;
  }
  // FORMULAS-1: a yes/no or a date that is worked out at the look.
  const gives = workedIn(view).get(fieldId)?.valueType;
  if (gives === 'yesNo' && typeof value === 'boolean')
    return value ? 'Yes' : 'No';
  // A logical dateTime prints its capture in record zone (ADR-0087).
  const recorded = recordZoneText(
    value,
    dateTimeBindings(view.projections.surface.payload).get(fieldId)?.zoneSource
      .kind === 'companyBusinessCalendar',
  );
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
  const said = valueWords(view, fieldId, value);
  if (said !== undefined) return said;
  if (field?.kind === 'addressFieldType')
    return SavedAddressSchema.safeParse(value).data?.text ?? '';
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
  const measure =
    field || gives !== undefined ? undefined : totalMeasure(view, fieldId);
  if (measure && typeof value === 'string')
    return totalText(
      measure,
      withDeclaredDecimals(view, fieldId, value),
      record,
    );
  const result = record.displayValues?.[fieldId] ?? text(value);
  if (
    field &&
    ['exactDecimalFieldType', 'quantityFieldType'].includes(field.kind) &&
    /^-?\d+\.\d+$/.test(result)
  )
    return result.replace(/(\.\d*?[1-9])0+$|\.0+$/, '$1');
  const civil = readCivilDate(
    field?.kind ?? (gives === 'date' ? 'dateFieldType' : undefined),
    result,
  );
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

/**
 * EXCEL-OUT-1: what a stored value of a record is, for an Excel file. `words`
 * is what a CSV would say; a figure, a day and a moment keep their kind, and
 * everything else reads in the words of the page. A moment is the clock of
 * `zone`, the company's; without one it is UTC.
 */
export function fieldFileCell(
  view: RequestRuntimeView,
  record: SemanticRecordDto,
  fieldId: string,
  value: ImmutableJsonValue,
  words: string,
  zone: string | null,
): FileCell {
  const saved = SavedDateTimeSchema.safeParse(value);
  if (saved.success) return momentCell(saved.data.instant, zone);
  const field = presentedField(view, fieldId);
  const measure = field ? undefined : totalMeasure(view, fieldId);
  if (measure && typeof value === 'string')
    return figureCell(
      value,
      typeof measure === 'string'
        ? null
        : logicalSuffix(measure, record, record),
    );
  if (typeof value === 'boolean') return value ? 'Yes' : 'No';
  // A choice, a price rule's proposal and an address read as their words.
  if (
    field?.kind === 'enumFieldType' ||
    field?.kind === 'addressFieldType' ||
    choiceWords(view, fieldId, value) !== undefined ||
    priceProposalFields(view.projections.surface.payload).has(fieldId)
  )
    return displayFieldValue(view, record, fieldId, value);
  if (typeof value === 'number') return figureCell(String(value));
  if (typeof value !== 'string') return words;
  if (field?.logical?.logicalType === 'money')
    return figureCell(value, logicalSuffix(field.logical, record));
  if (field?.logical?.logicalType === 'quantity') {
    const cell = figureCell(value);
    return cell?.kind === 'number'
      ? { ...cell, unit: logicalSuffix(field.logical) ?? '' }
      : cell;
  }
  if (
    field &&
    [
      'integerFieldType',
      'exactDecimalFieldType',
      'moneyFieldType',
      'quantityFieldType',
    ].includes(field.kind)
  )
    return figureCell(value);
  const day = readCivilDate(field?.kind, value);
  if (day) return dayCell(day.toISOString().slice(0, 10));
  if (field?.kind === 'dateTimeFieldType' && Number.isFinite(Date.parse(value)))
    return isDateOnlyField(view, fieldId)
      ? dayCell(new Date(value).toISOString().slice(0, 10))
      : momentCell(value, zone);
  return words;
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
 * puts it into words by `outsideText`, as the public site does. It holds no
 * words those readers do not have (migration `outside_site`): a date with a
 * time that a company made says the hour where it was entered, one that a form
 * keeps as a day is a day, and another is its moment alone. A choice, a stage
 * or a text offered as a choice that this release does not know has no value
 * here, never what it is kept by.
 * `kept`: this person may not see it; `uncounted`: an amount whose currency is
 * not in what a page of staff is given.
 */
export function outsideAnswerOf(
  view: RequestRuntimeView,
  record: SemanticRecordDto,
  fieldId: string,
  value: ImmutableJsonValue,
  /** Of a line: the record it is a line of. */
  header?: SemanticRecordDto,
): OutsideAnswer | 'kept' | 'uncounted' {
  if (value === null) return { value };
  const field = presentedField(view, fieldId);
  const moment = SavedDateTimeSchema.safeParse(value).data;
  if (moment)
    return { kind: 'dateTime', value: moment.instant, local: moment.civil };
  if (
    field?.kind === 'dateTimeFieldType' &&
    typeof value === 'string' &&
    Number.isFinite(Date.parse(value)) &&
    isDateOnlyField(view, fieldId)
  )
    return { kind: 'date', value: new Date(value).toISOString().slice(0, 10) };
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
  const offered =
    field?.kind === 'textFieldType' ? offeredWords(view, fieldId) : undefined;
  if (offered) return { kind: 'text', value: offered.get(String(value)) };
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
  if (field?.kind === 'moneyFieldType') return 'uncounted';
  return {
    kind: field?.kind.replace(/FieldType$/u, '') ?? 'text',
    value: record.displayValues?.[fieldId] ?? text(value),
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
  // FORMULAS-1: no file brings a worked-out yes/no in, so it leaves as words.
  if (typeof value === 'boolean' && workedIn(view).has(fieldId))
    return value ? 'Yes' : 'No';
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
