import {
  type ArrivalGiven,
  type GivenHoldShown,
  comingOn,
  stillNeeded,
  type ExtraOrdered,
  type OrderLinesAsked,
  type OrderedForLine,
  type OrderLinePurpose,
  type OrderLineToSave,
  type OrderOffer,
  type OrderPurposes,
  type RecordSupply,
  type RecordSupplyLine,
} from '../../../packages/canonical-model/src/ordered-for.js';
import {
  decimalUnits,
  unitsDecimal,
} from '../../../packages/canonical-model/src/line-stock.js';
import type {
  HeldInPart,
  OrderedAtEnd,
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
/** DROP-SHIP-1: `deliver`: the order the supplier takes to the customer. */
interface OrderForKey extends RecordKey {
  readonly deliver?: true;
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
  /** WAITING-STOCK-1: what an arrival brought for lines that waited. */
  readonly forArrival?: (
    view: RequestRuntimeView,
    company: string,
    record: RecordKey,
  ) => Promise<ArrivalGiven | null>;
  readonly offer: (
    view: RequestRuntimeView,
    company: string,
    orderEntityId: string,
    record: OrderForKey,
  ) => Promise<OrderOffer | null>;
  /** TAKEN-LINE-1: the lines of a record that hold less than they need. */
  readonly heldInPart: (
    view: RequestRuntimeView,
    company: string,
    record: RecordKey,
  ) => Promise<readonly HeldInPart[] | 'withheld'>;
  /** LINES-FOLLOW-1: its lines in words alone, whose item is not chosen. */
  readonly withoutItem?: (
    view: RequestRuntimeView,
    company: string,
    record: RecordKey,
  ) => Promise<readonly string[] | 'withheld'>;
  /** TAKEN-LINE-1: what is still to come for a record this move ends. */
  readonly endsWith: (
    view: RequestRuntimeView,
    company: string,
    operationId: string,
    recordId: string,
  ) => Promise<OrderedAtEnd | null>;
  /** What a form will order beyond what is still to order. */
  readonly beyond: (
    view: RequestRuntimeView,
    company: string,
    orderEntityId: string,
    header: Readonly<Record<string, unknown>>,
    lines: readonly OrderLineToSave[],
  ) => Promise<OrderLinesAsked>;
  /** The person's yes to exactly these. */
  readonly agree: (asked: OrderLinesAsked) => void;
}

/** The query of an order's form that starts with a record's short lines. */
export const ORDER_FOR = 'orderFor';
export const orderForValue = (
  { entityId, recordId }: RecordKey,
  deliver = false,
) => `${entityId}~${recordId}${deliver ? '~deliver' : ''}`;
export function readOrderFor(value: string | null): OrderForKey | null {
  const match = /^([^~]{1,180})~([0-9a-f-]{36})(~deliver)?$/u.exec(value ?? '');
  return match
    ? {
        entityId: match[1]!,
        recordId: match[2]!,
        ...(match[3] && { deliver: true }),
      }
    : null;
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
  /** The orders keep a price: the last column is shown. */
  readonly amounts?: boolean;
}
export const SUPPLY_COLUMNS = [
  'Line',
  'Order',
  'Ordered',
  'Expected on',
  'Received',
  'Still to deliver or bill',
] as const;
/** SECTIONS-ONE-BILL-1: an amount, or why there is none. */
const openCell = (open: OrderedForLine['open']) =>
  open === undefined || open === null
    ? '—'
    : open === 'withheld'
      ? 'Not shown to you'
      : open === 'otherCurrency'
        ? 'Billed in another currency'
        : money(open);
const money = (one: {
  readonly currency: string | null;
  readonly amount: string;
}) =>
  `${one.currency ? `${one.currency} ` : ''}${one.amount.replace(/\B(?=(?:\d{3})+(?=\.))/gu, ',')}`;

/** What suppliers still have to deliver or bill, one sum for each currency. An
 * order that is not sent yet is not in it; one amount that is kept from the
 * person leaves no sum. */
function openNotes(orders: readonly OrderedForLine[]): string[] {
  const sent = orders.filter(
    ({ status, open }) =>
      (status === 'open' || status === 'closed') && open !== undefined,
  );
  if (!sent.length || sent.some(({ open }) => open === 'withheld')) return [];
  const sums = new Map<string | null, bigint>();
  for (const { open } of sent)
    if (open && open !== 'withheld' && open !== 'otherCurrency')
      sums.set(
        open.currency,
        (sums.get(open.currency) ?? 0n) + decimalUnits(open.amount),
      );
  const said = [...sums]
    .sort(([a], [b]) => String(a).localeCompare(String(b)))
    .filter(([, units]) => units > 0n)
    .map(([currency, units]) => {
      const [whole, cents = ''] = unitsDecimal(units).split('.');
      return money({ currency, amount: `${whole!}.${cents.padEnd(2, '0')}` });
    });
  const unknown = [
    ...new Set(
      sent.flatMap(({ order, open }) =>
        open === 'otherCurrency' ? [order] : [],
      ),
    ),
  ];
  const leftOut = unknown.length
    ? [
        `${unknown.join(' and ')} ${unknown.length === 1 ? 'is' : 'are'} left out of that: a bill of it is in another currency and names no quantity, so what is still to come is not known.`,
      ]
    : [];
  return [
    ...(said.length
      ? [
          `Suppliers still have to deliver or bill ${said.join(' and ')} for this record, before tax. An order that is not sent yet is not in it, and neither is a bill that names no line of the order.`,
        ]
      : []),
    ...leftOut,
  ];
}

/** A quantity with its line's unit. */
export const count = (line: Pick<RecordSupplyLine, 'unit'>, quantity: string) =>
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
function comingNotes(line: RecordSupplyLine, cancelled = false): string[] {
  const notes = line.orders.flatMap((order) =>
    order.misfit !== null && comingOn({ ...order, misfit: null }) > 0n
      ? [
          `${named(line)}: ${order.order} ${MISFIT[order.misfit]}. It is not counted for this line.`,
        ]
      : [],
  );
  const coming = line.orders.reduce((sum, order) => sum + comingOn(order), 0n);
  if (coming === 0n) return notes;
  // CANCELLED-ASKS-1: it is still on its way, and nobody waits for it here.
  if (cancelled)
    return [
      ...notes,
      `${named(line)}: ${count(line, unitsDecimal(coming))} still to come, and this record is cancelled. ${
        line.fromStock && !line.direct
          ? 'What comes is free stock.'
          : 'Take it off the order if it is not wanted.'
      }`,
    ];
  if (line.direct)
    return [
      ...notes,
      `${named(line)}: the supplier delivers ${count(line, unitsDecimal(coming))} straight to the customer. When you receive it, it counts as taken at once; nothing is put in stock.${
        coming > stillNeeded({ owed: line.owed, held: '0' })
          ? ` The line still needs ${count(line, line.owed)}, so more is ordered than it can take.`
          : ''
      }`,
    ];
  if (!line.fromStock)
    return [
      ...notes,
      `${named(line)} is not kept in stock, so nothing is held. ${count(line, unitsDecimal(coming))} on order: what comes is received for this line.${
        coming > stillNeeded({ owed: line.owed, held: '0' })
          ? ` It still needs ${count(line, line.owed)}, so more is ordered than it needs.`
          : ''
      }`,
    ];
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

const heldNotes = (
  line: Pick<RecordSupplyLine, 'lineNumber' | 'item' | 'unit' | 'held'>,
) =>
  line.held === null || line.held === '0'
    ? []
    : [
        `${named(line)}: ${count(line, line.held)} here and held for this record. Nobody else can take it.`,
      ];

/** WAITING-STOCK-1: where lines wait, what is left over may be held for one. */
const OR_HELD = 'free stock, or held for the next line that waits';
const orHeld = (sentence: string, waits: boolean | undefined) =>
  waits ? sentence.replace('free stock', OR_HELD) : sentence;

export function supplyWords(supply: RecordSupply): SupplyWords | null {
  if (supply.status === 'withheld')
    return { rows: [], notes: ['Not shown to you.'] };
  if (supply.status === 'inPart')
    return {
      rows: supply.lines.flatMap((line) =>
        line.orders.map((order) => ({
          line: named(line),
          order: { name: order.order, recordId: order.orderId },
          cells: [
            `${count(line, order.ordered)}${STATUS[order.status]}`,
            order.expected ?? '—',
            'Not shown to you',
          ],
        })),
      ),
      notes: [
        ...supply.lines.flatMap(heldNotes),
        'What came and what is still to order is not shown to you, because you may not see what went back to the supplier.',
      ],
    };
  const orders = supply.lines.flatMap((line) => line.orders);
  const amounts = orders.some(({ open }) => open !== undefined);
  const rows = supply.lines.flatMap((line) =>
    line.orders.map((order) => ({
      line: named(line),
      order: { name: order.order, recordId: order.orderId },
      cells: [
        `${count(line, order.ordered)}${STATUS[order.status]}`,
        order.expected ?? '—',
        count(line, order.received),
        ...(amounts ? [openCell(order.open)] : []),
      ],
    })),
  );
  const notes = supply.lines.flatMap((line) => [
    ...heldNotes(line),
    ...(line.toOrder === '0'
      ? []
      : line.direct
        ? [
            `${named(line)}: ${count(line, line.toOrder)} still to order; the supplier delivers it to the customer.`,
          ]
        : [
            `${named(line)}: ${count(line, line.toOrder)} still to order${supply.shelfRead || !line.fromStock ? '' : ' at most; what is free in stock is not shown to you'}.`,
          ]),
    ...comingNotes(line, supply.cancelled).map((note) =>
      orHeld(note, supply.waits),
    ),
  ]);
  notes.unshift(...openNotes(orders));
  return rows.length || notes.length
    ? { rows, notes, ...(amounts && { amounts }) }
    : null;
}

/** What an order's page says of one line that was bought for a record. */
export const purposeWords = (line: OrderLinePurpose, waits?: boolean): string =>
  orHeld(purposeSentence(line), waits);
function purposeSentence(line: OrderLinePurpose): string {
  const free = line.stocked
    ? 'What arrives is free stock.'
    : 'What arrives is not for it, and this item is not kept in stock.';
  switch (line.says.kind) {
    case 'waits':
      return 'What arrives is held for it.';
    case 'delivered':
      return `The supplier delivers it straight to the customer; nothing is put in stock.${
        line.says.needs !== null &&
        line.says.coming !== null &&
        decimalUnits(line.says.coming) > decimalUnits(line.says.needs)
          ? ` That line still needs ${line.says.needs}, and ${line.says.coming} are coming: receive no more than it needs, or raise it.`
          : ''
      }`;
    case 'hidden':
      return 'For a record you cannot open.';
    case 'over':
      return `No longer needed there: ${line.says.state === null ? 'the record or its line was removed' : `the record is ${line.says.state}`}. ${line.says.direct ? 'The supplier was to deliver it to the customer, so it cannot be received like this: open that record again, or take the line off this order.' : free}`;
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
    case 'notStocked':
      return `This item is not kept in stock, so nothing is held. What arrives is received for that line.${
        line.says.needs === null || line.says.coming === null
          ? ' How much it still needs is not shown to you.'
          : decimalUnits(line.says.coming) > decimalUnits(line.says.needs)
            ? ` It still needs ${line.says.needs}, and ${line.says.coming} are coming for it on all orders: more than it needs.`
            : ''
      }`;
    case 'followed':
      return 'This item is followed by lot or serial number, so nothing is held by itself. When it is here, take it there and choose its number.';
    case 'otherUnit':
      return `That line is counted in another unit, so nothing is held for it. ${free}`;
    case 'otherPlace':
      return `That line is taken from another place, so nothing is held for it. ${free}`;
    case 'noPlace':
      return 'That line names no place to take from, so nothing is held for it. What arrives is free stock.';
    case 'otherItem':
      return `That line names another item, so nothing is held for it. ${free}`;
    case 'two':
      return `It names lines of two records, so nothing is held for either. ${free}`;
  }
}
export const purposeName = named;

/** WAITING-STOCK-1: of one hold on the page of the arrival it came with. */
export const givenIntro = (letGo: boolean) =>
  letGo
    ? {
        title: 'Held for the next in line',
        text: 'What was let go is held for the lines that waited longest.',
      }
    : {
        title: 'Held from what came here',
        text: 'It was ordered for no record, so it is held for the lines that waited longest.',
      };
export const givenWhat = (hold: GivenHoldShown) =>
  `${count(hold, hold.quantity)}${hold.item ? ` ${hold.item}` : ''}`;
export const givenSince = (hold: GivenHoldShown) =>
  hold.ended === null
    ? 'Nobody else can take it.'
    : `Since then: ${hold.ended}.`;

/** The record was moved on, or this person may not read what it needs. */
export const ORDER_FOR_UNREAD =
  'What the record still needs could not be filled in: it may have moved on, or you may not be able to open it. Nothing was filled in.';

/** Above the order's form that starts with a record's lines. */
export function offerNotice(offer: OrderOffer): string {
  const lines = offer.lines.length;
  if (offer.delivers && lines)
    return `${String(lines)} ${lines === 1 ? 'line is' : 'lines are'} filled in for ${offer.record}: what the supplier delivers straight to the customer and is not ordered yet. ${offer.delivers === 'filled' ? 'The address was filled in from the record; check it.' : 'The record has no address you can see: fill in where to deliver.'} Put nothing else on this order. Nothing is ordered until you save.`;
  return lines
    ? `${String(lines)} ${lines === 1 ? 'line is' : 'lines are'} filled in for ${offer.record}: what it still needs and is neither held, free in stock nor ordered yet. Check them, choose the rest and save. Nothing is ordered until you do.`
    : `Nothing of ${offer.record} is short now: everything it needs is held, free in stock or already ordered. No line was filled in.`;
}

/** What is asked before an order's lines are saved: one sentence a line. */
export function extraSentences(extras: readonly ExtraOrdered[]): string[] {
  return extras.map((extra) => {
    const what = `${extra.record}, line ${String(extra.lineNumber)}${extra.item ? ` · ${extra.item}` : ''}`;
    const on = [...extra.orders, ...(extra.onThisOrder ? ['this order'] : [])];
    const covered = [
      ...(extra.held === '0' ? [] : [`${extra.held} here and held for it`]),
      ...(extra.others === '0'
        ? []
        : [`${extra.others} already coming on ${on.join(', ')}`]),
    ];
    if (extra.cancelled)
      return `${what}: the record is cancelled and needs nothing${covered.length ? `, with ${covered.join(' and ')}` : ''}. All ${extra.quantity} on this ${extra.onThisOrder ? 'line' : 'order'} would be ${extra.fromStock ? 'free stock' : 'more than it needs; this item is not kept in stock'}.`;
    return `${what}: ${extra.needs === '0' ? 'needs no more' : `still needs ${extra.needs}`}${covered.length ? `, with ${covered.join(' and ')}` : ''}. ${extra.extra} of the ${extra.quantity} on this ${extra.onThisOrder ? 'line' : 'order'} would be ${extra.fromStock ? 'free stock' : 'more than it needs; this item is not kept in stock'}.`;
  });
}
export const ORDER_EXTRA_LABEL = 'Order them anyway';

/** The write refused one line after the order's form began to save: what of it
 * is saved, what is not, and what to press. */
export function partlySavedWords(
  saved: readonly string[],
  open: readonly string[],
  /** The button that sends the rest. */
  press: string,
): string {
  const list = (names: readonly string[]) => names.join(', ');
  return `${saved.length ? `Saved: ${list(saved)}.` : 'Nothing was saved.'} Not saved: ${list(open)}. To order all the same, press “${press}” again; or lower or remove the line first.`;
}
