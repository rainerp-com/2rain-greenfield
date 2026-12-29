import {
  allocateRelief,
  type ReliefBucket,
  type ReliefRow,
} from '../../canonical-model/src/costing/allocate.js';
import {
  decimal,
  roundHalfUp as rounded,
} from '../../canonical-model/src/costing/rational.js';
import { CostingRefused } from '../../canonical-model/src/costing/refusal.js';
import { canonicalizeAndHash } from '@north-star/canonical-model';
import {
  add,
  ADDED_COST_SOURCE,
  compareCostMovements,
  divide,
  exact,
  fraction,
  itemCostFigures,
  BILL_PRICE_ROLE,
  laterCostHeld,
  laterCostWords,
  multiply,
  neg,
  replayInventoryValue,
  zero,
  type CostMovement,
  type FrozenCostBook,
  type ItemValuation,
  type Fraction,
  type ReceiptCost,
  type ValuationEffect,
} from './inventory-valuation.js';
import {
  backCost,
  lastOfItem,
  ROUNDING_OF_ONE_RETURN,
  RETURN_VALUE_SENTENCE,
  type BackPosition,
} from './document-stock-back-cost.js';
import {
  laterCostStays,
  stockCostSentence,
} from '../../canonical-model/src/stock-cost.js';
import {
  InventoryPostingError,
  type InventoryPostingErrorCode,
} from './inventory-posting-error.js';

export interface Rational {
  n: string;
  d: string;
}
export interface CostComponent {
  currency: string;
  minorScale: number;
  coveredQuantityDelta: Rational;
  unitCost: Rational;
  valueDelta: Rational;
  minorDelta: string;
}
export interface FrozenCost {
  disposition: 'complete' | 'partial' | 'unknown';
  coverageReason: string | null;
  unvaluedQuantityDelta: Rational;
  components: CostComponent[];
}
export interface BookInputs {
  minorUnits: Readonly<Record<string, number>>;
  history: CostMovement[];
  receipts: Map<string, ReceiptCost>;
  charges: ReadonlyMap<string, Fraction>;
  invalidItems: ReadonlyMap<string, string>;
  facts: Map<string, FrozenCost>;
}
const wire = (v: Fraction): Rational => ({ n: String(v.n), d: String(v.d) });
const read = (r: Rational) => fraction(BigInt(r.n), BigInt(r.d));
function exponent(inputs: Pick<BookInputs, 'minorUnits'>, currency: string) {
  const scale = inputs.minorUnits[currency];
  if (scale === undefined)
    throw new InventoryPostingError(
      'INVENTORY_DOCUMENT_COST_CURRENCY',
      'Currency has no declared minor unit.',
    );
  return scale;
}
const power = (scale: number) => 10n ** BigInt(scale);
function storedEffect(cost: FrozenCost): ValuationEffect {
  const unvalued = read(cost.unvaluedQuantityDelta);
  const pools = new Map(
    cost.components.map((c) => [
      c.currency,
      {
        quantity: read(c.coveredQuantityDelta),
        value: fraction(BigInt(c.minorDelta), power(c.minorScale)),
      },
    ]),
  );
  return {
    quantity: [...pools.values()].reduce(
      (s, p) => add(s, p.quantity),
      unvalued,
    ),
    unvalued,
    pools,
  };
}
/** What a return brings back of one issued movement, at the cost it went out
 * at: its exact share, and in cents the amount due for everything back so far
 * (half up) less the cents already back, so the last part takes exactly the
 * rest. A whole return is the exact opposite of the issue. */
