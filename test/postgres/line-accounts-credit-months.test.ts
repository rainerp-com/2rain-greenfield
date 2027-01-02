// postgres-suite: postgres-686 (estimate 90 s)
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
const SEVERAL =
  'The lines of this invoice go to more than one account, so a credit note that names it cannot say whose income it takes back. Make the credit note without naming this invoice, and choose in “Account number” on each of its lines the account it takes back; the months of the invoice then go on as they are. Or void the invoice and issue it again with the right amounts. Nothing was booked.';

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
            SEVERAL,
            'a credit note chose one of two accounts',
          );
          assert.equal(await w.entries(owner), before);
        });

        /** Delivery 30.00 without dates, and 90.00 of hire over the months. */
        const delivered = async (account: string) => {
          const owner = await w.company();
          await w.assign(owner, 'revenue', '4000');
          const invoice = await w.bill(owner, '2025-01-01', [
            { amount: '30', account },
            { amount: '90', ...MONTHS, account: '4010' },
          ]);
          await w.ok(invoice.issue('120'));
          await w.run(owner);
          return { owner, invoice: invoice.recordId };
        };

        await t.test(
          'a line without months on another account: refused, whatever the credit says',
          async () => {
            const { owner, invoice } = await delivered('4000');
            const before = await w.entries(owner);
            for (const code of [undefined, '4000', '4010'])
              assert.equal(
                await w.said(
                  (
                    await w.credit(owner, '2025-02-10', invoice, '40', code)
                  ).review(),
                ),
                SEVERAL,
                'a credit note took the delivery from the account of the hire',
              );
            assert.equal(await w.entries(owner), before);
          },
        );

        await t.test(
          'the way out it names is true: the delivery, or a part of both, credited by itself',
          async () => {
            const one = await delivered('4000');
            await w.ok(
              (
                await w.credit(one.owner, '2025-02-10', null, '30', '4000')
              ).issue(),
            );
            await w.runAll(one.owner);
            assert.deepEqual(await w.byAccount(one.owner), {
              '1100': 9_000,
              '4010': -9_000,
            });
            const both = await delivered('4000');
            await w.ok(
              (
                await w.credit(both.owner, '2025-02-10', null, [
                  ['10', '4000'],
                  ['30', '4010'],
                ])
              ).issue(),
            );
            await w.runAll(both.owner);
            assert.deepEqual(await w.byAccount(both.owner), {
              '1100': 8_000,
              '4000': -2_000,
              '4010': -6_000,
            });
          },
        );

        await t.test(
          'delivery and hire on one account: 40.00 of it',
          async () => {
            const { owner, invoice } = await delivered('4010');
            await w.ok(
              (await w.credit(owner, '2025-02-10', invoice, '40')).issue(),
            );
            await w.runAll(owner);
            assert.deepEqual(
              await w.byAccount(owner),
              { '1100': 8_000, '4010': -8_000 },
              'the delivery was credited elsewhere',
            );
          },
        );

        await t.test(
          'credited in parts, before and after a month is booked, and all of it undone',
          async () => {
            const { owner, invoice } = await hired('4010');
            const first = await w.credit(
              owner,
              '2025-02-10',
              invoice.recordId,
              '30',
            );
            await w.ok(first.issue());
            await w.run(owner);
            const second = await w.credit(
              owner,
              '2025-03-10',
              invoice.recordId,
              '30',
            );
            await w.ok(second.issue());
            await w.runAll(owner);
            assert.deepEqual(
              await w.byAccount(owner),
              { '1100': 3_000, '4010': -3_000 },
              'two parts did not meet the months on one account',
            );
            await w.ok(second.void());
            await w.ok(first.void());
            await w.ok(invoice.void());
            await w.runAll(owner);
            assert.deepEqual(await w.byAccount(owner), {});
          },
        );

        await t.test(
          'a credit dated in a closed month is refused',
          async () => {
            const { owner, invoice } = await hired('4010');
            await w.close(owner, '2025-01-31');
            const before = await w.entries(owner);
            const credit = await w.credit(
              owner,
              '2025-01-20',
              invoice.recordId,
              '30',
            );
            assert.match(await w.said(credit.review()), /closedBooks/u);
            assert.equal(await w.entries(owner), before);
          },
        );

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
