import {
  allocateRelief,
  type ReliefBucket,
  type ReliefRow,
} from '../../../../canonical-model/src/costing/allocate.js';
import {
  ZERO,
  compare,
  decimal,
  equal,
  fromMinor,
  minus,
  negate,
  over,
  plus,
  rational,
  roundHalfUp,
  sign,
  times,
  type Rational,
} from '../../../../canonical-model/src/costing/rational.js';
import {
  CostingRefused,
  type CostingRefusalCode,
} from '../../../../canonical-model/src/costing/refusal.js';

/**
 * INV-ENGINE-1 (P1 of INV-VALUATION): the pure costing engine. No I/O. The
 * kernel calls it under the locks it already holds; the tests' oracle calls it
 * beside an independent model. One book is one company under one method (D1);
 * a pool is (company, item, currency) across every location (D2).
 *
 * The book's state is never recomputed from prices: every document first
 * computes its facts on a scratch copy, then the committed state is rebuilt by
 * applying those facts (`replayCostBook` does the same from stored rows), so
 * the state is always the replay of stored facts (design §2.1, I12).
 */
export type CostingMethod = 'movingAverage' | 'fifo';

/** The frozen seven-key same-instant order (kernel note, one-way door V4). */
export type OrderKey = readonly [
  effectiveAt: string,
  recordedAt: string,
  sourceType: string,
  sourceId: string,
  sourceLine: string,
  role: string,
  movementId: string,
];

export type InflowCost =
  | {
      readonly kind: 'unitCost';
      readonly currency: string;
      readonly unitCost: string;
    }
  | {
      readonly kind: 'total';
      readonly currency: string;
      readonly minor: bigint;
    }
  | { readonly kind: 'unknown' };

export type CostLine =
  | {
      readonly kind: 'inflow';
      readonly movement: string;
      readonly order: OrderKey;
      readonly item: string;
      readonly tracking: string | null;
      readonly quantity: string;
      readonly cost: InflowCost;
    }
  | {
      readonly kind: 'outflow';
      readonly movement: string;
      readonly order: OrderKey;
      readonly item: string;
      readonly tracking: string | null;
      readonly quantity: string;
    }
  | {
      readonly kind: 'mirror';
      readonly movement: string;
      readonly order: OrderKey;
      readonly original: string;
    };

export interface CostDocument {
  readonly company: string;
  readonly lines: readonly CostLine[];
}

export interface CostComponent {
  readonly currency: string;
  readonly coveredQuantityDelta: Rational;
  readonly minorDelta: bigint;
}

/** FIFO only: one row per layer touched; a layer's balance is their sum. */
export interface CostConsumption {
  readonly layer: string;
  readonly currency: string | null;
  readonly quantityDelta: Rational;
  readonly minorDelta: bigint;
}

export interface CostFact {
  readonly movement: string;
  readonly kind: CostLine['kind'];
  readonly mirrorOf: string | null;
  readonly item: string;
  readonly tracking: string | null;
  readonly order: OrderKey;
  readonly quantityDelta: Rational;
  readonly unvaluedQuantityDelta: Rational;
  readonly disposition: 'complete' | 'partial' | 'unknown';
  readonly components: readonly CostComponent[];
  readonly consumptions: readonly CostConsumption[];
}

interface Layer {
  readonly id: string;
  readonly order: OrderKey;
  readonly tracking: string | null;
  readonly currency: string | null;
  quantity: Rational;
  minor: Rational;
  remainingQuantity: Rational;
  remainingMinor: Rational;
}

interface Pool {
  quantity: Rational;
  minor: Rational;
}

interface ItemState {
  last: OrderKey | null;
  onHand: Rational;
  unvalued: Rational;
  pools: Map<string, Pool>;
  layers: Map<string, Layer>;
}

export interface CostBook {
  readonly company: string;
  readonly method: CostingMethod;
  readonly facts: ReadonlyMap<string, CostFact>;
  readonly mirrored: ReadonlySet<string>;
  readonly items: ReadonlyMap<string, Readonly<ItemState>>;
}

export interface CostingRefusal {
  readonly code: CostingRefusalCode;
  readonly movement: string | null;
  readonly message: string;
}

export type CostingOutcome = 'posted' | 'zeroValue' | 'held';
export type CostingHold = 'coverage' | 'mixedCurrencies';