function putBack(
  original: FrozenCost,
  issued: Fraction,
  returned: Fraction,
  earlier: readonly { quantity: Fraction; cost: FrozenCost | undefined }[],
): FrozenCost {
  const share = divide(returned, issued);
  const part = (r: Rational) => wire(multiply(read(r), neg(share)));
  const due = divide(
    earlier.reduce((sum, e) => add(sum, e.quantity), returned),
    issued,
  );
  return {
    ...original,
    unvaluedQuantityDelta: part(original.unvaluedQuantityDelta),
    components: original.components.map((c) => ({
      ...c,
      coveredQuantityDelta: part(c.coveredQuantityDelta),
      valueDelta: part(c.valueDelta),
      minorDelta: String(
        rounded(multiply(fraction(-BigInt(c.minorDelta)), due)) -
          earlier.reduce(
            (sum, e) =>
              sum +
              BigInt(
                e.cost?.components.find((x) => x.currency === c.currency)
                  ?.minorDelta ?? badEarlier(),
              ),
            0n,
          ),
      ),
    })),
  };
}
function unknown(q: Fraction, reason: string): FrozenCost {
  return {
    disposition: 'unknown',
    coverageReason: reason,
    unvaluedQuantityDelta: wire(q),
    components: [],
  };
}
const invalidPool = 'invalid cost pool';
const absent = 'receipt cost absent';
/** The exact opposite: what a merge brings into the part that stays. */
const inverse = (r: Rational) => wire(neg(read(r)));
function mirror(original: FrozenCost): FrozenCost {
  return {
    ...original,
    unvaluedQuantityDelta: inverse(original.unvaluedQuantityDelta),
    components: original.components.map((c) => ({
      ...c,
      coveredQuantityDelta: inverse(c.coveredQuantityDelta),
      valueDelta: inverse(c.valueDelta),
      minorDelta: String(-BigInt(c.minorDelta)),
    })),
  };
}
const badReturn = () =>
  new InventoryPostingError(
    'INVENTORY_DOCUMENT_COST_POOL_INVALID',
    'The stored return cannot restore a valid cost pool.',
  );
const badEarlier = (): never => {
  throw badReturn();
};
interface Relief {
  id: string;
  item: string;
  component: CostComponent;
  scaled: Fraction;
}

// The engine allocates positive minor-unit magnitudes per document and
// currency. The stock writer records each issue as a negative movement.
function allocate(
  rows: Relief[],
  capacity: Map<string, bigint>,
  quantities: Map<string, Fraction>,
) {
  const buckets = new Map<string, ReliefBucket>();
  for (const [item, minor] of capacity)
    buckets.set(item, {
      capacity: minor,
      exhausted: quantities.get(item)!.n === 0n,
    });
  try {
    const result = allocateRelief(
      rows.map(({ id, item, scaled }) => ({ id, bucket: item, exact: scaled })),
      buckets,
    );
    for (const row of rows)
      row.component.minorDelta = String(-result.get(row.id)!);
  } catch (error) {
    if (!(error instanceof CostingRefused)) throw error;
    throw new InventoryPostingError(
      'INVENTORY_DOCUMENT_COST_POOL_INVALID',
      'The stock relief cannot be allocated from the stored cost pool.',
    );
  }
}

function checkCostOrder(inputs: BookInputs, proposed: CostMovement[]) {
  const affected = new Set(proposed.map((m) => m.item));
  for (const m of inputs.history) {
    if (
      affected.has(m.item) &&
      (inputs.facts.has(m.id) || m.sourceType === 'goodsReceipt') &&
      proposed.some(
        (line) => line.item === m.item && compareCostMovements(line, m) < 0,
      )
    )
      throw new InventoryPostingError(
        'INVENTORY_DOCUMENT_COST_ORDER',
        'Stock of this item has already moved at a later date and time, and its cost is fixed. Enter a date and time after that, then try again.',
      );
  }
  return affected;
}

function invalidReceipt(): never {
  throw new InventoryPostingError(
    'INVENTORY_POSTING_INPUT_INVALID',
    'Each fresh receipt requires one positive quantity and a nonnegative actual unit cost for each line.',
  );
}

function receiptDecimal(value: string) {
  if (typeof value !== 'string') return invalidReceipt();
  try {
    return decimal(value);
  } catch (error) {
    if (!(error instanceof RangeError)) throw error;
    return invalidReceipt();
  }
}

/** Record actual cost on the original typed line. No value comes from an
 * order estimate or from the pool this receipt is about to enter. */
