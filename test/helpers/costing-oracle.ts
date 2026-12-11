/**
 * INV-ENGINE-1 Oracle 1 (design §7): an independent reference model of the
 * costing engine, written from the design note in the plainest form. It shares
 * no code with packages/domain/src/inventory/costing: its own fractions (pairs),
 * a running average as plain per-currency totals, FIFO as an array of layers,
 * one rounding per document and currency with the largest-remainder residual.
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

export interface OracleFact {
  movement: string;
  item: string;
  quantity: Frac;
  unvalued: Frac;
  /** currency -> [covered quantity, minor] */
  components: Map<string, [Frac, bigint]>;
  /** FIFO: [layer, quantity, minor] */
  consumptions: [string, Frac, bigint][];
  mirrorOf: string | null;
  inflow: boolean;
}

interface OLayer {
  id: string;
  seq: number;
  tracking: string | null;
  currency: string | null;
  qty: Frac;
  minor: Frac;
  leftQty: Frac;
  leftMinor: Frac;
}

interface OItem {
  onHand: Frac;
  unvalued: Frac;
  avg: Map<string, { qty: Frac; minor: Frac }>;
  layers: OLayer[];
}

const ZERO: Frac = [0n, 1n];

export class CostingOracle {
  readonly facts = new Map<string, OracleFact>();
  private items = new Map<string, OItem>();
  private seq = 0;
  constructor(
    readonly method: 'movingAverage' | 'fifo',
    readonly minorUnits: Record<string, number>,
  ) {}

  private copy(): Map<string, OItem> {
    const out = new Map<string, OItem>();
    for (const [k, v] of this.items)
      out.set(k, {
        onHand: v.onHand,
        unvalued: v.unvalued,
        avg: new Map([...v.avg].map(([c, p]) => [c, { ...p }])),
        layers: v.layers.map((l) => ({ ...l })),
      });
    return out;
  }

  item(name: string) {
    const it = this.items.get(name);
    return {
      onHand: it?.onHand ?? ZERO,
      unvalued: it?.unvalued ?? ZERO,
      value: new Map(
        this.method === 'movingAverage'
          ? [...(it?.avg ?? [])]
              .filter(([, p]) => p.qty[0] !== 0n || p.minor[0] !== 0n)
              .map(([c, p]) => [c, { qty: p.qty, minor: p.minor[0] }] as const)
          : [
              ...new Set(
                (it?.layers ?? [])
                  .filter((l) => l.currency && l.leftQty[0] > 0n)
                  .map((l) => l.currency!),
              ),
            ].map((c) => {
              const ls = it!.layers.filter(
                (l) => l.currency === c && l.leftQty[0] > 0n,
              );
              return [
                c,
                {
                  qty: ls.reduce((s, l) => fadd(s, l.leftQty), ZERO),
                  minor: ls.reduce((s, l) => s + l.leftMinor[0], 0n),
                },
              ] as const;
            }),
      ),
      layers: (it?.layers ?? [])
        .filter((l) => l.leftQty[0] > 0n)
        .map((l) => ({
          id: l.id,
          tracking: l.tracking,
          qty: l.leftQty,
          minor: l.leftMinor[0],
        })),
    };
  }

