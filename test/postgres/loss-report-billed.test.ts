// postgres-suite: postgres-359 (estimate 440 s)
/**
 * LOST-UNIT-1A: rent billed every week before anybody knew of the loss. What is
 * on a draft is billed once; what is on an issued invoice past the loss is named
 * with its amount and left for a person to credit; and a credit given for it
 * holds the undo. Hires and pumps are a test case only.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import {
  HIRE,
  INVOICE,
  PUMP,
  WEEKLY_STEPS,
  corrected,
  credited,
  day,
  field,
  handedOver,
  heldFor,
  ledger,
  lossCompany,
  lossPage,
  lossPresses,
  present,
} from '../helpers/loss-report-world.js';
import { refusal } from '../helpers/proof-hire-stock.js';
import { at, withProofWorld } from '../helpers/proof-world.js';

test('rent billed before the loss was known', async (t) => {
  await withProofWorld('loss-billed', WEEKLY_STEPS, async (w) => {
    const s = await lossCompany(w, { moves: false });
    const p = lossPresses(w);
    const customer = await w.party('Hillside Works');
    const lines = async (invoice: string) =>
      (await w.linesOf(INVOICE, invoice)).map(({ recordId, values }) => ({
        id: recordId,
        amount: String(values[field(`${INVOICE}_lines_amount`)]),
      }));
    await t.test('on a draft: taken over, billed once', async () => {
      const h = await handedOver(w, s, customer, s.p1, -20, 20);
      assert.equal(await h.generate(), 'succeeded');
      const [week] = await w.charges(h.id);
      const before = await ledger(w);
      const { figures } = await p.read(h.id, day(-10));
      assert.deepEqual(
        figures.lines.map(({ kind, amount }) => [kind, amount]),
        [
          ['charge', '500.00'],
          ['charge', '400.00'],
          ['price', '2000.00'],
        ],
      );
      assert.equal(figures.tooMuch, null);
      const done = await p.report(h.id, day(-10));
      assert.equal(done.invoiceId, week!.invoice);
      assert.deepEqual(await h.amounts(), ['500.00', '400.00']);
      assert.equal(await h.generate(), 'succeeded');
      assert.deepEqual(await h.amounts(), ['500.00', '400.00']);
      await p.undo(h.id, done.lossId);
      assert.deepEqual(await ledger(w), before);
      assert.equal(await h.generate(), 'succeeded');
      assert.deepEqual(await h.amounts(), ['500.00']);
    });
    await t.test('on an issued invoice: named, never netted', async () => {
      const h = await handedOver(w, s, customer, s.p2, -20, 20);
      await h.generate();
      const [charge] = await w.charges(h.id);
      assert.equal(
        await w.issue(INVOICE, charge!.invoice, day(0)),
        'succeeded',
      );
      const { figures } = await p.read(h.id, day(-18));
      assert.deepEqual(
        figures.lines.map(({ kind }) => kind),
        ['price'],
      );
      assert.equal(figures.total, '2000.00');
      const number = figures.tooMuch!.invoices.join();
      assert.match(number, /^HI-\d+$/u);
      assert.match(
        figures.tooMuch!.words.join(' '),
        new RegExp(`CAD 200\\.00 too much: give a credit .* on ${number}`, 'u'),
      );
      const done = await p.report(h.id, day(-18));
      assert.match(await h.page(), /CAD 200\.00 too much/u);
      const [bill] = await lines(charge!.invoice);
      await credited(w, customer, charge!.invoice, bill!.id, '200');
      assert.match(
        (await p.undoRefused(h.id, done.lossId)) ?? '',
        /cannot be undone: HC-000001 credits CAD 200\.00 of this record since/u,
      );
    });
    await t.test(
      'a hand-over is not put right while the report stands, and a deposit stays',
      async () => {
        const h = await handedOver(w, s, customer, s.p3, -9, 5);
        await heldFor(w, customer, h.id, '300');
        const text = await lossPage(w, h.id, day(-2));
        assert.match(text, /held for this record and owed back: CAD 300\.00/u);
        const done = await p.report(h.id, day(-2));
        for (const what of [
          { takeBack: true as const },
          { end: new Date(at(day(-3, '09:00'))).toISOString() },
        ])
          assert.match(
            await refusal(corrected(w, h.id, what)),
            /booking\.reportedLost/u,
          );
        await p.undo(h.id, done.lossId);
        await h.refresh();
        assert.ok(h.booking());
      },
    );
    await t.test(
      'a booking that began before the press is a later one',
      async () => {
        const birch = await w.party('Birch Farm');
        const unit = await s.pump('P-7');
        await w.edit(PUMP, unit, { replacement_price: '2000' });
        const span = [
          customer,
          unit,
          day(-5, '09:00'),
          day(-2, '09:00'),
        ] as const;
        await w.clock(day(-6, '10:00'));
        const h = await s.booked(...span);
        const waiting = await s.booked(
          birch,
          unit,
          day(-1, '09:00'),
          day(2, '09:00'),
        );
        await w.clock(day(-5, '09:00'));
        await h.out();
        await present(w);
        const { figures } = await p.read(h.id, day(-3));
        assert.deepEqual(
          figures.later.map(({ recordId }) => recordId),
          [waiting.id],
        );
        const done = await p.report(h.id, day(-3));
        assert.match(await w.page(HIRE, waiting.id), /Needs another unit\./u);
        // Its time has begun, and it does not stand in the way of the undo.
        await p.undo(h.id, done.lossId);
        assert.match(await w.page(HIRE, h.id), /What this record has now P-7/u);
        assert.doesNotMatch(
          await w.page(HIRE, waiting.id),
          /Needs another unit/u,
        );
      },
    );
  });
});
