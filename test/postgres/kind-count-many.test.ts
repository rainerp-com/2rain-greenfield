// postgres-suite: postgres-721 (estimate 240 s)
/**
 * KIND-COUNT-1: a count has no limit of its own. Four hundred machines of one
 * kind, three hundred asked for on one line; and forty machines with three
 * hundred places asked for in a chain of days. The answer is exact, and it
 * comes while a person waits for a page.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import { KIND_STEPS } from '../helpers/kind-count-steps.js';
import { FROM, TO, kindYard } from '../helpers/kind-count-world.js';
import { withProofWorld, type ProofWorld } from '../helpers/proof-world.js';
import { KIND } from '../helpers/several-units.js';

const MANY = 400;
/** What a person waits for at most, on a slow machine. */
const PATIENCE = 6_000;
const timed = async <T>(what: string, run: () => Promise<T>): Promise<T> => {
  const from = performance.now();
  const answer = await run();
  const took = performance.now() - from;
  console.log(`# ${what}: ${took.toFixed(0)} ms`);
  assert.ok(took < PATIENCE, `${what} took ${took.toFixed(0)} ms`);
  return answer;
};
const day = (n: number) =>
  `${new Date(Date.UTC(2027, 7, 1 + n)).toISOString().slice(0, 10)}T09:00`;

async function machines(
  w: ProofWorld,
  y: Awaited<ReturnType<typeof kindYard>>,
  kind: string,
  many: number,
) {
  const names = Array.from({ length: many }, (_, k) => `M-${String(k + 1)}`);
  while (names.length) {
    const some = await Promise.all(names.splice(0, 6).map((n) => y.pump(n)));
    for (const one of some)
      assert.equal(await y.belongs('add', kind, one), 'succeeded');
  }
}

test('hundreds of one kind', { timeout: 900_000 }, (t) =>
  withProofWorld('kind-count-many', KIND_STEPS('stop'), async (w) => {
    await w.clock('2027-06-01T09:00');
    const y = await kindYard(w, '', { stocked: '500' });

    await t.test('forty machines, three hundred places', async () => {
      const chain = await w.create(KIND, { name: 'Chain' });
      await machines(w, y, chain, 40);
      // Sixty lines of five, each for three days, a new two every day: at most
      // six run on one day, so thirty of forty are taken.
      for (let k = 0; k < 60; k += 1) {
        const [from, to] = [day(Math.floor(k / 2)), day(Math.floor(k / 2) + 3)];
        const { asks } = await y.lineOf(`C${String(k)}`, from, to);
        assert.equal(await asks.hold('5', from, to, chain), 'succeeded');
      }
      const mid = [day(10), day(11)] as const;
      assert.equal(await timed('chain free', () => y.free(...mid, chain)), 10);
      const { asks } = await y.lineOf('Last', ...mid);
      assert.match(
        await timed('chain refused', () => asks.hold('11', ...mid, chain)),
        /booking\.classCapacityTaken/u,
      );
      assert.equal(
        await timed('chain hold', () => asks.hold('10', ...mid, chain)),
        'succeeded',
      );
      assert.equal(await y.free(...mid, chain), 0);
    });

    await t.test('four hundred, three hundred asked for', async () => {
      const panels = await w.create(KIND, { name: 'Panels' });
      await machines(w, y, panels, MANY);
      assert.equal(await timed('free', () => y.free(FROM, TO, panels)), MANY);
      const [one, two] = [await y.lineOf('Alder'), await y.lineOf('Birk')];
      const ask = (count: string, line = one) =>
        line.asks.hold(count, FROM, TO, panels);
      assert.equal(await timed('hold 300', () => ask('300')), 'succeeded');
      assert.equal(
        await timed('confirm', () => one.asks.confirm()),
        'succeeded',
      );
      assert.equal(
        await timed('100 left', () => y.free(FROM, TO, panels)),
        100,
      );
      assert.match(await ask('101', two), /booking\.classCapacityTaken/u);
      assert.equal(await ask('100', two), 'succeeded');
      assert.equal(await y.free(FROM, TO, panels), 0);
      assert.equal(await timed('short', () => y.short(panels)), null);
    });
  }),
);
