// postgres-suite: postgres-849 (estimate 75 s)
/**
 * RULE-ACCOUNT-1 on PostgreSQL: of two accounts of one kind a person says which one is
 * used, by a button that a company puts on any page, here on that of a made-up record
 * type. A rule of the company and a supplier's bill both follow it. Nothing is put in by hand.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import {
  bookButton,
  booksGaps,
  LOG,
  logType,
} from '../helpers/books-gaps-world.js';
import {
  supplierTypes,
  withMonthlyBooks,
} from '../helpers/monthly-books-world.js';
import { DAY, ruleAccountWorld, TOLLS } from '../helpers/rule-account-world.js';

const PUT = 'northstar.app:permission.bookkeeping_account_put';

test(
  'of two accounts of a kind a person says which one is used',
  { timeout: 900_000 },
  async (t) => {
    const own = [...TOLLS, supplierTypes(), logType];
    const say = bookButton(own, LOG, 'nameAccount', 'Which account');
    await withMonthlyBooks(
      'rule-account-named',
      [...own, say.button],
      async (w) => {
        const r = ruleAccountWorld(w);
        const g = booksGaps(w);
        const supplier = await w.supplier('Rope works');
        const opened = async (code: string) => {
          const c = await r.company(code);
          await c.begins();
          for (const [number, kind] of [
            ['6000', 'expense'],
            ['6010', 'expense'],
            ['2300', 'other_current_liability'],
            ['2000', 'payable'],
          ] as const)
            await c.account(number, kind);
          const log = await g.log('Slack water', c.companyId);
          const at = (actor: 'manager' | 'buyer' = 'manager') =>
            g.at(LOG, log, say.actionId, { actor, company: c.companyId });
          const review = (accountId: string, currency = '') =>
            at().review({ company: c.companyId, accountId, currency });
          return {
            ...c,
            at,
            review,
            named: async (code: string, currency = '') => {
              const seen = await review(code, currency);
              const done = await at().yes(seen);
              assert.match(done.text, /Done/u, done.text.slice(0, 900));
              return seen.text;
            },
          };
        };

        await t.test(
          'the refusal names the button; said, the rule and the bill both follow it',
          async () => {
            const c = await opened('SAID');
            const toll = await c.toll('40');
            assert.match(
              await c.step(toll),
              /6000 No 6000, 6010 No 6010\. Say which one is used with “Say which account is used \(account map\)”/u,
            );
            const form = await c.at().open();
            assert.match(form.text, /6000 No 6000/u, form.text.slice(0, 900));
            const read = await c.named('6010');
            assert.match(read, /6010 No 6010/u);
            assert.match(read, /Costs/u);
            assert.match(read, /None was said, and 2 accounts are in use/u);
            // The very record that waited.
            assert.equal(await c.step(toll), 'succeeded');
            assert.deepEqual(await c.lines(toll), [
              '6010 D 4000 CAD',
              '2300 C 4000 CAD',
            ]);
            const bill = await c.bill(supplier, '9');
            assert.ok(bill.id, bill.refused);
            assert.deepEqual(await c.lines(bill.id), [
              '6010 D 900 CAD',
              '2000 C 900 CAD',
            ]);
            // Another one is said: what is booked is taken back where it was booked.
            assert.match(await c.named('6000'), /6010 No 6010/u);
            assert.equal(await c.step(toll, 'turn_back'), 'succeeded');
            assert.equal(await c.step(toll), 'succeeded');
            assert.deepEqual((await c.lines(toll)).slice(2), [
              '6010 C 4000 CAD',
              '2300 D 4000 CAD',
              '6000 D 4000 CAD',
              '2300 C 4000 CAD',
            ]);
          },
        );

        await t.test(
          'the one that was said is switched off: refused, never the other one',
          async () => {
            const c = await opened('GONE');
            await c.named('6010');
            await c.switched('6010', 'expense', 'no');
            const toll = await c.toll('40');
            assert.match(
              await c.step(toll),
              /Account 6010 No 6010 is the one that is used for “Costs”, and it is switched off\. .*“Say which account is used \(account map\)”.* Nothing was booked/u,
              'the rule took the account that nobody said',
            );
            assert.equal(await c.stage(toll), 'open');
            assert.equal(await c.entries(), 0);
            await c.named('6000');
            assert.equal(await c.step(toll), 'succeeded');
          },
        );

        await t.test(
          'said for one currency alone, the others keep theirs',
          async () => {
            const c = await opened('MONEY');
            for (const [code, kind] of [
              ['7100', 'exchange_gain'],
              ['7200', 'exchange_loss'],
            ] as const)
              await c.account(code, kind);
            await c.acted('currency_setup', {
              ...{ homeCurrency: 'CAD', currencies: 'USD', rateDays: '' },
              ...{ gainAccount: '7100', lossAccount: '7200' },
              ...{ monthGainAccount: '', monthLossAccount: '' },
              expectedSetup: '',
            });
            await c.acted('currency_rate', {
              ...{ currency: 'USD', date: DAY, rate: '1.4', sure: '' },
            });
            await c.named('6010', 'USD');
            const [abroad, home] = [
              await c.toll('5', 'USD'),
              await c.toll('5'),
            ];
            assert.equal(await c.step(abroad), 'succeeded');
            assert.equal((await c.lines(abroad))[0], '6010 D 500 USD');
            assert.match(await c.step(home), /2 active accounts for “Costs”/u);
            assert.match(
              await c.named('6000'),
              /Amounts in USD still go to 6010 No 6010/u,
            );
            assert.equal(await c.step(home), 'succeeded');
            assert.equal((await c.lines(home))[0], '6000 D 500 CAD');
          },
        );

        await t.test(
          'of two people at once the second is told, and one company never names for another',
          async () => {
            const [c, other] = [await opened('TWICE'), await opened('OTHER')];
            const [first, second] = [
              await c.review('6010'),
              await c.review('6000'),
            ];
            assert.match((await c.at().yes(first)).text, /Done/u);
            assert.doesNotMatch((await c.at().yes(second)).text, /Done/u);
            const toll = await c.toll('1');
            assert.equal(await c.step(toll), 'succeeded');
            assert.equal((await c.lines(toll))[0], '6010 D 100 CAD');
            // The other company still has to say its own.
            assert.match(
              await other.step(await other.toll('1')),
              /2 active accounts/u,
              'a name of another company was used',
            );
            // Nor past the form: an account of another company, or of another kind.
            for (const [accountId, kind, why] of [
              [await c.accountId('6010'), 'expense', 'accountUnavailable'],
              [await other.accountId('2300'), 'expense', 'roleMisfit'],
            ] as const)
              assert.match(
                await other.act('account_name', {
                  ...{ accountId, currency: null, expectedVersion: '0' },
                  roleId: `northstar.ledger:role.${kind}`,
                }),
                new RegExp(`ledger\\.${why}`, 'u'),
              );
          },
        );

        await t.test(
          'what cannot be said is refused in words, and nobody may without the right',
          async () => {
            const c = await opened('WORDS');
            await c.switched('6000', 'expense', 'no');
            await c.account('2200', 'tax_payable');
            for (const [code, words] of [
              ['6000', /switched off/u],
              ['2200', /for a tax/u],
              ['9999', /no account 9999/u],
            ] as const)
              assert.match((await c.review(code)).text, words);
            await g.holds('buyer', null, [PUT]);
            assert.match(
              (await c.at('buyer').open()).text,
              /do not have the right/u,
            );
            assert.doesNotMatch(
              await c.act(
                'account_name',
                {
                  accountId: await c.accountId('6010'),
                  ...{ currency: null, expectedVersion: '0' },
                  roleId: 'northstar.ledger:role.expense',
                },
                'buyer',
              ),
              /succeeded/u,
              'who may not set up the books said an account',
            );
          },
        );
      },
    );
  },
);
