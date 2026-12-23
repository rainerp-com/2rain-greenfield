import type {
  OrderLinePurpose,
  OrderOffer,
  OrderPurposes,
  RecordSupply,
  RecordSupplyLine,
} from '../../../packages/canonical-model/src/ordered-for.js';
import type { RequestRuntimeView } from '../../../packages/runtime/src/request-runtime-view.js';

/**
 * PART-FOR-JOB-1: the words of what was ordered for a record, of what an
 * order's lines are for, and of the notice above an order's form that starts
 * with a record's short lines. The figures come from the signed-in person's
 * own reads; what is not theirs is said to be not shown, never 0.
 */
interface RecordKey {
  readonly entityId: string;
  readonly recordId: string;
}
export interface OrderedForGateway {
  readonly forRecord: (
    view: RequestRuntimeView,
    company: string,
    record: RecordKey,
  ) => Promise<RecordSupply | null>;
  readonly forOrder: (
    view: RequestRuntimeView,
    company: string,
    record: RecordKey,
  ) => Promise<OrderPurposes | null>;
  readonly offer: (
    view: RequestRuntimeView,
    company: string,
    orderEntityId: string,
    record: RecordKey,
  ) => Promise<OrderOffer | null>;
}

/** The query of an order's form that starts with a record's short lines. */
export const ORDER_FOR = 'orderFor';
export const orderForValue = ({ entityId, recordId }: RecordKey) =>
  `${entityId}~${recordId}`;
export function readOrderFor(value: string | null): RecordKey | null {
  const match = /^([^~]{1,180})~([0-9a-f-]{36})$/u.exec(value ?? '');
  return match ? { entityId: match[1]!, recordId: match[2]! } : null;
}

const named = (line: {
  readonly lineNumber: number;
  readonly item: string | null;
}) => `Line ${String(line.lineNumber)}${line.item ? ` · ${line.item}` : ''}`;

export interface SupplyWords {
  readonly rows: readonly {
    readonly line: string;
    /** The order's name and record; null when nothing is ordered. */
    readonly order: { readonly name: string; readonly recordId: string } | null;
    readonly cells: readonly string[];
  }[];
  readonly notes: readonly string[];
}
export const SUPPLY_COLUMNS = [
  'Line',
  'Order',
  'Ordered',
  'Expected on',
  'Received',
] as const;

const count = (line: RecordSupplyLine, quantity: string) =>
  `${quantity}${line.unit ? ` ${line.unit}` : ''}`;

export function supplyWords(supply: RecordSupply): SupplyWords | null {
  if (supply.status === 'withheld')
    return { rows: [], notes: ['Not shown to you.'] };
  const rows = supply.lines.flatMap((line) =>
    line.orders.map((order) => ({
      line: named(line),
      order: { name: order.order, recordId: order.orderId },
      cells: [
        `${count(line, order.ordered)}${order.status === 'draft' ? ' (draft, not sent yet)' : order.status === 'closed' ? ' (order closed)' : ''}`,
        order.expected ?? '—',
        count(line, order.received),
      ],
    })),
  );
  const notes = supply.lines.flatMap((line) => [
    ...(line.held === null || line.held === '0'
      ? []
      : [
          `${named(line)}: ${count(line, line.held)} here and held for this record. Nobody else can take it.`,
        ]),
    ...(line.toOrder === '0'
      ? []
      : [
          `${named(line)}: ${count(line, line.toOrder)} still to order${supply.shelfRead ? '' : ' at most; what is free in stock is not shown to you'}.`,
        ]),
  ]);
  return rows.length || notes.length ? { rows, notes } : null;
}

/** What an order's page says of one line that was bought for a record. */
export function purposeWords(line: OrderLinePurpose): string {
  switch (line.says.kind) {
    case 'waits':
      return 'What arrives is held for it.';
    case 'hidden':
      return 'For a record you cannot open.';
    case 'over':
      return `No longer needed there: ${line.says.state === null ? 'the record or its line was removed' : `the record is ${line.says.state}`}. What arrives is free stock.`;
    case 'less':
      return `It needs ${line.says.needs} now. What arrives above that is free stock.`;
    case 'otherItem':
      return 'That line names another item, so nothing is held for it. What arrives is free stock.';
    case 'two':
      return 'It names lines of two records, so nothing is held for either. What arrives is free stock.';
  }
}
export const purposeName = named;

/** The record was moved on, or this person may not read what it needs. */
export const ORDER_FOR_UNREAD =
  'What the record still needs could not be filled in: it may have moved on, or you may not be able to open it. Nothing was filled in.';

/** Above the order's form that starts with a record's lines. */
export function offerNotice(offer: OrderOffer): string {
  const lines = offer.lines.length;
  return lines
    ? `${String(lines)} ${lines === 1 ? 'line is' : 'lines are'} filled in for ${offer.record}: what it still needs and is neither held, free in stock nor ordered yet. Check them, choose the rest and save. Nothing is ordered until you do.`
    : `Nothing of ${offer.record} is short now: everything it needs is held, free in stock or already ordered. No line was filled in.`;
}
