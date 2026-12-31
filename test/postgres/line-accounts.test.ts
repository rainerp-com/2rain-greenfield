// postgres-suite: postgres-797 (estimate 90 s)
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';

import { useOtherCurrencies } from '../helpers/other-currency.js';
import {
  EXPENSE,
  OTHER_EXPENSE,
  saidAccountWorld,
} from '../helpers/said-account-world.js';

// BILL-ACCOUNT-1: the office's bill in a company with two accounts of the kind
// Expense, 6000 Operating expenses and 6050 Rent. Each issue, void, run and
// reversal goes through the gateway as a person confirms it.

const RENT = { account: '6050' };
const SILENT =
  'Line 1 says no account, and this company has more than one of the kind “Expense”: 6000 Operating expenses, 6050 Rent. Choose one in “Account number” on that line; until then it is not issued.';

test(
  'a line of a bill goes to the account it says',
  { timeout: 1_200_000 },
  async (t) => {
    await saidAccountWorld('line-accounts', async (w) => {
      await t.test(
        'the rent goes to Rent, the rest where it says, and back at the void',
        async () => {
          const owner = await w.company();
          const bill = await w.bill(owner, '2025-01-10', [
            { amount: '850', ...RENT },
            { amount: '120', account: '6000' },
            { amount: '30.05', ...RENT },
          ]);
          const review = await bill.review();
          assert.deepEqual(
            review.rows,
            [
              ['6000 Operating expenses', 'expense', '', '120.00', ''],
              ['6050 Rent', 'expense', '', '880.05', ''],
              ['2000 Payables', 'payable', '', '', '1000.05'],
            ],
            'a line did not go to the account it says',
          );
          await w.ok(bill.issue('1000.05'));
          assert.deepEqual(
            await w.byAccount(owner),
            { '2000': -100_005, '6000': 12_000, '6050': 88_005 },
            'a line did not go to the account it says',
          );
          await w.ok(bill.void());
          assert.deepEqual(await w.byAccount(owner), {});
        },
      );

      await t.test(
        'lines that say nothing are asked for by their numbers, before anything is posted',
        async () => {
          const owner = await w.company();
          const one = await w.bill(owner, '2025-01-10', [{ amount: '850' }]);
          assert.equal(await w.asked(owner, one.recordId), SILENT);
          assert.equal(await w.said(one.review()), SILENT);
          const two = await w.bill(owner, '2025-01-10', [
            { amount: '850' },
            { amount: '10', ...RENT },
            { amount: '120' },
            { amount: '7', role: OTHER_EXPENSE },
          ]);
          assert.match(
            await w.said(two.review()),
            /^Line 1, line 3 say no account, .* on each of them; until then/u,
            'an account was chosen in silence',
          );
          assert.equal(await w.entries(owner), 0);
          // The kind with one account is never asked for.
          const other = await w.bill(owner, '2025-01-10', [
            { amount: '7', role: OTHER_EXPENSE },
          ]);
          assert.equal(await w.asked(owner, other.recordId), null);
          await w.ok(other.issue('7'));
          assert.deepEqual(await w.byAccount(owner), {
            '2000': -700,
            '6900': 700,
          });
        },
      );

      await t.test(
        'with nothing said the plan is the same to the byte',
        async () => {
          const owner = await w.company({ rent: false });
          const bill = await w.bill(owner, '2025-01-10', [
            { amount: '850' },
            { amount: '7', role: OTHER_EXPENSE },
          ]);
          const [as, without] = await w.plans(owner, bill.recordId);
          assert.deepEqual(as, without, 'the part changed a silent bill');
          await w.ok(bill.issue('857'));
          assert.deepEqual(await w.byAccount(owner), {
            '2000': -85_700,
            '6000': 85_000,
            '6900': 700,
          });
          assert.equal(
            await w.kept(owner),
            0,
            'a silent bill left an account behind',
          );
        },
      );

      await t.test(
        'a silent line beside one that speaks takes the account of the map, in one amount',
        async () => {
          const owner = await w.company();
          await w.assign(owner, 'expense', '6050');
          const bill = await w.bill(owner, '2025-01-10', [
            { amount: '850' },
            { amount: '120', account: '6000' },
            { amount: '5', ...RENT },
          ]);
          assert.deepEqual(
            (await bill.review()).rows,
            [
              ['6000 Operating expenses', 'expense', '', '120.00', ''],
              ['6050 Rent', 'expense', '', '855.00', ''],
              ['2000 Payables', 'payable', '', '', '975.00'],
            ],
            'the silent line did not join its account',
          );
        },
      );

      await t.test('an account a line may not say is named', async () => {
        const owner = await w.company();
        const elsewhere = await w.company();
        await w.account(elsewhere, '6777', 'expense', 'Theirs');
        await w.account(owner, '6666', 'expense', 'Old costs', false);
        await w.account(owner, '6555', 'expense', 'Due from the other');
        await w.account(owner, '6556', 'expense', 'Due to the other');
        await w.setAside(owner, elsewhere, '6555', '6556');
        const says = async (account: string, role = EXPENSE) =>
          w.said(
            (
              await w.bill(owner, '2025-01-10', [
                { amount: '1', account: '6000' },
                { amount: '850', account, role },
              ])
            ).review(),
          );
        assert.match(
          await says('6999'),
          /^Line 2 says account 6999, and this company has no account with that number\./u,
        );
        assert.match(
          await says('6777'),
          /^Line 2 says account 6777, and this company has no account with that number\./u,
          'a line took an account of another company',
        );
        assert.match(
          await says('6666'),
          /^Line 2 says account 6666, and that account is switched off\./u,
        );
        assert.match(
          await says('6900'),
          /^Line 2 says account 6900, and that account is not of the kind “Expense”/u,
          'a line took an account of another kind',
        );
        assert.match(
          await says('2000'),
          /^Line 2 says account 2000, and that account is not of the kind “Expense”/u,
        );
        assert.match(
          await says('6555'),
          /^Line 2 says account 6555, and that account is set aside for/u,
        );
        assert.equal(await w.entries(owner), 0);
      });

      await t.test(
        'a line that says its account and no kind is of the kind of that account',
        async () => {
          const owner = await w.company();
          // SMALL-CURES-1. '': the person left the kind of the line empty.
          const bill = await w.bill(owner, '2025-01-10', [
            { amount: '850', account: '6050', role: '' },
            { amount: '7', account: '6900', role: '' },
            { amount: '120', account: '6000' },
          ]);
          assert.deepEqual(
            (await bill.review()).rows,
            [
              ['6000 Operating expenses', 'expense', '', '120.00', ''],
              ['6050 Rent', 'expense', '', '850.00', ''],
              ['6900 Other expenses', 'other expense', '', '7.00', ''],
              ['2000 Payables', 'payable', '', '', '977.00'],
            ],
            'the account did not say the kind of its line',
          );
          await w.ok(bill.issue('977'));
          assert.deepEqual(await w.byAccount(owner), {
            '2000': -97_700,
            '6000': 12_000,
            '6050': 85_000,
            '6900': 700,
          });
          await w.ok(bill.void());
          assert.deepEqual(await w.byAccount(owner), {});
        },
      );

      await t.test(
        'where the account cannot say it, the line is named and what to choose',
        async () => {
          const owner = await w.company();
          await w.account(owner, '6666', 'expense', 'Old costs', false);
          await w.account(await w.company(), '6777', 'expense', 'Theirs');
          const says = async (account?: string) =>
            w.said(
              (
                await w.bill(owner, '2025-01-10', [
                  { amount: '1', account: '6000' },
                  { amount: '850', role: '', ...(account ? { account } : {}) },
                ])
              ).review(),
            );
          assert.equal(
            await says(),
            'Line 2 does not say what it is booked as. Choose “Expense” or “Other expense” in “Posting role” on that line, or its account in “Account number”; until then it is not issued.',
          );
          assert.equal(
            await says('2000'),
            'Line 2 says account 2000, and that account is of the kind “Payable”, which this document does not post to. Choose another one in “Account number” on that line, then issue it again. Nothing was issued.',
            'a line was booked on a kind its paper may not post to',
          );
          assert.match(
            await says('6999'),
            /^Line 2 says account 6999, and this company has no account with that number\./u,
          );
          assert.match(
            await says('6777'),
            /^Line 2 says account 6777, and this company has no account with that number\./u,
            'a line took its kind from an account of another company',
          );
          assert.match(
            await says('6666'),
            /^Line 2 says account 6666, and that account is switched off\./u,
          );
          assert.equal(await w.entries(owner), 0);
        },
      );

      await t.test(
        'switched off after the review: refused at the yes, nothing posted',
        async () => {
          const owner = await w.company();
          const bill = await w.bill(owner, '2025-01-10', [
            { amount: '850', ...RENT },
          ]);
          const confirm = await bill.reviewed();
          await w.active(owner, '6050', false);
          assert.equal(
            await w.said(confirm()),
            'A line says account 6050, and that account is switched off. Choose another one in “Account number” on that line, then issue it again. Nothing was issued.',
          );
          assert.equal(await w.entries(owner), 0);
          await w.active(owner, '6050', true);
          // Another account of the same kind gets the number the line says.
          const again = await bill.reviewed();
          await w.renumber(owner, '6050', '6051');
          await w.renumber(owner, '6000', '6050');
          assert.notEqual(
            await w.said(again()),
            'admitted',
            'another account than the reviewed one was booked',
          );
          assert.equal(await w.entries(owner), 0);
        },
      );

      await t.test('another currency keeps its own cents', async () => {
        const owner = await w.company();
        await useOtherCurrencies(w.pool, owner, {
          USD: [['2025-01-10', '1.35']],
        });
        const bill = await w.bill(
          owner,
          '2025-01-10',
          [
            { amount: '10.01', ...RENT },
            { amount: '20.02', account: '6000' },
          ],
          'USD',
        );
        await w.ok(bill.issue('30.03'));
        assert.deepEqual(
          await w.byAccount(owner),
          { '2000': -3003, '6000': 2002, '6050': 1001 },
          'another currency went elsewhere',
        );
      });

      await t.test(
        'months: each share goes to the account its line said',
        async () => {
          const owner = await w.company();
          const bill = await w.bill(owner, '2025-01-10', [
            { amount: '1200', from: '2025-01-01', months: 12, ...RENT },
            { amount: '240', from: '2025-01-01', months: 12, account: '6000' },
            { amount: '30', ...RENT },
          ]);
          await w.ok(bill.issue('1470'));
          assert.deepEqual(
            await w.byAccount(owner),
            { '1400': 144_000, '2000': -147_000, '6050': 3_000 },
            'the paid months were booked at once',
          );
          await w.run(owner);
          assert.deepEqual(
            await w.byAccount(owner),
            {
              '1400': 132_000,
              '2000': -147_000,
              '6000': 2_000,
              '6050': 13_000,
            },
            'a month did not go to the account its line said',
          );
          // The number means another account now: the months stay where they were.
          await w.renumber(owner, '6050', '6060');
          await w.renumber(owner, '6000', '6050');
          await w.run(owner);
          assert.deepEqual(
            await w.byAccount(owner),
            {
              '1400': 120_000,
              '2000': -147_000,
              '6050': 4_000,
              '6060': 23_000,
            },
            'a new number moved a month',
          );
          await w.active(owner, '6060', false);
          assert.equal(
            await w.said(w.run(owner)),
            'A month that is due goes to account 6060 Rent, as its line said, and that account is switched off. Switch it on again, then book the months. Nothing was booked.',
          );
          await w.active(owner, '6060', true);
          for (let n = 0; n < 2; n += 1) await w.reverse(owner);
          await w.ok(bill.void());
          assert.deepEqual(await w.byAccount(owner), {});
        },
      );

      await t.test('a cost ended early goes there too', async () => {
        const owner = await w.company();
        const bill = await w.bill(owner, '2025-01-10', [
          { amount: '1200', from: w.month(0), months: 12, ...RENT },
        ]);
        await w.ok(bill.issue('1200'));
        await w.run(owner, bill.recordId);
        assert.deepEqual(
          await w.byAccount(owner),
          { '2000': -120_000, '6050': 120_000 },
          'the rest of a cost went to another account',
        );
      });

      await t.test(
        'the list a person picks from: this company, the kinds of the lines, the right to issue',
        async () => {
          const owner = await w.company();
          const other = await w.company({ rent: false });
          await w.account(owner, '6666', 'expense', 'Old costs', false);
          const names = async (company: string) =>
            (await w.offers(company))?.offers.map(
              ({ code, label, usual }) =>
                `${code} ${label}${usual ? ', usual' : ''}`,
            );
          assert.deepEqual(await names(owner), [
            '6000 Operating expenses',
            '6050 Rent',
            '6900 Other expenses, usual',
          ]);
          assert.deepEqual(await names(other), [
            '6000 Operating expenses, usual',
            '6900 Other expenses, usual',
          ]);
          const [manager, stranger] = await w.listed(owner);
          assert.equal(manager?.length, 3);
          assert.equal(
            stranger,
            null,
            'a person who may not issue read the accounts',
          );
          assert.deepEqual(await names(randomUUID()), []);
        },
      );
    });
  },
);
