// postgres-suite: postgres-602 (estimate 70 s)
/**
 * BATCH-301: the rest of paying online in another currency than that of the books: all of it goes
 * back, several payments in one press, the fee on a line of the bank in dollars, and money that
 * goes back after its payout was brought. What brings a payout and matches it asks the right of
 * that act alone: here the person posts no journals. Invented names and figures.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import { COMPANY } from '../agent/agent-world.js';
import { dollarsBeside } from '../helpers/online-abroad-world.js';
import { withPayouts } from '../helpers/online-payout-world.js';
import { runAfter } from '../helpers/other-currency.js';
import {
  NORTH_PAY,
  type StandInPayment,
  StandInService,
} from '../helpers/payment-stand-ins.js';

test(
  'dollars that go back whole, come together, leave a fee, and go back after their payout',
  { timeout: 600_000 },
  async (t) => {
    await withPayouts('online-abroad-more', async (p, w) => {
      const { acts, paths, look, press, payment, paper } = p;
      const { dollars, rate, entries, holds, uneven } = await dollarsBeside(w);
      const at = await w.connect(new StandInService(NORTH_PAY), {
        currencies: ['USD'],
      });
      const paid = async (amount: number, fee: number) => {
        const invoice = await w.invoice(
          p.ada,
          String(amount / 100),
          COMPANY,
          'USD',
        );
        const link = await w.open(at, invoice, amount);
        await w.work(at.there);
        const one = at.there.pay(
          at.there.pages.get((await w.link(link)).reference!)!,
          { fee: BigInt(fee), at: new Date() },
        );
        await p.hear(at);
        return Object.assign(one, { invoice });
      };

      await t.test(
        'all of it goes back: the page says that the gain goes too, at the rate it was booked at',
        async () => {
          const one = await paid(50000, 1480);
          const row = await payment(one);
          await press(paths.payments, acts.book, row, { use: 'yes' });
          assert.deepEqual(await holds('1050'), [50000, 70000]);
          assert.equal((await holds('7100'))[1], -5000);
          await p.payout(at, at.there.payOut([one], [at.there.giveBack(one)]));
          await w.work(at.there);
          await rate('1.50');
          const says = await press(paths.payments, acts.back, row);
          assert.match(says, /Stays 0\.00 USD/u, says);
          assert.match(
            says,
            /made void today\. The gain of CAD 50\.00 on 7100 \S.* is taken back\. What the customer owes again/u,
            says,
          );
          assert.equal(await paper(one.invoice), 50000);
          assert.deepEqual(await holds('1050'), [0, 0]);
          assert.equal((await holds('7100'))[1], 0);
          assert.deepEqual(await uneven(), []);
        },
      );

      const two: (StandInPayment & { readonly invoice: string })[] = [];
      await t.test(
        'several in one press: the worth and the loss of each is said, and that is booked, or none',
        async () => {
          await rate('1.20');
          two.push(await paid(20000, 610), await paid(30000, 870));
          const answers = {
            company: COMPANY,
            payments: (await Promise.all(two.map(payment))).join(','),
          };
          const bookAll = (between: () => Promise<unknown>) =>
            runAfter(
              w.app.runtime,
              'bookPayments',
              { company: COMPANY },
              answers,
              between,
            );
          const before = await entries();
          const late = await bookAll(() => rate('1.25'));
          assert.equal(late.kind, 'refused', late.says);
          assert.match(late.says, /changed since you read it/u, late.says);
          assert.equal(await entries(), before);
          await rate('1.20');
          const done = await bookAll(() => Promise.resolve());
          assert.equal(done.kind, 'done', done.says);
          for (const said of [
            /USD 200\.00 at 1\.2 of \S+: CAD 240\.00/u,
            /Loss CAD 20\.00, on 7200 /u,
            /USD 300\.00 at 1\.2 of \S+: CAD 360\.00/u,
            /Loss CAD 30\.00, on 7200 /u,
          ])
            assert.match(done.read, said, done.read);
          for (const { invoice } of two) assert.equal(await paper(invoice), 0);
          assert.deepEqual(await holds('1050'), [50000, 60000]);
          assert.equal((await holds('7200'))[1], 5000);
          assert.deepEqual(await uneven(), []);
        },
      );

      // From here on nobody in this world posts a journal by hand.
      await w.asOwner(
        "UPDATE platform.current_policy_permission_grants SET revoked_at=now() WHERE permission_id='northstar.ledger:permission.journal_post'",
      );
      await t.test(
        'the fee is booked with the line of the bank, in dollars, by who may match and post no journal',
        async () => {
          const id = await p.payout(at, at.there.payOut(two));
          const brought = await press(paths.payouts, acts.bring, id, {
            account: dollars,
          });
          assert.match(brought, /USD 500\.00 at 1\.2 of \S+: CAD 600\.00/u);
          const of = await p.line(48520, undefined, undefined, dollars, 'USD');
          const says = await press(paths.lines, acts.match, of, {
            entries: await p.entryOf(id),
          });
          for (const said of [
            /USD 14\.80 is what the payment service kept of payout /u,
            /The difference of USD 14\.80 is booked on 6000/u,
            /USD 14\.80 at 1\.2 of \S+: CAD 17\.76/u,
          ])
            assert.match(says, said, says);
          assert.deepEqual(await holds('6000'), [1480, 1776]);
          assert.deepEqual(await holds('1020'), [48520, 58224]);
          assert.deepEqual(await holds('1050'), [0, 0]);
          assert.deepEqual(await uneven(), []);
        },
      );

      await t.test(
        'it goes back after its payout was brought: off the paper at its own rate, off the bank at that of the day',
        async () => {
          const [one] = two as [(typeof two)[number]];
          const id = await p.payout(
            at,
            at.there.payOut([], [at.there.giveBack(one)], { currency: 'USD' }),
          );
          await rate('1.30');
          const says = await press(
            paths.payments,
            acts.back,
            await payment(one),
          );
          assert.match(
            says,
            /The loss of CAD 20\.00 on 7200 \S.* is taken back/u,
            says,
          );
          assert.equal(await paper(one.invoice), 20000);
          assert.deepEqual(await holds('1050'), [-20000, -24000]);
          assert.equal((await holds('7200'))[1], 3000);
          const read = await look(paths.payouts, acts.bring, id, {
            account: dollars,
          });
          assert.match(
            read.says,
            /The service takes 200\.00 USD back: that much leaves 1020 /u,
            read.says,
          );
          assert.match(
            read.says,
            /USD 200\.00 at 1\.3 of \S+: CAD 260\.00/u,
            read.says,
          );
          await press(paths.payouts, acts.bring, id, { account: dollars });
          assert.deepEqual(await holds('1020'), [28520, 32224]);
          // 0.00 dollars wait; what the two rates differ by is the month's end's.
          assert.deepEqual(await holds('1050'), [0, 2000]);
          assert.deepEqual(await uneven(), []);
        },
      );
    });
  },
);
