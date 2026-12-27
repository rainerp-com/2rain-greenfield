import { parseExact } from './commercial-amounts.js';

/** Reduced rationals preserve fractional cost through every relief/replay. */
export interface Fraction {
  readonly n: bigint;
  readonly d: bigint;
}
export const zero: Fraction = { n: 0n, d: 1n };
function gcd(a: bigint, b: bigint): bigint {
  while (b) [a, b] = [b, a % b];
  return a < 0n ? -a : a;
}
export function fraction(n: bigint, d = 1n): Fraction {
  if (!d) throw new Error('Valuation division by zero');
  if (d < 0n) {
    n = -n;
    d = -d;
  }
  const divisor = gcd(n, d);
  return { n: n / divisor, d: d / divisor };
}
export const add = (a: Fraction, b: Fraction) =>
  fraction(a.n * b.d + b.n * a.d, a.d * b.d);
export const neg = (a: Fraction) => fraction(-a.n, a.d);
export const multiply = (a: Fraction, b: Fraction) =>
  fraction(a.n * b.n, a.d * b.d);
export const divide = (a: Fraction, b: Fraction) =>
  fraction(a.n * b.d, a.d * b.n);
export const positive = (a: Fraction) => a.n > 0n;
export function exact(value: unknown): Fraction {
  const parsed = parseExact(value);
  if (!parsed || parsed.scale > 18)
    throw new Error('Invalid valuation decimal');
  return fraction(parsed.units, 10n ** BigInt(parsed.scale));
}
export function display(a: Fraction, decimals: number, trim = false): string {
  const scale = 10n ** BigInt(decimals);
  const magnitude = a.n < 0n ? -a.n : a.n;
  let rounded = (magnitude * scale) / a.d;
  if (((magnitude * scale) % a.d) * 2n >= a.d) rounded++;
  const tail = (rounded % scale).toString().padStart(decimals, '0');
  const decimal = trim ? tail.replace(/0+$/u, '') : tail;
  return `${a.n < 0n && rounded ? '-' : ''}${rounded / scale}${decimal ? `.${decimal}` : ''}`;
}
export interface CostPool {
  quantity: Fraction;
  value: Fraction;
}
export interface ValuationEffect {
  quantity: Fraction;
  unvalued: Fraction;
  pools: Map<string, CostPool>;
}
export interface CostMovement {
  readonly id: string;
  readonly item: string;
  readonly unit: string;
  readonly quantity: string;
  readonly effectiveAt: string;
  readonly recordedAt: string;
  readonly sourceType: string;
  readonly sourceId: string;
  readonly sourceLine: string;
  readonly role: string;
  readonly reversal: string | null;
}
export interface ReceiptCost {
  readonly item: string;
  readonly unit: string;
  readonly currency: string | null;
  readonly unitCost: string | null;
  readonly known: boolean;
}
export interface ItemValuation extends ValuationEffect {
  readonly complete: boolean;
  readonly landedComplete?: boolean;
  readonly landedCoverage?: string;
}
export interface ValuationReplay {
  readonly items: ReadonlyMap<string, ItemValuation>;
  readonly effects: ReadonlyMap<string, ValuationEffect>;
}
const compare = (a: string, b: string) => (a < b ? -1 : a > b ? 1 : 0);
export function compareCostMovements(a: CostMovement, b: CostMovement): number {
  for (const key of [
    'effectiveAt',
    'recordedAt',
    'sourceType',
    'sourceId',
    'sourceLine',
    'role',
    'id',
  ] as const) {
    const result = compare(a[key], b[key]);
    if (result) return result;
  }
  return 0;
}
const emptyEffect = (quantity = zero): ValuationEffect => ({
  quantity,
  unvalued: zero,
  pools: new Map(),
});
const scaledEffect = (
  effect: ValuationEffect,
  ratio: Fraction,
): ValuationEffect => ({
  quantity: multiply(effect.quantity, ratio),
  unvalued: multiply(effect.unvalued, ratio),
  pools: new Map(
    [...effect.pools].map(([currency, pool]) => [
      currency,
      {
        quantity: multiply(pool.quantity, ratio),
        value: multiply(pool.value, ratio),
      },
    ]),
  ),
});
const plus = (a: ValuationEffect, b: ValuationEffect): ValuationEffect => {
  const pools = new Map(a.pools);
  for (const [currency, change] of b.pools) {
    const pool = pools.get(currency) ?? { quantity: zero, value: zero };
    pools.set(currency, {
      quantity: add(pool.quantity, change.quantity),
      value: add(pool.value, change.value),
    });
  }
  return {
    quantity: add(a.quantity, b.quantity),
    unvalued: add(a.unvalued, b.unvalued),
    pools,
  };
};

