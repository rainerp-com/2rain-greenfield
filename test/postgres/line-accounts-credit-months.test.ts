// postgres-suite: postgres-commercial
import assert from 'node:assert/strict';
import test from 'node:test';

import {
  CREDIT_ISSUE,
  saidAccountWorld,
} from '../helpers/said-account-world.js';

// BILL-ACCOUNT-1, review round 1: income over months on the account a line said,
// 4010 Hire beside 4000 Sales, and a credit note that names the invoice. 90.00
// for January to March 2025 is 31.00, 28.00 and 31.00.
const MONTHS = { from: '2025-01-01', until: '2025-03-31' };

test(
  'a credit note on an invoice with months takes the money from the account of the months',
  { timeout: 1_200_000 },
  async (t) => {
    await saidAccountWorld(
      'line-accounts-credit-months',
      async (w) => {
        const hired = async (account?: string) => {
          const owner = await w.company();
          // 4000 is the company's account of the kind.
          await w.assign(owner, 'revenue', '4000');
          const invoice = await w.bill(owner, '2025-01-01', [
            { amount: '90', ...MONTHS, ...(account && { account }) },
          ]);
          await w.ok(invoice.issue('90'));
          await w.run(owner);
          return { owner, invoice };
        };

        await t.test('30.00 credited in February: 60.00 of Hire', async () => {
          const { owner, invoice } = await hired('4010');
          assert.deepEqual(await w.byAccount(owner), {
            '1100': 9_000,
            '2400': -5_900,
            '4010': -3_100,
          });
          const credit = await w.credit(
            owner,
            '2025-02-10',
            invoice.recordId,
            '30',
          );
          await w.ok(credit.issue());
          assert.deepEqual(
            await w.byAccount(owner),
            { '1100': 6_000, '2400': -5_900, '4010': -100 },
            'the credit note took the money from another account than the months',
          );
          await w.runAll(owner);
          assert.deepEqual(
            await w.byAccount(owner),
            { '1100': 6_000, '4010': -6_000 },
            'the credit note and the months do not meet on one account',
          );
        });

        await t.test('its void gives all of it back', async () => {
          const { owner, invoice } = await hired('4010');
          const credit = await w.credit(
            owner,
            '2025-02-10',
            invoice.recordId,
            '30',
          );
          await w.ok(credit.issue());
          await w.runAll(owner);
          await w.ok(credit.void());
          await w.runAll(owner);
          assert.deepEqual(await w.byAccount(owner), {
            '1100': 9_000,
            '4010': -9_000,
          });
        });

        await t.test(
          'a credit that says another account is refused',
          async () => {
            const { owner, invoice } = await hired('4010');
            const before = await w.entries(owner);
            const other = await w.credit(
              owner,
              '2025-02-10',
              invoice.recordId,
              '30',
              '4000',
            );
            assert.equal(
              await w.said(other.review()),
              'The months of this invoice go to account 4010 Hire, and a line of the credit note goes somewhere else. Clear “Account number” on that line, or choose that account, and let the line be of its kind. Nothing was booked.',
              'a credit note lowered another account than the months',
            );
            assert.equal(await w.entries(owner), before);
            // The account of the months, said out loud, is the same as silence.
            const same = await w.credit(
              owner,
              '2025-02-10',
              invoice.recordId,
              '30',
              '4010',
            );
            await w.ok(same.issue());
          },
        );

        await t.test('months on two accounts: refused in words', async () => {
          const owner = await w.company();
          const invoice = await w.bill(owner, '2025-01-01', [
            { amount: '45', ...MONTHS, account: '4000' },
            { amount: '45', ...MONTHS, account: '4010' },
          ]);
          await w.ok(invoice.issue('90'));
          await w.run(owner);
          const before = await w.entries(owner);
          const credit = await w.credit(
            owner,
            '2025-02-10',
            invoice.recordId,
            '30',
            '4000',
          );
          assert.equal(
            await w.said(credit.review()),
            'The months of this invoice go to more than one account, so a credit note cannot say whose income it takes back. Void the invoice and issue it again with the right amounts, or correct it with a journal entry. Nothing was booked.',
            'a credit note chose one of two accounts',
          );
          assert.equal(await w.entries(owner), before);
        });

        await t.test(
          'switched off since: refused by name, and good again after',
          async () => {
            const { owner, invoice } = await hired('4010');
            await w.active(owner, '4010', false);
            const credit = await w.credit(
              owner,
              '2025-02-10',
              invoice.recordId,
              '30',
            );
            assert.match(
              await w.said(credit.review()),
              /booked on account 4010 Hire, which is no longer in use/u,
              'a credit note passed an account that is switched off',
            );
            await w.active(owner, '4010', true);
            await w.ok(credit.issue());
          },
        );

        await t.test(
          'an invoice that says no account: the same bytes as before',
          async () => {
            const owner = await w.company();
            await w.assign(owner, 'revenue', '4000');
            const invoice = await w.bill(owner, '2025-01-01', [
              { amount: '90', ...MONTHS },
            ]);
            await w.ok(invoice.issue('90'));
            await w.run(owner);
            const credit = await w.credit(
              owner,
              '2025-02-10',
              invoice.recordId,
              '30',
            );
            const [as, without] = await w.plans(
              owner,
              credit.recordId,
              CREDIT_ISSUE,
            );
            assert.deepEqual(as, without, 'the part changed a silent credit');
            await w.ok(credit.issue());
            await w.runAll(owner);
            assert.deepEqual(await w.byAccount(owner), {
              '1100': 6_000,
              '4000': -6_000,
            });
            assert.equal(await w.kept(owner), 0);
          },
        );
      },
      'sold',
    );
  },
);
