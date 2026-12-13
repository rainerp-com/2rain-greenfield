/**
 * INV-ENGINE-1 Oracle 1 (design §7), rebuilt in the fix round (review finding 7)
 * so it no longer repeats the engine's algorithm. It shares no code with
 * packages/domain/src/inventory/costing and has no scratch/commit split, no
 * capacity map and no allocator. It is a SPECIFICATION CHECKER:
 *
 * - quantities are simulated line by line from the design formulas (D2 moving
 *   average `q / Q` of every bucket; D3 oldest layer of the lot), exactly;
 * - after every line the state must be valid (nothing negative, no money at
 *   zero quantity, layers in bounds, on hand = covered + unvalued), else the
 *   document must be refused COST_POOL_INVALID at that line;
 * - the engine's integer reliefs are not recomputed but checked against the
 *   rules that define them (I3/I6): every row is the floor or the ceiling of its
 *   exact value; an emptied bucket hands over exactly what it holds; the open
 *   rows of a currency total the half-up of their exact sum; no row with a
 *   smaller remainder (or, tied, a larger row ID) gets a cent that a row ranked
 *   before it did not, unless that row's bucket had nothing left to give;
 * - a mirror is the exact negation of its stored original (I11);
 * - the committed state is the sum of the accepted facts, and must be valid.
 */
export type Frac = readonly [bigint, bigint];

const g = (a: bigint, b: bigint): bigint => {
  a = a < 0n ? -a : a;
  b = b < 0n ? -b : b;
  while (b !== 0n) [a, b] = [b, a % b];
  return a === 0n ? 1n : a;
};
export const fr = (n: bigint, d = 1n): Frac => {
  if (d < 0n) [n, d] = [-n, -d];
  const k = g(n, d);
  return [n / k, d / k];
};
export const fadd = (a: Frac, b: Frac) =>
  fr(a[0] * b[1] + b[0] * a[1], a[1] * b[1]);
export const fsub = (a: Frac, b: Frac) =>
  fr(a[0] * b[1] - b[0] * a[1], a[1] * b[1]);
export const fmul = (a: Frac, b: Frac) => fr(a[0] * b[0], a[1] * b[1]);
export const fdiv = (a: Frac, b: Frac) => fr(a[0] * b[1], a[1] * b[0]);
export const fcmp = (a: Frac, b: Frac) => {
  const x = a[0] * b[1] - b[0] * a[1];
  return x === 0n ? 0 : x < 0n ? -1 : 1;
};
export const fdec = (text: string): Frac => {
  const [whole, part = ''] = text.split('.');
  return fr(BigInt(`${whole}${part}`), 10n ** BigInt(part.length));
};
const halfUp = (a: Frac): bigint => {
  const m = a[0] < 0n ? -a[0] : a[0];
  const r = (m * 2n + a[1]) / (a[1] * 2n);
  return a[0] < 0n ? -r : r;
};

export type OracleLine =
  | {
      kind: 'inflow';
      movement: string;
      item: string;
      tracking: string | null;
      quantity: string;
      cost:
        | { currency: string; unitCost: string }
        | { currency: string; minor: bigint }
        | null;
    }
  | {
      kind: 'outflow';
      movement: string;
      item: string;
      tracking: string | null;
      quantity: string;
    }
  | { kind: 'mirror'; movement: string; original: string };

/** The engine's fact, read structurally (no import from the engine). */
interface Q {
  readonly n: bigint;
  readonly d: bigint;
}
export interface FactLike {
  readonly movement: string;
  readonly kind: 'inflow' | 'outflow' | 'mirror';
  readonly mirrorOf: string | null;
  readonly item: string;
  readonly quantityDelta: Q;
  readonly unvaluedQuantityDelta: Q;
  readonly components: readonly {
    readonly currency: string;
    readonly coveredQuantityDelta: Q;
    readonly minorDelta: bigint;
  }[];
  readonly consumptions: readonly {
    readonly layer: string;
    readonly currency: string | null;
    readonly quantityDelta: Q;
    readonly minorDelta: bigint;
  }[];
}
export type EngineOutcome =
  { ok: true; facts: readonly FactLike[] } | { ok: false; code: string };