/** Costs frozen when stock documents posted, by movement, and how the kernel
 * rounds the movements that have none (`freezeStockCosts`). */
export interface FrozenCostBook {
  stored: ReadonlyMap<string, ValuationEffect>;
  poisoned: ReadonlySet<string>;
  invalidAfter?: Set<string>;
  /** Items stated without the book, exactly as if there were none. */
  withheldItems?: ReadonlySet<string>;
  /** FREIGHT-COST-1: costs added to received lines after they arrived, each a
   * movement of nothing with its value in `stored`. */
  added?: readonly CostMovement[];
  round: (value: Fraction, currency: string) => Fraction;
}

/** Quantity-only facts plus captured receipt costs; no stored balance is healed. */
export function replayInventoryValue(
  moved: readonly CostMovement[],
  receipts: ReadonlyMap<string, ReceiptCost>,
  landedCharges: ReadonlyMap<string, Fraction> = new Map(),
  book?: FrozenCostBook,
): ValuationReplay {
  const movements = book?.added?.length ? [...moved, ...book.added] : moved;
  const items = new Map<string, ItemValuation>();
  const effects = new Map<string, ValuationEffect>();
  // What is already back of each original movement, by every kind of undoing.
  const returned = new Map<string, ValuationEffect>();
  const movementById = new Map(
    movements.map((movement) => [movement.id, movement]),
  );
  const transfers = new Map<string, CostMovement[]>();
  for (const movement of movements)
    if (movement.role === 'transfer') {
      const source = /^(.*):(in|out)$/u.exec(movement.sourceLine);
      if (!source || !source[1])
        throw new Error('Incomplete valuation transfer');
      const key = JSON.stringify([
        movement.item,
        movement.sourceType,
        movement.sourceId,
        source[1],
      ]);
      transfers.set(key, [...(transfers.get(key) ?? []), movement]);
    }
  for (const group of transfers.values())
    if (
      group.length !== 2 ||
      add(exact(group[0]!.quantity), exact(group[1]!.quantity)).n !== 0n ||
      group[0]!.unit !== group[1]!.unit ||
      !group.some(
        (movement) =>
          movement.sourceLine.endsWith(':in') &&
          exact(movement.quantity).n > 0n,
      ) ||
      !group.some(
        (movement) =>
          movement.sourceLine.endsWith(':out') &&
          exact(movement.quantity).n < 0n,
      )
    )
      throw new Error('Incomplete valuation transfer');
  for (const movement of [...movements].sort(compareCostMovements)) {
    if (effects.has(movement.id))
      throw new Error('Duplicate valuation movement');
    const quantity = exact(movement.quantity);
    const state = items.get(movement.item) ?? {
      ...emptyEffect(),
      complete: true,
    };
    items.set(movement.item, state);
    // Transfers only change location; this read pools company stock.
    if (movement.role === 'transfer') {
      effects.set(movement.id, emptyEffect());
      continue;
    }
    let effect: ValuationEffect;
    const stored = book?.stored.get(movement.id);
    if (stored) {
      if (add(stored.quantity, neg(quantity)).n !== 0n)
        throw new Error('Frozen cost coverage differs from stock quantity');
      effect = stored;
    } else if (movement.reversal) {
      const original = effects.get(movement.reversal);
      const source = movementById.get(movement.reversal);
      if (
        !original ||
        !original.quantity.n ||
        source?.item !== movement.item ||
        source.unit !== movement.unit ||
        original.quantity.n * quantity.n >= 0n
      )
        throw new Error('Invalid valuation compensation');
      effect = scaledEffect(original, divide(quantity, original.quantity));
    } else if (positive(quantity)) {
      const receipt =
        movement.sourceType === 'goodsReceipt'
          ? receipts.get(
              JSON.stringify([movement.sourceId, movement.sourceLine]),
            )
          : undefined;
      if (
        receipt &&
        (receipt.item !== movement.item || receipt.unit !== movement.unit)
      )
        throw new Error('Receipt valuation lineage mismatch');
      if (
        receipt?.known &&
        receipt.currency &&
        /^[A-Z]{3}$/u.test(receipt.currency) &&
        receipt.unitCost !== null
      ) {
        const cost = exact(receipt.unitCost);
        if (cost.n < 0n) throw new Error('Negative receipt cost');
        effect = {
          quantity,
          unvalued: zero,
          pools: new Map([
            [
              receipt.currency,
              {
                quantity,
                value: add(
                  multiply(quantity, cost),
                  landedCharges.get(movement.id) ?? zero,
                ),
              },
            ],
          ]),
        };
      } else effect = { ...emptyEffect(quantity), unvalued: quantity };
    } else if (quantity.n < 0n && positive(state.quantity) && state.complete) {
      effect = scaledEffect(state, divide(quantity, state.quantity));
    } else effect = { ...emptyEffect(quantity), unvalued: quantity };
    const before = movement.reversal
      ? (returned.get(movement.reversal) ?? emptyEffect())
      : undefined;
    if (book && !stored && !book.withheldItems?.has(movement.item)) {
      const original = effects.get(movement.reversal ?? '');
      for (const [currency, pool] of effect.pools)
        // SUPPLIER-RETURN-1: a part that goes back takes the cents due for
        // everything back so far (half up) less the cents already back, so
        // the last part takes exactly the rest. The rule of `stock_part_minor`
        // and `putBack` (RETURN-PART-1), for movements with no stored cost.
        pool.value =
          before && original
            ? add(
                book.round(
                  multiply(
                    original.pools.get(currency)!.value,
                    divide(add(before.quantity, quantity), original.quantity),
                  ),
                  currency,
                ),
                neg(before.pools.get(currency)?.value ?? zero),
              )
            : book.round(pool.value, currency);
    }
    if (before) returned.set(movement.reversal!, plus(before, effect));
    Object.assign(state, plus(state, effect));
    // A correction can remove original cost after other units were relieved.
    // Never claim money from negative coverage, even when total stock is positive.
    const complete =
      state.complete &&
      !book?.poisoned.has(movement.id) &&
      state.quantity.n >= 0n &&
      state.unvalued.n >= 0n &&
      [...state.pools.values()].every(
        (pool) =>
          pool.quantity.n >= 0n &&
          pool.value.n >= 0n &&
          (pool.quantity.n !== 0n || pool.value.n === 0n),
      );
    if (!complete) book?.invalidAfter?.add(movement.id);
    items.set(movement.item, { ...state, complete });
    effects.set(movement.id, effect);
  }
  return { items, effects };
}
/** What the value says of the charges on an item's live supplier bills. A
 * receipt with a stored cost keeps that cost, so its charges are in neither
 * the value nor the ledger's Inventory account, and the sentence says so. */
