/**
 * INV-ENGINE-1 Oracle 1: seeded property tests. The engine is compared with
 * the independent model in test/helpers/costing-oracle.ts after every document
 * under both methods, with lots, unknown costs, mirrors and multi-line
 * documents; and with the operational estimate (replayInventoryValue) on
 * known-cost sequences (amendment 6). Seeds are fixed and bounded so the unit
 * shard stays inside its budget (amendment 8).
 */
import assert from 'node:assert/strict';
import { test } from 'node:test';

import {
  applyCostDocument,
  emptyCostBook,
  poolLockKey,
  poolView,
  replayCostBook,
  type CostBook,
  type CostFact,
  type CostLine,
  type CostingMethod,
  type OrderKey,
} from '../../packages/domain/src/inventory/costing/index.js';
import {
  replayInventoryValue,
  type CostMovement,
  type ReceiptCost,
} from '../../packages/postgres-provider/src/inventory-valuation.js';
import {
  CostingOracle,
  oracleWipCompletions,
  type Frac,
  type OracleFact,
  type OracleLine,
} from '../helpers/costing-oracle.js';
import {
  applyWipStep,
  openWipPool,
  wipLockKey,
} from '../../packages/domain/src/inventory/costing/index.js';

const COMPANY = 'company-a';
const MINOR = { CAD: 2 };
const ITEMS = ['i1', 'i2', 'i3'];
const LOTS = [null, 'L1', 'L2'];
const CONTEXT = {
  locks: new Set(ITEMS.map((item) => poolLockKey(COMPANY, item))),
  minorUnits: MINOR,
};
const SEEDS = 60;
const DOCUMENTS = 14;

