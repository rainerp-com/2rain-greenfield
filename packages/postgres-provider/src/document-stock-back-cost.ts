import {
  ADDED_COST_SOURCE,
  divide,
  exact,
  fraction,
  multiply,
  neg,
  type CostMovement,
  type Fraction,
} from './inventory-valuation.js';
import type { FrozenCost } from './document-stock-cost.js';
import { InventoryPostingError } from './inventory-posting-error.js';

/** SUPPLIER-CREDIT-1: what a line allows and its cents follow from, as the
 * database read it (0250, `inventory_back_position`). Whole numbers as text. */
export interface BackPosition {
  readonly billed: boolean;
  readonly units: string;
  readonly minor: string;
  readonly goneUnits: string;
  readonly goneMinor: string;
  /** Cents of one unit, as a fraction; absent for goods that come in again. */
  readonly unitMinorN?: string;
  readonly unitMinorD?: string;
  /** BILL-PRICE-1: these are the units of an arrival billed in part that are not billed. */
  readonly partBilled?: true;
  /** BILL-PRICE-1: billed at another price than they came in at, and leave at it. */
  readonly atBillPrice?: true;
}

const scale = 10n ** 18n;
const units = (value: string): bigint => {
  const read = exact(value);
  return (read.n * scale) / read.d;
};
const clamp = (value: bigint, top: bigint) =>
  value < 0n ? 0n : value > top ? top : value;

/**
 * The cents of `quantity` units of one line. Not billed yet: what stays is
 * quantity left x unit cost, rounded once, and these units take the others, so
 * the bill for the rest always fits. Billed, or coming in again: the cents due
 * for everything gone, these units included, less the cents already gone. The
 * last units take all that is left. The database computes the same and refuses a
 * document that differs (0248, `stock_unbilled_part` and `stock_live_part`).
 */
export function backMinor(position: BackPosition, quantity: Fraction): bigint {
  const whole = units(position.units);
  const gone = units(position.goneUnits);
  const minor = BigInt(position.minor);
  const left = minor - BigInt(position.goneMinor);
  const now = (quantity.n * scale) / quantity.d;
  if (now <= 0n || gone + now > whole)
    throw new InventoryPostingError(
      'INVENTORY_DOCUMENT_RETURN_QUANTITY',
      'More is stated than this line still holds.',
    );
  if (gone + now === whole) return left;
  if (!position.billed) {
    const cost = divide(
      exact(position.unitMinorN ?? '0'),
      exact(position.unitMinorD ?? '1'),
    );
    const { n, d } = cost;
    const rest = whole - gone - now;
    const stays = (2n * rest * n + d * scale) / (2n * d * scale);
    return left < stays ? 0n : left - stays;
  }
  const due = (2n * minor * (gone + now) + whole) / (2n * whole);
  return clamp(due - BigInt(position.goneMinor), left);
}

/** The original line's exact share, with those cents, as goods out or in. */
export function backCost(
  original: FrozenCost,
  from: Fraction,
  quantity: Fraction,
  position: BackPosition,
): FrozenCost {
  const share = neg(divide(quantity, from));
  const part = (r: { n: string; d: string }) => {
    const value = neg(multiply(fraction(BigInt(r.n), BigInt(r.d)), share));
    return { n: String(value.n), d: String(value.d) };
  };
  const out = quantity.n < 0n;
  const cents = backMinor(position, out ? neg(quantity) : quantity);
  return {
    ...original,
    unvaluedQuantityDelta: part(original.unvaluedQuantityDelta),
    components: original.components.map((c) => ({
      ...c,
      coveredQuantityDelta: part(c.coveredQuantityDelta),
      valueDelta: part(c.valueDelta),
      minorDelta: String(out ? -cents : cents),
    })),
  };
}

/** The most cents one return puts on Price difference as rounding, over all its
 * items and however often they moved (`stock_return_last` holds the same). */
export const ROUNDING_OF_ONE_RETURN = 5n;

/** One billed line that goes back, of an item. */
export interface LastLine {
  readonly line: string;
  /** The arrival it goes back from: when it was, and when it was written. */
  readonly effectiveAt: string;
  readonly recordedAt: string;
}

/**
 * What is taken from stock is rounded at its average, what goes back at its
 * bill's share: when the last of an item goes back, cents could stay on no
 * goods. One line then takes them along, and its credit puts them on Price
 * difference. Only rounding: at most one cent for each movement of the item
 * since that line's arrival (a transfer moves no cost), and never more than
 * `ROUNDING_OF_ONE_RETURN` in all, so anything more is refused as before.
 * `left` are the cents that would stay. The database works out the same and
 * refuses a document that differs (`stock_return_last`).
 */
export function lastOfItem(
  billed: readonly LastLine[],
  left: bigint,
  history: readonly Pick<
    CostMovement,
    'effectiveAt' | 'recordedAt' | 'role' | 'sourceType'
  >[],
): string | undefined {
  const key = (l: LastLine) => `${l.effectiveAt} ${l.recordedAt} ${l.line}`;
  const [first] = [...billed].sort((a, b) => (key(a) < key(b) ? -1 : 1));
  if (!first || left === 0n) return undefined;
  const moves = history.filter(
    (m) =>
      m.role !== 'transfer' &&
      m.sourceType !== ADDED_COST_SOURCE &&
      (m.effectiveAt > first.effectiveAt ||
        (m.effectiveAt === first.effectiveAt &&
          m.recordedAt > first.recordedAt)),
  ).length;
  return (left < 0n ? -left : left) <= BigInt(moves) ? first.line : undefined;
}

/** Goods used at an average leave the rest at another value than a return takes. */
export const RETURN_VALUE_SENTENCE =
  'Part of these goods has been sold or used at an average cost. Sending this quantity back at the cost of its receipt would leave a value on goods that are no longer there, or less than nothing on goods that are. Send back fewer, or take the goods out as used goods, at the value stock holds for them, and enter the supplier credit as an ordinary credit note.';

/** An arrival is void as a whole, so "send back fewer" is no way out of it. */
export const VOID_VALUE_SENTENCE =
  'Goods of this item were sold, used or sent back since at other costs. Taking this arrival back at its own cost would leave a value on goods that are no longer there, or less than nothing on goods that are. Take the goods out as used goods, at the value stock holds for them, and enter the supplier credit as an ordinary credit note. If you may not do that, ask a person who may.';