  /** Post one document. Lines are given in their posting order. */
  post(
    lines: OracleLine[],
  ): { ok: true; facts: OracleFact[] } | { ok: false; code: string } {
    const work = this.copy();
    const get = (name: string) => {
      let it = work.get(name);
      if (!it)
        work.set(
          name,
          (it = { onHand: ZERO, unvalued: ZERO, avg: new Map(), layers: [] }),
        );
      return it;
    };
    const facts: OracleFact[] = [];
    // relief rows: currency -> rows
    const rows: {
      currency: string;
      id: string;
      bucket: string;
      exact: Frac;
      set: (m: bigint) => void;
    }[] = [];
    const start = new Map<string, bigint>(); // integer capacity per bucket at start (+ inflows)
    for (const [name, it] of work) {
      for (const [c, p] of it.avg) start.set(`a|${name}|${c}`, p.minor[0]);
      for (const l of it.layers)
        if (l.currency) start.set(`l|${name}|${l.id}`, l.leftMinor[0]);
    }
    const bump = (k: string, m: bigint) =>
      start.set(k, (start.get(k) ?? 0n) + m);
    for (const line of lines) {
      if (line.kind === 'mirror') {
        const o = this.facts.get(line.original);
        if (!o) return { ok: false, code: 'COST_MIRROR_UNKNOWN' };
        const it = get(o.item);
        if (this.method === 'fifo' && o.inflow) {
          const l = it.layers.find((x) => x.id === o.movement);
          if (
            !l ||
            fcmp(l.leftQty, l.qty) !== 0 ||
            fcmp(l.leftMinor, l.minor) !== 0
          )
            return { ok: false, code: 'COST_LAYER_PART_CONSUMED' };
        }
        const f: OracleFact = {
          movement: line.movement,
          item: o.item,
          quantity: fr(-o.quantity[0], o.quantity[1]),
          unvalued: fr(-o.unvalued[0], o.unvalued[1]),
          components: new Map(
            [...o.components].map(([c, [q, m]]) => [c, [fr(-q[0], q[1]), -m]]),
          ),
          consumptions: o.consumptions.map(([l, q, m]) => [
            l,
            fr(-q[0], q[1]),
            -m,
          ]),
          mirrorOf: o.movement,
          inflow: false,
        };
        it.onHand = fadd(it.onHand, f.quantity);
        it.unvalued = fadd(it.unvalued, f.unvalued);
        if (this.method === 'movingAverage')
          for (const [c, [q, m]] of f.components) {
            const p = it.avg.get(c) ?? { qty: ZERO, minor: ZERO };
            it.avg.set(c, { qty: fadd(p.qty, q), minor: fadd(p.minor, fr(m)) });
            bump(`a|${o.item}|${c}`, m);
          }
        else
          for (const [lid, q, m] of f.consumptions) {
            const l = it.layers.find((x) => x.id === lid)!;
            l.leftQty = fadd(l.leftQty, q);
            l.leftMinor = fadd(l.leftMinor, fr(m));
            if (l.currency) bump(`l|${o.item}|${lid}`, m);
          }
        facts.push(f);
        continue;
      }
      const it = get(line.item);
      const q = fdec(line.quantity);
      if (line.kind === 'inflow') {
        const f: OracleFact = {
          movement: line.movement,
          item: line.item,
          quantity: q,
          unvalued: ZERO,
          components: new Map(),
          consumptions: [],
          mirrorOf: null,
          inflow: true,
        };
        it.onHand = fadd(it.onHand, q);
        let currency: string | null = null;
        let minor = 0n;
        if (line.cost === null) {
          f.unvalued = q;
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
          f.components.set(currency, [q, minor]);
        }
        if (this.method === 'movingAverage') {
          if (currency) {
            const p = it.avg.get(currency) ?? { qty: ZERO, minor: ZERO };
            it.avg.set(currency, {
              qty: fadd(p.qty, q),
              minor: fadd(p.minor, fr(minor)),
            });
            bump(`a|${line.item}|${currency}`, minor);
          }
        } else {
          it.layers.push({
            id: line.movement,
            seq: this.seq++,
            tracking: line.tracking,
            currency,
            qty: q,
            minor: fr(minor),
            leftQty: q,
            leftMinor: fr(minor),
          });
          f.consumptions.push([line.movement, q, minor]);
          if (currency) bump(`l|${line.item}|${line.movement}`, minor);
        }
        facts.push(f);
        continue;
      }
      // outflow
      if (fcmp(q, it.onHand) > 0 && this.method === 'movingAverage')
        return { ok: false, code: 'COST_POOL_INSUFFICIENT' };
      const f: OracleFact = {
        movement: line.movement,
        item: line.item,
        quantity: fr(-q[0], q[1]),
        unvalued: ZERO,
        components: new Map(),
        consumptions: [],
        mirrorOf: null,
        inflow: false,
      };
      if (this.method === 'movingAverage') {
        const share = fdiv(q, it.onHand);
        const unv = fmul(it.unvalued, share);
        f.unvalued = fr(-unv[0], unv[1]);
        it.unvalued = fsub(it.unvalued, unv);
        it.onHand = fsub(it.onHand, q);
        for (const c of [...it.avg.keys()].sort()) {
          const p = it.avg.get(c)!;
          if (p.qty[0] <= 0n) continue;
          const cq = fmul(p.qty, share);
          const cm = fmul(p.minor, share);
          p.qty = fsub(p.qty, cq);
          p.minor = fsub(p.minor, cm);
          const comp: [Frac, bigint] = [fr(-cq[0], cq[1]), 0n];
          f.components.set(c, comp);
          rows.push({
            currency: c,
            id: line.movement,
            bucket: `a|${line.item}|${c}`,
            exact: cm,
            set: (m) => (comp[1] = -m),
          });
        }
      } else {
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
          return { ok: false, code: 'COST_POOL_INSUFFICIENT' };
        let need = q;
        for (const l of pick) {
          if (need[0] === 0n) break;
          const take = fcmp(l.leftQty, need) < 0 ? l.leftQty : need;
          need = fsub(need, take);
          const cm = fmul(l.leftMinor, fdiv(take, l.leftQty));
          l.leftQty = fsub(l.leftQty, take);
          l.leftMinor = fsub(l.leftMinor, cm);
          it.onHand = fsub(it.onHand, take);
          const cons: [string, Frac, bigint] = [
            l.id,
            fr(-take[0], take[1]),
            0n,
          ];
          f.consumptions.push(cons);
          if (!l.currency) {
            f.unvalued = fsub(f.unvalued, take);
            it.unvalued = fsub(it.unvalued, take);
            continue;
          }
          const comp = f.components.get(l.currency) ?? [ZERO, 0n];
          comp[0] = fsub(comp[0], take);
          f.components.set(l.currency, comp);
          rows.push({
            currency: l.currency,
            id: `${line.movement}\u0000${l.id}`,
            bucket: `l|${line.item}|${l.id}`,
            exact: cm,
            set: (m) => {
              cons[2] = -m;
              comp[1] -= m;
            },
          });
        }
      }
      facts.push(f);
    }
    // Rounding: per currency; emptied buckets give exactly what they hold.
    const left = new Map(start);
    const emptied = (bucket: string) => {
      const [kind, name, key] = bucket.split('|') as [string, string, string];
      const it = work.get(name)!;
      return kind === 'a'
        ? it.avg.get(key)!.qty[0] === 0n
        : it.layers.find((l) => l.id === key)!.leftQty[0] === 0n;
    };
    for (const currency of [...new Set(rows.map((r) => r.currency))]) {
      const mine = rows.filter((r) => r.currency === currency);
      const hamilton = (group: typeof mine, target: bigint) => {
        const floors = group.map((r) => r.exact[0] / r.exact[1]);
        let rest = target - floors.reduce((s, x) => s + x, 0n);
        const extra = group.map(() => 0n);
        group.forEach((r, i) =>
          left.set(r.bucket, (left.get(r.bucket) ?? 0n) - floors[i]!),
        );
        const order = group
          .map((r, i) => ({ i, rem: fsub(r.exact, fr(floors[i]!)), id: r.id }))
          .sort(
            (a, b) =>
              fcmp(b.rem, a.rem) || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0),
          );
        for (const { i, rem } of order) {
          if (rest === 0n) break;
          if (rem[0] === 0n || (left.get(group[i]!.bucket) ?? 0n) <= 0n)
            continue;
          extra[i] = 1n;
          left.set(group[i]!.bucket, left.get(group[i]!.bucket)! - 1n);
          rest -= 1n;
        }
        if (rest !== 0n) throw new Error('oracle: unallocatable');
        group.forEach((r, i) => r.set(floors[i]! + extra[i]!));
      };
      const buckets = [...new Set(mine.map((r) => r.bucket))];
      for (const b of buckets.filter(emptied))
        hamilton(
          mine.filter((r) => r.bucket === b),
          start.get(b) ?? 0n,
        );
      const open = mine.filter((r) => !emptied(r.bucket));
      hamilton(open, halfUp(open.reduce((s, r) => fadd(s, r.exact), ZERO)));
    }
    // Commit from the facts, as integers.
    const fresh = this.copy();
    const get2 = (name: string) => {
      let it = fresh.get(name);
      if (!it)
        fresh.set(
          name,
          (it = { onHand: ZERO, unvalued: ZERO, avg: new Map(), layers: [] }),
        );
      return it;
    };
    for (const f of facts) {
      const it = get2(f.item);
      it.onHand = fadd(it.onHand, f.quantity);
      it.unvalued = fadd(it.unvalued, f.unvalued);
      if (this.method === 'movingAverage')
        for (const [c, [q, m]] of f.components) {
          const p = it.avg.get(c) ?? { qty: ZERO, minor: ZERO };
          it.avg.set(c, { qty: fadd(p.qty, q), minor: fadd(p.minor, fr(m)) });
        }
      else
        for (const [lid, q, m] of f.consumptions) {
          const l = it.layers.find((x) => x.id === lid);
          if (l) {
            l.leftQty = fadd(l.leftQty, q);
            l.leftMinor = fadd(l.leftMinor, fr(m));
          } else {
            const w = work.get(f.item)!.layers.find((x) => x.id === lid)!;
            it.layers.push({ ...w, leftQty: q, leftMinor: fr(m) });
          }
        }
    }
    for (const it of fresh.values()) {
      const bad =
        it.onHand[0] < 0n ||
        it.unvalued[0] < 0n ||
        [...it.avg.values()].some(
          (p) =>
            p.qty[0] < 0n ||
            p.minor[0] < 0n ||
            (p.qty[0] === 0n && p.minor[0] !== 0n),
        ) ||
        it.layers.some(
          (l) =>
            l.leftQty[0] < 0n ||
            fcmp(l.leftQty, l.qty) > 0 ||
            l.leftMinor[0] < 0n ||
            fcmp(l.leftMinor, l.minor) > 0 ||
            (l.leftQty[0] === 0n && l.leftMinor[0] !== 0n),
        );
      if (bad) return { ok: false, code: 'COST_POOL_INVALID' };
    }
    this.items = fresh;
    for (const f of facts) this.facts.set(f.movement, f);
    return { ok: true, facts };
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
