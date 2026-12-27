// postgres-suite: postgres-242 (estimate 400 s)
/**
 * PAIRS-1, step 3: 42 of the 45 pairs of ten actions that touch money, stock
 * or bookings, drawn by weight with a fixed seed. On one order each pair is
 * pressed one after the other; the figures are exactly what the two add, to
 * the cent and the piece, and both are taken back until nothing is left.
 */
import '../helpers/use-orders-design.js';
import assert from 'node:assert/strict';
import test from 'node:test';

import {
  partPairsWorld,
  plus,
  type Action,
} from '../helpers/part-pairs-world.js';
import { seededNumbers } from '../helpers/part-pairs-run.js';

export const SEED = 264;
export const SAMPLE = 42;
const WEIGHT = { money: 3, stock: 3, booking: 2, record: 1 } as const;
const weightOf = (action: Action) =>
  action.touches.reduce((sum, one) => sum + WEIGHT[one], 0);

/** Weighted, without putting back; the seed also says who comes first. */
function drawn(actions: readonly Action[]): (readonly [Action, Action])[] {
  const next = seededNumbers(SEED);
  const left = actions.flatMap((a, i) =>
    actions.slice(i + 1).map((b) => ({ a, b, w: weightOf(a) * weightOf(b) })),
  );
  const out: (readonly [Action, Action])[] = [];
  while (out.length < SAMPLE && left.length) {
    let at = next() * left.reduce((sum, { w }) => sum + w, 0);
    const found = left.findIndex(({ w }) => (at -= w) < 0);
    const [{ a, b }] = left.splice(found, 1) as [(typeof left)[number]];
    out.push(next() < 0.5 ? [a, b] : [b, a]);
  }
  return out;
}

test('two parts pressed on one order add up, and are taken back', async (t) => {
  const w = await partPairsWorld('part-pairs');
  const pairs = drawn(w.actions);
  assert.equal(pairs.length, SAMPLE);
  assert.deepEqual(
    [...new Set(pairs.flat().map(({ id }) => id))].sort(),
    w.actions.map(({ id }) => id).sort(),
    'every action is in the sample',
  );
  for (const [first, second] of pairs)
    await t.test(`${first.id}, then ${second.id}`, async () => {
      const on = await w.start();
      const before = await w.figures(on);
      await first.press(on);
      await second.press(on);
      assert.deepEqual(
        await w.figures(on),
        plus(plus(before, first.adds), second.adds),
        'the two together are not what each adds alone',
      );
      await second.undo(on);
      await first.undo(on);
      assert.deepEqual(await w.figures(on), before, 'something is left behind');
    });
  const { rows } = await w.admin.query<{ size: string }>(
    'SELECT pg_database_size(current_database())::text AS size',
  );
  t.diagnostic(`database bytes at the end: ${rows[0]!.size}`);
});
