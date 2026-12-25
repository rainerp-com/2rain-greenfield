// postgres-suite: postgres-363 (estimate 440 s)
/**
 * LOST-UNIT-1A: hires billed by the dates agreed on them, not by hand-over and
 * return. Nothing of such a rule moves with a loss, so a draft made before it
 * must be known stale: rent past the loss is not issued, and its undo bills it
 * again. A minimum does not run past the loss. Hires and pumps are a test case only.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import {
  DATES_STEPS,
  INVOICE,
  day,
  handedOver,
  handedOverApart,
  ledger,
  lossCompany,
  lossPage,
  lossPresses,
} from '../helpers/loss-report-world.js';
import { withProofWorld } from '../helpers/proof-world.js';

test('a loss on a hire billed by its agreed dates', async (t) => {
  await withProofWorld('loss-dates', DATES_STEPS, async (w) => {
    const s = await lossCompany(w, { moves: false });
    const p = lossPresses(w);
    const customer = await w.party('Hillside Works');
    /** What is on its draft before the loss, billed and undone. */
    const drafted = async (
      unit: string,
      [from, to, lost]: readonly [number, number, number],
      [whole, until, left]: readonly [string, string, string],
    ) => {
      const h = await handedOver(w, s, customer, unit, from, to);
      assert.equal(await h.generate(), 'succeeded');
      assert.deepEqual(await h.amounts(), [whole]);
      const before = await ledger(w);
      const { figures } = await p.read(h.id, day(lost));
      assert.deepEqual(
        figures.lines.map(({ kind, amount }) => [kind, amount]),
        [
          ['charge', until],
          ['price', '2000.00'],
        ],
      );
      assert.equal(figures.tooMuch, null);
      assert.equal(figures.minimumLeft, left);
      const done = await p.report(h.id, day(lost));
      assert.deepEqual(await h.amounts(), [until]);
      assert.equal(await h.generate(), 'succeeded');
      assert.deepEqual(await h.amounts(), [until]);
      await p.undo(h.id, done.lossId);
      assert.deepEqual(await ledger(w), before);
      assert.equal(await h.generate(), 'succeeded');
      assert.deepEqual(await h.amounts(), [whole]);
    };
    await t.test('a draft past the loss is drafted again', () =>
      drafted(s.p1, [-15, -5, -13], ['800.00', '300.00', '200.00']),
    );
    await t.test('a minimum counts again after the undo', () =>
      drafted(s.p2, [-10, -7, -9], ['500.00', '200.00', '300.00']),
    );
    await t.test(
      'lost before the agreed start: reported, with no rent',
      async () => {
        const h = await handedOverApart(w, s, customer, s.p3, [-12, -9, -5]);
        assert.equal(await h.generate(), 'succeeded');
        assert.deepEqual(await h.amounts(), ['500.00']);
        const before = await ledger(w);
        const { figures } = await p.read(h.id, day(-11));
        assert.deepEqual(
          figures.lines.map(({ kind, amount }) => [kind, amount]),
          [['price', '2000.00']],
        );
        assert.equal(figures.total, '2000.00');
        assert.equal(figures.noRent, true);
        assert.equal(figures.tooMuch, null);
        assert.equal(figures.minimumLeft, null);
        assert.match(
          await lossPage(w, h.id, day(-11)),
          /No rent is owed until then/u,
        );
        const done = await p.report(h.id, day(-11));
        assert.deepEqual(await h.amounts(), []);
        assert.equal(await h.generate(), 'succeeded');
        assert.deepEqual(await h.amounts(), []);
        await p.undo(h.id, done.lossId);
        assert.deepEqual(await ledger(w), before);
        assert.equal(await h.generate(), 'succeeded');
        assert.deepEqual(await h.amounts(), ['500.00']);
        // The same rent on an issued invoice: all of it is too much.
        const [charge] = await w.charges(h.id);
        assert.equal(
          await w.issue(INVOICE, charge!.invoice, day(0)),
          'succeeded',
        );
        const told = (await p.read(h.id, day(-11))).figures;
        assert.match(told.tooMuch!.invoices.join(), /^HI-\d+$/u);
        assert.match(
          told.tooMuch!.words.join(' '),
          /costs CAD 0\.00.*CAD 500\.00 too much/u,
        );
        assert.equal(told.total, '2000.00');
      },
    );
  });
});