export function landedCoverageSentence(
  item: string,
  movements: readonly CostMovement[],
  charges: ReadonlyMap<string, Fraction>,
  book?: FrozenCostBook,
): string {
  if (book?.added?.some((m) => m.item === item))
    return charges.size
      ? 'Includes the costs added to its receipts; other bill charges are not included'
      : 'Includes the costs added to its receipts';
  const charged = movements.filter((m) => m.item === item && charges.has(m.id));
  const left = charged.filter((m) => book?.stored.has(m.id));
  if (!left.length) return 'Allocated by actual receipt value';
  return left.length === charged.length
    ? 'Freight and other bill charges are not included: the receipts have a posted cost'
    : 'Freight and other bill charges are included only for receipts without a posted cost';
}
/** FREIGHT-COST-1: the source of cents added to received goods after they
 * arrived; such an entry of the book has a value and no quantity. */
export const ADDED_COST_SOURCE = 'stockCost';
/** BILL-PRICE-1: one that is the bill's own price. Goods that go back to the
 * supplier leave at that price, so it never "stays" behind them. */
export const BILL_PRICE_ROLE = 'billPrice';

/**
 * How much of what each item's stock is worth is cost added later, by
 * currency: each take carries its share out and brings it back, goods that go
 * back to the supplier leave at their own cost and carry none, and a merge
 * takes it along. A description beside the stored value, never a cost.
 */