export function freezeReceiptCosts(
  inputs: BookInputs,
  proposed: CostMovement[],
  prices: ReadonlyMap<string, { unitCost: string; currency: string }>,
): Record<string, FrozenCost> {
  const first = proposed[0];
  if (!first?.sourceId || prices.size !== proposed.length)
    return invalidReceipt();
  const ids = new Set<string>();
  const costs = new Map<string, FrozenCost>();
  const groups = new Map<string, ReliefRow[]>();
  for (const movement of proposed) {
    const line = movement.sourceLine;
    const price = prices.get(line);
    if (
      !price ||
      !line ||
      costs.has(line) ||
      !movement.id ||
      ids.has(movement.id) ||
      movement.sourceId !== first.sourceId ||
      movement.sourceType !== 'documentStock' ||
      movement.role !== 'receive' ||
      movement.reversal !== null
    )
      return invalidReceipt();
    ids.add(movement.id);
    const quantity = receiptDecimal(movement.quantity);
    const unitCost = receiptDecimal(price.unitCost);
    if (quantity.n <= 0n || unitCost.n < 0n) return invalidReceipt();
    const { currency } = price;
    if (
      !/^[A-Z]{3}$/u.test(currency) ||
      !Object.hasOwn(inputs.minorUnits, currency)
    )
      throw new InventoryPostingError(
        'INVENTORY_DOCUMENT_COST_CURRENCY',
        'Currency has no declared minor unit.',
      );
    const minorScale = exponent(inputs, currency);
    const value = multiply(quantity, unitCost);
    const component: CostComponent = {
      currency,
      minorScale,
      coveredQuantityDelta: wire(quantity),
      unitCost: wire(unitCost),
      valueDelta: wire(value),
      minorDelta: '0',
    };
    costs.set(line, {
      disposition: 'complete',
      coverageReason: null,
      unvaluedQuantityDelta: wire(zero),
      components: [component],
    });
    const rows = groups.get(currency) ?? [];
    rows.push({
      id: line,
      bucket: currency,
      exact: multiply(value, fraction(power(minorScale))),
    });
    groups.set(currency, rows);
  }
  checkCostOrder(inputs, proposed);
  // One open bucket per currency lets the shared allocator round the
  // document once and break equal remainders by stable source line ID.
  for (const [currency, rows] of groups) {
    const capacity = rounded(
      rows.reduce((sum, row) => add(sum, row.exact), zero),
    );
    const allocations = allocateRelief(
      rows,
      new Map([[currency, { capacity, exhausted: false }]]),
    );
    for (const [line, minor] of allocations)
      costs.get(line)!.components[0]!.minorDelta = String(minor);
  }
  return Object.fromEntries(costs);
}

/** FREIGHT-COST-1: cents added to one received line after it arrived
 * (freight, duty), as the database hands them over: a value with no quantity,
 * at its own place in the item's book. */
export interface AddedCost {
  id: string;
  addition: string;
  movement: string;
  item: string;
  effectiveAt: string;
  recordedAt: string;
  currency: string;
  minorScale: number;
  minorDelta: string;
  /** BILL-PRICE-1: the difference of the bill of these goods, not a later cost. */
  billPrice?: true;
}

/** The added cents as entries of the same book: one movement of nothing with
 * its stored cost each, so the one replay carries them. */
export function addedCostEntries(added: readonly AddedCost[]): {
  movements: CostMovement[];
  facts: [string, FrozenCost][];
} {
  const none = wire(zero);
  return {
    movements: added.map((a) => ({
      id: a.id,
      item: a.item,
      unit: '',
      quantity: '0',
      effectiveAt: a.effectiveAt,
      recordedAt: a.recordedAt,
      sourceType: ADDED_COST_SOURCE,
      sourceId: a.addition,
      sourceLine: a.movement,
      role: a.billPrice ? BILL_PRICE_ROLE : 'cost',
      reversal: null,
    })),
    facts: added.map((a) => [
      a.id,
      {
        disposition: 'complete',
        coverageReason: null,
        unvaluedQuantityDelta: none,
        components: [
          {
            currency: a.currency,
            minorScale: a.minorScale,
            coveredQuantityDelta: none,
            unitCost: none,
            valueDelta: wire(
              fraction(BigInt(a.minorDelta), power(a.minorScale)),
            ),
            minorDelta: a.minorDelta,
          },
        ],
      },
    ]),
  };
}

/** The stored costs as the replay reads them, in the currency's minor unit:
 * one reading for the posting kernel and for the inventory value page. */
