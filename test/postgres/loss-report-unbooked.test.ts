// postgres-suite: postgres-361 (estimate 370 s)
/**
 * LOST-UNIT-1A: a company that does not keep its stock in the books. A lost pump
 * leaves stock as every stock exit does there, without an entry for its cost, and
 * its customer is billed all the same, price and rent under the rent's tax code. Hires and pumps are a test case only.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import {
  PUMP,
  TAX,
  TAXED_STEPS,
  day,
  handedOver,
  ledger,
  lossCompany,
  lossPresses,
  taxed,
} from '../helpers/loss-report-world.js';
import { stocked } from '../helpers/proof-hire-stock.js';
import { at, withProofWorld } from '../helpers/proof-world.js';

test('a loss in a company without stock in its books', async (t) => {
  await withProofWorld('loss-unbooked', TAXED_STEPS, async (w) => {
    const s = await lossCompany(w, { books: false });
    const p = lossPresses(w);
    const chooseTaxAccount = await taxed(w, TAX);
    const customer = await w.party('Hillside Works');
    await t.test(
      'no entry for the cost, the invoice all the same',
      async () => {
        const h = await handedOver(w, s, customer, s.p1, -3, 4);
        assert.equal(await s.pieces(), '2/1');
        assert.match(
          (await p.refused(h.id, day(-1))) ?? '',
          /No account is set up for the tax ca\.gst/u,
        );
        await chooseTaxAccount();
        const { figures } = await p.read(h.id, day(-1));
        // Rent and price each at the tax code of the rent: 5% of 300 and 2000.
        assert.deepEqual(
          figures.lines.map(({ amount }) => amount),
          ['300.00', '2000.00'],
        );
        assert.equal(figures.total, '2415.00');
        assert.ok(figures.stock);
        const done = await p.report(h.id, day(-1));
        const { '4000': income, '1100': owed, ...rest } = await ledger(w);
        assert.deepEqual([owed, income], ['2415.00', '-2300.00']);
        assert.deepEqual(Object.values(rest), ['-115.00']);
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
