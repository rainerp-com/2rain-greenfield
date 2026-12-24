// postgres-suite: postgres-364 (estimate 300 s)
/**
 * LOST-UNIT-1A: hires billed in advance, for every seven days that open. Of the
 * seven days the loss cuts short only the part until it is owed. What an issued
 * invoice bills past it is named with its amount and not netted. Hires and pumps
 * are a test case only.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import {
  AHEAD_STEPS,
  INVOICE,
  day,
  handedOver,
  ledger,
  lossCompany,
  lossPresses,
  present,
} from '../helpers/loss-report-world.js';
import { publishedEarlier } from '../helpers/hire-invoices.js';
import { withProofWorld } from '../helpers/proof-world.js';

test('a loss on a hire billed in advance', async (t) => {
  await withProofWorld('loss-ahead', AHEAD_STEPS, async (w) => {
    const s = await lossCompany(w, { moves: false });
    const p = lossPresses(w);
    const customer = await w.party('Hillside Works');
    const amounts = (figures: Awaited<ReturnType<typeof p.read>>['figures']) =>
      figures.lines.map(({ kind, amount }) => [kind, amount]);
    await t.test('on a draft: billed until the loss', async () => {
      const h = await handedOver(w, s, customer, s.p1, -10, 10);
      assert.equal(await h.generate(), 'succeeded');
      assert.deepEqual(await h.amounts(), ['1000.00']);
      const before = await ledger(w);
      const { figures } = await p.read(h.id, day(-8));
      assert.deepEqual(amounts(figures), [
        ['charge', '300.00'],
        ['price', '2000.00'],
      ]);
      assert.equal(figures.tooMuch, null);
      const done = await p.report(h.id, day(-8));
      assert.equal(await h.generate(), 'succeeded');
      assert.deepEqual(await h.amounts(), ['300.00']);
      await p.undo(h.id, done.lossId);
      assert.deepEqual(await ledger(w), before);
      assert.equal(await h.generate(), 'succeeded');
      assert.deepEqual(await h.amounts(), ['1000.00']);
    });
    await t.test('on an issued invoice: named, never netted', async () => {
      await publishedEarlier(w);
      // The first seven days, billed as they opened and over by today.
      await w.clock(day(-11, '10:00'));
      const h = await s.booked(
        customer,
        s.p2,
        day(-10, '09:00'),
        day(10, '09:00'),
      );
      await w.clock(day(-10, '09:00'));
      await h.out();
      await w.clock(day(-9, '10:00'));
      assert.equal(await h.generate(), 'succeeded');
      assert.deepEqual(await h.amounts(), ['500.00']);
      await present(w);
      const [charge] = await w.charges(h.id);
      assert.equal(
        await w.issue(INVOICE, charge!.invoice, day(0)),
        'succeeded',
      );
      const { figures } = await p.read(h.id, day(-8));
      assert.deepEqual(amounts(figures), [['price', '2000.00']]);
      assert.match(figures.tooMuch!.invoices.join(), /^HI-\d+$/u);
      assert.match(figures.tooMuch!.words.join(' '), /CAD 200\.00 too much/u);
      const done = await p.report(h.id, day(-8));
      await p.undo(h.id, done.lossId);
    });
  });
});