export function frozenCostBook(
  facts: ReadonlyMap<string, FrozenCost>,
  minorUnits: BookInputs['minorUnits'],
) {
  return {
    stored: new Map([...facts].map(([id, c]) => [id, storedEffect(c)])),
    poisoned: new Set(
      [...facts]
        .filter(([, c]) => c.coverageReason === invalidPool)
        .map(([id]) => id),
    ),
    round: (v: Fraction, currency: string) => {
      const scale = power(exponent({ minorUnits }, currency));
      return fraction(rounded(multiply(v, fraction(scale))), scale);
    },
  } satisfies FrozenCostBook;
}

/** TAX-IN-COST-1: the last of an item goes back and takes the cents of rounding
 * that would stay on no goods (`lastOfItem`): on which line, and how many. */
function whatIsLeft(
  inputs: BookInputs,
  held: ItemValuation,
  prior: readonly CostMovement[],
  going: readonly CostMovement[],
  costs: Readonly<Record<string, FrozenCost>>,
  positions: ReadonlyMap<string, BackPosition>,
): { readonly line: string; readonly left: bigint } | undefined {
  const billed = going.flatMap((m) => {
    const from = prior.find((one) => one.id === m.reversal);
    return from &&
      exact(m.quantity).n < 0n &&
      positions.get(m.sourceLine)?.billed &&
      costs[m.sourceLine]!.components.length === 1
      ? [{ line: m.sourceLine, ...from }]
      : [];
  });
  const currency = costs[billed[0]?.line ?? '']?.components[0]!.currency;
  if (currency === undefined) return;
  const cents = multiply(
    held.pools.get(currency)?.value ?? zero,
    fraction(power(exponent(inputs, currency))),
  );
  if (cents.d !== 1n) return;
  const left = going.reduce(
    (sum, m) =>
      costs[m.sourceLine]!.components.filter(
        (c) => c.currency === currency,
      ).reduce((n, c) => n + BigInt(c.minorDelta), sum),
    cents.n,
  );
  const line = lastOfItem(billed, left, prior);
  return line !== undefined &&
    BigInt(costs[line]!.components[0]!.minorDelta) <= left
    ? { line, left }
    : undefined;
}

