import { decimalUnits, unitsDecimal } from './line-stock.js';

/**
 * PART-FOR-JOB-1: what was ordered for the lines of one record, and what one
 * order's lines are for. Types and arithmetic only: every figure is read with
 * the signed-in person's own rights (`ordered-for-read.ts`).
 */
export interface OrderedForLine {
  readonly orderId: string;
  readonly order: string;
  /** `draft`: its form can still change it; `waiting`: at a step between that
   * and On order; `open`: counts as On order; `closed`: what has not come will
   * not come on it. */
  readonly status: 'draft' | 'waiting' | 'open' | 'closed';
  /** Why it can bring nothing for the line as the line stands now: another
   * item, unit or place, or it names lines of two records. */
  readonly misfit: 'item' | 'unit' | 'place' | 'two' | null;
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
  /** Followed by lot or serial number: nothing is held by itself. */
  readonly followed: boolean;
  /** The holds a person may let go here; empty where a move does it. */
  readonly letGo: readonly {
    readonly recordId: string;
    readonly quantity: string;
  }[];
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
    /** All that still comes on it is held for the line. */
    | { readonly kind: 'waits' }
    /** Everything on it came, or the order is closed: nothing more comes. */
    | { readonly kind: 'done' }
    /** The person may not read what the line still needs. */
    | { readonly kind: 'upTo' }
    /** Its item is followed by lot or serial number. */
    | { readonly kind: 'followed' }
    /** It names another unit or place, or the line names no place. */
    | { readonly kind: 'otherUnit' | 'otherPlace' | 'noPlace' }
    /** Other orders bring for the same line too, `coming` with this one. What
     * comes first is held, so of this one between `least` and `most` is. */
    | {
        readonly kind: 'shared';
        readonly needs: string;
        readonly coming: string;
        readonly least: string;
        readonly most: string;
      }
    | { readonly kind: 'hidden' }
    /** The need is gone: the record is at `state`, or its line was removed. */
    | { readonly kind: 'over'; readonly state: string | null }
    /** The line still needs less than comes: what is above is free stock. */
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

/** What is still to come on one order for a line, and can be for it. */
export const comingOn = (
  order: Pick<OrderedForLine, 'status' | 'misfit' | 'ordered' | 'received'>,
): bigint =>
  order.status === 'closed' || order.misfit !== null
    ? 0n
    : positive(decimalUnits(order.ordered) - decimalUnits(order.received));

/** What a line still needs beyond what is held for it. */
export const stillNeeded = (line: {
  readonly owed: string;
  readonly held: string;
}): bigint =>
  positive(positive(decimalUnits(line.owed)) - decimalUnits(line.held));

/** What of `mine` is held when it comes: whatever comes first is held, up to
 * what the line still needs, so other orders for it leave a range. */
export function heldOnArrival(
  needs: bigint,
  mine: bigint,
  others: bigint,
): { readonly least: bigint; readonly most: bigint } {
  const most = mine < needs ? mine : needs;
  const left = positive(needs - others);
  return { least: left < mine ? left : mine, most };
}

/**
 * What an order's line of `quantity` brings beyond what its record's line
 * still has to be ordered, when something covers that line already: it is
 * held, taken, or on another order. Null when nothing does, or nothing is over.
 */
export function orderedBeyond(
  line: {
    readonly needed: string;
    readonly owed: string;
    readonly held: string;
  },
  quantity: string,
  others: bigint,
): { readonly needs: bigint; readonly extra: bigint } | null {
  const needs = stillNeeded(line);
  const covered = others > 0n || needs < positive(decimalUnits(line.needed));
  const extra = decimalUnits(quantity) - positive(needs - others);
  return covered && extra > 0n ? { needs, extra } : null;
}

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
      stillNeeded(line) -
        line.orders.reduce((sum, order) => sum + comingOn(order), 0n),
    );
    const here = line.shelf === null ? 0n : (left.get(line.shelf) ?? 0n);
    const used = here < open ? here : open;
    if (line.shelf !== null) left.set(line.shelf, here - used);
    return unitsDecimal(open - used);
  });
}

/** One line of an order's form, about to be saved. */
export interface OrderLineToSave {
  /** The stored line; null when it is new. */
  readonly lineId: string | null;
  readonly values: Readonly<Record<string, unknown>>;
}
/** A line that would order more for a record's line than it still needs. */
export interface ExtraOrdered {
  /** What a yes to exactly this is remembered by. */
  readonly key: string;
  readonly record: string;
  readonly lineNumber: number;
  readonly item: string | null;
  /** What the line still needs beyond what is held for it. */
  readonly needs: string;
  readonly held: string;
  /** What comes for it on other orders and earlier lines of this one. */
  readonly others: string;
  readonly orders: readonly string[];
  readonly quantity: string;
  readonly extra: string;
}
