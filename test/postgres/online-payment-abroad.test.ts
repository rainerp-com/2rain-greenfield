// postgres-suite: postgres-869 (estimate 60 s)
/**
 * BATCH-301: a paper in another currency than that of the books (CURRENCY-1) that is paid online
 * (PAY-ONLINE-1). Asked for in its own money, booked, a part of it taken back, and what stayed
 * brought to a bank account in that money. Each press says before the yes what it is worth at
 * home; the rate that was read is the rate that is booked, or nothing is.
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';

import { COMPANY } from '../agent/agent-world.js';
import { main, today, withPayouts } from '../helpers/online-payout-world.js';
import {
  correctRate,
  runAfter,
  useOtherCurrencies,
} from '../helpers/other-currency.js';
import { NORTH_PAY, StandInService } from '../helpers/payment-stand-ins.js';

const longAgo = new Date(Date.now() - 20 * 86_400_000)
  .toISOString()
  .slice(0, 10);

test(
  'a paper in dollars is paid online: each press says its worth, and books that one',
  { timeout: 600_000 },
  async (t) => {
    await withPayouts('online-abroad', async (p, w) => {
      const { acts, http, paths, look, press, payment, paper } = p;
      const dollars = randomUUID();
      await useOtherCurrencies(
        w.pool,
        COMPANY,
        {
          USD: [
            [longAgo, '1.30'],
            [today(), '1.40'],
          ],
        },
        { accounts: { '1020': [dollars, 'USD'] } },
      );
      const rate = (to: string) =>
        correctRate(w.pool, COMPANY, 'USD', today(), to);
      const entries = async () =>
        Number(
          (
            await w.asOwner<{ n: string }>(
              'SELECT count(*)::text AS n FROM platform.ledger_entries WHERE company_id=$1',
              [COMPANY],
            )
          )[0]!.n,
        );
      /** What an account holds, in dollars and at home. */
      const holds = async (code: string) =>
        (
          await w.asOwner<{ own: string; home: string }>(
            `SELECT coalesce(sum(CASE l.side WHEN 'D' THEN l.amount ELSE -l.amount END),0)::text AS own,
                    coalesce(sum(CASE l.side WHEN 'D' THEN l.home_amount ELSE -l.home_amount END),0)::text AS home
               FROM platform.ledger_lines l JOIN platform.ledger_entries x USING (tenant_id,environment_id,entry_id)
               JOIN platform.ledger_accounts a ON (a.company_id,a.account_id)=(l.company_id,l.account_id)
              WHERE x.company_id=$1 AND a.account_code=$2 AND x.currency_code='USD'`,
            [COMPANY, code],
          )
        ).map(({ own, home }) => [Number(own), Number(home)])[0]!;
      const uneven = () =>
        w.asOwner(
          `SELECT l.entry_id FROM platform.ledger_lines l JOIN platform.ledger_entries x USING (tenant_id,environment_id,entry_id) WHERE x.company_id=$1
             GROUP BY l.entry_id HAVING sum(CASE l.side WHEN 'D' THEN l.home_amount ELSE -l.home_amount END) <> 0`,
          [COMPANY],
        );

      /** The rate moves between the last look of a press and what it books: nothing is booked, and
       * the new figure is said. */
      const late = async (
        kind: string,
        rowId: string,
        answers: Readonly<Record<string, string>>,
        to: string,
        said: RegExp,
      ) => {
        const before = await entries();
        const done = await runAfter(
          w.app.runtime,
          kind,
          { company: COMPANY, rowId },
          answers,
          () => rate(to),
        );
        assert.equal(await entries(), before, `${kind}: a rate nobody read`);
        assert.equal(done.kind, 'refused', done.says);
        assert.match(done.says, /changed since you read it/u, done.says);
        assert.match(done.says, said, done.says);
      };

      const at = await w.connect(new StandInService(NORTH_PAY), {
        currencies: ['USD'],
      });
      const invoice = await w.invoice(p.ada, '500', COMPANY, 'USD');
      const link = await w.open(at, invoice, 50000);
      await w.work(at.there);
      const one = at.there.pay(
        at.there.pages.get((await w.link(link)).reference!)!,
        { fee: 1480n, at: new Date() },
      );
      await p.hear(at);

      await t.test(
        'it is booked at the rate that was read, or not at all',
        async () => {
          assert.equal(one.currency, 'USD');
          const row = await payment(one);
          const read = await look(paths.payments, acts.book, row, {
            use: 'yes',
          });
          assert.match(
            read.says,
            /USD 500\.00 at 1\.4 of \S+: CAD 700\.00\. Gain CAD 50\.00/u,
            read.says,
          );
          const before = await entries();
          await rate('1.45');
          const stale = main((await http.post(paths.payments, read.form)).html);
          assert.match(stale, /changed since you looked/u, stale);
          assert.equal(await entries(), before);
          await late(
            'bookPayment',
            row,
            { use: 'yes' },
            '1.46',
            /USD 500\.00 at 1\.46 of \S+: CAD 730\.00/u,
          );
          assert.equal(await paper(invoice), 50000);
          await rate('1.45');
          const says = await press(paths.payments, acts.book, row, {
            use: 'yes',
          });
          assert.match(says, /CAD 725\.00\. Gain CAD 75\.00/u, says);
          assert.equal(await paper(invoice), 0);
          assert.deepEqual(await holds('1050'), [50000, 72500]);
          assert.deepEqual(await uneven(), []);
        },
      );

      const id = await p.payout(
        at,
        at.there.payOut([one], [at.there.giveBack(one, 20000n)]),
      );
      await w.work(at.there);
      await t.test(
        'a part goes back: what stayed is booked anew at the rate that was read',
        async () => {
          await rate('1.50');
          const row = await payment(one);
          const read = await look(paths.payments, acts.back, row);
          assert.match(
            read.says,
            /USD 300\.00 at 1\.5 of \S+: CAD 450\.00/u,
            read.says,
          );
          await rate('1.60');
          const before = await entries();
          const stale = main((await http.post(paths.payments, read.form)).html);
          assert.match(stale, /changed since you looked/u, stale);
          assert.equal(await entries(), before);
          await late(
            'takeBackPayment',
            row,
            {},
            '1.65',
            /USD 300\.00 at 1\.65 of \S+: CAD 495\.00/u,
          );
          await rate('1.60');
          const says = await press(paths.payments, acts.back, row);
          assert.match(says, /CAD 480\.00/u, says);
          assert.equal(await paper(invoice), 20000);
          assert.deepEqual(await holds('1050'), [30000, 48000]);
          assert.deepEqual(await uneven(), []);
        },
      );

      await t.test(
        'the payout goes to an account in dollars, at the rate that was read; no other account takes it',
        async () => {
          await rate('1.60');
          const wrong = await look(paths.payouts, acts.bring, id, {
            account: p.bank,
          });
          if (wrong.form.stepDigest) {
            const said = main(
              (await http.post(paths.payouts, wrong.form)).html,
            );
            assert.match(said, /takes no USD|in another currency/u, said);
          }
          const read = await look(paths.payouts, acts.bring, id, {
            account: dollars,
          });
          assert.match(
            read.says,
            /USD 300\.00 at 1\.6 of \S+: CAD 480\.00/u,
            read.says,
          );
          await rate('1.70');
          const before = await entries();
          const stale = main((await http.post(paths.payouts, read.form)).html);
          assert.match(stale, /changed since you looked/u, stale);
          assert.equal(await entries(), before);
          await late(
            'bringPayout',
            id,
            { account: dollars },
            '1.75',
            /USD 300\.00 at 1\.75 of \S+: CAD 525\.00/u,
          );
          await press(paths.payouts, acts.bring, id, { account: dollars });
          assert.deepEqual((await holds('1020'))[0], 30000);
          assert.equal((await holds('1050'))[0], 0);
          assert.deepEqual(await uneven(), []);
        },
      );
    });
  },
);
