import { roundHalfEvenRatio } from './fixed-asset-depreciation.js';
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
  /** SECTIONS-ONE-BILL-1: what of it the supplier still has to deliver or
   * bill; absent where the orders keep no price. */
  readonly open?: OrderedAmount;
}
/** Null: no price is on the line, or nobody has ordered it yet. A currency is
 * null where the order has none. `otherCurrency`: a bill without a quantity
 * charges it in another currency, so what is left is not known. */
export type OrderedAmount =
  | 'otherCurrency'
  | { readonly currency: string | null; readonly amount: string }
  | 'withheld'
  | null;
export interface RecordSupplyLine {
  readonly lineId: string;
  readonly lineNumber: number;
  readonly item: string | null;
  readonly unit: string | null;
  /** False when its item is not kept in stock: nothing of it is on a shelf,
   * held or taken; what orders bring for it is all there is. */
  readonly fromStock: boolean;
  /** Still to take, never below zero; still to come where not from stock. */
  readonly owed: string;
  /** Held for this line now; null when the person may not read holds. */
  readonly held: string | null;
  /** Still to take and neither held, free on the shelf nor ordered. */
  readonly toOrder: string;
  /** DROP-SHIP-1: the supplier delivers it to the customer. */
  readonly direct?: true;
  /** Followed by lot or serial number: nothing is held by itself. */
  readonly followed: boolean;
  /** The holds a person may let go here; empty where a move does it. */
  readonly letGo: readonly {
    readonly recordId: string;
    readonly quantity: string;
  }[];
  readonly orders: readonly OrderedForLine[];
}
/** What is left of a line when the person may not read what went back to the
 * supplier: neither what is here of it nor what is still to order. */
export type RecordSupplyLineInPart = Pick<
  RecordSupplyLine,
  'lineId' | 'lineNumber' | 'item' | 'unit' | 'held' | 'letGo'
> & { readonly orders: readonly Omit<OrderedForLine, 'received'>[] };
export type RecordSupply = {
  readonly orderEntityId: string;
  /** Its lines' record type; absent, `<order>_lines`. */
  readonly orderLineEntityId?: string;
  /** An order can be made for this record now. */
  readonly offered: boolean;
  /** DROP-SHIP-1: and one that the supplier delivers to the customer. */
  readonly deliverable?: true;
} & (
  | { readonly status: 'withheld' }
  | {
      readonly status: 'inPart';
      readonly lines: readonly RecordSupplyLineInPart[];
    }
  | {
      readonly status: 'ready';
      /** What is free on the shelf was read and taken off `toOrder`. */
      readonly shelfRead: boolean;
      /** CANCELLED-ASKS-1: the record is cancelled, so no line asks for more. */
      readonly cancelled?: true;
      /** Lines of some record wait: what is over may be held for them. */
      readonly waits?: true;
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
  /** Whether what this line orders is kept in stock. */
  readonly stocked: boolean;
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
    /** DROP-SHIP-1: the supplier delivers it to the customer. Both figures
     * null when the person may not read what the line still needs. */
    | {
        readonly kind: 'delivered';
        readonly needs: string | null;
        readonly coming: string | null;
      }
    /** Everything on it came, or the order is closed: nothing more comes. */
    | { readonly kind: 'done' }
    /** The person may not read what the line still needs. */
    | { readonly kind: 'upTo' }
    /** Its item is followed by lot or serial number. */
    | { readonly kind: 'followed' }
    /** Its item is not kept in stock: nothing is held. `coming` on every
     * order for the line, this one too; `needs` is what has not come. Both
     * null when the person may not read what the line still needs. */
    | {
        readonly kind: 'notStocked';
        readonly needs: string | null;
        readonly coming: string | null;
      }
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
    | {
        readonly kind: 'over';
        readonly state: string | null;
        /** DROP-SHIP-1: it would have gone to the customer. */
        readonly direct?: true;
      }
    /** The line still needs less than comes: what is above is free stock. */
    | { readonly kind: 'less'; readonly needs: string }
    | { readonly kind: 'otherItem' }
    /** It names lines of two records, so nothing is held for either. */
    | { readonly kind: 'two' };
}
export type OrderPurposes =
  | { readonly status: 'withheld' }
  | {
      readonly status: 'ready';
      /** Lines of some record wait: what is over may be held for them. */
      readonly waits?: true;
      readonly lines: readonly OrderLinePurpose[];
    };

/** WAITING-STOCK-1: what an arrival or a put-back brought that nobody had
 * ordered for a line, and that was held for the lines that waited longest. */
export type ArrivalGiven =
  /** Something of it was held, for records this person may not read. */
  | { readonly status: 'withheld' }
  | {
      readonly status: 'ready';
      /** It is the page of a hold a person let go, not of an arrival. */
      readonly letGo: boolean;
      /** Null for a record the person may not open: nothing of it is told. */
      readonly holds: readonly (GivenHoldShown | null)[];
    };
export interface GivenHoldShown {
  readonly quantity: string;
  readonly unit: string;
  readonly item: string | null;
  readonly record: OrderLinePurpose['record'];
  /** What became of the hold; null while it holds. */
  readonly ended: string | null;
}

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
  /** DROP-SHIP-1: the supplier delivers it; whether an address was there. */
  readonly delivers?: 'filled' | 'empty';
  /** Links and fields of the order itself that follow from the record: its
   * place, and where the supplier delivers. */
  readonly header: Readonly<Record<string, string>>;
}