export type CostingResult =
  | {
      readonly ok: true;
      readonly book: CostBook;
      readonly facts: readonly CostFact[];
      readonly outcome: CostingOutcome;
      readonly holds: readonly CostingHold[];
      /** Signed sum of minor deltas per currency (the document's stock leg). */
      readonly totals: ReadonlyMap<string, bigint>;
    }
  | { readonly ok: false; readonly refusal: CostingRefusal };

export interface CostingContext {
  /** The tenant and environment the caller's locks are scoped to. */
  readonly tenant: string;
  readonly environment: string;
  /** Pool locks the caller holds (`poolLockKey`); the engine refuses others. */
  readonly locks: ReadonlySet<string>;
  /** Minor-unit exponent per currency (CAD 2, JPY 0, ...). */
  readonly minorUnits: Readonly<Record<string, number>>;
}

/**
 * The company-wide pool lock (amendment 16): no location member. It carries
 * tenant and environment as the design pool key does (review finding 9), so two
 * tenants' pools of the same company and item ID never share a lock.
 */
export const poolLockKey = (
  tenant: string,
  environment: string,
  company: string,
  item: string,
): string =>
  JSON.stringify(['inventory-cost-pool', tenant, environment, company, item]);

const Refused = CostingRefused;

export function compareOrder(a: OrderKey, b: OrderKey): number {
  for (let index = 0; index < 7; index += 1) {
    const left = a[index]!;
    const right = b[index]!;
    if (left !== right) return left < right ? -1 : 1;
  }
  return 0;
}

export function emptyCostBook(
  company: string,
  method: CostingMethod,
): CostBook {
  return {
    company,
    method,
    facts: new Map(),
    mirrored: new Set(),
    items: new Map(),
  };
}

function cloneItems(items: ReadonlyMap<string, Readonly<ItemState>>) {
  const copy = new Map<string, ItemState>();
  for (const [key, state] of items)
    copy.set(key, {
      last: state.last,
      onHand: state.onHand,
      unvalued: state.unvalued,
      pools: new Map(
        [...state.pools].map(([currency, pool]) => [currency, { ...pool }]),
      ),
      layers: new Map(
        [...state.layers].map(([id, layer]) => [id, { ...layer }]),
      ),
    });
  return copy;
}

function itemOf(items: Map<string, ItemState>, item: string): ItemState {
  let state = items.get(item);
  if (!state) {
    state = {
      last: null,
      onHand: ZERO,
      unvalued: ZERO,
      pools: new Map(),
      layers: new Map(),
    };
    items.set(item, state);
  }
  return state;
}

const positive = (r: Rational) => sign(r) > 0;

/** Applies one stored fact to the state. The only way committed state moves. */
function applyFact(
  items: Map<string, ItemState>,
  method: CostingMethod,
  fact: CostFact,
): void {
  const state = itemOf(items, fact.item);
  state.last = fact.order;
  state.onHand = plus(state.onHand, fact.quantityDelta);
  state.unvalued = plus(state.unvalued, fact.unvaluedQuantityDelta);
  if (method === 'movingAverage') {
    for (const component of fact.components) {
      const pool = state.pools.get(component.currency) ?? {
        quantity: ZERO,
        minor: ZERO,
      };
      pool.quantity = plus(pool.quantity, component.coveredQuantityDelta);
      pool.minor = plus(pool.minor, fromMinor(component.minorDelta));
      state.pools.set(component.currency, pool);
    }
    return;
  }
  for (const consumption of fact.consumptions) {
    let layer = state.layers.get(consumption.layer);
    if (!layer) {
      if (consumption.layer !== fact.movement || fact.kind !== 'inflow')
        throw new Refused(
          'COST_POOL_INVALID',
          fact.movement,
          'A consumption names a layer that does not exist.',
        );
      layer = {
        id: consumption.layer,
        order: fact.order,
        tracking: fact.tracking,
        currency: consumption.currency,
        quantity: consumption.quantityDelta,
        minor: fromMinor(consumption.minorDelta),
        remainingQuantity: ZERO,
        remainingMinor: ZERO,
      };
      state.layers.set(layer.id, layer);
    }
    layer.remainingQuantity = plus(
      layer.remainingQuantity,
      consumption.quantityDelta,
    );
    layer.remainingMinor = plus(
      layer.remainingMinor,
      fromMinor(consumption.minorDelta),
    );
  }
}

/**
 * I3 and I5 on one item: nothing negative, no money at zero quantity, every
 * layer inside its bounds, and every unit on hand either covered or unvalued
 * (review finding 1). Checked on the scratch after EVERY line of a document,
 * so no later line is valued on a state that was already invalid, and again on
 * the committed state, where a pool must also hold whole minor units.
 */