interface SLayer {
  id: string;
  seq: number;
  tracking: string | null;
  currency: string | null;
  qty: Frac;
  minor: Frac;
  leftQty: Frac;
  leftMinor: Frac;
}
interface SItem {
  onHand: Frac;
  unvalued: Frac;
  avg: Map<string, { qty: Frac; minor: Frac }>;
  layers: SLayer[];
}

const ZERO: Frac = [0n, 1n];
const neg = (a: Frac): Frac => [-a[0], a[1]];
const fq = (q: Q): Frac => fr(q.n, q.d);
const feq = (a: Frac, b: Frac) => fcmp(a, b) === 0;
const floorOf = (a: Frac) => {
  if (a[0] < 0n) throw new Error('spec: negative exact relief');
  return a[0] / a[1];
};
const show = (a: Frac) => (a[1] === 1n ? `${a[0]}` : `${a[0]}/${a[1]}`);

interface Row {
  currency: string;
  id: string;
  item: string;
  bucket: string;
  exact: Frac;
  movement: string;
  layer: string | null;
}

interface Expected {
  item: string;
  quantity: Frac;
  unvalued: Frac;
  /** currency -> covered quantity; minor is fixed for inflows, null for reliefs */
  components: Map<string, { covered: Frac; minor: bigint | null }>;
  /** FIFO: [layer, currency, quantity, fixed minor or null] */
  consumptions: [string, string | null, Frac, bigint | null][];
  mirrorOf: string | null;
}

export class CostingSpec {
  private items = new Map<string, SItem>();
  private facts = new Map<string, FactLike>();
  private seq = 0;
  constructor(
    readonly method: 'movingAverage' | 'fifo',
    readonly minorUnits: Record<string, number>,
  ) {}

  private clone(): Map<string, SItem> {
    const out = new Map<string, SItem>();
    for (const [k, v] of this.items)
      out.set(k, {
        onHand: v.onHand,
        unvalued: v.unvalued,
        avg: new Map([...v.avg].map(([c, p]) => [c, { ...p }])),
        layers: v.layers.map((l) => ({ ...l })),
      });
    return out;
  }

  /** Why the item is invalid, or null. `whole` also demands integer money. */
  private invalid(it: SItem, whole: boolean): string | null {
    if (it.onHand[0] < 0n) return 'negative on hand';
    if (it.unvalued[0] < 0n) return 'negative unvalued';
    let covered = ZERO;
    for (const [c, p] of it.avg) {
      if (p.qty[0] < 0n || p.minor[0] < 0n) return `negative ${c} pool`;
      if (p.qty[0] === 0n && p.minor[0] !== 0n) return `${c} money at zero`;
      if (whole && p.minor[1] !== 1n) return `${c} fraction of a minor unit`;
      covered = fadd(covered, p.qty);
    }
    let all = ZERO;
    let unknown = ZERO;
    for (const l of it.layers) {
      if (
        l.leftQty[0] < 0n ||
        l.leftMinor[0] < 0n ||
        fcmp(l.leftQty, l.qty) > 0 ||
        fcmp(l.leftMinor, l.minor) > 0
      )
        return `layer ${l.id} out of bounds`;
      if (l.leftQty[0] === 0n && l.leftMinor[0] !== 0n)
        return `layer ${l.id} money at zero`;
      if (whole && l.leftMinor[1] !== 1n) return `layer ${l.id} fraction`;
      all = fadd(all, l.leftQty);
      if (l.currency === null) unknown = fadd(unknown, l.leftQty);
    }
    if (this.method === 'fifo') {
      if (!feq(all, it.onHand)) return 'on hand is not the sum of layers';
      if (!feq(unknown, it.unvalued)) return 'unvalued is not unknown layers';
    } else if (!feq(fadd(covered, it.unvalued), it.onHand))
      return 'on hand is not covered + unvalued';
    return null;
  }

  /** Apply a fact's quantity and money (exact) to a state. */
  private applyFact(
    work: Map<string, SItem>,
    f: FactLike,
    fresh: (lid: string) => SLayer,
  ) {
    const it = this.get(work, f.item);
    it.onHand = fadd(it.onHand, fq(f.quantityDelta));
    it.unvalued = fadd(it.unvalued, fq(f.unvaluedQuantityDelta));
    if (this.method === 'movingAverage')
      for (const c of f.components) {
        const p = it.avg.get(c.currency) ?? { qty: ZERO, minor: ZERO };
        it.avg.set(c.currency, {
          qty: fadd(p.qty, fq(c.coveredQuantityDelta)),
          minor: fadd(p.minor, fr(c.minorDelta)),
        });
      }
    else
      for (const c of f.consumptions) {
        let l = it.layers.find((x) => x.id === c.layer);
        if (!l) it.layers.push((l = fresh(c.layer)));
        l.leftQty = fadd(l.leftQty, fq(c.quantityDelta));
        l.leftMinor = fadd(l.leftMinor, fr(c.minorDelta));
      }
  }