const positive = (units: bigint) => (units > 0n ? units : 0n);

const CENTS = decimalUnits('0.01');
/**
 * SECTIONS-ONE-BILL-1: the part of an order line that no issued bill charges
 * yet, at the line's own amount, in cents rounded once, half to even. More
 * that arrived than was ordered will be billed too; of a closed order only
 * what arrived is. A bill line without a quantity takes its amount off.
 */
export function stillToPay(line: {
  readonly status: OrderedForLine['status'];
  readonly ordered: string;
  readonly received: string;
  readonly amount: string | null;
  readonly price: string | null;
  readonly billed: readonly {
    readonly quantity: string | null;
    readonly amount: string | null;
  }[];
}): string | null {
  // Nobody has ordered it yet.
  if (line.status === 'draft' || line.status === 'waiting') return null;
  const [ordered, received] = [line.ordered, line.received].map(
    decimalUnits,
  ) as [bigint, bigint];
  const due =
    line.status === 'closed' || received > ordered ? received : ordered;
  const counted = line.billed.reduce(
    (sum, { quantity }) => sum + decimalUnits(quantity ?? '0'),
    0n,
  );
  const open = positive(due - counted);
  let cents: bigint;
  if (line.amount !== null && ordered > 0n)
    cents = roundHalfEvenRatio(
      decimalUnits(line.amount) * open,
      ordered * CENTS,
    );
  else if (line.price !== null)
    cents = roundHalfEvenRatio(
      decimalUnits(line.price) * open,
      decimalUnits('1') * CENTS,
    );
  else return null;
  const plain = line.billed.reduce(
    (sum, { quantity, amount }) =>
      quantity === null ? sum + decimalUnits(amount ?? '0') : sum,
    0n,
  );
  const left = positive(cents - plain / CENTS);
  return `${String(left / 100n)}.${String(left % 100n).padStart(2, '0')}`;
}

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
 * `came` is what this order's line brought already; it covers the line, and
 * is not still to come.
 */
export function orderedBeyond(
  line: {
    readonly needed: string;
    readonly owed: string;
    readonly held: string;
  },
  quantity: string,
  others: bigint,
  came = '0',
): { readonly needs: bigint; readonly extra: bigint } | null {
  const needs = stillNeeded(line);
  const covered = others > 0n || needs < positive(decimalUnits(line.needed));
  const extra =
    positive(decimalUnits(quantity) - decimalUnits(came)) -
    positive(needs - others);
  return covered && extra > 0n ? { needs, extra } : null;
}

/**
 * What each line still has to be ordered: what it owes, less what is held for
 * it, less what is coming on orders, drafts included, less what is free where
 * it is taken from. Lines that share an item and a place share what is free,
 * the first line first, so the same free stock never covers two of them.
 *
 * Of an item that is not kept in stock no shelf counts. Whether it is bought
 * at all (a service) or done here (own work), nobody said until an order
 * names the line; until then nothing is offered.
 */