function checkItem(
  item: string,
  state: ItemState,
  method: CostingMethod,
  movement: string | null,
  committed: boolean,
) {
  const bad = (why: string) => {
    throw new Refused('COST_POOL_INVALID', movement, `${item}: ${why}`);
  };
  if (sign(state.onHand) < 0) bad('negative on hand');
  if (sign(state.unvalued) < 0) bad('negative unvalued quantity');
  let covered = ZERO;
  for (const [currency, pool] of state.pools) {
    if (sign(pool.quantity) < 0 || sign(pool.minor) < 0)
      bad(`negative ${currency} pool`);
    if (sign(pool.quantity) === 0 && sign(pool.minor) !== 0)
      bad(`${currency} pool holds money at zero quantity`);
    if (committed && pool.minor.d !== 1n)
      bad(`${currency} pool holds a fraction of a minor unit`);
    covered = plus(covered, pool.quantity);
  }
  let layered = ZERO;
  let unvaluedLayers = ZERO;
  for (const layer of state.layers.values()) {
    if (
      sign(layer.remainingQuantity) < 0 ||
      compare(layer.remainingQuantity, layer.quantity) > 0 ||
      sign(layer.remainingMinor) < 0 ||
      compare(layer.remainingMinor, layer.minor) > 0
    )
      bad(`layer ${layer.id} outside its bounds`);
    if (sign(layer.remainingQuantity) === 0 && sign(layer.remainingMinor) !== 0)
      bad(`layer ${layer.id} holds money at zero quantity`);
    layered = plus(layered, layer.remainingQuantity);
    if (layer.currency === null)
      unvaluedLayers = plus(unvaluedLayers, layer.remainingQuantity);
  }
  if (method === 'fifo') {
    if (!equal(state.unvalued, unvaluedLayers))
      bad('unvalued quantity differs from its unknown-cost layers');
    if (!equal(state.onHand, layered))
      bad('on hand differs from the sum of its layers');
  } else if (!equal(state.onHand, plus(covered, state.unvalued)))
    bad('on hand is not covered plus unvalued');
}

function assertValid(
  items: Map<string, ItemState>,
  method: CostingMethod,
  touched: Set<string>,
) {
  for (const item of touched)
    checkItem(item, items.get(item)!, method, null, true);
}

function quantityOf(line: { movement: string; quantity: string }): Rational {
  let q: Rational;
  try {
    q = decimal(line.quantity);
  } catch {
    throw new Refused(
      'COST_QUANTITY_INVALID',
      line.movement,
      'Not a decimal quantity.',
    );
  }
  if (!positive(q))
    throw new Refused(
      'COST_QUANTITY_INVALID',
      line.movement,
      'Quantity must be positive.',
    );
  return q;
}

function scaleOf(context: CostingContext, currency: string, movement: string) {
  const scale = context.minorUnits[currency];
  if (
    scale === undefined ||
    !Number.isSafeInteger(scale) ||
    scale < 0 ||
    scale > 18 ||
    !/^[A-Z]{3}$/u.test(currency)
  )
    throw new Refused(
      'COST_CURRENCY_UNKNOWN',
      movement,
      `${currency} has no minor unit.`,
    );
  return 10n ** BigInt(scale);
}

/** An inflow's integer value, or null when its cost is unknown (never zero). */
function inflowValue(
  line: Extract<CostLine, { kind: 'inflow' }>,
  q: Rational,
  context: CostingContext,
): { currency: string; minor: bigint } | null {
  switch (line.cost.kind) {
    case 'unknown':
      return null;
    case 'total': {
      scaleOf(context, line.cost.currency, line.movement);
      if (line.cost.minor < 0n)
        throw new Refused(
          'COST_UNIT_COST_NEGATIVE',
          line.movement,
          'A cost cannot be negative.',
        );
      return { currency: line.cost.currency, minor: line.cost.minor };
    }
    case 'unitCost': {
      const scale = scaleOf(context, line.cost.currency, line.movement);
      let unit: Rational;
      try {
        unit = decimal(line.cost.unitCost);
      } catch {
        throw new Refused(
          'COST_QUANTITY_INVALID',
          line.movement,
          'Not a decimal unit cost.',
        );
      }
      if (sign(unit) < 0)
        throw new Refused(
          'COST_UNIT_COST_NEGATIVE',
          line.movement,
          'A unit cost cannot be negative.',
        );
      return {
        currency: line.cost.currency,
        minor: roundHalfUp(times(times(q, unit), rational(scale))),
      };
    }
  }
}

