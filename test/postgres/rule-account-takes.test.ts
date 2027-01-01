// postgres-suite: postgres-650 (estimate 75 s)
/**
 * RULE-ACCOUNT-CURE on PostgreSQL: the page that says which account is used tells only
 * what is then so. Of several currencies each finds its account after the yes as before it,
 * or there is no yes; and what is owed is never split over two accounts. The review is read
 * and then the press is made, and then somebody books. Types, names and amounts are invented.
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';

import {
  bookButton,
  booksGaps,
  LOG,
  logType,
} from '../helpers/books-gaps-world.js';
import {
  NS,
  supplierTypes,
  today,
  withMonthlyBooks,
} from '../helpers/monthly-books-world.js';
import {
  DAY,
  FEE,
  FEES,
  ruleAccountWorld,
  TOLLS,
} from '../helpers/rule-account-world.js';

const PAYMENT = 'custom_office_payment';

test(
  'which account is used: the page says what is then so',
  { timeout: 900_000 },
  async (t) => {
    const own = [...TOLLS, ...FEES, supplierTypes(), logType];
    const say = bookButton(own, LOG, 'nameAccount', 'Which account');
    await withMonthlyBooks(
      'rule-account-takes',
      [...own, say.button],
      async (w) => {
        const r = ruleAccountWorld(w);
        const g = booksGaps(w);
        const supplier = await w.supplier('Net loft');
        const opened = async (
          code: string,
          accounts: readonly (readonly [code: string, kind: string])[],
        ) => {
          const c = await r.company(code);
          await c.begins();
          for (const [number, kind] of accounts) await c.account(number, kind);
          const log = await g.log('Slack water', c.companyId);
          const at = g.at(LOG, log, say.actionId, { company: c.companyId });
          const review = (accountId: string, currency = '') =>
            at.review({ company: c.companyId, accountId, currency });
          /** The review is refused, and so is the act behind it. */
          const mayNot = async (
            accountId: string,
            currency: string,
            words: RegExp,
            reason: string,
          ) => {
            const seen = await review(accountId, currency);
            assert.match(seen.text, words, reason);
            const [kind, version] = (
              await w.asOwner<{ kind: string; version: string }>(
                `SELECT a.kind_role_id AS kind, m.version::text AS version FROM platform.ledger_accounts a
                   JOIN platform.ledger_account_maps m USING (tenant_id,environment_id,company_id) WHERE a.company_id=$1 AND a.account_code=$2`,
                [c.companyId, accountId],
              )
            ).flatMap((one) => [one.kind, one.version]);
            const past = await c.act('account_name', {
              accountId: await c.accountId(accountId),
              currency: currency || null,
              roleId: kind!,
              expectedVersion: version!,
            });
            assert.match(past, /ledger\.name(?:Currency|Splits)/u, reason);
          };
          return {
            ...c,
            review,
            mayNot,
            named: async (accountId: string, currency = '') => {
              const seen = await review(accountId, currency);
              const done = await at.yes(seen);
              assert.match(done.text, /Done/u, done.text.slice(0, 900));
              return seen.text;
            },
            fee: async (currency: string) => {
              const id = await c.toll('9', currency, FEE);
              const said = await c.step(id, 'book', FEE);
              return said === 'succeeded' ? (await c.lines(id))[1]! : said;
            },
            pays: async (bill: string, amount: string) => {
              const id = randomUUID();
              const at = (local: string) => `${NS}:field.${PAYMENT}_${local}`;
              await r.done(`${PAYMENT}_create`, {
                recordId: id,
                legalEntityId: c.companyId,
                relations: { [`${NS}:relation.${PAYMENT}_supplier`]: supplier },
                values: {
                  [at('name')]: 'P',
                  [at('currency')]: 'CAD',
                  [at('document_date')]: today(),
                  [at('amount')]: amount,
                },
              });
              await w.issue(PAYMENT, id, undefined, c.companyId);
              await r.done('custom_office_allocation_create', {
                recordId: id,
                expectedRevision: 2,
                arguments: {
                  lines: [
                    { applicationId: randomUUID(), target: bill, amount },
                  ],
                },
              } as unknown as Parameters<typeof r.done>[1]);
              return c.lines(id);
            },
            /** What stands on an account now, the debit side above nothing. */
            stands: async (code: string) =>
              (
                await w.asOwner<{ n: string }>(
                  `SELECT coalesce(sum(b.debit_total-b.credit_total),0)::text AS n FROM platform.ledger_balances b
                     JOIN platform.ledger_accounts a USING (tenant_id,environment_id,company_id,account_id) WHERE a.company_id=$1 AND a.account_code=$2`,
                  [c.companyId, code],
                )
              )[0]!.n,
          };
        };

        await t.test(
          'a bank that takes one currency is never said for the others',
          async () => {
            const c = await opened('TILLS', [
              ['6000', 'expense'],
              ['1000', 'cash'],
              ['1020', 'cash'],
              ['7100', 'exchange_gain'],
              ['7200', 'exchange_loss'],
            ]);
            await c.acted('currency_setup', {
              ...{ homeCurrency: 'CAD', currencies: 'USD', rateDays: '' },
              ...{ gainAccount: '7100', lossAccount: '7200' },
              ...{ monthGainAccount: '', monthLossAccount: '' },
              expectedSetup: '',
            });
            await c.acted('currency_rate', {
              ...{ currency: 'USD', date: DAY, rate: '1.4', sure: '' },
            });
            await c.acted('currency_account', {
              account: '1020',
              currency: 'USD',
            });
            // Both work, and nobody named one.
            assert.equal(await c.fee('CAD'), '1000 C 900 CAD');
            assert.equal(await c.fee('USD'), '1020 C 900 USD');
            await c.mayNot(
              '1020',
              '',
              /1020 No 1020 takes USD alone, and this company also uses CAD\..*Say it for USD alone/u,
              'a US bank was said for all currencies, and home money found none',
            );
            await c.mayNot(
              '1000',
              '',
              /1000 No 1000 takes CAD alone, and this company also uses USD\..*Say it for CAD alone/u,
              'the till was said for all currencies, and dollars found none',
            );
            await c.mayNot(
              '1000',
              'USD',
              /1000 No 1000 takes CAD alone, so it cannot be used for amounts in USD/u,
              'the till was said for dollars, and dollars found none',
            );
            assert.equal(await c.fee('CAD'), '1000 C 900 CAD');
            assert.equal(await c.fee('USD'), '1020 C 900 USD');
            // For its own currency it goes, and the page says what each finds.
            const read = await c.named('1020', 'USD');
            assert.match(
              read,
              /None was said; 1020 No 1020 is the only one in use/u,
            );
            assert.match(read, /Amounts in CAD still go to 1000 No 1000\./u);
            assert.doesNotMatch(read, /2 accounts are in use/u);
            assert.equal(await c.fee('USD'), '1020 C 900 USD');
            assert.equal(await c.fee('CAD'), '1000 C 900 CAD');
            // A currency that finds none today and after the yes is named before it.
            await c.account('1010', 'cash');
            assert.match(
              await c.named('1020', 'USD'),
              /Amounts in CAD still find no account and are refused: none was said, and 2 accounts are in use for it\./u,
            );
            assert.match(await c.fee('CAD'), /2 active accounts/u);
            // Said for all, the one that has a name of its own keeps it.
            assert.match(
              await c.named('1010'),
              /Amounts in USD still go to 1020 No 1020, which was said for that currency\./u,
            );
            assert.equal(await c.fee('CAD'), '1010 C 900 CAD');
            assert.equal(await c.fee('USD'), '1020 C 900 USD');
          },
        );

        await t.test(
          'an only account that is set aside for another own company is told as refused',
          async () => {
            const c = await opened('ASIDE', [
              ['6000', 'expense'],
              ['1910', 'other_current_asset'],
              ['2300', 'other_current_liability'],
            ]);
            await opened('ASIDEB', []);
            await c.acted('intercompany_designate', {
              ...{ counterpartyCode: 'ASIDEB', dueFromCode: '1910' },
              dueToCode: '2300',
            });
            const toll = await c.toll('40');
            assert.match(
              await c.step(toll),
              /set aside for amounts between your own companies/u,
            );
            assert.match(
              await c.named('2300'),
              /2300 No 2300 is the only one in use, but it is set aside for amounts between your own companies, so what named none was refused/u,
            );
            assert.equal(await c.step(toll), 'succeeded');
            assert.deepEqual(await c.lines(toll), [
              '6000 D 4000 CAD',
              '2300 C 4000 CAD',
            ]);
          },
        );

        const OWES: readonly (readonly [string, string])[] = [
          ['6000', 'expense'],
          ['1000', 'cash'],
          ['2000', 'payable'],
        ];
        const SPLITS =
          /Account 2000 No 2000 still holds CAD 40\.00, with one paper that is not settled\..*both begin by saying that 2000 No 2000 is used, as until now\. Leave it at that\. Or settle its papers then: once nothing is open on it, 2010 No 2010 can be said/u;

        await t.test(
          'what is owed is not split: the account used until now is said, and the bill is paid on it',
          async () => {
            const c = await opened('OWES', OWES);
            const bill = await c.bill(supplier, '40');
            assert.ok(bill.id, bill.refused);
            await c.account('2010', 'payable');
            await c.mayNot(
              '2010',
              '',
              SPLITS,
              'an account was said that splits what is owed',
            );
            await c.mayNot(
              '2010',
              'CAD',
              SPLITS,
              'an account was said that splits what is owed',
            );
            // The first way on. It holds the balance, so it always goes.
            await c.named('2000');
            assert.deepEqual(await c.pays(bill.id, '40'), [
              '1000 C 4000 CAD',
              '2000 D 4000 CAD',
            ]);
            assert.equal(await c.stands('2000'), '0');
            // The second: nothing is open any more, and a new bill goes there.
            await c.named('2010');
            const next = await c.bill(supplier, '7');
            assert.ok(next.id, next.refused);
            assert.deepEqual((await c.lines(next.id))[1], '2010 C 700 CAD');
            // And back again only once that one is settled.
            await c.mayNot(
              '2000',
              '',
              /Account 2010 No 2010 still holds CAD 7\.00/u,
              'an account was said that splits what is owed',
            );
            await c.pays(next.id, '7');
            await c.named('2000');
          },
        );

        await t.test(
          'the old account is switched off: it is switched on and said again before its bill is paid',
          async () => {
            const c = await opened('OLDOFF', OWES);
            const bill = await c.bill(supplier, '40');
            assert.ok(bill.id, bill.refused);
            await c.account('2010', 'payable');
            await c.switched('2000', 'payable', 'no');
            // A payment now would be booked on 2010, the only one in use.
            const OFF =
              /Account 2000 No 2000 still holds CAD 40\.00, with one paper that is not settled, and it is switched off\..*Do this before its papers are paid: switch 2000 No 2000 on again and say that it is used\. Then settle its papers; once nothing is open on it, 2010 No 2010 can be said/u;
            const LED =
              'the page led into a payment that leaves the debt on the old account';
            await c.mayNot('2010', '', OFF, LED);
            await c.mayNot('2010', 'CAD', OFF, LED);
            // The way it tells.
            await c.switched('2000', 'payable', 'yes');
            await c.named('2000');
            await c.mayNot(
              '2010',
              '',
              /Leave 2000 No 2000 the one that is used until its papers are settled: once nothing is open on it, 2010 No 2010 can be said/u,
              LED,
            );
            await c.switched('2000', 'payable', 'no');
            await c.mayNot(
              '2010',
              '',
              /switch 2000 No 2000 on again\. Then settle its papers;/u,
              LED,
            );
            await c.switched('2000', 'payable', 'yes');
            assert.deepEqual(await c.pays(bill.id, '40'), [
              '1000 C 4000 CAD',
              '2000 D 4000 CAD',
            ]);
            assert.equal(await c.stands('2000'), '0');
            assert.equal(await c.stands('2010'), '0');
            await c.named('2010');
            const next = await c.bill(supplier, '7');
            assert.ok(next.id, next.refused);
            assert.deepEqual((await c.lines(next.id))[1], '2010 C 700 CAD');
          },
        );

        await t.test(
          'both accounts hold something: the page says which amount stays, and the payment does so',
          async () => {
            const c = await opened('BOTHHOLD', OWES);
            const [first, second] = [
              await c.bill(supplier, '40'),
              await c.bill(supplier, '15'),
            ];
            assert.ok(first.id && second.id, first.refused ?? second.refused);
            await c.account('2010', 'payable');
            await c.switched('2000', 'payable', 'no');
            const third = await c.bill(supplier, '30');
            assert.ok(third.id, third.refused);
            assert.equal((await c.lines(third.id))[1], '2010 C 3000 CAD');
            const SILENT =
              'the page did not say that what is owed on the other account stays there';
            assert.match(
              (await c.review('2010')).text,
              /Account 2000 No 2000 also holds CAD 55\.00, with 2 papers that are not settled, and it is switched off\..*So pay them only after 2000 No 2000 is switched on again and said to be the one that is used/u,
              SILENT,
            );
            await c.switched('2000', 'payable', 'yes');
            assert.match(
              await c.named('2010'),
              /Account 2000 No 2000 also holds CAD 55\.00, with 2 papers that are not settled\. Payments of its papers would go to 2010 No 2010 from now on, and that amount would stay on 2000 No 2000 for good, for no journal may move it\. So pay them only while 2000 No 2000 is the one that is used/u,
              SILENT,
            );
            // It is so: paid now, the 55.00 stay.
            assert.deepEqual(await c.pays(second.id, '15'), [
              '1000 C 1500 CAD',
              '2010 D 1500 CAD',
            ]);
            assert.equal(await c.stands('2000'), '-5500');
            // And the way it tells: the other bill is paid where it stands.
            assert.match(
              await c.named('2000'),
              /Account 2010 No 2010 also holds CAD 15\.00, with one paper that is not settled\. Payments of its papers would go to 2000 No 2000 from now on/u,
              SILENT,
            );
            assert.deepEqual(await c.pays(first.id, '40'), [
              '1000 C 4000 CAD',
              '2000 D 4000 CAD',
            ]);
            assert.equal(await c.stands('2000'), '-1500');
            assert.match(
              (await c.review('2010')).text,
              /Account 2000 No 2000 also holds CAD 15\.00\. No paper of it is open, and that amount stays there\./u,
              SILENT,
            );
          },
        );

        await t.test(
          'another currency than the one that is owed splits nothing',
          async () => {
            const c = await opened('OTHERS', OWES);
            const bill = await c.bill(supplier, '40');
            assert.ok(bill.id, bill.refused);
            await c.account('2010', 'payable');
            await c.named('2010', 'USD');
            await c.mayNot(
              '2010',
              '',
              SPLITS,
              'an account was said that splits what is owed',
            );
          },
        );
      },
    );
  },
);