export function stillToOrder(
  lines: readonly {
    readonly fromStock: boolean;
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
  return lines.map(({ shelf: at, ...line }) => {
    if (!line.fromStock && !line.orders.length) return '0';
    const shelf = line.fromStock ? at : null;
    const open = positive(
      stillNeeded(line) -
        line.orders.reduce((sum, order) => sum + comingOn(order), 0n),
    );
    const here = shelf === null ? 0n : (left.get(shelf) ?? 0n);
    const used = here < open ? here : open;
    if (shelf !== null) left.set(shelf, here - used);
    return unitsDecimal(open - used);
  });
}

/** One line of an order's form, about to be saved. */
export interface OrderLineToSave {
  /** The stored line; null when it is new. */
  readonly lineId: string | null;
  /** The form takes the stored line off the order. */
  readonly removed?: boolean;
  readonly values: Readonly<Record<string, unknown>>;
}
/** A line that would order more for a record's line than it still needs. */
export interface ExtraOrdered {
  readonly record: string;
  /** CANCELLED-ASKS-1: the record is cancelled; `needs` is then not said. */
  readonly cancelled?: true;
  readonly lineNumber: number;
  readonly item: string | null;
  readonly fromStock: boolean;
  /** What the line still needs beyond what is held for it. */
  readonly needs: string;
  readonly held: string;
  /** What comes for it on other orders and other lines of this one. */
  readonly others: string;
  readonly orders: readonly string[];
  /** Other lines of this order bring for it too. */
  readonly onThisOrder: boolean;
  readonly quantity: string;
  readonly extra: string;
}

/** What is asked before an order's lines are saved, and what a yes, or no
 * question at all, lets the writes do. */
export interface OrderLinesAsked {
  readonly extras: readonly ExtraOrdered[];
  /** One key for each write that would ask by itself: the lines are saved one
   * after the other, so in between figures stand that are not the last ones. */
  readonly keys: readonly string[];
}

/** One line of a form that is for one record's line, in the order the writes
 * run. `ordered` is null when the form takes it off the order. */
export interface FormOrderLine {
  /** The stored order line; null when it is new. */
  readonly lineId: string | null;
  readonly ordered: string | null;
  /** As it will stand it can bring something for the record's line. */
  readonly fits: boolean;
}
interface FormStep {
  /** Which of the form's lines. */
  readonly index: number;
  readonly needs: bigint;
  readonly others: bigint;
  readonly extra: bigint;
}

/**
 * The lines of one form that are for one line of a record. `asks`: what the
 * order AS IT WILL BE SAVED brings beyond the need, each new or raised line
 * after the lines before it. `steps`: what each write finds when it runs, with
 * the lines after it still as they were stored.
 */
export function orderedByForm(
  line: {
    readonly needed: string;
    readonly owed: string;
    readonly held: string;
    readonly orders: readonly (OrderedForLine & {
      readonly orderLineId: string;
    })[];
  },
  form: readonly FormOrderLine[],
): { readonly asks: readonly FormStep[]; readonly steps: readonly FormStep[] } {
  const stored = new Map(line.orders.map((o) => [o.orderLineId, o]));
  const mine = form.map((f, index) => {
    const before = f.lineId === null ? undefined : stored.get(f.lineId);
    const came = before?.received ?? '0';
    return {
      ...f,
      index,
      came,
      key: f.lineId ?? `new ${String(index)}`,
      comes:
        f.ordered !== null && f.fits && before?.status !== 'closed'
          ? positive(decimalUnits(f.ordered) - decimalUnits(came))
          : 0n,
      /** The write asks of a line that is new or orders more than before. */
      more:
        f.ordered !== null &&
        f.fits &&
        before?.status !== 'closed' &&
        (before === undefined ||
          decimalUnits(f.ordered) > decimalUnits(before.ordered)),
    };
  });
  const walk = (coming: Map<string, bigint>) =>
    mine.flatMap((f): FormStep[] => {
      coming.delete(f.key);
      const others = [...coming.values()].reduce((sum, n) => sum + n, 0n);
      coming.set(f.key, f.comes);
      const beyond = f.more
        ? orderedBeyond(line, f.ordered!, others, f.came)
        : null;
      return beyond ? [{ index: f.index, others, ...beyond }] : [];
    });
  const before = line.orders.map((o) => [o.orderLineId, comingOn(o)] as const);
  const formLines = new Set(mine.map((f) => f.key));
  return {
    asks: walk(
      new Map([
        ...before.filter(([id]) => !formLines.has(id)),
        ...mine
          .filter((f) => !f.more)
          .map((f): [string, bigint] => [f.key, f.comes]),
      ]),
    ),
    steps: walk(new Map(before)),
  };
}

/** TAKEN-LINE-1 (d): what is still to come on one order for a line of a record
 * that is about to end. */
export interface StillToCome {
  readonly lineNumber: number;
  readonly item: string | null;
  readonly unit: string | null;
  readonly order: string;
  readonly coming: string;
  /** DROP-SHIP-1: the supplier delivers it to the customer, so it never is
   * free stock: after the move it can `still` be delivered, or `never`. */
  readonly direct?: 'still' | 'never';
}

/** What becomes of what stays on its order after the move. */
export const afterTheEnd = (
  lines: readonly Pick<StillToCome, 'direct'>[],
  /** Of goods for the shelf. */
  stock: string,
): string => {
  const has = (direct: StillToCome['direct']) =>
    lines.some((line) => line.direct === direct);
  return [
    ...(has(undefined) ? [stock] : []),
    ...(has('still')
      ? [
          'what the supplier delivers to the customer can still be received for it',
        ]
      : []),
    ...(has('never')
      ? [
          'what the supplier delivers to the customer cannot be received for it any more',
        ]
      : []),
  ].join(', and ');
};

/** The same with the order line behind it. */
export interface ComingFact extends StillToCome {
  readonly orderId: string;
  readonly orderLineId: string;
  readonly ordered: string;
  /** What came and is still here: what went back to the supplier is not. */
  readonly received: string;
}

/** TAKEN-LINE-1 (d): the order lines behind what is still to come. */
export interface OrderedAtEnd {
  readonly lineEntityId: string;
  /** The order line's quantity field. */
  readonly quantity: string;
  /** Some money of the order line is typed, so a lower quantity leaves it. */
  readonly typedMoney: boolean;
  readonly lines: readonly (ComingFact & {
    readonly orderLineNumber: number;
    readonly revision: number;
    /** A confirmed receipt stands for it, also where all of it went back. */
    readonly receipted: boolean;
    /** The order's stage lets none of its lines be changed; the actions that
     * take it to one that does. Null when they can be changed as it stands. */
    readonly closedTo: {
      readonly state: string;
      readonly actions: readonly string[];
    } | null;
  })[];
}

/** TAKEN-LINE-1: a line that holds less than it still needs. */
export interface HeldInPart {
  readonly lineNumber: number;
  readonly item: string | null;
  readonly unit: string | null;
  readonly needs: string;
  readonly held: string;
  /** What of it nobody holds for the line. */
  readonly open: string;
}
/** LINES-FOLLOW-1: a line in words alone, by its name (`Line 2 'a seal'`). */
export const withoutItemSentence = (line: string): string =>
  `${line}: choose its item first. Until then nothing is held or taken for it, and no bill takes it.`;
export const heldInPartSentence = (line: HeldInPart): string => {
  const count = (quantity: string) =>
    `${quantity}${line.unit ? ` ${line.unit}` : ''}`;
  return `Line ${String(line.lineNumber)}${line.item ? ` · ${line.item}` : ''}: it still needs ${count(line.needs)}, and ${line.held === '0' ? 'nothing' : count(line.held)} is held for this record. ${line.held === '0' ? 'Nobody keeps it' : `Nobody keeps the other ${count(line.open)}`} for this record.`;
};

/** Before the yes to a move that ends the record's need, on every door. */
export const stillToComeSentence = (lines: readonly StillToCome[]): string =>
  `Still on order for this record: ${lines
    .map(
      (line) =>
        `line ${String(line.lineNumber)}${line.item ? ` · ${line.item}` : ''}, ${line.coming}${line.unit ? ` ${line.unit}` : ''} on ${line.order}`,
    )
    .join(
      '; ',
    )}. Unless it is taken off the order, it stays there, and ${afterTheEnd(lines, 'what arrives after this is not kept for this record')}.`;
export const STILL_TO_COME_HIDDEN =
  'Whether something is still on order for this record is not shown to you. What is stays on its order.';
