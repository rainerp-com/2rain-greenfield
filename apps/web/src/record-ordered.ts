import { decimalUnits } from '../../../packages/canonical-model/src/line-stock.js';
import type {
  BilledLine,
  OrderedCostLine,
  RecordOrdered,
} from '../../../packages/canonical-model/src/ordered-cost.js';
import type { RequestRuntimeView } from '../../../packages/runtime/src/request-runtime-view.js';
import type { SemanticRecordDto } from '../../../packages/runtime/src/semantic-query-gateway.js';
import { stateLabelFromId } from './linked-step-review.js';
import { combined } from './record-invoiced.js';

/** SMALL-GAPS-271: what is ordered for a record; null: nothing says so. */
export type RecordOrderedGateway = (
  view: RequestRuntimeView,
  company: string,
  record: { readonly entityId: string; readonly recordId: string },
) => Promise<RecordOrdered | null>;

const lineName = ({ line, order }: OrderedCostLine) =>
  line === null ? order : `${line}, ${order}`;

/** ORDERED-PARTS-1: what bills say of one ordered line, and what is left. */
function billedWords(line: BilledLine): string {
  const { amount, billed, counted, currency, rest } = line;
  const said = `${lineName(line)}: `;
  if (line.otherCurrency)
    return `${said}ordered ${amount} ${currency}, billed ${
      decimalUnits(billed) === 0n ? '' : `${billed} ${currency} and more `
    }in another currency, so the two are not compared. The bill counts, what was ordered no longer does.`;
  const credit = line.credited
    ? `, after ${line.credited} the supplier credited`
    : '';
  const open = decimalUnits(rest) !== 0n;
  if (counted) {
    const left = decimalUnits(counted.ordered) - decimalUnits(counted.billed);
    return `${said}${counted.ordered} ${counted.unit} ordered for ${amount}, ${counted.billed} ${counted.unit} billed for ${billed} ${currency}${credit}. ${
      left > 0n
        ? `The ${combined([counted.ordered], [counted.billed])} ${counted.unit} not billed yet still ${open ? `count, at the ordered price: ${rest}` : 'come to 0.00'}.`
        : 'All of it is billed, so nothing of it counts as ordered.'
    }${
      counted.priceOnly
        ? ` A credit without a quantity in ${counted.unit} lowers what was billed and gives no quantity back.`
        : ''
    }`;
  }
  const more = decimalUnits(billed) - decimalUnits(amount);
  return `${said}ordered ${amount}, billed ${billed} ${currency}${credit}${
    more > 0n ? `, ${combined([billed], [amount])} more` : ''
  }. ${
    open
      ? `The other ${rest} still counts as ordered.`
      : 'Nothing of it counts as ordered any more.'
  }`;
}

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
  /** Every ordered line is counted here, and nothing of it is to come. */
  const whole =
    !ordered.withoutAmount &&
    !ordered.stocked &&
    ordered.billed.every(({ otherCurrency }) => !otherCurrency);
  const stages = [
    ...new Set(
      ordered.stages.flatMap(({ orderEntityId, stateIds }) =>
        stateIds.map((id) => stateLabelFromId(id, orderEntityId)),
      ),
    ),
  ];
  const notes = [
    ...ordered.billed.map(billedWords),
    ...(ordered.creditsAside
      ? [
          `${String(ordered.creditsAside)} ${ordered.creditsAside === 1 ? 'line' : 'lines'} of a supplier’s credit ${ordered.creditsAside === 1 ? 'gives' : 'give'} nothing back to what is ordered: only a credit that names the line of the bill does, for the same record and in the same currency.`,
        ]
      : []),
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
            'What is ordered is not posted and is in no margin on this page. An issued bill takes the place of what it bills.',
            `What is left counts while the order is ${stages.join(' or ')}. Only a person knows that nothing more comes, and ends it by moving the order out of ${stages.length > 1 ? 'these stages' : `${stages.join('')}, for example by closing it`}.`,
          ]
        : whole
          ? ['Nothing is ordered for this record that is not billed.']
          : []),
      ...notes,
    ],
  };
}
