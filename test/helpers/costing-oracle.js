"use strict";
Object.defineProperty(exports, "__esModule", { value: true });
exports.CostingSpec = exports.fdec = exports.fcmp = exports.fdiv = exports.fmul = exports.fsub = exports.fadd = exports.fr = void 0;
exports.oracleWipCompletions = oracleWipCompletions;
const g = (a, b) => {
    a = a < 0n ? -a : a;
    b = b < 0n ? -b : b;
    while (b !== 0n)
        [a, b] = [b, a % b];
    return a === 0n ? 1n : a;
};
const fr = (n, d = 1n) => {
    if (d < 0n)
        [n, d] = [-n, -d];
    const k = g(n, d);
    return [n / k, d / k];
};
exports.fr = fr;
const fadd = (a, b) => (0, exports.fr)(a[0] * b[1] + b[0] * a[1], a[1] * b[1]);
exports.fadd = fadd;
const fsub = (a, b) => (0, exports.fr)(a[0] * b[1] - b[0] * a[1], a[1] * b[1]);
exports.fsub = fsub;
const fmul = (a, b) => (0, exports.fr)(a[0] * b[0], a[1] * b[1]);
exports.fmul = fmul;
const fdiv = (a, b) => (0, exports.fr)(a[0] * b[1], a[1] * b[0]);
exports.fdiv = fdiv;
const fcmp = (a, b) => {
    const x = a[0] * b[1] - b[0] * a[1];
    return x === 0n ? 0 : x < 0n ? -1 : 1;
};
exports.fcmp = fcmp;
const fdec = (text) => {
    const [whole, part = ''] = text.split('.');
    return (0, exports.fr)(BigInt(`${whole}${part}`), 10n ** BigInt(part.length));
};
exports.fdec = fdec;
const halfUp = (a) => {
    const m = a[0] < 0n ? -a[0] : a[0];
    const r = (m * 2n + a[1]) / (a[1] * 2n);
    return a[0] < 0n ? -r : r;
};
const ZERO = [0n, 1n];
const neg = (a) => [-a[0], a[1]];
const fq = (q) => (0, exports.fr)(q.n, q.d);
const feq = (a, b) => (0, exports.fcmp)(a, b) === 0;
const floorOf = (a) => {
    if (a[0] < 0n)
        throw new Error('spec: negative exact relief');
    return a[0] / a[1];
};
const show = (a) => (a[1] === 1n ? `${a[0]}` : `${a[0]}/${a[1]}`);
class CostingSpec {
    method;
    minorUnits;
    items = new Map();
    facts = new Map();
    seq = 0;
    constructor(method, minorUnits) {
        this.method = method;
        this.minorUnits = minorUnits;
    }
    clone() {
        const out = new Map();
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
    invalid(it, whole) {
        if (it.onHand[0] < 0n)
            return 'negative on hand';
        if (it.unvalued[0] < 0n)
            return 'negative unvalued';
        let covered = ZERO;
        for (const [c, p] of it.avg) {
            if (p.qty[0] < 0n || p.minor[0] < 0n)
                return `negative ${c} pool`;
            if (p.qty[0] === 0n && p.minor[0] !== 0n)
                return `${c} money at zero`;
            if (whole && p.minor[1] !== 1n)
                return `${c} fraction of a minor unit`;
            covered = (0, exports.fadd)(covered, p.qty);
        }
        let all = ZERO;
        let unknown = ZERO;
        for (const l of it.layers) {
            if (l.leftQty[0] < 0n ||
                l.leftMinor[0] < 0n ||
                (0, exports.fcmp)(l.leftQty, l.qty) > 0 ||
                (0, exports.fcmp)(l.leftMinor, l.minor) > 0)
                return `layer ${l.id} out of bounds`;
            if (l.leftQty[0] === 0n && l.leftMinor[0] !== 0n)
                return `layer ${l.id} money at zero`;
            if (whole && l.leftMinor[1] !== 1n)
                return `layer ${l.id} fraction`;
            all = (0, exports.fadd)(all, l.leftQty);
            if (l.currency === null)
                unknown = (0, exports.fadd)(unknown, l.leftQty);
        }
        if (this.method === 'fifo') {
            if (!feq(all, it.onHand))
                return 'on hand is not the sum of layers';
            if (!feq(unknown, it.unvalued))
                return 'unvalued is not unknown layers';
        }
        else if (!feq((0, exports.fadd)(covered, it.unvalued), it.onHand))
            return 'on hand is not covered + unvalued';
        return null;
    }
    /** Apply a fact's quantity and money (exact) to a state. */
    applyFact(work, f, fresh) {
        const it = this.get(work, f.item);
        it.onHand = (0, exports.fadd)(it.onHand, fq(f.quantityDelta));
        it.unvalued = (0, exports.fadd)(it.unvalued, fq(f.unvaluedQuantityDelta));
        if (this.method === 'movingAverage')
            for (const c of f.components) {
                const p = it.avg.get(c.currency) ?? { qty: ZERO, minor: ZERO };
                it.avg.set(c.currency, {
                    qty: (0, exports.fadd)(p.qty, fq(c.coveredQuantityDelta)),
                    minor: (0, exports.fadd)(p.minor, (0, exports.fr)(c.minorDelta)),
                });
            }
        else
            for (const c of f.consumptions) {
                let l = it.layers.find((x) => x.id === c.layer);
                if (!l)
                    it.layers.push((l = fresh(c.layer)));
                l.leftQty = (0, exports.fadd)(l.leftQty, fq(c.quantityDelta));
                l.leftMinor = (0, exports.fadd)(l.leftMinor, (0, exports.fr)(c.minorDelta));
            }
    }
    get(work, name) {
        let it = work.get(name);
        if (!it)
            work.set(name, (it = { onHand: ZERO, unvalued: ZERO, avg: new Map(), layers: [] }));
        return it;
    }
    /**
     * Check one document (lines in posting order) against the engine's outcome.
     * Throws an Error naming the first rule the engine broke; on agreement the
     * accepted facts become the spec's committed state.
     */
    check(lines, engine) {
        const work = this.clone();
        const rows = [];
        const expected = new Map();
        const created = new Map();
        let refusal = null;
        for (const line of lines) {
            refusal = this.line(line, work, rows, expected, created);
            if (refusal)
                break;
            const item = line.kind === 'mirror'
                ? this.facts.get(line.original).item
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
                const id = history[i].original;
                if (id === null)
                    continue;
                const receipt = this.facts.get(id);
                if (receipt.kind !== 'inflow')
                    continue;
                const undone = new Set();
                for (let j = i - 1; j >= 0; j--) {
                    const candidate = history[j];
                    if (candidate.id === id)
                        break;
                    if (candidate.original !== null)
                        undone.add(candidate.original);
                    else if (!undone.has(candidate.id) &&
                        candidate.item === receipt.item &&
                        receipt.components.some((c) => candidate.draws.includes(c.currency))) {
                        refusal = 'COST_LAYER_PART_CONSUMED';
                        break;
                    }
                }
                if (refusal)
                    break;
            }
        }
        if (refusal) {
            if (engine.ok)
                throw new Error(`spec refuses ${refusal}, engine posted`);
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
            if (!f)
                throw new Error(`no fact for ${movement}`);
            if (f.item !== want.item)
                throw new Error(`${movement}: item`);
            if (f.mirrorOf !== want.mirrorOf)
                throw new Error(`${movement}: mirrorOf`);
            if (!feq(fq(f.quantityDelta), want.quantity))
                throw new Error(`${movement}: quantity`);
            if (!feq(fq(f.unvaluedQuantityDelta), want.unvalued))
                throw new Error(`${movement}: unvalued ${show(fq(f.unvaluedQuantityDelta))} != ${show(want.unvalued)}`);
            const comps = new Map(f.components.map((c) => [c.currency, c]));
            if (comps.size !== want.components.size)
                throw new Error(`${movement}: component currencies`);
            for (const [cur, w] of want.components) {
                const c = comps.get(cur);
                if (!c || !feq(fq(c.coveredQuantityDelta), w.covered))
                    throw new Error(`${movement}: covered ${cur}`);
                if (w.minor !== null && c.minorDelta !== w.minor)
                    throw new Error(`${movement}: ${cur} value ${c.minorDelta} != ${w.minor}`);
            }
            if (this.method === 'fifo') {
                const got = f.consumptions.map((c) => [c.layer, c.currency, fq(c.quantityDelta)]);
                if (got.length !== want.consumptions.length ||
                    got.some(([l, c, q], i) => l !== want.consumptions[i][0] ||
                        c !== want.consumptions[i][1] ||
                        !feq(q, want.consumptions[i][2])))
                    throw new Error(`${movement}: consumptions`);
                f.consumptions.forEach((c, i) => {
                    const fixed = want.consumptions[i][3];
                    if (fixed !== null && c.minorDelta !== fixed)
                        throw new Error(`${movement}: consumption value`);
                });
                // I5: the components are the sum of the consumptions.
                for (const [cur, c] of comps) {
                    const sum = f.consumptions
                        .filter((x) => x.currency === cur)
                        .reduce((s, x) => s + x.minorDelta, 0n);
                    if (sum !== c.minorDelta)
                        throw new Error(`${movement}: I5 minor`);
                }
            }
            else if (f.consumptions.length)
                throw new Error(`${movement}: consumptions under moving average`);
        }
        // The committed state: the sum of the accepted facts, integers only.
        const committed = this.clone();
        for (const f of engine.facts)
            this.applyFact(committed, f, (lid) => {
                const w = created.get(lid);
                return { ...w, leftQty: ZERO, leftMinor: ZERO };
            });
        for (const f of engine.facts) {
            const why = this.invalid(this.get(committed, f.item), true);
            if (why)
                throw new Error(`committed ${f.item}: ${why}`);
        }
        // The rounding rules, per currency (I3, I6).
        const got = (r) => {
            const f = byMovement.get(r.movement);
            if (r.layer === null)
                return -f.components.find((c) => c.currency === r.currency).minorDelta;
            return -f.consumptions.find((c) => c.layer === r.layer).minorDelta;
        };
        const remaining = (r, state) => {
            const it = state.get(r.item);
            if (r.layer === null) {
                const p = it.avg.get(r.currency);
                return { qty: p.qty, minor: p.minor };
            }
            const l = it.layers.find((x) => x.id === r.layer);
            return { qty: l.leftQty, minor: l.leftMinor };
        };
        const rank = (a, b) => {
            const ra = (0, exports.fsub)(a.exact, (0, exports.fr)(floorOf(a.exact)));
            const rb = (0, exports.fsub)(b.exact, (0, exports.fr)(floorOf(b.exact)));
            return (0, exports.fcmp)(rb, ra) || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0);
        };
        for (const currency of new Set(rows.map((r) => r.currency))) {
            const mine = rows.filter((r) => r.currency === currency);
            for (const r of mine) {
                const g = got(r);
                const fl = floorOf(r.exact);
                const ceil = r.exact[1] === 1n ? fl : fl + 1n;
                if (g !== fl && g !== ceil)
                    throw new Error(`${r.id}: ${g} is neither floor nor ceiling of ${show(r.exact)}`);
            }
            const emptied = (r) => remaining(r, work).qty[0] === 0n;
            const open = mine.filter((r) => !emptied(r));
            const target = halfUp(open.reduce((s, r) => (0, exports.fadd)(s, r.exact), ZERO));
            const total = open.reduce((s, r) => s + got(r), 0n);
            if (total !== target)
                throw new Error(`${currency}: open rows give ${total}, half up of the exact sum is ${target}`);
            const groups = [
                { rows: open, excuse: true },
                ...[...new Set(mine.filter(emptied).map((r) => r.bucket))].map((b) => ({
                    rows: mine.filter((r) => r.bucket === b),
                    excuse: false,
                })),
            ];
            for (const group of groups) {
                const up = (r) => got(r) > floorOf(r.exact);
                for (const x of group.rows) {
                    if (up(x) || x.exact[1] === 1n)
                        continue;
                    for (const y of group.rows) {
                        if (!up(y) || rank(x, y) >= 0)
                            continue;
                        const full = group.excuse &&
                            remaining(x, committed).minor[0] === 0n &&
                            group.rows
                                .filter((z) => z.bucket === x.bucket && up(z))
                                .every((z) => rank(z, x) < 0);
                        if (!full)
                            throw new Error(`${currency}: ${y.id} took a cent before ${x.id} (largest remainder, then row ID)`);
                    }
                }
            }
        }
        this.items = committed;
        for (const f of engine.facts)
            this.facts.set(f.movement, f);
        return 'posted';
    }
    /** One line on the exact working state; a refusal code or null. */
    line(line, work, rows, expected, created) {
        if (line.kind === 'mirror') {
            const o = this.facts.get(line.original);
            if (!o)
                return 'COST_MIRROR_UNKNOWN';
            const it = this.get(work, o.item);
            if (this.method === 'fifo' && o.kind === 'inflow') {
                const l = it.layers.find((x) => x.id === o.movement);
                if (!l || !feq(l.leftQty, l.qty) || !feq(l.leftMinor, l.minor))
                    return 'COST_LAYER_PART_CONSUMED';
            }
            const mirrorFact = {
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
                components: new Map(mirrorFact.components.map((c) => [
                    c.currency,
                    { covered: fq(c.coveredQuantityDelta), minor: c.minorDelta },
                ])),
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
        const q = (0, exports.fdec)(line.quantity);
        if (line.kind === 'inflow') {
            const want = {
                item: line.item,
                quantity: q,
                unvalued: ZERO,
                components: new Map(),
                consumptions: [],
                mirrorOf: null,
            };
            it.onHand = (0, exports.fadd)(it.onHand, q);
            let currency = null;
            let minor = 0n;
            if (line.cost === null) {
                want.unvalued = q;
                it.unvalued = (0, exports.fadd)(it.unvalued, q);
            }
            else {
                currency = line.cost.currency;
                minor =
                    'minor' in line.cost
                        ? line.cost.minor
                        : halfUp((0, exports.fmul)((0, exports.fmul)(q, (0, exports.fdec)(line.cost.unitCost)), (0, exports.fr)(10n ** BigInt(this.minorUnits[currency]))));
                want.components.set(currency, { covered: q, minor });
            }
            if (this.method === 'movingAverage') {
                if (currency) {
                    const p = it.avg.get(currency) ?? { qty: ZERO, minor: ZERO };
                    it.avg.set(currency, {
                        qty: (0, exports.fadd)(p.qty, q),
                        minor: (0, exports.fadd)(p.minor, (0, exports.fr)(minor)),
                    });
                }
            }
            else {
                const layer = {
                    id: line.movement,
                    seq: (this.seq += 1),
                    tracking: line.tracking,
                    currency,
                    qty: q,
                    minor: (0, exports.fr)(minor),
                    leftQty: q,
                    leftMinor: (0, exports.fr)(minor),
                };
                it.layers.push(layer);
                created.set(layer.id, { ...layer });
                want.consumptions.push([line.movement, currency, q, minor]);
            }
            expected.set(line.movement, want);
            return null;
        }
        const want = {
            item: line.item,
            quantity: neg(q),
            unvalued: ZERO,
            components: new Map(),
            consumptions: [],
            mirrorOf: null,
        };
        expected.set(line.movement, want);
        if (this.method === 'movingAverage') {
            if ((0, exports.fcmp)(q, it.onHand) > 0)
                return 'COST_POOL_INSUFFICIENT';
            const share = (0, exports.fdiv)(q, it.onHand);
            const u = (0, exports.fmul)(it.unvalued, share);
            want.unvalued = neg(u);
            it.unvalued = (0, exports.fsub)(it.unvalued, u);
            it.onHand = (0, exports.fsub)(it.onHand, q);
            for (const [c, p] of it.avg) {
                if (p.qty[0] === 0n)
                    continue;
                const cq = (0, exports.fmul)(p.qty, share);
                const cm = (0, exports.fmul)(p.minor, share);
                p.qty = (0, exports.fsub)(p.qty, cq);
                p.minor = (0, exports.fsub)(p.minor, cm);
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
            .filter((l) => l.leftQty[0] > 0n &&
            (line.tracking === null || l.tracking === line.tracking))
            .sort((a, b) => a.seq - b.seq);
        if ((0, exports.fcmp)(pick.reduce((s, l) => (0, exports.fadd)(s, l.leftQty), ZERO), q) < 0)
            return 'COST_POOL_INSUFFICIENT';
        let need = q;
        for (const l of pick) {
            if (need[0] === 0n)
                break;
            const take = (0, exports.fcmp)(l.leftQty, need) < 0 ? l.leftQty : need;
            need = (0, exports.fsub)(need, take);
            const cm = (0, exports.fmul)(l.leftMinor, (0, exports.fdiv)(take, l.leftQty));
            l.leftQty = (0, exports.fsub)(l.leftQty, take);
            l.leftMinor = (0, exports.fsub)(l.leftMinor, cm);
            it.onHand = (0, exports.fsub)(it.onHand, take);
            want.consumptions.push([
                l.id,
                l.currency,
                neg(take),
                l.currency ? null : 0n,
            ]);
            if (l.currency === null) {
                want.unvalued = (0, exports.fsub)(want.unvalued, take);
                it.unvalued = (0, exports.fsub)(it.unvalued, take);
                continue;
            }
            const c = want.components.get(l.currency) ?? {
                covered: ZERO,
                minor: null,
            };
            c.covered = (0, exports.fsub)(c.covered, take);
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
    item(name) {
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
exports.CostingSpec = CostingSpec;
/** WIP per design §2.2: W × q / (N − C); the last completion takes all. */
function oracleWipCompletions(plannedUnits, events) {
    let w = 0n;
    let done = 0n;
    const out = [];
    for (const e of events) {
        if ('add' in e) {
            w += e.add;
            continue;
        }
        const relief = done + e.complete >= plannedUnits
            ? w
            : halfUp((0, exports.fr)(w * e.complete, plannedUnits - done));
        w -= relief;
        done += e.complete;
        out.push(relief);
    }
    return out;
}