export function laterCostHeld(
  movements: readonly CostMovement[],
  effects: ReadonlyMap<string, ValuationEffect>,
): ReadonlyMap<string, ReadonlyMap<string, Fraction>> {
  type Amounts = Map<string, Fraction>;
  const all = (amounts: Amounts, share: Fraction): Amounts =>
    new Map([...amounts].map(([c, v]) => [c, multiply(v, share)]));
  const onto = (to: Amounts, from: Amounts, sign = 1n) => {
    for (const [c, v] of from)
      to.set(c, add(to.get(c) ?? zero, sign < 0n ? neg(v) : v));
  };
  const items = new Map<string, { units: Fraction; later: Amounts }>();
  const of = (item: string) => {
    const state = items.get(item) ?? { units: zero, later: new Map() };
    items.set(item, state);
    return state;
  };
  const taken = new Map<string, { units: Fraction; later: Amounts }>();
  // A merge is one document that takes stock out of one item and into another.
  const documents = new Map<string, CostMovement[]>();
  const ordered = [...movements]
    .filter((m) => m.role !== 'transfer')
    .sort(compareCostMovements);
  for (const m of ordered)
    if (m.sourceType === 'documentStock' && !m.reversal)
      documents.set(m.sourceId, [...(documents.get(m.sourceId) ?? []), m]);
  const merged = new Set<string>();
  for (const m of ordered) {
    const state = of(m.item);
    const quantity = exact(m.quantity);
    const document = m.reversal ? [] : (documents.get(m.sourceId) ?? []);
    const comesIn = document.filter((one) => positive(exact(one.quantity)));
    if (comesIn.length && comesIn.length < document.length) {
      if (merged.has(m.sourceId)) continue;
      merged.add(m.sourceId);
      const goesOut = document.filter((one) => !comesIn.includes(one));
      const [from, to] = [of(goesOut[0]!.item), of(comesIn[0]!.item)];
      const units = comesIn.reduce(
        (n, one) => add(n, exact(one.quantity)),
        zero,
      );
      onto(to.later, from.later);
      from.later.clear();
      from.units = add(from.units, neg(units));
      to.units = add(to.units, units);
      continue;
    }
    if (m.role === BILL_PRICE_ROLE) continue;
    if (m.sourceType === ADDED_COST_SOURCE)
      onto(
        state.later,
        new Map(
          [...(effects.get(m.id)?.pools ?? [])].map(([c, p]) => [c, p.value]),
        ),
      );
    else if (m.reversal) {
      const issue = taken.get(m.reversal);
      if (issue)
        onto(state.later, all(issue.later, divide(quantity, issue.units)));
    } else if (quantity.n < 0n && positive(state.units)) {
      const units = neg(quantity);
      const later = all(state.later, divide(units, state.units));
      taken.set(m.id, { units, later });
      onto(state.later, later, -1n);
    }
    state.units = add(state.units, quantity);
  }
  return new Map([...items].map(([item, { later }]) => [item, later]));
}

/** Those amounts in words, or null when nothing of a later cost is held. */
export function laterCostWords(
  amounts: ReadonlyMap<string, Fraction> | undefined,
): string | null {
  return (
    [...(amounts ?? [])]
      .map(([c, value]) => [c, display(value, 2)] as const)
      .filter(([, value]) => value !== '0.00')
      .sort(([a], [b]) => compare(a, b))
      .map(([c, value]) => `${c} ${value}`)
      .join(' and ') || null
  );
}

export function itemCostFigures(
  state: ItemValuation | undefined,
): Record<string, string | null> {
  if (!state)
    return {
      on_hand: '0',
      average_cost: null,
      inventory_value: '0.00',
      unvalued_quantity: '0',
      landed_cost_coverage: 'No billed charges',
    };
  const currencies = [...state.pools].sort(([a], [b]) => compare(a, b));
  return {
    on_hand: display(state.quantity, 18, true),
    average_cost:
      state.complete && state.landedComplete !== false
        ? currencies
            .filter(([, pool]) => positive(pool.quantity))
            .map(
              ([currency, pool]) =>
                `${currency} ${display(divide(pool.value, pool.quantity), 6, true)}`,
            )
            .join(' · ') || null
        : null,
    inventory_value:
      state.complete && state.landedComplete !== false
        ? currencies
            .filter(([, pool]) => positive(pool.quantity))
            .map(([currency, pool]) => `${currency} ${display(pool.value, 2)}`)
            .join(' · ') || '0.00'
        : null,
    landed_cost_coverage: state.landedCoverage ?? 'No billed charges',
    unvalued_quantity: state.complete
      ? display(state.unvalued, 18, true)
      : 'Unstated: incomplete cost coverage',
  };
}