  private get(work: Map<string, SItem>, name: string): SItem {
    let it = work.get(name);
    if (!it)
      work.set(
        name,
        (it = { onHand: ZERO, unvalued: ZERO, avg: new Map(), layers: [] }),
      );
    return it;
  }

  /**
   * Check one document (lines in posting order) against the engine's outcome.
   * Throws an Error naming the first rule the engine broke; on agreement the
   * accepted facts become the spec's committed state.
   */
  check(lines: OracleLine[], engine: EngineOutcome): 'posted' | 'refused' {
    const work = this.clone();
    const rows: Row[] = [];
    const expected = new Map<string, Expected>();
    const created = new Map<string, SLayer>();
    let refusal: string | null = null;
    for (const line of lines) {
      refusal = this.line(line, work, rows, expected, created);
      if (refusal) break;
      const item =
        line.kind === 'mirror'
          ? this.facts.get(line.original)!.item
          : line.item;
      if (this.invalid(this.get(work, item), false)) {
        refusal = 'COST_POOL_INVALID';
        break;
      }
    }
    // F8. Independently walk backwards from each proposed receipt mirror.
    // Cancel returns as encountered and stop at the original receipt. Only
    // quantity drawn from that item's currency after its receipt is relevant.
    if (!refusal && this.method === 'movingAverage') {
      const history = [
        ...[...this.facts.values()].map((f) => ({
          id: f.movement,
          original: f.mirrorOf,
          item: f.item,
          draws: f.components
            .filter((c) => c.coveredQuantityDelta.n < 0n)
            .map((c) => c.currency),
        })),
        ...[...expected].map(([id, f]) => ({
          id,
          original: f.mirrorOf,
          item: f.item,
          draws: [...f.components]
            .filter(([, c]) => c.covered[0] < 0n)
            .map(([currency]) => currency),
        })),
      ];
      for (let i = this.facts.size; i < history.length; i++) {
        const id = history[i]!.original;
        if (id === null) continue;
        const receipt = this.facts.get(id)!;
        if (receipt.kind !== 'inflow') continue;
        const undone = new Set<string>();
        for (let j = i - 1; j >= 0; j--) {
          const candidate = history[j]!;
          if (candidate.id === id) break;
          if (candidate.original !== null) undone.add(candidate.original);
          else if (
            !undone.has(candidate.id) &&
            candidate.item === receipt.item &&
            receipt.components.some((c) => candidate.draws.includes(c.currency))
          ) {
            refusal = 'COST_LAYER_PART_CONSUMED';
            break;
          }
        }
        if (refusal) break;
      }
    }
    if (refusal) {
      if (engine.ok) throw new Error(`spec refuses ${refusal}, engine posted`);
      if (engine.code !== refusal)
        throw new Error(`spec refuses ${refusal}, engine ${engine.code}`);
      return 'refused';
    }
    if (!engine.ok)
      throw new Error(`engine refused ${engine.code}, spec posts`);

    // Quantities and fixed values, fact by fact.
    const byMovement = new Map(engine.facts.map((f) => [f.movement, f]));
    if (byMovement.size !== lines.length)
      throw new Error('engine facts do not match the lines');
    for (const [movement, want] of expected) {
      const f = byMovement.get(movement);
      if (!f) throw new Error(`no fact for ${movement}`);
      if (f.item !== want.item) throw new Error(`${movement}: item`);
      if (f.mirrorOf !== want.mirrorOf)
        throw new Error(`${movement}: mirrorOf`);
      if (!feq(fq(f.quantityDelta), want.quantity))
        throw new Error(`${movement}: quantity`);
      if (!feq(fq(f.unvaluedQuantityDelta), want.unvalued))
        throw new Error(
          `${movement}: unvalued ${show(fq(f.unvaluedQuantityDelta))} != ${show(want.unvalued)}`,
        );
      const comps = new Map(f.components.map((c) => [c.currency, c]));
      if (comps.size !== want.components.size)
        throw new Error(`${movement}: component currencies`);
      for (const [cur, w] of want.components) {
        const c = comps.get(cur);
        if (!c || !feq(fq(c.coveredQuantityDelta), w.covered))
          throw new Error(`${movement}: covered ${cur}`);
        if (w.minor !== null && c.minorDelta !== w.minor)
          throw new Error(
            `${movement}: ${cur} value ${c.minorDelta} != ${w.minor}`,
          );
      }
      if (this.method === 'fifo') {
        const got = f.consumptions.map(
          (c) => [c.layer, c.currency, fq(c.quantityDelta)] as const,
        );
        if (
          got.length !== want.consumptions.length ||
          got.some(
            ([l, c, q], i) =>
              l !== want.consumptions[i]![0] ||
              c !== want.consumptions[i]![1] ||
              !feq(q, want.consumptions[i]![2]),
          )
        )
          throw new Error(`${movement}: consumptions`);
        f.consumptions.forEach((c, i) => {
          const fixed = want.consumptions[i]![3];
          if (fixed !== null && c.minorDelta !== fixed)
            throw new Error(`${movement}: consumption value`);
        });
        // I5: the components are the sum of the consumptions.
        for (const [cur, c] of comps) {
          const sum = f.consumptions
            .filter((x) => x.currency === cur)
            .reduce((s, x) => s + x.minorDelta, 0n);
          if (sum !== c.minorDelta) throw new Error(`${movement}: I5 minor`);
        }
      } else if (f.consumptions.length)
        throw new Error(`${movement}: consumptions under moving average`);
    }

    // The committed state: the sum of the accepted facts, integers only.
    const committed = this.clone();
    for (const f of engine.facts)
      this.applyFact(committed, f, (lid) => {
        const w = created.get(lid)!;
        return { ...w, leftQty: ZERO, leftMinor: ZERO };
      });
    for (const f of engine.facts) {
      const why = this.invalid(this.get(committed, f.item), true);
      if (why) throw new Error(`committed ${f.item}: ${why}`);
    }

    // The rounding rules, per currency (I3, I6).
    const got = (r: Row): bigint => {
      const f = byMovement.get(r.movement)!;
      if (r.layer === null)
        return -f.components.find((c) => c.currency === r.currency)!.minorDelta;
      return -f.consumptions.find((c) => c.layer === r.layer)!.minorDelta;
    };
    const remaining = (r: Row, state: Map<string, SItem>) => {
      const it = state.get(r.item)!;
      if (r.layer === null) {
        const p = it.avg.get(r.currency)!;
        return { qty: p.qty, minor: p.minor };
      }
      const l = it.layers.find((x) => x.id === r.layer)!;
      return { qty: l.leftQty, minor: l.leftMinor };
    };
    const rank = (a: Row, b: Row) => {
      const ra = fsub(a.exact, fr(floorOf(a.exact)));
      const rb = fsub(b.exact, fr(floorOf(b.exact)));
      return fcmp(rb, ra) || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0);
    };
    for (const currency of new Set(rows.map((r) => r.currency))) {
      const mine = rows.filter((r) => r.currency === currency);
      for (const r of mine) {
        const g = got(r);
        const fl = floorOf(r.exact);
        const ceil = r.exact[1] === 1n ? fl : fl + 1n;
        if (g !== fl && g !== ceil)
          throw new Error(
            `${r.id}: ${g} is neither floor nor ceiling of ${show(r.exact)}`,
          );
      }
      const emptied = (r: Row) => remaining(r, work).qty[0] === 0n;
      const open = mine.filter((r) => !emptied(r));
      const target = halfUp(open.reduce((s, r) => fadd(s, r.exact), ZERO));
      const total = open.reduce((s, r) => s + got(r), 0n);
      if (total !== target)
        throw new Error(
          `${currency}: open rows give ${total}, half up of the exact sum is ${target}`,
        );
      const groups = [
        { rows: open, excuse: true },
        ...[...new Set(mine.filter(emptied).map((r) => r.bucket))].map((b) => ({
          rows: mine.filter((r) => r.bucket === b),
          excuse: false,
        })),
      ];
      for (const group of groups) {
        const up = (r: Row) => got(r) > floorOf(r.exact);
        for (const x of group.rows) {
          if (up(x) || x.exact[1] === 1n) continue;
          for (const y of group.rows) {
            if (!up(y) || rank(x, y) >= 0) continue;
            const full =
              group.excuse &&
              remaining(x, committed).minor[0] === 0n &&
              group.rows
                .filter((z) => z.bucket === x.bucket && up(z))
                .every((z) => rank(z, x) < 0);
            if (!full)
              throw new Error(
                `${currency}: ${y.id} took a cent before ${x.id} (largest remainder, then row ID)`,
              );
          }
        }
      }
    }

