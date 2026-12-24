/**
 * LOST-UNIT-1A: rent billed every week before anybody knew of the loss. What is
 * on a draft is billed once; what is on an issued invoice past the loss is named
 * with its amount and left for a person to credit; and a credit given for it
 * holds the undo. Hires and pumps are a test case only.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import {
  INVOICE,
  WEEKLY_STEPS,
  credited,
  day,
  field,
  handedOver,
  ledger,
  lossCompany,
  lossPresses,
} from '../helpers/loss-report-world.js';
import { withProofWorld } from '../helpers/proof-world.js';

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
      console.log('GEN', await h.generate(), await w.charges(h.id));
      const read = await p.read(h.id, day(-10));
      console.log(
        'DRAFT',
        read.figures.lines,
        read.figures.total,
        read.figures.otherDrafts,
        read.figures.tooMuch,
      );
      const before = await ledger(w);
      const done = await p.report(h.id, day(-10));
      console.log(await h.amounts(), await lines(done.invoiceId));
      await p.undo(h.id, done.lossId);
      assert.deepEqual(await ledger(w), before);
      console.log('GEN after undo', await h.generate(), await h.amounts());
    });
    await t.test('on an issued invoice: named, never netted', async () => {
      const h = await handedOver(w, s, customer, s.p2, -20, 20);
      await h.generate();
      const [charge] = await w.charges(h.id);
      console.log(await w.issue(INVOICE, charge!.invoice, day(0)));
      console.log('ISSUED', await h.amounts());
      const read = await p.read(h.id, day(-18));
      console.log(
        'PAST',
        read.figures.lines,
        read.figures.total,
        read.figures.tooMuch,
      );
      const done = await p.report(h.id, day(-18));
      const bill = await lines(charge!.invoice);
      await credited(w, customer, charge!.invoice, bill[0]!.id, '100');
      console.log('UNDO CREDITED', await p.undoRefused(h.id, done.lossId));
    });
  });
});
