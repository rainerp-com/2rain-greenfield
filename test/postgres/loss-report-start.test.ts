// postgres-suite: postgres-363 (estimate 300 s)
/**
 * LOST-UNIT-1A: a unit handed over on another day than agreed, and lost. A least
 * time runs from where the price rule counts its time: the hand-over, or the
 * agreed start where it was out before. Lost before that start, it is reported
 * with no rent. Hires and pumps are a test case only.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import {
  USE_LEAST_STEPS,
  day,
  handedOverEarly,
  ledger,
  lossCompany,
  lossPresses,
} from '../helpers/loss-report-world.js';
import { withProofWorld } from '../helpers/proof-world.js';

test('a loss on a hire that did not go out as agreed', async (t) => {
  await withProofWorld('loss-start', USE_LEAST_STEPS, async (w) => {
    const s = await lossCompany(w, { moves: false });
    const p = lossPresses(w);
    const customer = await w.party('Hillside Works');
    const read = async (id: string, lost: number) => {
      const { figures } = await p.read(id, day(lost));
      return [
        figures.lines.map(({ kind, amount }) => `${kind} ${amount}`).join(),
        figures.minimumLeft,
      ];
    };
    await t.test(
      'handed over two days late: five days had not run out',
      async () => {
        // Agreed from day -10, out on day -8, lost on day -5.
        const h = await handedOverEarly(w, s, customer, s.p1, [-8, -10, 5]);
        assert.deepEqual(await read(h.id, -5), [
          'charge 400.00,price 2000.00',
          '100.00',
        ]);
        // One day later they had.
        assert.deepEqual(await read(h.id, -4), [
          'charge 500.00,price 2000.00',
          null,
        ]);
        const before = await ledger(w);
        const done = await p.report(h.id, day(-5));
        assert.deepEqual(await h.amounts(), ['400.00']);
        await p.undo(h.id, done.lossId);
        assert.deepEqual(await ledger(w), before);
      },
    );
    await t.test(
      'out before the agreed start and lost before it: no rent',
      async () => {
        const h = await handedOverEarly(w, s, customer, s.p2, [-8, -5, 5]);
        const { figures } = await p.read(h.id, day(-6));
        assert.deepEqual(
          figures.lines.map(({ kind }) => kind),
          ['price'],
        );
        assert.equal(figures.noRent, true);
        const before = await ledger(w);
        const done = await p.report(h.id, day(-6));
        assert.equal(await h.generate(), 'succeeded');
        assert.deepEqual(await h.amounts(), []);
        await p.undo(h.id, done.lossId);
        assert.deepEqual(await ledger(w), before);
      },
    );
  });
});