function negateFact(original: CostFact, line: CostLine): CostFact {
  return {
    movement: line.movement,
    kind: 'mirror',
    mirrorOf: original.movement,
    item: original.item,
    tracking: original.tracking,
    order: line.order,
    quantityDelta: negate(original.quantityDelta),
    unvaluedQuantityDelta: negate(original.unvaluedQuantityDelta),
    disposition: original.disposition,
    components: original.components.map((c) => ({
      currency: c.currency,
      coveredQuantityDelta: negate(c.coveredQuantityDelta),
      minorDelta: -c.minorDelta,
    })),
    consumptions: original.consumptions.map((c) => ({
      layer: c.layer,
      currency: c.currency,
      quantityDelta: negate(c.quantityDelta),
      minorDelta: -c.minorDelta,
    })),
  };
}

interface Draft {
  line: CostLine;
  item: string;
  tracking: string | null;
  quantityDelta: Rational;
  unvalued: Rational;
  /** currency -> covered quantity and the relief rows it owns */
  components: Map<string, { covered: Rational; fixed: bigint; rows: string[] }>;
  consumptions: {
    layer: string;
    currency: string | null;
    quantity: Rational;
    fixed: bigint;
    row: string | null;
  }[];
  mirror: CostFact | null;
}

// A moving-average issue draws quantity from every covered currency in its
// item pool, even when that share rounds to zero cents. Removing an earlier
// receipt while that issue stands would push its cost onto the remaining
// units. Until explicit revaluation exists, require the issue's exact return.
// This is an admission rule for new documents. Replay preserves stored facts.
function checkReceiptMirrors(book: CostBook, facts: readonly CostFact[]) {
  if (book.method !== 'movingAverage') return;
  const pools = new Map<string, Map<string, OrderKey>>();
  const key = (item: string, currency: string) =>
    JSON.stringify([item, currency]);
  for (const fact of facts) {
    if (
      fact.mirrorOf === null ||
      book.facts.get(fact.mirrorOf)!.kind !== 'inflow'
    )
      continue;
    for (const c of fact.components)
      pools.set(key(fact.item, c.currency), new Map());
  }
  if (!pools.size) return;
  const addIssue = (fact: CostFact) => {
    for (const c of fact.components)
      pools.get(key(fact.item, c.currency))?.set(fact.movement, fact.order);
  };
  for (const fact of book.facts.values())
    if (fact.kind === 'outflow' && !book.mirrored.has(fact.movement))
      addIssue(fact);
  // Process in frozen order. A later return cannot excuse an earlier mirror.
  for (const fact of facts) {
    if (fact.kind === 'outflow') addIssue(fact);
    if (fact.mirrorOf === null) continue;
    const original = book.facts.get(fact.mirrorOf)!;
    for (const c of fact.components) {
      const open = pools.get(key(fact.item, c.currency));
      if (!open) continue;
      if (original.kind === 'outflow') {
        open.delete(original.movement);
        continue;
      }
      for (const order of open.values())
        if (compareOrder(order, original.order) > 0)
          throw new Refused(
            'COST_LAYER_PART_CONSUMED',
            fact.movement,
            'Return the outstanding issues against this receipt before reversing it.',
          );
    }
  }
}

/**
 * Value one stock document: every line's fact, rounded once per document and
 * currency. Refuses before computing anything it cannot compute exactly.
 */
export function applyCostDocument(
  book: CostBook,
  document: CostDocument,
  context: CostingContext,
): CostingResult {
  try {
    return { ok: true, ...apply(book, document, context) };
  } catch (error) {
    if (error instanceof Refused)
      return {
        ok: false,
        refusal: {
          code: error.code,
          movement: error.movement,
          message: error.detail,
        },
      };
    throw error;
  }
}