export function freezeStockCosts(
  inputs: BookInputs,
  proposed: CostMovement[],
  /** SUPPLIER-CREDIT-1: goods sent back or taken in again, by source line. */
  positions?: ReadonlyMap<string, BackPosition>,
  /** DROP-SHIP-1: by source line, the movement these very goods came in with;
   * they leave at its cents, whatever else of the item lies in stock. */
  arrived?: ReadonlyMap<string, string>,
) {
  const ordered = [...proposed].sort(compareCostMovements);
  const first = ordered[0]!;
  const affected = checkCostOrder(inputs, ordered);
  const prior = inputs.history.filter(
    (m) => affected.has(m.item) && compareCostMovements(m, first) < 0,
  );
  const book = frozenCostBook(inputs.facts, inputs.minorUnits);
  const { stored, poisoned } = book;
  const base = replayInventoryValue(
    prior,
    inputs.receipts,
    inputs.charges,
    book,
  ).items;
  const costs: Record<string, FrozenCost> = {};
  const quantities = new Map<string, Fraction>();
  const relief = new Map<string, Relief[]>();
  const capacities = new Map<string, Map<string, bigint>>();
  for (const m of ordered) {
    const q = exact(m.quantity),
      state = base.get(m.item);
    const after = add(quantities.get(m.item) ?? state?.quantity ?? zero, q);
    quantities.set(m.item, after);
    if (m.reversal) {
      const original = inputs.facts.get(m.reversal);
      const issued = inputs.history.find((h) => h.id === m.reversal);
      if (!original || !issued || !exact(issued.quantity).n) throw badReturn();
      const position = positions?.get(m.sourceLine);
      if (positions && !position) throw badReturn();
      const cost = position
        ? backCost(original, exact(issued.quantity), q, position)
        : putBack(
            original,
            neg(exact(issued.quantity)),
            q,
            inputs.history
              .filter((h) => h.reversal === m.reversal && h.id !== m.id)
              .map((h) => ({
                quantity: exact(h.quantity),
                cost: inputs.facts.get(h.id),
              })),
          );
      costs[m.sourceLine] = cost;
      stored.set(m.id, storedEffect(cost));
      if (cost.coverageReason === invalidPool) poisoned.add(m.id);
      continue;
    }
    const came = arrived?.get(m.sourceLine);
    if (came !== undefined) {
      const brought = inputs.facts.get(came);
      if (!brought) throw badReturn();
      const taken = mirror(brought);
      costs[m.sourceLine] = taken;
      stored.set(m.id, storedEffect(taken));
      continue;
    }
    if (!state?.complete || state.quantity.n <= 0n || after.n < 0n) {
      costs[m.sourceLine] = unknown(q, invalidPool);
      continue;
    }
    const landed = inputs.invalidItems.get(m.item);
    if (landed) {
      costs[m.sourceLine] = unknown(q, landed);
      continue;
    }
    const ratio = divide(q, state.quantity);
    const uncovered = multiply(state.unvalued, ratio);
    const cost: FrozenCost = {
      disposition: 'complete',
      coverageReason: null,
      unvaluedQuantityDelta: wire(uncovered),
      components: [],
    };
    for (const [currency, p] of [...state.pools].sort(([a], [b]) =>
      a.localeCompare(b),
    )) {
      if (!p.quantity.n) continue;
      const minorScale = exponent(inputs, currency),
        scale = power(minorScale);
      const value = multiply(p.value, ratio);
      const component = {
        currency,
        minorScale,
        unitCost: wire(divide(p.value, p.quantity)),
        coveredQuantityDelta: wire(multiply(p.quantity, ratio)),
        valueDelta: wire(value),
        minorDelta: '0',
      };
      cost.components.push(component);
      const rows = relief.get(currency) ?? [],
        cap = capacities.get(currency) ?? new Map<string, bigint>();
      cap.set(m.item, rounded(multiply(p.value, fraction(scale))));
      const scaled = multiply(neg(value), fraction(scale));
      rows.push({
        id: m.sourceLine,
        item: m.item,
        component,
        scaled,
      });
      relief.set(currency, rows);
      capacities.set(currency, cap);
    }
    if (uncovered.n) {
      cost.disposition = cost.components.length ? 'partial' : 'unknown';
      cost.coverageReason = absent;
    }
    costs[m.sourceLine] = cost;
  }
  for (const [currency, rows] of relief)
    allocate(rows, capacities.get(currency)!, quantities);
  if (positions) {
    const cents = [...affected].flatMap((item) => {
      const held = base.get(item);
      return held?.complete && quantities.get(item)!.n === 0n
        ? (whatIsLeft(
            inputs,
            held,
            prior.filter((m) => m.item === item),
            ordered.filter((m) => m.item === item),
            costs,
            positions,
          ) ?? [])
        : [];
    });
    const all = cents.reduce(
      (n, { left }) => n + (left < 0n ? -left : left),
      0n,
    );
    if (all <= ROUNDING_OF_ONE_RETURN)
      for (const { line, left } of cents) {
        const [one] = costs[line]!.components;
        costs[line] = {
          ...costs[line]!,
          components: [
            { ...one!, minorDelta: String(BigInt(one!.minorDelta) - left) },
          ],
        };
      }
  }
  for (const m of ordered) {
    const cost = costs[m.sourceLine]!;
    stored.set(m.id, storedEffect(cost));
    if (cost.coverageReason === invalidPool) poisoned.add(m.id);
  }
  const invalidAfter = new Set<string>();
  replayInventoryValue(
    [...prior, ...ordered],
    inputs.receipts,
    inputs.charges,
    { ...book, invalidAfter },
  );
  for (const m of ordered) {
    if (!invalidAfter.has(m.id)) continue;
    if (positions && base.get(m.item)?.complete)
      throw new InventoryPostingError(
        'INVENTORY_STOCK_ACCOUNTING_REFUSED',
        // FREIGHT-COST-1: a later cost, not undone since, is what would stay behind.
        prior.reduce(
          (sum, one) =>
            one.item === m.item && one.sourceType === ADDED_COST_SOURCE
              ? [...stored.get(one.id)!.pools.values()].reduce(
                  (total, pool) => add(total, pool.value),
                  sum,
                )
              : sum,
          zero,
        ).n !== 0n
          ? stockCostSentence('stockCost.returnLeavesCost')!
          : RETURN_VALUE_SENTENCE,
      );
    if (m.reversal) throw badReturn();
    costs[m.sourceLine] = unknown(exact(m.quantity), invalidPool);
  }
  return costs;
}

