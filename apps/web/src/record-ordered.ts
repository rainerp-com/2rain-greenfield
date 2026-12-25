import { decimalUnits } from '../../../packages/canonical-model/src/line-stock.js';
import type {
  OrderedCostLine,
  RecordOrdered,
} from '../../../packages/canonical-model/src/ordered-cost.js';
import type { RequestRuntimeView } from '../../../packages/runtime/src/request-runtime-view.js';
import type { SemanticRecordDto } from '../../../packages/runtime/src/semantic-query-gateway.js';
import { combined } from './record-invoiced.js';

/** SMALL-GAPS-271: what is ordered for a record; null: nothing says so. */
export type RecordOrderedGateway = (
  view: RequestRuntimeView,
  company: string,
  record: { readonly entityId: string; readonly recordId: string },
) => Promise<RecordOrdered | null>;

const lineName = ({ line, order }: OrderedCostLine) =>
  line === null ? order : `${line}, ${order}`;

/**
 * Posted, ordered, and both together, each in a column that says which it is.
 * The posted cost comes from the ledger's own answer; where that is not shown,
 * nothing here is, for what is ordered would tell a part of it.
 */
export function orderedWords(
  ordered: RecordOrdered,
  posted: SemanticRecordDto['costObjectProfitAndLoss'],
): {
  readonly rows: readonly (readonly string[])[];
  readonly open: readonly {
    readonly line: OrderedCostLine;
    readonly words: string;
  }[];
  readonly notes: readonly string[];
} {
  const costs = posted?.status === 'available' ? posted.totals : undefined;
  if (ordered.status === 'withheld' || !costs)
    return {
      rows: [],
      open: [],
      notes: [
        'What is ordered for this record and not billed is not shown to you: you may not read all of it, or it could not be read just now.',
      ],
    };
  if (ordered.status === 'tooMany')
    return {
      rows: [],
      open: [],
      notes: [
        'This record, or what is ordered for it, has more lines than this page adds up, so no figure of it is shown. The posted cost above is whole.',
      ],
    };
  const amountIn = (
    totals: readonly { readonly currency: string }[],
    currency: string,
    key: 'cost' | 'amount',
  ) =>
    (
      totals.find((total) => total.currency === currency) as
        Record<string, string> | undefined
    )?.[key] ?? '0.00';
  const currencies = [
    ...new Set([
      ...ordered.totals.map(({ currency }) => currency),
      ...(ordered.totals.length || ordered.billed.length
        ? costs
            .filter(({ cost }) => decimalUnits(cost) !== 0n)
            .map(({ currency }) => currency)
        : []),
    ]),
  ].sort();
  /** Every ordered line is counted here and billed in full. */
  const whole =
    !ordered.withoutAmount &&
    !ordered.stocked &&
    ordered.billed.every(
      ({ amount, billed, otherCurrency }) =>
        !otherCurrency && decimalUnits(billed) >= decimalUnits(amount),
    );
  const notes = [
    ...ordered.billed.map((line) => {
      const more = decimalUnits(line.billed) - decimalUnits(line.amount);
      if (line.otherCurrency)
        return `${lineName(line)}: ordered ${line.amount} ${line.currency}, billed ${
          decimalUnits(line.billed) === 0n
            ? ''
            : `${line.billed} ${line.currency} and more `
        }in another currency, so the two are not compared. The bill counts, what was ordered no longer does.`;
      const less = more < 0n && combined([line.amount], [line.billed]);
      return `${lineName(line)}: ordered ${line.amount}, billed ${line.billed} ${line.currency}${
        more === 0n
          ? ''
          : more > 0n
            ? `, ${combined([line.billed], [line.amount])} more`
            : `, ${String(less)} less`
      }. The bill counts, what was ordered no longer does.${
        // A cheaper bill or a bill for a part: the amounts do not say which.
        less
          ? ` If the other ${less} is still to be billed, it is not in this figure.`
          : ''
      }`;
    }),
    ...(ordered.billedElsewhere
      ? [
          `${String(ordered.billedElsewhere)} of these ordered lines ${ordered.billedElsewhere === 1 ? 'is' : 'are'} on a bill that does not name this record as its cost, so what is ordered still counts here.`,
        ]
      : []),
    ...(ordered.withoutAmount
      ? [
          `${String(ordered.withoutAmount)} ordered ${ordered.withoutAmount === 1 ? 'line has' : 'lines have'} no amount and ${ordered.withoutAmount === 1 ? 'is' : 'are'} not counted here.`,
        ]
      : []),
    ...(ordered.stocked
      ? [
          `${String(ordered.stocked)} ordered ${ordered.stocked === 1 ? 'line' : 'lines'} of goods kept in stock ${ordered.stocked === 1 ? 'is' : 'are'} not counted here: they cost this record when they are taken.`,
        ]
      : []),
  ];
  return {
    rows: currencies.map((currency) => {
      const cost = amountIn(costs, currency, 'cost');
      const open = amountIn(ordered.totals, currency, 'amount');
      return [currency, cost, open, combined([cost, open])];
    }),
    open: ordered.lines.map((line) => ({
      line,
      words: `${lineName(line)}: ${line.amount} ${line.currency}`,
    })),
    notes: [
      ...(ordered.lines.length
        ? [
            'What is ordered is not posted and is in no margin on this page. An issued bill for an ordered line takes its place.',
          ]
        : whole
          ? ['Nothing is ordered for this record that is not billed.']
          : []),
      ...notes,
    ],
  };
}
