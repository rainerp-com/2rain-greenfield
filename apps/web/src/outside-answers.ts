import { SavedAddressSchema } from '@north-star/canonical-model';

import {
  billedCustomer,
  priceProposalFields,
  priceProposalWords,
} from '../../../packages/customization/src/rate-price-words.js';
import type {
  ImmutableJsonValue,
  RequestRuntimeView,
} from '../../../packages/runtime/src/request-runtime-view.js';
import type { SemanticRecordDto } from '../../../packages/runtime/src/semantic-query-gateway.js';
import { recordZoneText } from './date-time-field.js';
import {
  choiceWords,
  isDateOnlyField,
  presentedField,
  text,
  totalMeasure,
} from './field-value-format.js';
import type { OutsideAnswer } from './outside-parts.js';
import type { CompiledLogicalField } from './surface-contract.js';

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
