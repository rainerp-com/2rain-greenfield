import type { EnoughDeclaration, ItemEnough } from './enough.js';
import { roundHalfEvenRatio } from './fixed-asset-depreciation.js';
import { itemFlowsOf, type ItemFlowRead } from './item-flow.js';
import { withoutTrailing } from './linear-text.js';

/**
 * BUY-FROM-LIST-1: draft orders made from the Buying worklist. One key on that
 * List, `ordersInto`, says which record type an order is (through the supply
 * flow its lines already count in) and which of its fields and links hold the
 * supplier, the price and the date. A business without the key has no such
 * page. This file is the declaration's one reader and the arithmetic; what is
 * read and written is in `postgres-provider/src/buying-orders.ts`.
 */
export const BUYING_ORDER_SURFACE_READER = 222;

/** The one List an order is made from, by local id. */
export const BUYING_ORDER_LIST = 'item_buying_list';
/** Its neighbour with a view of what is short, whatever its minimum. */
export const SHORT_ITEM_LIST = 'item_stock_list';

/** Fields and links of the order and its lines; the flow names the rest. */
export interface BuyingOrdersDeclaration {
  readonly figure: string;
  readonly supplier: string;
  /** Where the goods are to come: a link of the order or of its lines. */
  readonly place?: string | undefined;
  readonly name: string;
  readonly currency?: string | undefined;
  /** A date of the order or of its lines. */
  readonly expected?: string | undefined;
  readonly lineNumber: string;
  readonly description?: string | undefined;
  readonly unit?: string | undefined;
  readonly price?: string | undefined;
  readonly amount?: string | undefined;
  /** BUY-ENOUGH-1: sizes, a spare amount and use, for what is made too. */
  readonly enough?: EnoughDeclaration | undefined;
}
export interface BuyingOrders extends BuyingOrdersDeclaration {
  readonly flow: ItemFlowRead;
}

type Row = Readonly<Record<string, unknown>>;

export function buyingOrdersDeclared(
  application: unknown,
): BuyingOrdersDeclaration | null {
  const { surfaces } = (application ?? {}) as { surfaces?: readonly Row[] };
  const list = surfaces?.find((s) =>
    String(s.surfaceId).endsWith(`:surface.${BUYING_ORDER_LIST}`),
  )?.list as { ordersInto?: BuyingOrdersDeclaration } | undefined;
  return list?.ordersInto ?? null;
}

/** The declaration with its flow; null when the release has none. */
export function buyingOrdersOf(application: unknown): BuyingOrders | null {
  const declared = buyingOrdersDeclared(application);
  const flow =
    declared &&
    itemFlowsOf(application).find(
      (f) => f.figureId === declared.figure && f.direction === 'supply',
    );
  return declared && flow ? { ...declared, flow } : null;
}

/** A company's percentage of a level, or a price, has more places than a
 * quantity has: everything here is exact at this many. */
const PLACES = 30;
const QUANTITY_PLACES = 9;
export function exactUnits(value: string): bigint {
  const match = /^(-?)(\d{1,60})(?:\.(\d{1,30}))?$/u.exec(value.trim());
  if (!match) throw new RangeError(`not a decimal: ${value}`);
  const [, sign, whole, fraction = ''] = match;
  const units = BigInt(whole! + fraction.padEnd(PLACES, '0'));
  return sign === '-' ? -units : units;
}
export function exactDecimal(units: bigint): string {
  const digits = (units < 0n ? -units : units)
    .toString()
    .padStart(PLACES + 1, '0');
  const fraction = withoutTrailing(digits.slice(-PLACES), '0');
  return `${units < 0n ? '-' : ''}${digits.slice(0, -PLACES)}${fraction && `.${fraction}`}`;
}

/**
 * What to order of one item: up to its level, or to its minimum when it has
 * no level above that, or to nothing below zero when it has neither; less what
 * will be there (`projected`: usable stock and what is on order, less what is
 * promised), less what stands on draft orders already. Never below zero, and
 * never less than needed: a part finer than a quantity can be is rounded up.
 */
export function proposedQuantity(item: {
  readonly minimum: string | null;
  readonly upTo: string | null;
  readonly projected: string;
  readonly drafted: string;
}): string {
  const [minimum, upTo] = [item.minimum, item.upTo].map((level) =>
    level === null ? 0n : exactUnits(level),
  ) as [bigint, bigint];
  const target = upTo > minimum ? upTo : minimum;
  const short =
    (target > 0n ? target : 0n) -
    exactUnits(item.projected) -
    exactUnits(item.drafted);
  if (short <= 0n) return '0';
  const step = 10n ** BigInt(PLACES - QUANTITY_PLACES);
  return exactDecimal(((short + step - 1n) / step) * step);
}

/** A quantity of another unit in the item's own, `times / per` for each; null
 * when it has more places than a quantity can be: it is never rounded. */
export function inOwnUnit(
  quantity: string,
  { times, per }: { readonly times: string; readonly per: string },
): string | null {
  const units = exactUnits(quantity) * BigInt(times);
  const step = 10n ** BigInt(PLACES - QUANTITY_PLACES) * BigInt(per);
  return units % step === 0n ? exactDecimal(units / BigInt(per)) : null;
}