function prng(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const same = (frac: Frac, r: { n: bigint; d: bigint }) =>
  frac[0] === r.n && frac[1] === r.d;

function snapshot(fact: CostFact) {
  return JSON.stringify(fact, (_, v: unknown) =>
    typeof v === 'bigint' ? `${v}n` : v,
  );
}

function run(method: CostingMethod, seed: number) {
  const random = prng(seed * 7919 + (method === 'fifo' ? 1 : 0));
  const pick = <T>(xs: readonly T[]) => xs[Math.floor(random() * xs.length)]!;
  const oracle = new CostingOracle(method, MINOR);
  let book: CostBook = emptyCostBook(COMPANY, method);
  let tick = 0;
  let n = 0;
  const stored: string[] = [];
  const onHand = new Map<string, number>(); // whole units only, per item+lot
  const outflows: string[] = [];
  const inflows: string[] = [];
  for (let doc = 0; doc < DOCUMENTS; doc += 1) {
    const lines: OracleLine[] = [];
    const roll = random();
    if (roll < 0.12 && (outflows.length || inflows.length)) {
      const pool =
        random() < 0.6 && outflows.length
          ? outflows
          : inflows.length
            ? inflows
            : outflows;
      const original = pool.splice(Math.floor(random() * pool.length), 1)[0]!;
      lines.push({ kind: 'mirror', movement: `m${(n += 1)}`, original });
    } else {
      const count = 1 + Math.floor(random() * 3);
      for (let k = 0; k < count; k += 1) {
        const item = pick(ITEMS);
        const lot = method === 'fifo' ? pick(LOTS) : null;
        const key = `${item}|${lot ?? ''}`;
        const have = onHand.get(key) ?? 0;
        if (have > 0 && random() < 0.55) {
          const q = 1 + Math.floor(random() * have);
          onHand.set(key, have - q);
          lines.push({
            kind: 'outflow',
            movement: `o${(n += 1)}`,
            item,
            tracking: lot,
            quantity: String(q),
          });
        } else {
          const q = 1 + Math.floor(random() * 9);
          onHand.set(key, have + q);
          const r = random();
          const cost =
            r < 0.1
              ? null
              : {
                  currency: 'CAD',
                  unitCost:
                    r < 0.15
                      ? '0'
                      : `${Math.floor(random() * 5000)}.${String(Math.floor(random() * 1000)).padStart(3, '0')}`,
                };
          lines.push({
            kind: 'inflow',
            movement: `r${(n += 1)}`,
            item,
            tracking: lot,
            quantity: String(q),
            cost,
          });
        }
      }
    }
    const before = [...book.facts.values()].map(snapshot);
    const engineLines: CostLine[] = lines.map((line) => {
      tick += 1;
      const o: OrderKey = [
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
      if (line.kind === 'outflow') return { ...line, order: o };
      return {
        ...line,
        order: o,
        cost:
          line.cost === null
            ? { kind: 'unknown' as const }
            : 'minor' in line.cost
              ? { kind: 'total' as const, ...line.cost }
              : { kind: 'unitCost' as const, ...line.cost },
      };
    });
    const expected = oracle.post(lines);
    const actual = applyCostDocument(
      book,
      { company: COMPANY, lines: engineLines },
      CONTEXT,
    );
    const where = `seed ${seed} ${method} doc ${doc}`;
    if (!expected.ok) {
      assert.equal(
        actual.ok ? 'ok' : actual.refusal.code,
        expected.code,
        `${where}: refusal differs from the oracle`,
      );
      // Rebuild quantity bookkeeping after a refused document.
      onHand.clear();
      for (const item of ITEMS)
        for (const layer of poolView(book, item).layers)
          onHand.set(
            `${item}|${layer.tracking ?? ''}`,
            (onHand.get(`${item}|${layer.tracking ?? ''}`) ?? 0) +
              Number(layer.remainingQuantity.n / layer.remainingQuantity.d),
          );
      if (method === 'movingAverage')
        for (const item of ITEMS)
          onHand.set(
            `${item}|`,
            Number(
              poolView(book, item).onHand.n / poolView(book, item).onHand.d,
            ),
          );
      continue;
    }
    if (!actual.ok)
      assert.fail(
        `${where}: engine refused ${actual.refusal.code}, oracle posted`,
      );
    for (const [index, fact] of actual.facts.entries()) {
      const want: OracleFact = expected.facts[index]!;
      assert.equal(fact.movement, want.movement, `${where}: fact order`);
      assert.ok(
        same(want.quantity, fact.quantityDelta),
        `${where}: quantity of ${fact.movement}`,
      );
      assert.ok(
        same(want.unvalued, fact.unvaluedQuantityDelta),
        `${where}: unvalued of ${fact.movement}`,
      );
      assert.deepEqual(
        fact.components.map((c) => [
          c.currency,
          c.coveredQuantityDelta.n,
          c.coveredQuantityDelta.d,
          c.minorDelta,
        ]),
        [...want.components]
          .sort(([a], [b]) => (a < b ? -1 : 1))
          .map(([c, [q, m]]) => [c, q[0], q[1], m]),
        `${where}: engine relief differs from the oracle for ${fact.movement}`,
      );
      if (method === 'fifo')
        assert.deepEqual(
          fact.consumptions.map((c) => [
            c.layer,
            c.quantityDelta.n,
            c.quantityDelta.d,
            c.minorDelta,
          ]),
          want.consumptions.map(([l, q, m]) => [l, q[0], q[1], m]),
          `${where}: engine consumptions differ from the oracle for ${fact.movement}`,
        );
      // I5: an outflow's consumptions sum to its quantity and its minor units.
      if (method === 'fifo') {
        const qty = fact.consumptions.reduce(
          (s, c) => s + Number(c.quantityDelta.n) / Number(c.quantityDelta.d),
          0,
        );
        assert.equal(
          qty,
          Number(fact.quantityDelta.n) / Number(fact.quantityDelta.d),
          `${where}: I5 quantity`,
        );
        const minor = fact.consumptions.reduce((s, c) => s + c.minorDelta, 0n);
        assert.equal(
          minor,
          fact.components.reduce((s, c) => s + c.minorDelta, 0n),
          `${where}: I5 minor`,
        );
      }
      // I11: a mirror negates its original exactly.
      if (fact.mirrorOf) {
        const original = book.facts.get(fact.mirrorOf)!;
        assert.deepEqual(
          fact.components.map((c) => -c.minorDelta),
          original.components.map((c) => c.minorDelta),
          `${where}: I11 mirror`,
        );
      }
    }
    book = actual.book;
    for (const fact of actual.facts) {
      stored.push(fact.movement);
      if (fact.kind === 'outflow') outflows.push(fact.movement);
      if (fact.kind === 'inflow') inflows.push(fact.movement);
    }
    // Pools agree with the oracle; I3 a pool at zero quantity holds zero.
    for (const item of ITEMS) {
      const view = poolView(book, item);
      const want = oracle.item(item);
      assert.ok(same(want.onHand, view.onHand), `${where}: on hand of ${item}`);
      assert.ok(
        same(want.unvalued, view.unvalued),
        `${where}: unvalued of ${item}`,
      );
      assert.deepEqual(
        [...view.value].map(([c, v]) => [
          c,
          v.quantity.n,
          v.quantity.d,
          v.minor,
        ]),
        [...want.value].map(([c, v]) => [c, v.qty[0], v.qty[1], v.minor]),
        `${where}: pool value of ${item} differs from the oracle`,
      );
      for (const [, v] of view.value)
        if (v.quantity.n === 0n) assert.equal(v.minor, 0n, `${where}: I3`);
      for (const layer of view.layers)
        assert.ok(layer.remainingMinor >= 0n, `${where}: I5 layer`);
    }
    // I12: earlier facts are untouched, and the book is the replay of its facts.
    const after = [...book.facts.values()].map(snapshot);
    assert.deepEqual(
      after.slice(0, before.length),
      before,
      `${where}: I12 a stored fact changed`,
    );
    const replayed = replayCostBook(
      COMPANY,
      method,
      stored.map((m) => book.facts.get(m)!),
    );
    for (const item of ITEMS)
      assert.deepEqual(
        poolView(replayed, item),
        poolView(book, item),
        `${where}: I12 the book is not the replay of its facts`,
      );
    // keep the quantity bookkeeping honest after mirrors
    onHand.clear();
    for (const item of ITEMS) {
      if (method === 'movingAverage') {
        const v = poolView(book, item).onHand;
        onHand.set(`${item}|`, Number(v.n / v.d));
      } else
        for (const layer of poolView(book, item).layers) {
          const k = `${item}|${layer.tracking ?? ''}`;
          onHand.set(
            k,
            (onHand.get(k) ?? 0) +
              Number(layer.remainingQuantity.n / layer.remainingQuantity.d),
          );
        }
    }
  }
}

test('property: the moving-average engine equals the independent oracle on seeded sequences', () => {
  for (let seed = 1; seed <= SEEDS; seed += 1) run('movingAverage', seed);
});

test('property: the FIFO engine equals the independent oracle on seeded sequences with lots', () => {
  for (let seed = 1; seed <= SEEDS; seed += 1) run('fifo', seed);
});

test('property: on known-cost single-line sequences the engine equals replayInventoryValue', () => {
  for (let seed = 1; seed <= SEEDS; seed += 1) {
    const random = prng(seed * 104729);
    let book = emptyCostBook(COMPANY, 'movingAverage');
    const movements: CostMovement[] = [];
    const receipts = new Map<string, ReceiptCost>();
    const engineMinor = new Map<string, bigint>();
    let have = 0;
    for (let step = 0; step < 20; step += 1) {
      const movement = `mv${String(step).padStart(3, '0')}`;
      const stamp = `2026-12-11T00:00:${String(step).padStart(2, '0')}Z`;
      const order: OrderKey = [
        stamp,
        stamp,
        'goodsReceipt',
        `s${step}`,
        'line',
        'receipt',
        movement,
      ];
      let line: CostLine;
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
      } else {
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
      const result = applyCostDocument(
        book,
        { company: COMPANY, lines: [line] },
        CONTEXT,
      );
      if (!result.ok)
        assert.fail(`seed ${seed}: engine refused ${result.refusal.code}`);
      engineMinor.set(
        movement,
        result.facts[0]!.components[0]?.minorDelta ?? 0n,
      );
      book = result.book;
    }
    const replay = replayInventoryValue(movements, receipts, new Map(), {
      stored: new Map(),
      poisoned: new Set(),
      round: (v, currency) => {
        const scale = 10n ** BigInt(MINOR[currency as 'CAD']);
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
      assert.equal(
        minor * value.d,
        value.n * 100n,
        `seed ${seed}: engine and replayInventoryValue differ at ${movement}`,
      );
    }
  }
});

test('property: WIP completions equal the oracle and always empty the pool', () => {
  for (let seed = 1; seed <= SEEDS; seed += 1) {
    const random = prng(seed * 31337);
    const planned = BigInt(1 + Math.floor(random() * 6));
    const record = `wo-${seed}`;
    const locks = { locks: new Set([wipLockKey(COMPANY, record)]) };
    let pool = openWipPool(COMPANY, record, String(planned));
    const events: ({ add: bigint } | { complete: bigint })[] = [];
    let done = 0n;
    let step = 0;
    let balance = 0n;
    const reliefs: bigint[] = [];
    while (done < planned) {
      step += 1;
      if (balance === 0n || random() < 0.4) {
        const add = BigInt(1 + Math.floor(random() * 100000));
        events.push({ add });
        balance += add;
        const result = applyWipStep(
          pool,
          {
            kind: 'inflow',
            id: `i${step}`,
            currency: 'CAD',
            minor: add,
            complete: true,
          },
          locks,
        );
        assert.ok(result.ok);
        pool = result.pool;
        continue;
      }
      const q = 1n + BigInt(Math.floor(random() * Number(planned - done)));
      events.push({ complete: q });
      done += q;
      const result = applyWipStep(
        pool,
        { kind: 'completion', id: `c${step}`, quantity: String(q) },
        locks,
      );
      if (!result.ok) assert.fail(`seed ${seed}: ${result.refusal.code}`);
      assert.equal(
        result.finished!.minor,
        -result.facts[0]!.minorDelta,
        `seed ${seed}: I7`,
      );
      reliefs.push(result.finished!.minor);
      balance -= result.finished!.minor;
      pool = result.pool;
    }
    assert.deepEqual(
      reliefs,
      oracleWipCompletions(planned, events),
      `seed ${seed}: WIP relief differs from the oracle`,
    );
    assert.equal(
      balance,
      0n,
      `seed ${seed}: WIP left after the last completion`,
    );
  }
});