function apply(
  book: CostBook,
  document: CostDocument,
  context: CostingContext,
) {
  if (document.lines.length === 0)
    throw new Refused('COST_DOCUMENT_EMPTY', null, 'A document needs a line.');
  if (document.company !== book.company)
    throw new Refused(
      'COST_COMPANY_MISMATCH',
      null,
      'The document belongs to another company than the cost book.',
    );
  const seen = new Set<string>();
  const mirroring = new Set<string>();
  for (const line of document.lines) {
    if (seen.has(line.movement) || book.facts.has(line.movement))
      throw new Refused(
        'COST_MOVEMENT_REPLAYED',
        line.movement,
        'This movement already has a cost fact.',
      );
    seen.add(line.movement);
    if (line.order[6] !== line.movement)
      throw new Refused(
        'INVENTORY_DOCUMENT_COST_ORDER',
        line.movement,
        'The order key must end in the movement ID.',
      );
    if (line.kind === 'mirror') {
      const original = book.facts.get(line.original);
      if (!original || original.kind === 'mirror')
        throw new Refused(
          'COST_MIRROR_UNKNOWN',
          line.movement,
          'A mirror needs a stored original that is not itself a mirror.',
        );
      if (book.mirrored.has(line.original) || mirroring.has(line.original))
        throw new Refused(
          'COST_MIRROR_REPEATED',
          line.movement,
          'The original was already mirrored.',
        );
      mirroring.add(line.original);
    }
  }
  const itemFor = (line: CostLine) =>
    line.kind === 'mirror' ? book.facts.get(line.original)!.item : line.item;
  for (const line of document.lines) {
    if (
      !context.locks.has(
        poolLockKey(
          context.tenant,
          context.environment,
          book.company,
          itemFor(line),
        ),
      )
    )
      throw new Refused(
        'COST_POOL_NOT_LOCKED',
        line.movement,
        'The caller does not hold the cost pool lock for this item.',
      );
  }
  const ordered = [...document.lines].sort((a, b) =>
    compareOrder(a.order, b.order),
  );
  const scratch = cloneItems(book.items);
  const position = new Map<string, OrderKey | null>();
  for (const line of ordered) {
    const item = itemFor(line);
    const last = position.has(item)
      ? position.get(item)!
      : (book.items.get(item)?.last ?? null);
    if (last && compareOrder(line.order, last) <= 0)
      throw new Refused(
        'INVENTORY_DOCUMENT_COST_ORDER',
        line.movement,
        'Valued stock must follow its existing cost facts.',
      );
    position.set(item, line.order);
  }

  // Integer capacities at document start, per relief bucket.
  const capacity = new Map<string, bigint>();
  const bucketKey = (item: string, currency: string, layer: string | null) =>
    book.method === 'fifo'
      ? JSON.stringify(['layer', item, layer])
      : JSON.stringify(['pool', item, currency]);
  for (const [item, state] of scratch) {
    for (const [currency, pool] of state.pools)
      capacity.set(bucketKey(item, currency, null), pool.minor.n);
    for (const layer of state.layers.values())
      if (layer.currency)
        capacity.set(
          bucketKey(item, layer.currency, layer.id),
          layer.remainingMinor.n,
        );
  }
  const rows = new Map<string, ReliefRow[]>();
  const addRow = (currency: string, row: ReliefRow) =>
    rows.set(currency, [...(rows.get(currency) ?? []), row]);
  const grow = (key: string, minor: bigint) =>
    capacity.set(key, (capacity.get(key) ?? 0n) + minor);

  const drafts: Draft[] = [];
  // One line on the scratch; the item is checked after every line (finding 1).
  const valueLine = (line: CostLine): void => {
    const item = itemFor(line);
    const state = itemOf(scratch, item);
    const draft: Draft = {
      line,
      item,
      tracking: line.kind === 'mirror' ? null : line.tracking,
      quantityDelta: ZERO,
      unvalued: ZERO,
      components: new Map(),
      consumptions: [],
      mirror: null,
    };
    drafts.push(draft);
    if (line.kind === 'mirror') {
      const fact = negateFact(book.facts.get(line.original)!, line);
      if (
        book.method === 'fifo' &&
        fact.consumptions.length > 0 &&
        book.facts.get(line.original)!.kind === 'inflow'
      ) {
        const layer = state.layers.get(line.original);
        if (
          !layer ||
          !equal(layer.remainingQuantity, layer.quantity) ||
          !equal(layer.remainingMinor, layer.minor)
        )
          throw new Refused(
            'COST_LAYER_PART_CONSUMED',
            line.movement,
            'A receipt whose layer was partly consumed cannot be reversed.',
          );
      }
      draft.mirror = fact;
      applyFact(scratch, book.method, fact);
      for (const c of fact.components)
        if (book.method === 'movingAverage')
          grow(bucketKey(item, c.currency, null), c.minorDelta);
      for (const c of fact.consumptions)
        if (c.currency)
          grow(bucketKey(item, c.currency, c.layer), c.minorDelta);
      return;
    }
    const q = quantityOf(line);
    if (line.kind === 'inflow') {
      draft.quantityDelta = q;
      const value = inflowValue(line, q, context);
      if (value === null) {
        draft.unvalued = q;
        state.onHand = plus(state.onHand, q);
        state.unvalued = plus(state.unvalued, q);
        if (book.method === 'fifo') {
          draft.consumptions.push({
            layer: line.movement,
            currency: null,
            quantity: q,
            fixed: 0n,
            row: null,
          });
          state.layers.set(line.movement, {
            id: line.movement,
            order: line.order,
            tracking: line.tracking,
            currency: null,
            quantity: q,
            minor: ZERO,
            remainingQuantity: q,
            remainingMinor: ZERO,
          });
        }
        return;
      }
      const { currency, minor } = value;
      draft.components.set(currency, { covered: q, fixed: minor, rows: [] });
      state.onHand = plus(state.onHand, q);
      if (book.method === 'movingAverage') {
        const pool = state.pools.get(currency) ?? {
          quantity: ZERO,
          minor: ZERO,
        };
        pool.quantity = plus(pool.quantity, q);
        pool.minor = plus(pool.minor, fromMinor(minor));
        state.pools.set(currency, pool);
        grow(bucketKey(item, currency, null), minor);
      } else {
        draft.consumptions.push({
          layer: line.movement,
          currency,
          quantity: q,
          fixed: minor,
          row: null,
        });
        state.layers.set(line.movement, {
          id: line.movement,
          order: line.order,
          tracking: line.tracking,
          currency,
          quantity: q,
          minor: fromMinor(minor),
          remainingQuantity: q,
          remainingMinor: fromMinor(minor),
        });
        grow(bucketKey(item, currency, line.movement), minor);
      }
      return;
    }

    // Outflow: never past what is on hand; negative stock is never valued.
    draft.quantityDelta = negate(q);
    if (book.method === 'movingAverage') {
      if (compare(q, state.onHand) > 0)
        throw new Refused(
          'COST_POOL_INSUFFICIENT',
          line.movement,
          'The pool does not hold this quantity.',
        );
      const ratio = over(q, state.onHand);
      const uncovered = times(state.unvalued, ratio);
      draft.unvalued = negate(uncovered);
      state.unvalued = minus(state.unvalued, uncovered);
      state.onHand = minus(state.onHand, q);
      for (const [currency, pool] of [...state.pools].sort(([a], [b]) =>
        a < b ? -1 : 1,
      )) {
        if (!positive(pool.quantity)) continue;
        const covered = times(pool.quantity, ratio);
        const exact = times(pool.minor, ratio);
        pool.quantity = minus(pool.quantity, covered);
        pool.minor = minus(pool.minor, exact);
        const id = line.movement;
        addRow(currency, {
          id,
          bucket: bucketKey(item, currency, null),
          exact,
        });
        draft.components.set(currency, {
          covered: negate(covered),
          fixed: 0n,
          rows: [id],
        });
      }
      return;
    }
    // FIFO: oldest layer of the issued lot or serial first (D3).
    const candidates = [...state.layers.values()]
      .filter((layer) => positive(layer.remainingQuantity))
      .filter(
        (layer) => line.tracking === null || layer.tracking === line.tracking,
      )
      .sort((older, newer) => compareOrder(older.order, newer.order));
    const available = candidates.reduce(
      (sum, layer) => plus(sum, layer.remainingQuantity),
      ZERO,
    );
    if (compare(q, available) > 0)
      throw new Refused(
        'COST_POOL_INSUFFICIENT',
        line.movement,
        'The layers do not hold this quantity.',
      );
    let need = q;
    for (const layer of candidates) {
      if (!positive(need)) break;
      const take =
        compare(layer.remainingQuantity, need) < 0
          ? layer.remainingQuantity
          : need;
      need = minus(need, take);
      const exact = times(
        layer.remainingMinor,
        over(take, layer.remainingQuantity),
      );
      layer.remainingQuantity = minus(layer.remainingQuantity, take);
      layer.remainingMinor = minus(layer.remainingMinor, exact);
      state.onHand = minus(state.onHand, take);
      if (layer.currency === null) {
        draft.unvalued = minus(draft.unvalued, take);
        state.unvalued = minus(state.unvalued, take);
        draft.consumptions.push({
          layer: layer.id,
          currency: null,
          quantity: negate(take),
          fixed: 0n,
          row: null,
        });
        continue;
      }
      const id = `${line.movement}\u0000${layer.id}`;
      addRow(layer.currency, {
        id,
        bucket: bucketKey(item, layer.currency, layer.id),
        exact,
      });
      draft.consumptions.push({
        layer: layer.id,
        currency: layer.currency,
        quantity: negate(take),
        fixed: 0n,
        row: id,
      });
      const component = draft.components.get(layer.currency) ?? {
        covered: ZERO,
        fixed: 0n,
        rows: [],
      };
      component.covered = minus(component.covered, take);
      component.rows.push(id);
      draft.components.set(layer.currency, component);
    }
  };
  for (const line of ordered) {
    valueLine(line);
    const item = itemFor(line);
    checkItem(item, itemOf(scratch, item), book.method, line.movement, false);
  }

  // Round once per currency; a bucket left at zero quantity hands over exactly.
  const allocated = new Map<string, bigint>();
  for (const [currency, currencyRows] of rows) {
    const buckets = new Map<string, ReliefBucket>();
    for (const row of currencyRows) {
      const [, item, which] = JSON.parse(row.bucket) as [
        string,
        string,
        string,
      ];
      const state = scratch.get(item)!;
      const remaining =
        book.method === 'fifo'
          ? state.layers.get(which)!.remainingQuantity
          : state.pools.get(which)!.quantity;
      const leftover =
        book.method === 'fifo'
          ? state.layers.get(which)!.remainingMinor
          : state.pools.get(which)!.minor;
      if (sign(remaining) === 0 && sign(leftover) !== 0)
        throw new Refused(
          'COST_POOL_INVALID',
          row.id,
          'A pool at zero quantity would keep money.',
        );
      buckets.set(row.bucket, {
        capacity: capacity.get(row.bucket) ?? 0n,
        exhausted: sign(remaining) === 0,
      });
    }
    for (const [id, minor] of allocateRelief(currencyRows, buckets))
      allocated.set(`${currency}\u0000${id}`, minor);
  }

  const facts: CostFact[] = drafts.map((draft) => {
    if (draft.mirror) return draft.mirror;
    const line = draft.line as Exclude<CostLine, { kind: 'mirror' }>;
    const relief = (currency: string, id: string) =>
      -(allocated.get(`${currency}\u0000${id}`) ?? 0n);
    const components = [...draft.components]
      .sort(([a], [b]) => (a < b ? -1 : 1))
      .map(([currency, c]) => ({
        currency,
        coveredQuantityDelta: c.covered,
        minorDelta:
          c.fixed + c.rows.reduce((sum, id) => sum + relief(currency, id), 0n),
      }));
    const consumptions = draft.consumptions.map((c) => ({
      layer: c.layer,
      currency: c.currency,
      quantityDelta: c.quantity,
      minorDelta:
        c.fixed + (c.row && c.currency ? relief(c.currency, c.row) : 0n),
    }));
    const uncovered = sign(draft.unvalued) !== 0;
    return {
      movement: line.movement,
      kind: line.kind,
      mirrorOf: null,
      item: draft.item,
      tracking: draft.tracking,
      order: line.order,
      quantityDelta: draft.quantityDelta,
      unvaluedQuantityDelta: draft.unvalued,
      disposition: !uncovered
        ? 'complete'
        : components.length
          ? 'partial'
          : 'unknown',
      components,
      consumptions,
    };
  });

  checkReceiptMirrors(book, facts);
  const items = cloneItems(book.items);
  for (const fact of facts) applyFact(items, book.method, fact);
  assertValid(items, book.method, new Set(facts.map((fact) => fact.item)));

  const factMap = new Map(book.facts);
  for (const fact of facts) factMap.set(fact.movement, fact);
  const totals = new Map<string, bigint>();
  for (const fact of facts)
    for (const c of fact.components)
      totals.set(c.currency, (totals.get(c.currency) ?? 0n) + c.minorDelta);
  const holds: CostingHold[] = [];
  if (facts.some((fact) => fact.disposition !== 'complete'))
    holds.push('coverage');
  if (totals.size > 1) holds.push('mixedCurrencies');
  const outcome: CostingOutcome = holds.length
    ? 'held'
    : [...totals.values()].every((v) => v === 0n)
      ? 'zeroValue'
      : 'posted';
  return {
    book: {
      company: book.company,
      method: book.method,
      facts: factMap,
      mirrored: new Set([...book.mirrored, ...mirroring]),
      items,
    },
    facts,
    outcome,
    holds,
    totals,
  };
}

