// postgres-suite: postgres-928 (estimate 45 s)
/**
 * BATCH-301: AI-WARNS-1 on PAY-ONLINE-1. What a company wrote as a warning on the Issue of its
 * payments is read before a payment that came online is booked, and the yes is to it: one that
 * comes after the reading is read first. Invented names and figures.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import { COMPANY } from '../agent/agent-world.js';
import { PARTY_ACCOUNT } from '../helpers/bank-file-designs.js';
import { engineHttp } from '../helpers/engine-press.js';
import { main, withPayouts } from '../helpers/online-payout-world.js';
import { runAfter } from '../helpers/other-currency.js';
import { partyAccount, warnedIssue } from '../helpers/pay-file-designs.js';
import { NORTH_PAY, StandInService } from '../helpers/payment-stand-ins.js';
import { PAID } from '../helpers/write-off-designs.js';

const WARNING = /“Bank account” of .* was changed on /u;

test(
  'a warning of the company stands before the yes to a payment that came online',
  { timeout: 600_000 },
  async (t) => {
    await withPayouts(
      'online-payment-warned',
      async (p, w) => {
        const { acts, paths, look, payment, paper } = p;
        const at = await w.connect(new StandInService(NORTH_PAY));
        const post = async (form: Readonly<Record<string, string>>) =>
          main(
            (
              await engineHttp(w.app.baseUrl, {
                cookie: 'northstar-demo-actor=manager',
              }).post(paths.payments, form)
            ).html,
          );
        const came = await p.paid(at, 20000, 610, false);
        const row = await payment(came);
        const read = () => look(paths.payments, acts.book, row, { use: 'yes' });

        await t.test(
          'a warning that comes after the reading is read first',
          async () => {
            const calm = await read();
            assert.doesNotMatch(calm.says, WARNING);
            const behind = await runAfter(
              w.app.runtime,
              'bookPayments',
              { company: COMPANY },
              { company: COMPANY, payments: row },
              () =>
                w.world.invoke('party_update', {
                  recordId: p.ada,
                  expectedRevision: 1,
                  patch: { [PARTY_ACCOUNT]: '00-3333333-33' },
                } as never),
            );
            // Behind the locks as well, with the yes given already.
            assert.doesNotMatch(behind.read, WARNING);
            assert.equal(behind.kind, 'refused', 'booked past a warning');
            assert.match(behind.says, /"reason":"changed"/u);
            const late = await post(calm.form);
            assert.doesNotMatch(late, /is booked/u, late);
            assert.equal(await paper(came.invoice), 20000);
            assert.equal(await p.waiting(), 0);
          },
        );

        await t.test(
          'it stands before the yes, and the yes books',
          async () => {
            const warned = await read();
            assert.match(
              warned.says,
              WARNING,
              'the form of a payment says no warning',
            );
            // Reading did it and undid it.
            assert.equal(await paper(came.invoice), 20000);
            assert.equal(await p.waiting(), 0);
            assert.match(await post(warned.form), /is booked/u);
            assert.equal(await paper(came.invoice), 0);
            assert.equal(await p.waiting(), 20000);
          },
        );
      },
      () => [partyAccount(), warnedIssue(PAID, 'customer')],
    );
  },
);