/** Quantity times price in cents, rounded once, half to even; `byTheLine`: as
 * a line that works its amount out itself rounds it, half away from zero. */
export function orderLineAmount(
  quantity: string,
  price: string,
  byTheLine = false,
): string {
  const one = 10n ** BigInt(PLACES);
  const exact = exactUnits(quantity) * exactUnits(price) * 100n;
  const cents = byTheLine
    ? (2n * exact + one * one) / (2n * one * one)
    : roundHalfEvenRatio(exact, one * one);
  return `${String(cents / 100n)}.${String(cents % 100n).padStart(2, '0')}`;
}

/** An order line that has the item already. */
export interface OrderedLine {
  readonly orderId: string;
  readonly order: string;
  /** What is still to come of it. */
  readonly quantity: string;
  /** What it ordered, where a part of that arrived already. */
  readonly ordered?: string;
  /** The line's own unit; null when it is the item's. */
  readonly unit: string | null;
}
/** One that counts, with its quantity in the item's own unit. */
export interface CountedLine extends OrderedLine {
  readonly counted: string;
}
/** What was last paid, or asked, for one of the item in its own unit. */
export interface LastPrice {
  readonly price: string;
  readonly currency: string | null;
  /** The company's own day on which that order was made, and which one it is. */
  readonly madeOn: string | null;
  readonly orderId: string;
  readonly order: string;
}
export interface PastSupplier {
  readonly supplierId: string;
  /** Null when it was not asked for, or for the reason beside it. */
  readonly last: LastPrice | null;
  /** Bought from there only in another unit; or the last one tells this person
   * no price. */
  readonly noPrice?: 'otherUnit' | 'notShown';
  readonly currency: string | null;
  readonly placeId: string | null;
}
/** PRICE-LIST-ANY-1: a price asked for one line of an order. */
export interface AskedPrice {
  readonly itemId: string;
  readonly supplierId: string;
  /** '': not known yet; the one the supplier asks in, where it is one. */
  readonly currency: string;
  /** In the item's own unit. */
  readonly quantity: string;
}
/** What the line would start from. */
export interface AnsweredPrice {
  readonly price: string | null;
  readonly note: string;
  readonly currency: string;
}
export interface BuyingFacts {
  /** On orders that do not count as on order yet, in the item's own unit. */
  readonly drafted: string;
  readonly drafts: readonly CountedLine[];
  /** Open lines in another unit, and what they are more (or less) than the
   * worklist counts, which reads their quantity as the item's own unit. */
  readonly openInOther: readonly CountedLine[];
  readonly onOrderMore: string;
  /** Drafts and open lines in a unit nobody said how many of its own it is:
   * the item is not proposed beside them. */
  readonly uncounted: readonly OrderedLine[];
  /** Stands for every open line of the item: a press names what was read. */
  readonly mark: string;
  /** The newest first. */
  readonly suppliers: readonly PastSupplier[];
  readonly preferredSupplierId: string | null;
  readonly leadTimeDays: number | null;
  /** What is still to come on a day that is known, in the item's own unit. */
  readonly comes?: readonly {
    readonly quantity: string;
    readonly day: string;
  }[];
  readonly enough?: ItemEnough;
}
export interface BuyingRead {
  readonly items: readonly {
    readonly itemId: string;
    /** The item's own unit: only a price for that is the price of one. */
    readonly unit: string;
    /** The supplier whose last price is wanted. */
    readonly priceOf?: string;
  }[];
  readonly answer:
    | {
        /** The company's own day. */
        readonly today: string;
        readonly facts: ReadonlyMap<string, BuyingFacts>;
        /** Items not asked for, with an open line in another unit that the
         * worklist counts for more than it is, or cannot count. */
        readonly leftOut: readonly {
          readonly itemId: string;
          readonly item: string;
          readonly lines: readonly OrderedLine[];
        }[];
      }
    | 'withheld';
}
export interface OrderToMake {
  readonly supplierId: string;
  readonly name: string;
  readonly currency: string | null;
  readonly placeId: string | null;
  readonly expected: string | null;
  readonly lines: readonly {
    readonly itemId: string;
    readonly item: string;
    readonly unit: string;
    readonly quantity: string;
    readonly price: string | null;
    /** Its own day, where the day stands on the line. */
    readonly expected: string | null;
  }[];
}
export type BuyingPress =
  | {
      readonly status: 'made';
      readonly orders: readonly {
        readonly orderId: string;
        readonly supplierId: string;
        readonly name: string;
        readonly lines: number;
      }[];
      /** MADE-PLAN-1: the records to make something, of the same press. */
      readonly works?: readonly {
        readonly recordId: string;
        readonly name: string;
        readonly lines: number;
      }[];
    }
  /** Something was ordered, or taken off, since these items were read. */
  | { readonly status: 'changed'; readonly itemIds: readonly string[] }
  | { readonly status: 'withheld' };