/**
 * The book from stored facts alone (I12: never re-derived). The caller's row
 * order is not trusted (review finding 5): the facts are applied in their own
 * stored append order, the seven-key order key, and a fact that does not follow
 * its item's last fact (a repeated key) is refused, so `last` is always the
 * item's greatest stored position and the append-order guard holds. A fact that
 * does not fit the book's method, a duplicate, and a mirror of an original that
 * is not stored, is a mirror itself or is mirrored twice are refused as well.
 * Every refusal is a `CostingRefused`.
 */
export function replayCostBook(
  company: string,
  method: CostingMethod,
  stored: readonly CostFact[],
): CostBook {
  const items = new Map<string, ItemState>();
  const facts = new Map<string, CostFact>();
  const mirrored = new Set<string>();
  const invalid = (fact: CostFact, why: string) =>
    new Refused('COST_REPLAY_INVALID', fact.movement, why);
  const appendOrder = [...stored].sort((a, b) =>
    compareOrder(a.order, b.order),
  );
  for (const fact of appendOrder) {
    if (facts.has(fact.movement))
      throw invalid(fact, 'COSTING_REPLAY_DUPLICATE');
    if (fact.order[6] !== fact.movement)
      throw invalid(fact, 'The order key must end in the movement ID.');
    if (method === 'movingAverage' && fact.consumptions.length > 0)
      throw invalid(fact, 'A FIFO fact cannot replay into a moving average.');
    if (method === 'fifo') {
      const layered = fact.consumptions.reduce(
        (sum, c) => plus(sum, c.quantityDelta),
        ZERO,
      );
      if (!equal(layered, fact.quantityDelta))
        throw invalid(fact, 'A FIFO fact must name the layers it moves.');
    }
    if ((fact.kind === 'mirror') !== (fact.mirrorOf !== null))
      throw invalid(fact, 'Only a mirror names an original.');
    if (fact.mirrorOf !== null) {
      const original = facts.get(fact.mirrorOf);
      if (
        !original ||
        original.kind === 'mirror' ||
        mirrored.has(original.movement)
      )
        throw invalid(fact, 'A mirror needs one stored, unmirrored original.');
      mirrored.add(fact.mirrorOf);
    }
    const last = items.get(fact.item)?.last ?? null;
    if (last && compareOrder(fact.order, last) <= 0)
      throw new Refused(
        'INVENTORY_DOCUMENT_COST_ORDER',
        fact.movement,
        'A cost fact must follow the last stored fact of its item.',
      );
    facts.set(fact.movement, fact);
    applyFact(items, method, fact);
  }
  assertValid(items, method, new Set(items.keys()));
  return { company, method, facts, mirrored, items };
}

