import { decimalUnits, unitsDecimal } from './line-stock.js';

/**
 * PART-FOR-JOB-1: what was ordered for the lines of one record, and what one
 * order's lines are for. Types and arithmetic only: every figure is read with
 * the signed-in person's own rights (`ordered-for-read.ts`).
 */
export interface OrderedForLine {
  readonly orderId: string;
  readonly order: string;
  /** `draft`: not sent yet; `open`: counts as On order; `closed`: what has not
   * come will not come on it. */
  readonly status: 'draft' | 'open' | 'closed';
  readonly ordered: string;
  readonly received: string;
  /** The date the order is expected on, where its design keeps one. */
  readonly expected: string | null;
}
export interface RecordSupplyLine {
  readonly lineId: string;
  readonly lineNumber: number;
  readonly item: string | null;
  readonly unit: string | null;
  /** Still to take, never below zero. */
  readonly owed: string;
  /** Held for this line now; null when the person may not read holds. */
  readonly held: string | null;
  /** Still to take and neither held, free on the shelf nor ordered. */
  readonly toOrder: string;
  readonly orders: readonly OrderedForLine[];
}
export type RecordSupply = {
  readonly orderEntityId: string;
  /** An order can be made for this record now. */
  readonly offered: boolean;
} & (
  | { readonly status: 'withheld' }
  | {
      readonly status: 'ready';
      /** What is free on the shelf was read and taken off `toOrder`. */
      readonly shelfRead: boolean;
      readonly lines: readonly RecordSupplyLine[];
      /** Orders still in draft that more can be added to. */
      readonly drafts: readonly {
        readonly recordId: string;
        readonly name: string;
      }[];
    }
);

/** What one line of an order is bought for. */
export interface OrderLinePurpose {
  readonly lineId: string;
  readonly lineNumber: number;
  readonly item: string | null;
  /** The record and its line; null when the person may not open it. */
  readonly record: {
    readonly entityId: string;
    readonly recordId: string;
    readonly name: string;
    readonly lineNumber: number;
  } | null;
  readonly says:
    | { readonly kind: 'waits' }
    | { readonly kind: 'hidden' }
    /** The need is gone: the record is at `state`, or its line was removed. */
    | { readonly kind: 'over'; readonly state: string | null }
    /** The line needs less now: what is above `needs` is free stock. */
    | { readonly kind: 'less'; readonly needs: string }
    | { readonly kind: 'otherItem' }
    /** It names lines of two records, so nothing is held for either. */
    | { readonly kind: 'two' };
}
export type OrderPurposes =
  | { readonly status: 'withheld' }
  | { readonly status: 'ready'; readonly lines: readonly OrderLinePurpose[] };

/** One line of the order's form, filled for a record's short line. */
export interface OfferedOrderLine {
  readonly lineNumber: number;
  readonly quantity: string;
  /** Field and link IDs of the order's line to their values. */
  readonly values: Readonly<Record<string, string>>;
}
export interface OrderOffer {
  /** The record's own name, for the notice above the form. */
  readonly record: string;
  readonly lines: readonly OfferedOrderLine[];
  /** Links of the order itself that follow from the record (its place). */
  readonly header: Readonly<Record<string, string>>;
}

const positive = (units: bigint) => (units > 0n ? units : 0n);

/** What is still to come on one order for a line. */
export const comingOn = (order: OrderedForLine): bigint =>
  order.status === 'closed'
    ? 0n
    : positive(decimalUnits(order.ordered) - decimalUnits(order.received));

/**
 * What each line still has to be ordered: what it owes, less what is held for
 * it, less what is coming on orders, drafts included, less what is free where
 * it is taken from. Lines that share an item and a place share what is free,
 * the first line first, so the same free stock never covers two of them.
 */
export function stillToOrder(
  lines: readonly {
    readonly owed: string;
    readonly held: string;
    readonly orders: readonly OrderedForLine[];
    /** The item and place that share free stock; null when unknown. */
    readonly shelf: string | null;
  }[],
  free: ReadonlyMap<string, string>,
): string[] {
  const left = new Map(
    [...free].map(([key, quantity]) => [key, positive(decimalUnits(quantity))]),
  );
  return lines.map((line) => {
    const open = positive(
      positive(decimalUnits(line.owed)) -
        decimalUnits(line.held) -
        line.orders.reduce((sum, order) => sum + comingOn(order), 0n),
    );
    const here = line.shelf === null ? 0n : (left.get(line.shelf) ?? 0n);
    const used = here < open ? here : open;
    if (line.shelf !== null) left.set(line.shelf, here - used);
    return unitsDecimal(open - used);
  });
}
