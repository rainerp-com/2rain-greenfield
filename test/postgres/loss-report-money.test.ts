/**
 * LOST-UNIT-1A: what can stand between a loss report and its money: rent already
 * billed, a draft of it, an empty price, closed books, a payment, a credit note,
 * an exchange, and two people at once. Hires and pumps are a test case only.
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';

import {
  INVOICE,
  LOSS_STEPS,
  PUMP,
  closeBooks,
  credited,
  day,
  field,
  handedOver,
  ledger,
  lossCompany,
  lossPresses,
  paid,
  present,
} from '../helpers/loss-report-world.js';
import { withProofWorld } from '../helpers/proof-world.js';

test('a loss report and the money around it', async (t) => {
  await withProofWorld('loss-money', LOSS_STEPS, async (w) => {
    const s = await lossCompany(w);
    const p = lossPresses(w);
    const customer = await w.party('Hillside Works');
    const one = await lossCompany(w, { code: '-B' });
    const two = await lossCompany(w, { code: '-C' });
    const lines = async (invoice: string) =>
      (await w.linesOf(INVOICE, invoice)).map(({ recordId, values }) => ({
        id: recordId,
        amount: String(values[field(`${INVOICE}_lines_amount`)]),
      }));

    await t.test('an empty price is refused, and 0 is a price', async () => {
      const h = await handedOver(w, s, customer, s.p1, -2, 3);
      await w.edit(PUMP, s.p1, { replacement_price: null });
      const said = await p.refused(h.id, day(0));
      console.log('EMPTY', said);
      assert.match(said ?? '', /is empty on P-1/u);
      await w.edit(PUMP, s.p1, { replacement_price: '0' });
      const { figures } = await p.read(h.id, day(0));
      console.log('ZERO', figures.lines, figures.total);
      assert.equal(figures.price, '0.00');
      await present(w);
      await h.back();
    });
    await t.test(
      'a payment or a credit on the invoice holds the undo',
      async () => {
        const h = await handedOver(w, one, customer, one.p2, -3, 4);
        const done = await p.report(h.id, day(-1));
        const receipt = await paid(w, customer, done.invoiceId, '50');
        console.log(
          'UNDO PAID',
          receipt,
          await p.undoRefused(h.id, done.lossId),
        );
        const k = await handedOver(w, one, customer, one.p3, -3, 4);
        const lost = await p.report(k.id, day(-1));
        const [first] = await lines(lost.invoiceId);
        await credited(w, customer, lost.invoiceId, first!.id, '20');
        console.log('UNDO CREDIT', await p.undoRefused(k.id, lost.lossId));
      },
    );
    await t.test(
      'closed books refuse the press and the undo in words',
      async () => {
        const h = await handedOver(w, two, customer, two.p1, -2, 4);
        await closeBooks(w, day(0));
        console.log('CLOSED', await p.refused(h.id, day(-1)));
        await closeBooks(w, null);
        const done = await p.report(h.id, day(-1));
        await closeBooks(w, day(0));
        console.log('CLOSED UNDO', await p.undoRefused(h.id, done.lossId));
        await closeBooks(w, null);
        await p.undo(h.id, done.lossId);
      },
    );
    await t.test('two people at once report it once', async () => {
      const h = await handedOver(w, two, customer, two.p2, -2, 4);
      const read = await p.read(h.id, day(-1));
      const before = await ledger(w);
      const all = await Promise.all(
        [randomUUID(), randomUUID()].map((key) =>
          p.again(h.id, day(-1), read.confirmation, key),
        ),
      );
      console.log(
        'TWO',
        all.map((a) => (a.kind === 'done' ? 'done' : a.message)),
      );
      assert.equal(all.filter(({ kind }) => kind === 'done').length, 1);
      const after = await ledger(w);
      assert.equal(Number(after['5000']) - Number(before['5000'] ?? 0), 1250);
    });
    await t.test('a pump that came by an exchange', async () => {
      const h = await handedOver(w, two, customer, two.p3, -4, 4);
      await present(w);
      await w.edit(PUMP, s.p3, { replacement_price: '3000' });
      await h.exchange(s.p3);
      console.log('DATE', await p.refused(h.id, day(-1)));
      const { figures } = await p.read(h.id, day(0));
      console.log(figures.unit, figures.lines);
    });
  });
});