export interface PoolView {
  readonly onHand: Rational;
  readonly unvalued: Rational;
  readonly value: ReadonlyMap<string, { quantity: Rational; minor: bigint }>;
  readonly layers: readonly {
    id: string;
    tracking: string | null;
    currency: string | null;
    remainingQuantity: Rational;
    remainingMinor: bigint;
  }[];
}

/** Integer view of one item's pool (FIFO value is the sum of its layers). */
export function poolView(book: CostBook, item: string): PoolView {
  const state = book.items.get(item);
  const integer = (r: Rational) => {
    if (r.d !== 1n)
      throw new Refused('COST_POOL_INVALID', null, 'COSTING_FRACTIONAL_MINOR');
    return r.n;
  };
  const layers = [...(state?.layers.values() ?? [])]
    .filter((layer) => positive(layer.remainingQuantity))
    .sort((a, b) => compareOrder(a.order, b.order))
    .map((layer) => ({
      id: layer.id,
      tracking: layer.tracking,
      currency: layer.currency,
      remainingQuantity: layer.remainingQuantity,
      remainingMinor: integer(layer.remainingMinor),
    }));
  const value = new Map<string, { quantity: Rational; minor: bigint }>();
  if (book.method === 'movingAverage') {
    for (const [currency, pool] of state?.pools ?? [])
      if (positive(pool.quantity) || sign(pool.minor) !== 0)
        value.set(currency, {
          quantity: pool.quantity,
          minor: integer(pool.minor),
        });
  } else {
    for (const layer of layers) {
      if (!layer.currency) continue;
      const sum = value.get(layer.currency) ?? { quantity: ZERO, minor: 0n };
      value.set(layer.currency, {
        quantity: plus(sum.quantity, layer.remainingQuantity),
        minor: sum.minor + layer.remainingMinor,
      });
    }
  }
  return {
    onHand: state?.onHand ?? ZERO,
    unvalued: state?.unvalued ?? ZERO,
    value,
    layers,
  };
}
