import {
  decimalUnits,
  unitsDecimal,
} from '../../../packages/canonical-model/src/line-stock.js';
import type {
  CurrencyAmount,
  LinkedTypeFigures,
} from '../../../packages/canonical-model/src/record-linked-figures.js';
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

/** COST-MANY-1: the figures of the cost-collecting records that link here. */
export type LinkedFiguresGateway = (
  view: RequestRuntimeView,
  company: string,
  record: RecordKey,
) => Promise<readonly LinkedTypeFigures[]>;

type Posted = SemanticRecordDto['costObjectProfitAndLoss'];

const decimals = (amount: string) => amount.split('.')[1]?.length ?? 0;
/** Exact plus and minus of plain decimals, at the most decimals of any. */
function combined(
  plus: readonly string[],
  minus: readonly string[] = [],
): string {
  const sum = (amounts: readonly string[]) =>
    amounts.reduce((total, amount) => total + decimalUnits(amount), 0n);
  const scale = Math.max(0, ...[...plus, ...minus].map(decimals));
  const [whole, fraction = ''] = unitsDecimal(sum(plus) - sum(minus)).split(
    '.',
  );
  return scale ? `${whole!}.${fraction.padEnd(scale, '0')}` : whole!;
}
const NOT_SHOWN = 'Not shown';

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
  // A currency that only has a cost keeps its row, so no cost drops out.
  const costOnly = (available?.totals ?? []).filter(
    (total) =>
      decimalUnits(total.cost) !== 0n &&
      !invoiced.totals.some(({ currency }) => currency === total.currency),
  );
  const rows = [
    ...invoiced.totals.map(({ currency, invoiced: sent, draft }) => [
      currency,
      sent,
      draft,
      cost(currency, sent),
    ]),
    ...costOnly.map((total) => {
      const none = combined([total.cost], [total.cost]);
      return [total.currency, none, none, total.cost];
    }),
  ];
  return {
    rows,
    notes: [
      available?.totals
        ? `Invoiced less cost: ${rows
            .map(
              ([currency, sent, , spent]) =>
                `${currency!} ${combined([sent!], [spent!])}`,
            )
            .join(', ')}. Drafts and time recorded are not in it.`
        : 'Invoiced less cost is not shown, because the cost is not shown to you.',
      'Before tax. Voided invoices are left out; credits given later are not taken off. ' +
        (available?.sources?.includes('document')
          ? 'The margin counts only the invoice lines posted to this record.'
          : 'These invoices are not in the margin.'),
    ],
  };
}

/** What one line of the linked table knows; null: may not be read. */
interface LinkedLine {
  readonly from: string;
  readonly invoiced: readonly CurrencyAmount[] | null;
  readonly cost: readonly CurrencyAmount[] | null;
}

/**
 * COST-MANY-1: this record and the records that link to it, one line each per
 * currency, and one line together. A cost is posted to one record only and
 * each record stands in one line only, so the last line counts nothing twice.
 * A figure somebody may not read is "Not shown", there and in every sum.
 */
export function linkedFiguresWords(
  own: {
    readonly invoiced: RecordInvoiced | undefined;
    readonly posted: Posted;
  },
  linked: readonly LinkedTypeFigures[],
  label: (entityId: string) => string,
): {
  readonly rows: readonly (readonly string[])[];
  readonly notes: readonly string[];
} {
  const ready = linked.filter((type) => type.status === 'ready');
  const lines: LinkedLine[] = [
    {
      from: 'This record',
      // Undefined: nothing bills this record type.
      invoiced:
        own.invoiced === undefined
          ? []
          : own.invoiced.status === 'ready'
            ? own.invoiced.totals.map(({ currency, invoiced }) => ({
                currency,
                amount: invoiced,
              }))
            : null,
      cost:
        own.posted?.status === 'available' && own.posted.totals
          ? own.posted.totals.map(({ currency, cost }) => ({
              currency,
              amount: cost,
            }))
          : null,
    },
    ...ready.map((type) => ({
      from: `${label(type.entityId)} (${String(type.records)})`,
      invoiced: type.invoiced,
      cost: type.cost,
    })),
  ];
  const whole = ready.length === linked.length;
  const known = lines.flatMap((line) => [
    ...(line.invoiced ?? []),
    ...(line.cost ?? []),
  ]);
  const zero = (currency: string) => {
    const like = known.find((part) => part.currency === currency)!.amount;
    return combined([like], [like]);
  };
  const amount = (
    parts: readonly CurrencyAmount[] | null,
    currency: string,
  ): string | null =>
    parts &&
    (parts.find((part) => part.currency === currency)?.amount ??
      zero(currency));
  const row = (
    from: string,
    currency: string,
    invoiced: string | null,
    cost: string | null,
  ) => [
    from,
    currency,
    invoiced ?? NOT_SHOWN,
    cost ?? NOT_SHOWN,
    invoiced === null || cost === null
      ? NOT_SHOWN
      : combined([invoiced], [cost]),
  ];
  const together = (key: 'invoiced' | 'cost', currency: string) => {
    if (!whole) return null;
    const parts: string[] = [];
    for (const line of lines) {
      const part = amount(line[key], currency);
      if (part === null) return null;
      parts.push(part);
    }
    return combined(parts);
  };
  const missing = ready.reduce(
    (total, type) => total + type.partsNotIncluded,
    0,
  );
  const tooMany = linked.filter((type) => type.status === 'tooMany');
  const unread =
    linked.some((type) => type.status === 'withheld') ||
    lines.some((line) => !line.invoiced || !line.cost);
  return {
    rows: [...new Set(known.map((part) => part.currency))]
      .sort()
      .flatMap((currency) => [
        ...lines.map((line) =>
          row(
            line.from,
            currency,
            amount(line.invoiced, currency),
            amount(line.cost, currency),
          ),
        ),
        row(
          'Together',
          currency,
          together('invoiced', currency),
          together('cost', currency),
        ),
      ]),
    notes: [
      ...(known.length
        ? [
            'Each cost is posted to one record only. The cost of a linked record is shown here and stays on that record: it is not in the margin above.',
            'Issued invoices before tax. Drafts, credits given later and time recorded are not in these figures. A linked record counts whole, also when it links to other records too.',
          ]
        : unread || tooMany.length
          ? []
          : ['Nothing is invoiced or posted on this record or those linked.']),
      ...(unread
        ? [
            'Some figures of this record or of records that can link to it are not shown to you.',
          ]
        : []),
      ...tooMany.map(
        (type) =>
          `More ${label(type.entityId)} link here than this page adds up, so their figures are left out and nothing is added together.`,
      ),
      ...(missing
        ? [
            `${String(missing)} stock ${missing === 1 ? 'line' : 'lines'} taken for linked records ${missing === 1 ? 'has' : 'have'} no cost here; open those records to see why.`,
          ]
        : []),
    ],
  };
}
