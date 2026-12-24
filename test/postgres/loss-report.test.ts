/**
 * LOST-UNIT-1A: "Report lost" on a company that keeps stock in its books. One
 * press ends the hire on the loss date, takes the pump out of stock at its cost
 * and issues one invoice with the rent still owed and the replacement price; the
 * undo puts every one of them back. Hires and pumps are a test case only.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import { randomUUID } from 'node:crypto';
import {
  HIRE,
  INVOICE,
  LOSS_STEPS,
  PUMP,
  day,
  field,
  handedOver,
  ledger,
  lossCompany,
  lossPresses,
  present,
} from '../helpers/loss-report-world.js';
import { refusal } from '../helpers/proof-hire-stock.js';
import { withProofWorld } from '../helpers/proof-world.js';

test('a hired pump is reported lost and the report is undone, to the cent', async (t) => {
  await withProofWorld('loss-report', LOSS_STEPS, async (w) => {
    const s = await lossCompany(w);
    const p = lossPresses(w);
    const hillside = await w.party('Hillside Works');
    const birch = await w.party('Birch Farm');
    /** Everything one press may change, for the whole company. */
    const all = async () => ({
      ledger: await ledger(w),
      pieces: await s.pieces(),
    });
    const values = async (type: string, id: string) =>
      (await w.world.read(type, id)).values;

    const other = await handedOver(w, s, birch, s.p2, -4, 6);
    const h = await handedOver(w, s, hillside, s.p1, -5, 3);
    const later = await s.booked(
      birch,
      s.p1,
      day(10, '09:00'),
      day(12, '09:00'),
    );
    const before = await all();
    assert.equal(before.pieces, '1/2');

    await t.test(
      'the figures are read first, and reading changes nothing',
      async () => {
        const { figures } = await p.read(h.id, day(-1));
        assert.deepEqual(
          figures.lines.map(({ kind, amount }) => [kind, amount]),
          [
            ['charge', '500.00'],
            ['price', '2000.00'],
          ],
        );
        assert.equal(figures.total, '2500.00');
        assert.match(JSON.stringify(figures.stock?.rows), /CAD -1250\.00/u);
        assert.deepEqual(
          figures.later.map(({ recordId }) => recordId),
          [later.id],
        );
        assert.deepEqual(await all(), before);
        assert.deepEqual(await h.amounts(), []);
      },
    );
    await t.test('a date that cannot be is refused in words', async () => {
      assert.match((await p.refused(h.id, day(1))) ?? '', /in the future/u);
      assert.match(
        (await p.refused(h.id, day(-6))) ?? '',
        /handed over on .* cannot have been lost before/u,
      );
    });

    const key = randomUUID();
    const done = await p.report(h.id, day(-1), key);
    await t.test('all three are done, and nobody else is touched', async () => {
      assert.deepEqual(await all(), {
        ledger: {
          '1100': '2500.00',
          '1200': '2500.00',
          '2400': '-3750.00',
          '4000': '-2500.00',
          '5000': '1250.00',
        },
        pieces: '1/1',
      });
      assert.deepEqual(await h.amounts(), ['500.00']);
      assert.deepEqual(await other.amounts(), []);
      const invoice = await values(INVOICE, done.invoiceId);
      assert.equal(invoice[field(`${INVOICE}_document_date`)], day(0));
      assert.equal(await w.state(INVOICE, done.invoiceId), 'open');
      assert.equal((await w.linesOf(INVOICE, done.invoiceId)).length, 2);
    });
    await t.test('the same press again makes nothing twice', async () => {
      const now = await all();
      const { confirmation } = { confirmation: { digest: '', token: '' } };
      const again = await p.again(h.id, day(-1), confirmation, key);
      assert.equal(again.kind === 'done' && again.lossId, done.lossId);
      assert.match(
        (await p.refused(h.id, day(-1))) ?? '',
        /No unit of this record is out/u,
      );
      console.log('generate again', await h.generate());
      assert.deepEqual(await h.amounts(), ['500.00']);
      assert.deepEqual(await all(), now);
    });
    await t.test('the hire is over and the pump is not to be had', async () => {
      console.log('back', await refusal(h.back()));
      console.log('exchange', await refusal(h.exchange(s.p3)));
      console.log(
        'book',
        await refusal(
          s.booked(birch, s.p1, day(20, '09:00'), day(21, '09:00')),
        ),
      );
      console.log(
        'page unit',
        (await w.page(PUMP, s.p1)).match(/.{60}[Ll]ost.{160}/gu),
      );
      console.log(
        'page hire',
        (await w.page(HIRE, h.id)).match(/.{60}[Ll]ost.{160}/gu),
      );
      console.log(
        'page later',
        (await w.page(HIRE, later.id)).match(/.{60}[Ll]ost.{160}/gu),
      );
    });
    await t.test('the undo puts everything back', async () => {
      await p.undo(h.id, done.lossId);
      assert.deepEqual(await all(), before);
      assert.equal(await w.state(INVOICE, done.invoiceId), 'void');
      assert.deepEqual(await h.amounts(), []);
      console.log('undo twice', await p.undoRefused(h.id, done.lossId));
      // The hire goes on: it can be reported again, and returned.
      const { figures } = await p.read(h.id, day(-1));
      assert.equal(figures.total, '2500.00');
      assert.match(JSON.stringify(figures.stock?.rows), /CAD -1250\.00/u);
      await present(w);
      await h.refresh();
      await h.back();
      assert.equal(await s.pieces(), '2/1');
      assert.equal(await h.generate(), 'succeeded');
      console.log('after return', await h.amounts());
      assert.equal(
        await later.out().then(
          () => 'x',
          (e: Error) => e.message,
        ),
        'x',
      );
    });
  });
});
