// postgres-suite: postgres-364 (estimate 400 s)
/**
 * LOST-UNIT-1A: a least amount that an invoice from before the loss already
 * holds, although its period had ended by then. It is billed too much and is
 * named; the page never says that such a minimum is not charged. Hires and pumps
 * are a test case only.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import {
  INVOICE,
  WEEKLY_LEAST_STEPS,
  day,
  handedOver,
  ledger,
  lossCompany,
  lossPage,
  lossPresses,
} from '../helpers/loss-report-world.js';
import { withProofWorld } from '../helpers/proof-world.js';

test('a loss after a least amount was billed', async (t) => {
  await withProofWorld('loss-least', WEEKLY_LEAST_STEPS, async (w) => {
    const s = await lossCompany(w, { moves: false });
    const p = lossPresses(w);
    const customer = await w.party('Hillside Works');
    /** Out eleven days ago; the first seven days were billed with the price of
     * fourteen. */
    const billed = async (unit: string) => {
      const h = await handedOver(w, s, customer, unit, -11, 20);
      assert.equal(await h.generate(), 'succeeded');
      assert.deepEqual(await h.amounts(), ['1000.00']);
      const [charge] = await w.charges(h.id);
      return { h, invoice: charge!.invoice };
    };
    const issued = async (unit: string) => {
      const { h, invoice } = await billed(unit);
      assert.equal(await w.issue(INVOICE, invoice, day(0)), 'succeeded');
      return h;
    };
    const kinds = (figures: Awaited<ReturnType<typeof p.read>>['figures']) =>
      figures.lines.map(({ kind, amount }) => [kind, amount]);
    await t.test(
      'the bill of a week that had ended holds 300.00 too much',
      async () => {
        const h = await issued(s.p1);
        const before = await ledger(w);
        const { figures } = await p.read(h.id, day(-3));
        assert.deepEqual(kinds(figures), [['price', '2000.00']]);
        const number = figures.tooMuch?.invoices.join() ?? 'none is named';
        assert.match(number, /^HI-\d+$/u);
        assert.match(
          figures.tooMuch!.words.join(' '),
          new RegExp(
            `costs CAD 700\\.00.*CAD 300\\.00 too much: give a credit .* on ${number}`,
            'u',
          ),
        );
        assert.equal(figures.minimumLeft, null);
        const page = await lossPage(w, h.id, day(-3));
        assert.match(
          page,
          new RegExp(`${number} already bills more than the rent until`, 'u'),
        );
        assert.match(page, /CAD 300\.00 too much/u);
        assert.doesNotMatch(page, /is not charged/u);
        const done = await p.report(h.id, day(-3));
        assert.match(await h.page(), /CAD 300\.00 too much/u);
        await p.undo(h.id, done.lossId);
        assert.deepEqual(await ledger(w), before);
      },
    );
    await t.test(
      'lost inside that week, one sum says all that is too much',
      async () => {
        const h = await issued(s.p2);
        const { figures } = await p.read(h.id, day(-9));
        assert.match(
          figures.tooMuch!.words.join(' '),
          /costs CAD 300\.00.*CAD 700\.00 too much/u,
        );
        assert.equal(figures.minimumLeft, null);
      },
    );
    await t.test('on a draft, the minimum is not charged', async () => {
      const { h } = await billed(s.p3);
      const { figures } = await p.read(h.id, day(-3));
      assert.deepEqual(kinds(figures).at(-1), ['price', '2000.00']);
      assert.equal(figures.total, '2700.00');
      assert.equal(figures.tooMuch, null);
      assert.equal(figures.minimumLeft, '300.00');
      assert.match(
        await lossPage(w, h.id, day(-3)),
        /it would add CAD 300\.00\. .* that is not charged/u,
      );
    });
  });
});
