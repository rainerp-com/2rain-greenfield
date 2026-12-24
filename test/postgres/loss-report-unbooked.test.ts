// postgres-suite: postgres-361 (estimate 370 s)
/**
 * LOST-UNIT-1A: a company that does not keep its stock in the books. A lost pump
 * leaves stock as every stock exit does there, without an entry for its cost, and
 * its customer is billed all the same. Hires and pumps are a test case only.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import {
  LOSS_STEPS,
  PUMP,
  day,
  handedOver,
  ledger,
  lossCompany,
  lossPresses,
} from '../helpers/loss-report-world.js';
import { stocked } from '../helpers/proof-hire-stock.js';
import { at, withProofWorld } from '../helpers/proof-world.js';

test('a loss in a company without stock in its books', async (t) => {
  await withProofWorld('loss-unbooked', LOSS_STEPS, async (w) => {
    const s = await lossCompany(w, { books: false });
    const p = lossPresses(w);
    const customer = await w.party('Hillside Works');
    await t.test(
      'no entry for the cost, the invoice all the same',
      async () => {
        const h = await handedOver(w, s, customer, s.p1, -3, 4);
        assert.equal(await s.pieces(), '2/1');
        const { figures } = await p.read(h.id, day(-1));
        assert.equal(figures.total, '2300.00');
        assert.ok(figures.stock);
        const done = await p.report(h.id, day(-1));
        assert.deepEqual(await ledger(w), {
          '1100': '2300.00',
          '4000': '-2300.00',
        });
        assert.equal(await s.pieces(), '2/0');
        await p.undo(h.id, done.lossId);
        assert.deepEqual(await ledger(w), {});
        assert.equal(await s.pieces(), '2/1');
      },
    );
    await t.test(
      'a pump whose cost nobody recorded leaves stock there all the same',
      async () => {
        const u = await stocked(w, {
          code: '-U',
          since: new Date(at(day(-5, '08:00'))).toISOString(),
        });
        await w.edit(PUMP, u.p1, { replacement_price: '10' });
        const h = await handedOver(w, u, customer, u.p1, -3, 4);
        // Nothing of it reaches the books, so nothing is missing from them.
        const done = await p.report(h.id, day(0));
        assert.equal(await u.pieces(), '2/0');
        await p.undo(h.id, done.lossId);
        assert.equal(await u.pieces(), '2/1');
      },
    );
  });
});
