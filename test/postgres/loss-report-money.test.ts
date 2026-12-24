// postgres-suite: postgres-357 (estimate 480 s)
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
  arrived,
  closeBooks,
  credited,
  day,
  field,
  followByNumber,
  handedOver,
  ledger,
  lossCompany,
  lossPage,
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
      assert.match(said ?? '', /is empty on P-1/u);
      await w.edit(PUMP, s.p1, { replacement_price: '0' });
      const { figures } = await p.read(h.id, day(0));
      assert.equal(figures.price, '0.00');
      await present(w);
      await h.back();
    });
    await t.test(
      'a payment or a credit on the invoice holds the undo',
      async () => {
        const h = await handedOver(w, one, customer, one.p2, -3, 4);
        const done = await p.report(h.id, day(-1));
        await paid(w, customer, done.invoiceId, '50');
        assert.match(
          (await p.undoRefused(h.id, done.lossId)) ?? '',
          /cannot be undone: \S+ \(CAD 50\.00\) is used on HI-\d+\. Take it off/u,
        );
        const k = await handedOver(w, one, customer, one.p3, -3, 4);
        const lost = await p.report(k.id, day(-1));
        const [first] = await lines(lost.invoiceId);
        await credited(w, customer, lost.invoiceId, first!.id, '20');
        assert.match(
          (await p.undoRefused(k.id, lost.lossId)) ?? '',
          /cannot be undone: HC-000001 credits CAD 20\.00 of HI-/u,
        );
      },
    );
    await t.test(
      'a figure that moved after it was read is read again',
      async () => {
        const h = await handedOver(w, s, customer, s.p2, -2, 4);
        const read = await p.read(h.id, day(-1));
        const before = await ledger(w);
        await w.edit(PUMP, s.p2, { replacement_price: '2500' });
        const pressed = await p.again(
          h.id,
          day(-1),
          read.confirmation,
          randomUUID(),
        );
        assert.match(
          (pressed.kind === 'refused' && pressed.message) || '',
          /Something changed since you read it/u,
        );
        assert.deepEqual(await ledger(w), before);
        await w.edit(PUMP, s.p2, { replacement_price: '2000' });
        await present(w);
        await h.back();
      },
    );
    await t.test(
      'closed books refuse the press and the undo in words',
      async () => {
        const h = await handedOver(w, two, customer, two.p1, -2, 4);
        await closeBooks(w, day(0));
        assert.match(
          (await p.refused(h.id, day(-1))) ?? '',
          /^Nothing was done\. The books are closed through/u,
        );
        await closeBooks(w, null);
        const done = await p.report(h.id, day(-1));
        await closeBooks(w, day(0));
        assert.match(
          (await p.undoRefused(h.id, done.lossId)) ?? '',
          /^Nothing was undone\. The books are closed through/u,
        );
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
      assert.equal(all.filter(({ kind }) => kind === 'done').length, 1);
      const after = await ledger(w);
      assert.equal(Number(after['5000']) - Number(before['5000'] ?? 0), 1250);
    });
    await t.test('a pump that came by an exchange', async () => {
      const h = await handedOver(w, two, customer, two.p3, -4, 4);
      await present(w);
      await w.edit(PUMP, s.p3, { replacement_price: '3000' });
      await h.exchange(s.p3);
      // The first pump was out by then, but not this one.
      assert.match(
        (await p.refused(h.id, day(-1))) ?? '',
        /handed over on .* cannot have been lost before/u,
      );
      const { figures } = await p.read(h.id, day(0));
      assert.equal(figures.unit, 'P-3');
      assert.equal(figures.price, '3000.00');
    });
    await t.test(
      'pumps bought at two prices: it comes back at the cost it left at',
      async () => {
        const mixed = await lossCompany(w, { code: '-E' });
        await arrived(w, mixed.item, mixed.depot, day(-6, '10:00'), '1600.00');
        const h = await handedOver(w, mixed, customer, mixed.p1, -3, 3);
        const before = await ledger(w);
        const cost = async () => {
          const { figures } = await p.read(h.id, day(-1));
          return /CAD -(\d+\.\d\d)/u.exec(
            JSON.stringify(figures.stock?.rows),
          )?.[1];
        };
        const first = await cost();
        const done = await p.report(h.id, day(-1));
        const lost = await ledger(w);
        assert.equal(
          (Number(lost['5000']) - Number(before['5000'] ?? 0)).toFixed(2),
          first,
        );
        await p.undo(h.id, done.lossId);
        assert.deepEqual(await ledger(w), before);
        assert.equal(await cost(), first);
      },
    );
    await t.test(
      'a pump followed by its number leaves and comes back under it',
      async () => {
        await followByNumber(w);
        const own = await lossCompany(w, {
          code: '-N',
          numbers: ['P-1-N', 'P-2-N', 'P-3-N'],
        });
        const h = await handedOver(w, own, customer, own.p2, -2, 3);
        const before = await ledger(w);
        const done = await p.report(h.id, day(-1));
        assert.match(JSON.stringify(done.figures.stock?.rows), /P-2-N/u);
        assert.equal(await own.pieces(), '2/0');
        await p.undo(h.id, done.lossId);
        assert.deepEqual(await ledger(w), before);
        assert.equal(await own.pieces(), '2/1');
        await present(w);
        await h.refresh();
        await h.back();
        assert.equal(await own.pieces(), '3/0');
      },
    );
    await t.test('lost today: a minute later the yes stands', async () => {
      const h = await handedOver(w, one, customer, one.p1, -2, 3);
      const { figures, confirmation } = await p.read(h.id, day(0));
      // Lost today: until the moment it is read, as a Return pressed now. A
      // minute later the yes stands, and bills what was read.
      assert.match(
        await lossPage(w, h.id, day(0)),
        new RegExp(
          `Rent is charged until ${day(0)} \\d\\d:\\d\\d \\(.+\\), as with a Return pressed now\\.`,
          'u',
        ),
      );
      assert.match(
        await lossPage(w, h.id, day(-1)),
        new RegExp(`Rent is charged until the end of ${day(-1)} \\(`, 'u'),
      );
      await w.pool.query(
        "UPDATE public.booking_test_clock SET instant=instant+interval '2 minutes'",
      );
      const done = await p.again(h.id, day(0), confirmation, randomUUID());
      assert.ok(done.kind === 'done', JSON.stringify(done));
      assert.deepEqual(
        await h.amounts(),
        figures.lines
          .filter(({ kind }) => kind === 'charge')
          .map(({ amount }) => amount),
      );
      await p.undo(h.id, done.lossId);
    });
  });
});
