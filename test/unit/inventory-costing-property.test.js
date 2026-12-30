"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
/**
 * INV-ENGINE-1 Oracle 1: seeded property tests. Every document is checked by
 * the specification checker in test/helpers/costing-oracle.ts (which shares no
 * code and no algorithm with the engine), and the book's invariants are
 * asserted directly after every document. Since the fix round (review finding
 * 7) the documents mix mirrors with receipts and issues of the same item, use
 * whole, three-place and eighteen-place quantities, two currencies (CAD 2, JPY
 * 0), unit and total costs, unknown and zero costs, and lots under FIFO. The
 * known-cost sequences are also compared with the operational estimate
 * (replayInventoryValue, amendment 6). Seeds are fixed and bounded so the unit
 * shard stays inside its budget (amendment 8).
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = require("node:test");
const index_js_1 = require("../../packages/domain/src/inventory/costing/index.js");
const inventory_valuation_js_1 = require("../../packages/postgres-provider/src/inventory-valuation.js");
const costing_oracle_js_1 = require("../helpers/costing-oracle.js");
const COMPANY = 'company-a';
const SCOPE = { tenant: 'tenant-a', environment: 'prod' };
const MINOR = { CAD: 2, JPY: 0 };
const ITEMS = ['i1', 'i2', 'i3'];
const LOTS = [null, 'L1', 'L2'];
const CONTEXT = {
    ...SCOPE,
    locks: new Set(ITEMS.map((item) => (0, index_js_1.poolLockKey)(SCOPE.tenant, SCOPE.environment, COMPANY, item))),
    minorUnits: MINOR,
};
const SEEDS = 60;
const DOCUMENTS = 14;
function prng(seed) {
    let a = seed >>> 0;
    return () => {
        a = (a + 0x6d2b79f5) >>> 0;
        let t = a;
        t = Math.imul(t ^ (t >>> 15), t | 1);
        t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
}
function snapshot(fact) {
    return JSON.stringify(fact, (_, v) => typeof v === 'bigint' ? `${v}n` : v);
}
const SCALE = 10n ** 18n;
/** A non-negative decimal rational (denominator divides 10^18) as text. */
function decimalText(r) {
    const units = (r.n * SCALE) / r.d;
    if ((units * r.d) / SCALE !== r.n)
        throw new Error('not a decimal');
    const whole = units / SCALE;
    const part = (units % SCALE).toString().padStart(18, '0').replace(/0+$/u, '');
    return part ? `${whole}.${part}` : `${whole}`;
}
const add = (a, b) => {
    const n = a.n * b.d + b.n * a.d;
    const d = a.d * b.d;
    let x = n < 0n ? -n : n;
    let y = d;
    while (y)
        [x, y] = [y, x % y];
    return { n: n / (x || 1n), d: d / (x || 1n) };
};
const sameQ = (a, b) => a.n * b.d === b.n * a.d;
function run(method, seed, reach) {
    const random = prng(seed * 7919 + (method === 'fifo' ? 1 : 0));
    const pick = (xs) => xs[Math.floor(random() * xs.length)];
    const spec = new costing_oracle_js_1.CostingSpec(method, MINOR);
    let book = (0, index_js_1.emptyCostBook)(COMPANY, method);
    let tick = 0;
    let n = 0;
    const quantity = () => {
        const r = random();
        if (r < 0.5)
            return String(1 + Math.floor(random() * 9));
        if (r < 0.9)
            return `${Math.floor(random() * 9)}.${String(1 + Math.floor(random() * 999)).padStart(3, '0')}`;
        return `${Math.floor(random() * 3)}.${String(1 + Math.floor(random() * 1e9)).padStart(9, '0')}${String(Math.floor(random() * 1e9)).padStart(9, '0')}`;
    };
    const available = (item, lot) => {
        const view = (0, index_js_1.poolView)(book, item);
        if (method === 'movingAverage')
            return view.onHand;
        return view.layers
            .filter((l) => lot === null || l.tracking === lot)
            .reduce((s, l) => add(s, l.remainingQuantity), { n: 0n, d: 1n });
    };
    for (let doc = 0; doc < DOCUMENTS; doc += 1) {
        const lines = [];
        const mirrorable = [...book.facts.values()].filter((f) => f.kind !== 'mirror' && !book.mirrored.has(f.movement));
        let focus = null;
        if (mirrorable.length && random() < 0.35) {
            const original = pick(mirrorable);
            focus = original.item;
            lines.push({
                kind: 'mirror',
                movement: `m${(n += 1)}`,
                original: original.movement,
            });
        }
        const count = (focus ? 0 : 1) + Math.floor(random() * 3);
        for (let k = 0; k < count; k += 1) {
            const item = focus && random() < 0.7 ? focus : pick(ITEMS);
            const lot = method === 'fifo' ? pick(LOTS) : null;
            const have = available(item, lot);
            if (have.n > 0n && random() < 0.55) {
                const r = random();
                const q = r < 0.25
                    ? decimalText(have)
                    : r < 0.3
                        ? decimalText(add(have, { n: 1n, d: 1000n }))
                        : (() => {
                            const part = (have.n * 1000n * BigInt(1 + Math.floor(random() * 1000))) /
                                (have.d * 1000n);
                            return part > 0n
                                ? decimalText({ n: part, d: 1000n })
                                : decimalText(have);
                        })();
                lines.push({
                    kind: 'outflow',
                    movement: `o${(n += 1)}`,
                    item,
                    tracking: lot,
                    quantity: q,
                });
            }
            else {
                const r = random();
                const currency = random() < 0.25 ? 'JPY' : 'CAD';
                const cost = r < 0.1
                    ? null
                    : r < 0.15
                        ? { currency, unitCost: '0' }
                        : r < 0.35
                            ? { currency, minor: BigInt(Math.floor(random() * 500000)) }
                            : {
                                currency,
                                unitCost: `${Math.floor(random() * 5000)}.${String(Math.floor(random() * 1000)).padStart(3, '0')}`,
                            };
                lines.push({
                    kind: 'inflow',
                    movement: `r${(n += 1)}`,
                    item,
                    tracking: lot,
                    quantity: quantity(),
                    cost,
                });
            }
        }
        // The mirror may land anywhere in the document's posting order.
        for (let i = lines.length - 1; i > 0; i -= 1) {
            const j = Math.floor(random() * (i + 1));
            [lines[i], lines[j]] = [lines[j], lines[i]];
        }
        const before = [...book.facts.values()].map(snapshot);
        const engineLines = lines.map((line) => {
            tick += 1;
            const o = [
                String(tick).padStart(8, '0'),
                '',
                'doc',
                `d${doc}`,
                line.movement,
                'line',
                line.movement,
            ];
            if (line.kind === 'mirror')
                return {
                    kind: 'mirror',
                    movement: line.movement,
                    order: o,
                    original: line.original,
                };
            if (line.kind === 'outflow')
                return { ...line, order: o };
            return {
                ...line,
                order: o,
                cost: line.cost === null
                    ? { kind: 'unknown' }
                    : 'minor' in line.cost
                        ? { kind: 'total', ...line.cost }
                        : { kind: 'unitCost', ...line.cost },
            };
        });
        const where = `seed ${seed} ${method} doc ${doc}`;
        const actual = (0, index_js_1.applyCostDocument)(book, { company: COMPANY, lines: engineLines }, CONTEXT);
        let verdict;
        try {
            verdict = spec.check(lines, actual.ok
                ? { ok: true, facts: actual.facts }
                : { ok: false, code: actual.refusal.code });
        }
        catch (error) {
            strict_1.default.fail(`${where}: ${error.message}`);
        }
        if (verdict === 'refused' || !actual.ok) {
            if (lines.some((l) => l.kind === 'mirror'))
                reach.refusedMixed += 1;
            continue;
        }
        // Breadth reached by documents that posted.
        const mirrorLine = lines.find((l) => l.kind === 'mirror');
        if (mirrorLine &&
            lines.some((l) => l.kind !== 'mirror' &&
                l.item ===
                    actual.facts.find((f) => f.movement === mirrorLine.movement).item))
            reach.mixedMirror += 1;
        for (const l of lines) {
            if (l.kind !== 'mirror' && l.quantity.includes('.'))
                reach.fractional += 1;
            if (l.kind === 'inflow' && l.cost?.currency === 'JPY')
                reach.jpy += 1;
            if (l.kind === 'inflow' && l.cost && 'minor' in l.cost)
                reach.total += 1;
        }
        // I11: a mirror negates its original exactly, quantities included.
        for (const fact of actual.facts)
            if (fact.mirrorOf) {
                const original = book.facts.get(fact.mirrorOf);
                const negated = (f) => snapshot({
                    ...f,
                    movement: '',
                    kind: 'mirror',
                    mirrorOf: null,
                    order: f.order.map(() => ''),
                    tracking: null,
                    quantityDelta: { n: -f.quantityDelta.n, d: f.quantityDelta.d },
                    unvaluedQuantityDelta: {
                        n: -f.unvaluedQuantityDelta.n,
                        d: f.unvaluedQuantityDelta.d,
                    },
                    components: f.components.map((c) => ({
                        currency: c.currency,
                        coveredQuantityDelta: {
                            n: -c.coveredQuantityDelta.n,
                            d: c.coveredQuantityDelta.d,
                        },
                        minorDelta: -c.minorDelta,
                    })),
                    consumptions: f.consumptions.map((c) => ({
                        layer: c.layer,
                        currency: c.currency,
                        quantityDelta: { n: -c.quantityDelta.n, d: c.quantityDelta.d },
                        minorDelta: -c.minorDelta,
                    })),
                });
                const plain = (f) => snapshot({
                    ...f,
                    movement: '',
                    kind: 'mirror',
                    mirrorOf: null,
                    order: f.order.map(() => ''),
                    tracking: null,
                });
                strict_1.default.equal(plain(fact), negated(original), `${where}: I11 mirror of ${original.movement}`);
            }
        book = actual.book;
        // The book's invariants, asserted directly (not through the checker).
        for (const item of ITEMS) {
            const view = (0, index_js_1.poolView)(book, item);
            const facts = [...book.facts.values()].filter((f) => f.item === item);
            let covered = { n: 0n, d: 1n };
            for (const [currency, value] of view.value) {
                const minor = facts.reduce((s, f) => s +
                    f.components
                        .filter((c) => c.currency === currency)
                        .reduce((t, c) => t + c.minorDelta, 0n), 0n);
                strict_1.default.equal(minor, value.minor, `${where}: sum of fact minor != ${currency} value of ${item}`);
                const coveredFacts = facts.reduce((s, f) => f.components
                    .filter((c) => c.currency === currency)
                    .reduce((t, c) => add(t, c.coveredQuantityDelta), s), { n: 0n, d: 1n });
                strict_1.default.ok(sameQ(coveredFacts, value.quantity), `${where}: covered quantity of ${item} ${currency}`);
                if (value.quantity.n === 0n)
                    strict_1.default.equal(value.minor, 0n, `${where}: I3`);
                strict_1.default.ok(value.minor >= 0n, `${where}: negative value`);
                covered = add(covered, value.quantity);
            }
            strict_1.default.ok(sameQ(view.onHand, add(covered, view.unvalued)), `${where}: on hand of ${item} is not covered + unvalued`);
            const want = spec.item(item);
            strict_1.default.ok(sameQ(view.onHand, { n: want.onHand[0], d: want.onHand[1] }), `${where}: on hand of ${item}`);
            strict_1.default.ok(sameQ(view.unvalued, { n: want.unvalued[0], d: want.unvalued[1] }), `${where}: unvalued of ${item}`);
            if (method === 'fifo')
                strict_1.default.deepEqual(view.layers.map((l) => [
                    l.id,
                    (l.remainingQuantity.n * 10n ** 18n) / l.remainingQuantity.d,
                    l.remainingMinor,
                ]), want.layers.map((l) => [
                    l.id,
                    (l.qty[0] * 10n ** 18n) / l.qty[1],
                    l.minor,
                ]), `${where}: layers of ${item}`);
        }
        // I12: earlier facts are untouched, and the book is the replay of its facts.
        const after = [...book.facts.values()].map(snapshot);
        strict_1.default.deepEqual(after.slice(0, before.length), before, `${where}: I12 a stored fact changed`);
        const stored = [...book.facts.values()];
        const shuffled = stored
            .map((f, i) => [f, (i * 7919 + seed) % 101])
            .sort((a, b) => a[1] - b[1])
            .map(([f]) => f);
        const replayed = (0, index_js_1.replayCostBook)(COMPANY, method, shuffled);
        for (const item of ITEMS)
            strict_1.default.deepEqual((0, index_js_1.poolView)(replayed, item), (0, index_js_1.poolView)(book, item), `${where}: I12 the book is not the replay of its facts`);
    }
}
const breadth = (method) => {
    const reach = {
        mixedMirror: 0,
        fractional: 0,
        jpy: 0,
        total: 0,
        refusedMixed: 0,
    };
    for (let seed = 1; seed <= SEEDS; seed += 1)
        run(method, seed, reach);
    for (const [what, count] of Object.entries(reach))
        strict_1.default.ok(count >= 5, `${method}: the generator reached ${what} only ${count} times`);
};
(0, node_test_1.test)('property: the moving-average engine meets the specification on mixed seeded documents', () => {
    breadth('movingAverage');
});
(0, node_test_1.test)('property: the FIFO engine meets the specification on mixed seeded documents with lots', () => {
    breadth('fifo');
});
(0, node_test_1.test)('property: on known-cost single-line sequences the engine equals replayInventoryValue', () => {
    for (let seed = 1; seed <= SEEDS; seed += 1) {
        const random = prng(seed * 104729);
        let book = (0, index_js_1.emptyCostBook)(COMPANY, 'movingAverage');
        const movements = [];
        const receipts = new Map();
        const engineMinor = new Map();
        let have = 0;
        for (let step = 0; step < 20; step += 1) {
            const movement = `mv${String(step).padStart(3, '0')}`;
            const stamp = `2026-12-11T00:00:${String(step).padStart(2, '0')}Z`;
            const order = [
                stamp,
                stamp,
                'goodsReceipt',
                `s${step}`,
                'line',
                'receipt',
                movement,
            ];
            let line;
            if (have > 0 && random() < 0.5) {
                const q = 1 + Math.floor(random() * have);
                have -= q;
                line = {
                    kind: 'outflow',
                    movement,
                    order,
                    item: 'i1',
                    tracking: null,
                    quantity: String(q),
                };
                movements.push({
                    id: movement,
                    item: 'i1',
                    unit: 'ea',
                    quantity: String(-q),
                    effectiveAt: stamp,
                    recordedAt: stamp,
                    sourceType: 'shipment',
                    sourceId: `s${step}`,
                    sourceLine: 'line',
                    role: 'shipment',
                    reversal: null,
                });
            }
            else {
                const q = 1 + Math.floor(random() * 7);
                have += q;
                const unitCost = `${Math.floor(random() * 300)}.${String(Math.floor(random() * 10000)).padStart(4, '0')}`;
                line = {
                    kind: 'inflow',
                    movement,
                    order,
                    item: 'i1',
                    tracking: null,
                    quantity: String(q),
                    cost: { kind: 'unitCost', currency: 'CAD', unitCost },
                };
                movements.push({
                    id: movement,
                    item: 'i1',
                    unit: 'ea',
                    quantity: String(q),
                    effectiveAt: stamp,
                    recordedAt: stamp,
                    sourceType: 'goodsReceipt',
                    sourceId: `s${step}`,
                    sourceLine: 'line',
                    role: 'receipt',
                    reversal: null,
                });
                receipts.set(JSON.stringify([`s${step}`, 'line']), {
                    item: 'i1',
                    unit: 'ea',
                    currency: 'CAD',
                    unitCost,
                    known: true,
                });
            }
            const result = (0, index_js_1.applyCostDocument)(book, { company: COMPANY, lines: [line] }, CONTEXT);
            if (!result.ok)
                strict_1.default.fail(`seed ${seed}: engine refused ${result.refusal.code}`);
            engineMinor.set(movement, result.facts[0].components[0]?.minorDelta ?? 0n);
            book = result.book;
        }
        const replay = (0, inventory_valuation_js_1.replayInventoryValue)(movements, receipts, new Map(), {
            stored: new Map(),
            poisoned: new Set(),
            round: (v, currency) => {
                const scale = 10n ** BigInt(MINOR[currency]);
                const x = v.n * scale;
                const m = x < 0n ? -x : x;
                const r = (2n * m + v.d) / (2n * v.d);
                return { n: x < 0n ? -r : r, d: scale };
            },
        });
        for (const [movement, minor] of engineMinor) {
            const value = replay.effects.get(movement)?.pools.get('CAD')?.value ?? {
                n: 0n,
                d: 1n,
            };
            strict_1.default.equal(minor * value.d, value.n * 100n, `seed ${seed}: engine and replayInventoryValue differ at ${movement}`);
        }
    }
});
(0, node_test_1.test)('property: WIP completions equal the oracle and always empty the pool', () => {
    for (let seed = 1; seed <= SEEDS; seed += 1) {
        const random = prng(seed * 31337);
        const planned = BigInt(1 + Math.floor(random() * 6));
        const record = `wo-${seed}`;
        const locks = {
            ...SCOPE,
            locks: new Set([
                (0, index_js_1.wipLockKey)(SCOPE.tenant, SCOPE.environment, COMPANY, record),
            ]),
        };
        let pool = (0, index_js_1.openWipPool)(COMPANY, record, String(planned));
        const events = [];
        let done = 0n;
        let step = 0;
        let balance = 0n;
        const reliefs = [];
        while (done < planned) {
            step += 1;
            if (balance === 0n || random() < 0.4) {
                const add = BigInt(1 + Math.floor(random() * 100000));
                events.push({ add });
                balance += add;
                const result = (0, index_js_1.applyWipStep)(pool, {
                    kind: 'inflow',
                    id: `i${step}`,
                    currency: 'CAD',
                    minor: add,
                    complete: true,
                }, locks);
                strict_1.default.ok(result.ok);
                pool = result.pool;
                continue;
            }
            const q = 1n + BigInt(Math.floor(random() * Number(planned - done)));
            events.push({ complete: q });
            done += q;
            const result = (0, index_js_1.applyWipStep)(pool, { kind: 'completion', id: `c${step}`, quantity: String(q) }, locks);
            if (!result.ok)
                strict_1.default.fail(`seed ${seed}: ${result.refusal.code}`);
            strict_1.default.equal(result.finished.minor, -result.facts[0].minorDelta, `seed ${seed}: I7`);
            reliefs.push(result.finished.minor);
            balance -= result.finished.minor;
            pool = result.pool;
        }
        strict_1.default.deepEqual(reliefs, (0, costing_oracle_js_1.oracleWipCompletions)(planned, events), `seed ${seed}: WIP relief differs from the oracle`);
        strict_1.default.equal(balance, 0n, `seed ${seed}: WIP left after the last completion`);
    }
});