    this.items = committed;
    for (const f of engine.facts) this.facts.set(f.movement, f);
    return 'posted';
  }

  /** One line on the exact working state; a refusal code or null. */
  private line(
    line: OracleLine,
    work: Map<string, SItem>,
    rows: Row[],
    expected: Map<string, Expected>,
    created: Map<string, SLayer>,
  ): string | null {
    if (line.kind === 'mirror') {
      const o = this.facts.get(line.original);
      if (!o) return 'COST_MIRROR_UNKNOWN';
      const it = this.get(work, o.item);
      if (this.method === 'fifo' && o.kind === 'inflow') {
        const l = it.layers.find((x) => x.id === o.movement);
        if (!l || !feq(l.leftQty, l.qty) || !feq(l.leftMinor, l.minor))
          return 'COST_LAYER_PART_CONSUMED';
      }
      const mirrorFact: FactLike = {
        movement: line.movement,
        kind: 'mirror',
        mirrorOf: o.movement,
        item: o.item,
        quantityDelta: { n: -o.quantityDelta.n, d: o.quantityDelta.d },
        unvaluedQuantityDelta: {
          n: -o.unvaluedQuantityDelta.n,
          d: o.unvaluedQuantityDelta.d,
        },
        components: o.components.map((c) => ({
          currency: c.currency,
          coveredQuantityDelta: {
            n: -c.coveredQuantityDelta.n,
            d: c.coveredQuantityDelta.d,
          },
          minorDelta: -c.minorDelta,
        })),
        consumptions: o.consumptions.map((c) => ({
          layer: c.layer,
          currency: c.currency,
          quantityDelta: { n: -c.quantityDelta.n, d: c.quantityDelta.d },
          minorDelta: -c.minorDelta,
        })),
      };
      this.applyFact(work, mirrorFact, () => {
        throw new Error('spec: a mirror names a missing layer');
      });
      expected.set(line.movement, {
        item: o.item,
        quantity: fq(mirrorFact.quantityDelta),
        unvalued: fq(mirrorFact.unvaluedQuantityDelta),
        components: new Map(
          mirrorFact.components.map((c) => [
            c.currency,
            { covered: fq(c.coveredQuantityDelta), minor: c.minorDelta },
          ]),
        ),
        consumptions: mirrorFact.consumptions.map((c) => [
          c.layer,
          c.currency,
          fq(c.quantityDelta),
          c.minorDelta,
        ]),
        mirrorOf: o.movement,
      });
      return null;
    }
    const it = this.get(work, line.item);
    const q = fdec(line.quantity);
    if (line.kind === 'inflow') {
      const want: Expected = {
        item: line.item,
        quantity: q,
        unvalued: ZERO,
        components: new Map(),
        consumptions: [],
        mirrorOf: null,
      };
      it.onHand = fadd(it.onHand, q);
      let currency: string | null = null;
      let minor = 0n;
      if (line.cost === null) {
        want.unvalued = q;
        it.unvalued = fadd(it.unvalued, q);
      } else {
        currency = line.cost.currency;
        minor =
          'minor' in line.cost
            ? line.cost.minor
            : halfUp(
                fmul(
                  fmul(q, fdec(line.cost.unitCost)),
                  fr(10n ** BigInt(this.minorUnits[currency]!)),
                ),
              );
        want.components.set(currency, { covered: q, minor });
      }
      if (this.method === 'movingAverage') {
        if (currency) {
          const p = it.avg.get(currency) ?? { qty: ZERO, minor: ZERO };
          it.avg.set(currency, {
            qty: fadd(p.qty, q),
            minor: fadd(p.minor, fr(minor)),
          });
        }
      } else {
        const layer: SLayer = {
          id: line.movement,
          seq: (this.seq += 1),
          tracking: line.tracking,
          currency,
          qty: q,
          minor: fr(minor),
          leftQty: q,
          leftMinor: fr(minor),
        };
        it.layers.push(layer);
        created.set(layer.id, { ...layer });
        want.consumptions.push([line.movement, currency, q, minor]);
      }
      expected.set(line.movement, want);
      return null;
    }
    const want: Expected = {
      item: line.item,
      quantity: neg(q),
      unvalued: ZERO,
      components: new Map(),
      consumptions: [],
      mirrorOf: null,
    };
    expected.set(line.movement, want);
    if (this.method === 'movingAverage') {
      if (fcmp(q, it.onHand) > 0) return 'COST_POOL_INSUFFICIENT';
      const share = fdiv(q, it.onHand);
      const u = fmul(it.unvalued, share);
      want.unvalued = neg(u);
      it.unvalued = fsub(it.unvalued, u);
      it.onHand = fsub(it.onHand, q);
      for (const [c, p] of it.avg) {
        if (p.qty[0] === 0n) continue;
        const cq = fmul(p.qty, share);
        const cm = fmul(p.minor, share);
        p.qty = fsub(p.qty, cq);
        p.minor = fsub(p.minor, cm);
        want.components.set(c, { covered: neg(cq), minor: null });
        rows.push({
          currency: c,
          id: line.movement,
          item: line.item,
          bucket: `${line.item}|${c}`,
          exact: cm,
          movement: line.movement,
          layer: null,
        });
      }
      return null;
    }
    // FIFO: the oldest layers of the lot, by arrival.
    const pick = it.layers
      .filter(
        (l) =>
          l.leftQty[0] > 0n &&
          (line.tracking === null || l.tracking === line.tracking),
      )
      .sort((a, b) => a.seq - b.seq);
    if (
      fcmp(
        pick.reduce((s, l) => fadd(s, l.leftQty), ZERO),
        q,
      ) < 0
    )
      return 'COST_POOL_INSUFFICIENT';
    let need = q;
    for (const l of pick) {
      if (need[0] === 0n) break;
      const take = fcmp(l.leftQty, need) < 0 ? l.leftQty : need;
      need = fsub(need, take);
      const cm = fmul(l.leftMinor, fdiv(take, l.leftQty));
      l.leftQty = fsub(l.leftQty, take);
      l.leftMinor = fsub(l.leftMinor, cm);
      it.onHand = fsub(it.onHand, take);
      want.consumptions.push([
        l.id,
        l.currency,
        neg(take),
        l.currency ? null : 0n,
      ]);
      if (l.currency === null) {
        want.unvalued = fsub(want.unvalued, take);
        it.unvalued = fsub(it.unvalued, take);
        continue;
      }
      const c = want.components.get(l.currency) ?? {
        covered: ZERO,
        minor: null,
      };
      c.covered = fsub(c.covered, take);
      want.components.set(l.currency, c);
      rows.push({
        currency: l.currency,
        id: `${line.movement}\u0000${l.id}`,
        item: line.item,
        bucket: `${line.item}|${l.id}`,
        exact: cm,
        movement: line.movement,
        layer: l.id,
      });
    }
    return null;
  }

  /** The committed view of one item, for comparison with `poolView`. */
  item(name: string) {
    const it = this.items.get(name);
    return {
      onHand: it?.onHand ?? ZERO,
      unvalued: it?.unvalued ?? ZERO,
      layers: (it?.layers ?? [])
        .filter((l) => l.leftQty[0] > 0n)
        .sort((a, b) => a.seq - b.seq)
        .map((l) => ({ id: l.id, qty: l.leftQty, minor: l.leftMinor[0] })),
    };
  }
}

/** WIP per design §2.2: W × q / (N − C); the last completion takes all. */
export function oracleWipCompletions(
  plannedUnits: bigint,
  events: ({ add: bigint } | { complete: bigint })[],
): bigint[] {
  let w = 0n;
  let done = 0n;
  const out: bigint[] = [];
  for (const e of events) {
    if ('add' in e) {
      w += e.add;
      continue;
    }
    const relief =
      done + e.complete >= plannedUnits
        ? w
        : halfUp(fr(w * e.complete, plannedUnits - done));
    w -= relief;
    done += e.complete;
    out.push(relief);
  }
  return out;
}
