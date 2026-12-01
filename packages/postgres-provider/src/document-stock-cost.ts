import { canonicalizeAndHash } from '@north-star/canonical-model';
import {
  add,
  compareCostMovements,
  divide,
  exact,
  fraction,
  multiply,
  neg,
  replayInventoryValue,
  zero,
  type CostMovement,
  type Fraction,
  type ReceiptCost,
  type ValuationEffect,
} from './inventory-valuation.js';
import { InventoryPostingError } from './inventory-posting-error.js';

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
const inverse = (r: Rational) => wire(neg(read(r)));
function exponent(inputs: BookInputs, currency: string) {
  const scale = inputs.minorUnits[currency];
  if (scale === undefined)
    throw new InventoryPostingError(
      'INVENTORY_DOCUMENT_COST_CURRENCY',
      'Currency has no declared minor unit.',
    );
  return scale;
}
const power = (scale: number) => 10n ** BigInt(scale);
function rounded(v: Fraction) {
  const magnitude = v.n < 0n ? -v.n : v.n;
  return (v.n < 0n ? -1n : 1n) * ((2n * magnitude + v.d) / (2n * v.d));
}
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
const badReturn = () =>
  new InventoryPostingError(
    'INVENTORY_DOCUMENT_COST_POOL_INVALID',
    'The stored return cannot restore a valid cost pool.',
  );
interface Relief {
  id: string;
  item: string;
  component: CostComponent;
  scaled: Fraction;
  remainder: Fraction;
}

// A fully exhausted item has a fixed integer book balance. Reserve its exact
// residual before apportioning the other lines of the document/currency.
function allocate(rows: Relief[], capacity: Map<string, bigint>) {
  let sum = zero,
    assigned = 0n;
  for (const row of rows) {
    const floor = row.scaled.n / row.scaled.d;
    row.component.minorDelta = String(-floor);
    sum = add(sum, row.scaled);
    assigned += floor;
    capacity.set(row.item, capacity.get(row.item)! - floor);
  }
  let remaining = rounded(sum) - assigned;
  for (const row of rows.sort((a, b) => {
    const d = add(b.remainder, neg(a.remainder)).n;
    return d === 0n ? (a.id < b.id ? -1 : 1) : d > 0n ? 1 : -1;
  })) {
    if (!remaining) break;
    if (!row.remainder.n || !capacity.get(row.item)) continue;
    row.component.minorDelta = String(BigInt(row.component.minorDelta) - 1n);
    capacity.set(row.item, capacity.get(row.item)! - 1n);
    remaining--;
  }
  if (remaining) throw new Error('Unallocatable stock relief');
}

export function freezeStockCosts(inputs: BookInputs, proposed: CostMovement[]) {
  const ordered = [...proposed].sort(compareCostMovements);
  const first = ordered[0]!;
  const affected = new Set(proposed.map((m) => m.item));
  for (const m of inputs.history) {
    if (
      affected.has(m.item) &&
      (inputs.facts.has(m.id) || m.sourceType === 'goodsReceipt') &&
      ordered.some(
        (line) => line.item === m.item && compareCostMovements(line, m) < 0,
      )
    )
      throw new InventoryPostingError(
        'INVENTORY_DOCUMENT_COST_ORDER',
        'Valued stock must follow its existing cost facts.',
      );
  }
  const prior = inputs.history.filter(
    (m) => affected.has(m.item) && compareCostMovements(m, first) < 0,
  );
  const stored = new Map(
    [...inputs.facts].map(([id, c]) => [id, storedEffect(c)]),
  );
  const poisoned = new Set(
    [...inputs.facts]
      .filter(([, c]) => c.coverageReason === invalidPool)
      .map(([id]) => id),
  );
  const book = {
    stored,
    poisoned,
    round: (v: Fraction, currency: string) => {
      const scale = power(exponent(inputs, currency));
      return fraction(rounded(multiply(v, fraction(scale))), scale);
    },
  };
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
      if (!original) throw badReturn();
      const cost = mirror(original);
      costs[m.sourceLine] = cost;
      stored.set(m.id, storedEffect(cost));
      if (cost.coverageReason === invalidPool) poisoned.add(m.id);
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
        remainder: fraction(scaled.n % scaled.d, scaled.d),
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
  for (const [currency, rows] of relief) {
    const cap = capacities.get(currency)!;
    for (const [item, q] of quantities)
      if (q.n === 0n)
        allocate(
          rows.filter((r) => r.item === item),
          cap,
        );
    allocate(
      rows.filter((r) => quantities.get(r.item)!.n !== 0n),
      cap,
    );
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
    if (m.reversal) throw badReturn();
    costs[m.sourceLine] = unknown(exact(m.quantity), invalidPool);
  }
  return costs;
}
export function costDigest(input: unknown, costs: Record<string, FrozenCost>) {
  return canonicalizeAndHash({ input, costs }).contentHash;
}
