import {
  comingOn,
  stillNeeded,
  type ExtraOrdered,
  type OrderedForLine,
  type OrderLinePurpose,
  type OrderLineToSave,
  type OrderOffer,
  type OrderPurposes,
  type RecordSupply,
  type RecordSupplyLine,
} from '../../../packages/canonical-model/src/ordered-for.js';
import { unitsDecimal } from '../../../packages/canonical-model/src/line-stock.js';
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
  /** Lines about to be saved that order more than is still to order. */
  readonly beyond: (
    view: RequestRuntimeView,
    company: string,
    orderEntityId: string,
    lines: readonly OrderLineToSave[],
  ) => Promise<readonly ExtraOrdered[]>;
  /** The person's yes to exactly these. */
  readonly agree: (extras: readonly ExtraOrdered[]) => void;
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

/** A quantity with its line's unit. */
export const count = (line: RecordSupplyLine, quantity: string) =>
  `${quantity}${line.unit ? ` ${line.unit}` : ''}`;

const STATUS: Record<OrderedForLine['status'], string> = {
  draft: ' (draft, not sent yet)',
  waiting: ' (not on order yet)',
  open: '',
  closed: ' (order closed)',
};
/** Why an order that names this line brings nothing for it now. */
const MISFIT: Record<NonNullable<OrderedForLine['misfit']>, string> = {
  item: 'brings another part than this line now asks for',
  unit: 'is in another unit than this line is counted in',
  place: 'goes to another place than this line is taken from',
  two: 'names lines of two records, so nothing is held for either',
};

/** What is said of what still comes for a line, beside the table. */
function comingNotes(line: RecordSupplyLine): string[] {
  const notes = line.orders.flatMap((order) =>
    order.misfit !== null && comingOn({ ...order, misfit: null }) > 0n
      ? [
          `${named(line)}: ${order.order} ${MISFIT[order.misfit]}. It is not counted for this line.`,
        ]
      : [],
  );
  const coming = line.orders.reduce((sum, order) => sum + comingOn(order), 0n);
  if (coming === 0n) return notes;
  if (line.followed)
    return [
      ...notes,
      `${named(line)} is followed by lot or serial number, so nothing is held by itself. Take it when it is here, and choose its number then.`,
    ];
  const needs = stillNeeded({ owed: line.owed, held: line.held ?? '0' });
  return line.held === null || coming <= needs
    ? notes
    : [
        ...notes,
        needs === 0n
          ? `${named(line)}: ${count(line, unitsDecimal(coming))} still to come, and it needs no more. What comes is free stock.`
          : `${named(line)}: ${count(line, unitsDecimal(coming))} still to come, and it needs ${count(line, unitsDecimal(needs))}. What comes first is held, up to that; the rest is free stock.`,
      ];
}

export function supplyWords(supply: RecordSupply): SupplyWords | null {
  if (supply.status === 'withheld')
    return { rows: [], notes: ['Not shown to you.'] };
  const rows = supply.lines.flatMap((line) =>
    line.orders.map((order) => ({
      line: named(line),
      order: { name: order.order, recordId: order.orderId },
      cells: [
        `${count(line, order.ordered)}${STATUS[order.status]}`,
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
    ...comingNotes(line),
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
      return line.says.needs === '0'
        ? 'It needs no more. What arrives is free stock.'
        : `It needs ${line.says.needs} now. What arrives above that is free stock.`;
    case 'shared':
      return `It still needs ${line.says.needs}, and ${line.says.coming} are coming for it, on other orders too. What comes first is held: ${line.says.least === '0' ? 'at most' : `between ${line.says.least} and`} ${line.says.most} of this line; the rest is free stock.`;
    case 'done':
      return 'Nothing more comes on this line.';
    case 'upTo':
      return 'What arrives is held for it up to what it still needs then; how much that is, is not shown to you.';
    case 'followed':
      return 'This item is followed by lot or serial number, so nothing is held by itself. When it is here, take it there and choose its number.';
    case 'otherUnit':
      return 'That line is counted in another unit, so nothing is held for it. What arrives is free stock.';
    case 'otherPlace':
      return 'That line is taken from another place, so nothing is held for it. What arrives is free stock.';
    case 'noPlace':
      return 'That line names no place to take from, so nothing is held for it. What arrives is free stock.';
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

/** What is asked before an order's lines are saved: one sentence a line. */
export function extraSentences(extras: readonly ExtraOrdered[]): string[] {
  return extras.map((extra) => {
    const what = `${extra.record}, line ${String(extra.lineNumber)}${extra.item ? ` · ${extra.item}` : ''}`;
    const covered = [
      ...(extra.held === '0' ? [] : [`${extra.held} here and held for it`]),
      ...(extra.others === '0'
        ? []
        : [
            `${extra.others} already coming${extra.orders.length ? ` on ${extra.orders.join(', ')}` : ' on this order'}`,
          ]),
    ];
    return `${what}: ${extra.needs === '0' ? 'needs no more' : `still needs ${extra.needs}`}${covered.length ? `, with ${covered.join(' and ')}` : ''}. ${extra.extra} of the ${extra.quantity} on this order would be free stock.`;
  });
}
export const ORDER_EXTRA_LABEL = 'Order them anyway';
