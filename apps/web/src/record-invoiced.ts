import type { RecordInvoiced } from '../../../packages/canonical-model/src/record-invoiced.js';
import type { RequestRuntimeView } from '../../../packages/runtime/src/request-runtime-view.js';
import type { SemanticRecordDto } from '../../../packages/runtime/src/semantic-query-gateway.js';

interface RecordKey {
  readonly entityId: string;
  readonly recordId: string;
}
/** REPAIR-EDGES-1: what was invoiced from a record; null: nothing bills it. */
export type RecordInvoicedGateway = (
  view: RequestRuntimeView,
  company: string,
  record: RecordKey,
) => Promise<RecordInvoiced | null>;
/** One record a bill was raised from; null: this person may not open it. */
export interface RaisedFrom {
  readonly entityId: string;
  readonly record: SemanticRecordDto | null;
}
/** The records listed, and how many more there are. */
export interface RaisedFromRecords {
  readonly records: readonly RaisedFrom[];
  readonly more: number;
}
export type RaisedFromGateway = (
  view: RequestRuntimeView,
  company: string,
  invoice: RecordKey,
) => Promise<RaisedFromRecords>;

type Posted = SemanticRecordDto['costObjectProfitAndLoss'];

/**
 * The words beside a record's costs. A cost the ledger did not answer is said
 * to be not shown; it is 0.00 only when the ledger answered and holds none.
 */
export function invoicedWords(
  invoiced: RecordInvoiced,
  posted: Posted,
): {
  readonly rows: readonly (readonly string[])[];
  readonly notes: readonly string[];
} {
  if (invoiced.status === 'withheld')
    return {
      rows: [],
      notes: [
        'What was invoiced from this record is not shown to you: you may not read all of it, or it could not be read just now.',
      ],
    };
  if (!invoiced.totals.length)
    return { rows: [], notes: ['Nothing is invoiced from this record.'] };
  const available = posted?.status === 'available' ? posted : undefined;
  const cost = (currency: string, like: string) =>
    !available?.totals
      ? 'Not shown'
      : (available.totals.find((total) => total.currency === currency)?.cost ??
        like.replace(/\d/gu, '0').replace(/^0+(?=0)/u, ''));
  return {
    rows: invoiced.totals.map(({ currency, invoiced: sent, draft }) => [
      currency,
      sent,
      draft,
      cost(currency, sent),
    ]),
    notes: [
      'Before tax. Voided invoices are left out; credits given later are not taken off. ' +
        (available?.sources?.includes('document')
          ? 'The margin counts only the invoice lines posted to this record.'
          : 'These invoices are not in the margin.'),
    ],
  };
}
