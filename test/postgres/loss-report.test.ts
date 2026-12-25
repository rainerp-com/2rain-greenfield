// postgres-suite: postgres-356 (estimate 400 s)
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
  LINES,
  LOSS_STEPS,
  PUMP,
  day,
  field,
  halfReport,
  handedOver,
  ledger,
  lossCompany,
  lossPresses,
  present,
} from '../helpers/loss-report-world.js';
import { refusal } from '../helpers/proof-hire-stock.js';
import { relation, withProofWorld } from '../helpers/proof-world.js';
import { COMPANY } from '../agent/agent-world.js';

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

    await t.test('no other door adds a line to an agreed hire', async () => {
      const line = {
        recordId: randomUUID(),
        legalEntityId: COMPANY,
        values: {
          [field(`${LINES}_quantity`)]: '1',
          [field(`${LINES}_line_number`)]: '1',
        },
        relations: {
          [relation(`${LINES}_parent`)]: h.id,
          [relation(`${LINES}_item`)]: s.item,
          [relation(`${LINES}_place`)]: s.out,
        },
      };
      assert.match(
        await w.tried(`${LINES}_create`, line),
        /precondition|PRECONDITION/u,
        'the lines of an agreed hire are open to anybody',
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
      const again = await p.again(
        h.id,
        day(-1),
        { digest: '', token: '' },
        key,
      );
      assert.equal(again.kind === 'done' && again.lossId, done.lossId);
      assert.match(
        (await p.refused(h.id, day(-1))) ?? '',
        /No unit of this record is out/u,
      );
      assert.equal(await h.generate(), 'succeeded');
      assert.deepEqual(await h.amounts(), ['500.00']);
      assert.deepEqual(await all(), now);
    });
    await t.test('the hire is over and the pump is not to be had', async () => {
      assert.match(await refusal(h.back()), /booking\.closed/u);
      assert.match(await refusal(h.exchange(s.p3)), /booking\.closed/u);
      assert.match(
        await refusal(
          s.booked(birch, s.p1, day(20, '09:00'), day(21, '09:00')),
        ),
        /booking\.(?:resourceBlocked|unitLost)/u,
      );
      await w.clock(day(10, '09:30'));
      assert.match(
        await refusal(later.out()),
        /booking\.(?:resourceBlocked|unitLost)/u,
        'a lost pump was handed out',
      );
      await present(w);
      const unit = await w.page(PUMP, s.p1);
      assert.match(unit, /Lost since .* It cannot be booked or handed out/u);
      assert.match(unit, /Booked later, needs another unit/u);
      assert.match(await w.page(HIRE, h.id), /P-1 was reported lost/u);
      assert.match(await w.page(HIRE, later.id), /Needs another unit\./u);
    });
    await t.test('what a later booking was given meanwhile stays', async () => {
      const moved = await s.booked(
        birch,
        s.p3,
        day(14, '09:00'),
        day(15, '09:00'),
      );
      await later.refresh();
      await later.cancel();
      assert.doesNotMatch(await w.page(HIRE, later.id), /Needs another unit/u);
      void moved;
    });
    await t.test(
      'the undo puts everything back at exactly its cost',
      async () => {
        await p.undo(h.id, done.lossId);
        assert.deepEqual(await all(), before);
        assert.equal(await w.state(INVOICE, done.invoiceId), 'void');
        assert.deepEqual(await h.amounts(), []);
        assert.match(
          (await p.undoRefused(h.id, done.lossId)) ?? '',
          /undone already/u,
        );
        assert.doesNotMatch(await w.page(PUMP, s.p1), /Lost since/u);
        // The booking somebody cancelled meanwhile stays cancelled.
        assert.match(await refusal(later.confirm()), /booking\./u);
      },
    );
    await t.test('the hire goes on: reported again, or returned', async () => {
      const { figures } = await p.read(h.id, day(-1));
      assert.equal(figures.total, '2500.00');
      assert.match(JSON.stringify(figures.stock?.rows), /CAD -1250\.00/u);
      await present(w);
      await h.refresh();
      await h.back();
      assert.equal(await s.pieces(), '2/1');
      assert.equal(await h.generate(), 'succeeded');
      assert.deepEqual(await h.amounts(), ['500.00']);
      const again = await s.booked(
        birch,
        s.p1,
        day(20, '09:00'),
        day(21, '09:00'),
      );
      assert.ok(again.booking());
    });
    // Last, on a pump of its own: where it could stand it would stop the rest.
    await t.test('no half of a report can stand', async () => {
      assert.match(await halfReport(w, other, day(-1)), /loss\.bookingApart/u);
    });
  });
});