/**
 * MERGE-RECORDS-1: the whole stock of one item becomes another's. What leaves
 * is relieved exactly as an issue of it would be; what enters is the opposite,
 * so not a cent is made or lost. Refused when either value is not known to be
 * whole, and, in a company whose stock is in its books, when any of it has no
 * cost or the two parts are valued in different currencies.
 */
export function freezeMergeCosts(
  inputs: BookInputs,
  proposed: CostMovement[],
  /** The line that enters, to the line it left. */
  pairs: ReadonlyMap<string, string>,
  booked: boolean,
): Record<string, FrozenCost> {
  const refuse = (code: InventoryPostingErrorCode, message: string): never => {
    throw new InventoryPostingError(code, message);
  };
  const outgoing = proposed.filter((m) => !pairs.has(m.sourceLine));
  const incoming = proposed.filter((m) => pairs.has(m.sourceLine));
  if (!outgoing.length || outgoing.length !== incoming.length)
    return refuse(
      'INVENTORY_MERGE_LINES_INVALID',
      'Each line of a merge leaves one item and enters the other.',
    );
  const moves = [...outgoing, ...incoming];
  checkCostOrder(inputs, moves);
  const costs = freezeStockCosts(inputs, outgoing);
  for (const m of incoming)
    costs[m.sourceLine] = mirror(costs[pairs.get(m.sourceLine)!]!);
  const book = frozenCostBook(inputs.facts, inputs.minorUnits);
  for (const m of moves)
    book.stored.set(m.id, storedEffect(costs[m.sourceLine]!));
  const invalidAfter = new Set<string>();
  const first = [...proposed].sort(compareCostMovements)[0]!;
  const { items } = replayInventoryValue(
    [
      ...inputs.history.filter((m) => compareCostMovements(m, first) < 0),
      ...proposed,
    ],
    inputs.receipts,
    inputs.charges,
    { ...book, invalidAfter },
  );
  const left = items.get(outgoing[0]!.item);
  const kept = items.get(incoming[0]!.item);
  if (
    proposed.some(
      (m) =>
        invalidAfter.has(m.id) ||
        ![null, absent].includes(costs[m.sourceLine]!.coverageReason),
    ) ||
    !left?.complete ||
    !kept?.complete ||
    left.quantity.n !== 0n ||
    left.unvalued.n !== 0n ||
    [...left.pools.values()].some((p) => p.quantity.n || p.value.n)
  )
    return refuse(
      'INVENTORY_MERGE_COST_UNKNOWN',
      'The value of this stock is not known exactly, so it cannot be moved.',
    );
  if (booked) {
    if (kept.unvalued.n || kept.pools.size === 0)
      return refuse(
        'INVENTORY_MERGE_COST_UNKNOWN',
        'Some of this stock has no cost, and this company keeps stock in its books.',
      );
    if ([...kept.pools.values()].filter((p) => p.quantity.n).length > 1)
      return refuse(
        'INVENTORY_MERGE_CURRENCY',
        'The stock of these two items was bought in different currencies.',
      );
  }
  return costs;
}

/** Quantity, value and average of each item once these movements are in. */
export function stockLeft(
  inputs: BookInputs,
  proposed: readonly CostMovement[],
  costs: Record<string, FrozenCost>,
): { item: string; figures: string }[] {
  const movements = [...inputs.history, ...proposed];
  const { items, effects } = replayInventoryValue(
    movements,
    inputs.receipts,
    inputs.charges,
    frozenCostBook(
      new Map([
        ...inputs.facts,
        ...proposed.map((m) => [m.id, costs[m.sourceLine]!] as const),
      ]),
      inputs.minorUnits,
    ),
  );
  const later = laterCostHeld(movements, effects);
  return [...new Set(proposed.map((m) => m.item))].map((item) => {
    const f = itemCostFigures(items.get(item));
    const stays = laterCostWords(later.get(item));
    return {
      item,
      figures:
        `${f.on_hand}, worth ${f.inventory_value ?? 'an amount not stated'}` +
        (f.average_cost ? `, on average ${f.average_cost} each` : '') +
        (stays ? `, and ${laterCostStays(stays, f.on_hand!)}` : ''),
    };
  });
}
export function costDigest(input: unknown, costs: Record<string, FrozenCost>) {
  return canonicalizeAndHash({ input, costs }).contentHash;
}
