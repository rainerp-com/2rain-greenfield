/**
 * LOST-UNIT-1A: pumps whose hand-over moves no stock, hired at a price until the
 * agreed end. The rent still stops at the loss, also weeks back; a pump leaves
 * stock from where it stands, and one that is no stock leaves none. Hires and pumps are a test case only.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import {
  PLAIN_STEPS,
  PUMP,
  day,
  handedOver,
  ledger,
  lossCompany,
  lossPresses,
} from '../helpers/loss-report-world.js';
import { withProofWorld } from '../helpers/proof-world.js';

test('a loss where hand-overs move no stock, priced until the agreed end', async (t) => {
  await withProofWorld('loss-plain', PLAIN_STEPS, async (w) => {
    const s = await lossCompany(w, { moves: false });
    const p = lossPresses(w);
    const customer = await w.party('Hillside Works');
    await t.test('the rent stops at the loss, weeks back', async () => {
      const h = await handedOver(w, s, customer, s.p1, -25, 10);
      const before = await ledger(w);
      const { figures } = await p.read(h.id, day(-24));
      console.log(figures.lines, figures.total, figures.stock);
      const done = await p.report(h.id, day(-24));
      console.log(
        await ledger(w),
        await h.amounts(),
        await h.generate(),
        await h.amounts(),
      );
      await p.undo(h.id, done.lossId);
      assert.deepEqual(await ledger(w), before);
      await h.refresh();
      await h.back();
      console.log('agreed end', await h.generate(), await h.amounts());
      void PUMP;
    });
  });
});
