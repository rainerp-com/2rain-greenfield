// postgres-suite: postgres-360 (estimate 380 s)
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
  deskKey,
  handedOver,
  ledger,
  lossCompany,
  lossPage,
  lossPresses,
  people,
} from '../helpers/loss-report-world.js';
import { withProofWorld } from '../helpers/proof-world.js';

test('a loss where hand-overs move no stock, priced until the agreed end', async (t) => {
  await withProofWorld('loss-plain', PLAIN_STEPS, async (w) => {
    const s = await lossCompany(w, { moves: false });
    const give = await people(w);
    const p = lossPresses(w, 'buyer');
    await give([], deskKey(w.authored()));
    const customer = await w.party('Hillside Works');
    await t.test(
      'the owner lets one role press it, and nobody else does',
      async () => {
        const h = await handedOver(w, s, customer, s.p3, -2, 5);
        const outside = await lossPresses(w).refused(h.id, day(-1));
        assert.match(outside ?? '', /you are not in that role/u);
        // Before five days have even passed: two days are billed, no more later.
        const { figures } = await p.read(h.id, day(-1));
        assert.deepEqual(
          figures.lines.map(({ amount }) => amount),
          ['200.00', '2000.00'],
        );
        assert.equal(figures.minimumLeft, '300.00');
      },
    );
    await t.test('the rent stops at the loss, weeks back', async () => {
      const h = await handedOver(w, s, customer, s.p1, -25, 10);
      const before = await ledger(w);
      const { figures } = await p.read(h.id, day(-24));
      assert.deepEqual(
        figures.lines.map(({ kind, amount }) => [kind, amount]),
        [
          ['charge', '200.00'],
          ['price', '2000.00'],
        ],
      );
      // Five days at least would be 500.00: the loss came before that.
      assert.equal(figures.minimumLeft, '300.00');
      assert.match(
        await lossPage(w, h.id, day(-24), 'buyer'),
        /minimum that was not reached: it would add CAD 300\.00/u,
      );
      assert.match(figures.stock?.place ?? '', /^Depot/u);
      assert.equal(await s.pieces(), '3/0');
      const done = await p.report(h.id, day(-24));
      assert.equal(await s.pieces(), '2/0');
      assert.equal(await h.generate(), 'succeeded');
      assert.deepEqual(await h.amounts(), ['200.00']);
      assert.equal((await ledger(w))['5000'], '1250.00');
      await p.undo(h.id, done.lossId);
      assert.deepEqual(await ledger(w), before);
      assert.equal(await s.pieces(), '3/0');
    });
    await t.test('a pump that is no stock leaves none', async () => {
      const item = await w.create('item', {
        sku: 'OLD',
        name: 'Old one',
        base_unit: 'EA',
      });
      const own = await w.create(
        PUMP,
        { name: 'Old one' },
        { stock_item: item, kept_at: s.depot },
      );
      await w.edit(PUMP, own, { replacement_price: '750' });
      const h = await handedOver(w, s, customer, own, -3, 2);
      const before = await ledger(w);
      const { figures } = await p.read(h.id, day(-1));
      assert.equal(figures.stock, null);
      const done = await p.report(h.id, day(-1));
      const after = await ledger(w);
      assert.equal(after['5000'], before['5000']);
      assert.equal(after['1200'], before['1200']);
      await p.undo(h.id, done.lossId);
      assert.deepEqual(await ledger(w), before);
    });
  });
});
