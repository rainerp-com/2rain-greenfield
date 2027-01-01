// postgres-suite: postgres-891 (estimate 53 s)
/**
 * CURRENCY-1 slice 2 on PostgreSQL: an account says its currency and takes no
 * other; money that changes its currency is two entries with one home amount,
 * neither gain nor loss, and is taken back whole, each entry at its own worth.
 * By buttons on a record type no line of the program knows.
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';

import { COMPANY } from '../agent/agent-world.js';
import {
  bookButton,
  booksGaps,
  LOG,
  logType,
} from '../helpers/books-gaps-world.js';
import { ledgerFileWorld } from '../helpers/ledger-file-world.js';
import {
  firstOf,
  today,
  withMonthlyBooks,
  type Json,
} from '../helpers/monthly-books-world.js';
import { useOtherCurrencies } from '../helpers/other-currency.js';

test(
  'an account in dollars, and money that changes its currency',
  { timeout: 600_000 },
  async (t) => {
    const says = bookButton([logType], LOG, 'sayAccountCurrency', 'In dollars');
    const change = bookButton(
      [logType, says.button],
      LOG,
      'changeMoney',
      'Buy dollars',
    );
    const back = bookButton(
      [logType, says.button, change.button],
      LOG,
      'takeChangedMoneyBack',
      'Not bought',
    );
    await withMonthlyBooks(
      'currency-money',
      [logType, says.button, change.button, back.button] as Json[],
      async (w) => {
        const g = booksGaps(w);
        const f = await ledgerFileWorld(w);
        const other = await f.company('SHED', 'Tool Shed');
        const record = await g.log('Spring tide');
        const on = (action: string, more = {}) =>
          g.at(LOG, record, action, more);
        const day = firstOf(-1);
        const account = async (code: string, kind: string, label: string) => {
          const id = randomUUID();
          await w.asOwner(
            'SELECT north_star_internal.ledger_put_account($1,$2,$3,$4,$5,true)',
            [COMPANY, id, code, `northstar.ledger:role.${kind}`, label],
          );
          w.accounts.set(`${COMPANY} ${code}`, id);
        };
        await account('1020', 'cash', 'Dollar bank');
        await account('1030', 'cash', 'Euro bank');
        await f.write(COMPANY, day, [
          ['1010', 'D', 500_000],
          ['3000', 'C', 500_000],
        ]);
        await useOtherCurrencies(w.pool, COMPANY, {
          EUR: [[day, '1.5']],
          USD: [[day, '1.35']],
        });
        /** Every entry, a line each: number, currency, reason, then its lines with their worth. */
        const entries = async (company: string = COMPANY) =>
          (
            (await w.asOwner(
              `SELECT x.entry_number||' '||x.currency_code||' '||coalesce(x.reason_code,'-')||': '||
                 string_agg(a.account_code||l.side||l.amount||'='||l.home_amount,' ' ORDER BY l.line_number) AS one
                 FROM platform.ledger_entries x JOIN platform.ledger_lines l USING (tenant_id,environment_id,entry_id)
                 JOIN platform.ledger_accounts a ON (a.company_id,a.account_id)=(l.company_id,l.account_id)
                WHERE x.company_id=$1 GROUP BY x.entry_number,x.currency_code,x.reason_code ORDER BY x.entry_number`,
              [company],
            )) as unknown as readonly { readonly one: string }[]
          ).map(({ one }) => one);
        const bought = {
          company: COMPANY,
          from: '1010',
          to: '1020',
          left: '1392.40',
          arrived: '1000',
          date: day,
          words: 'Dollars for the rope maker',
        };

        await t.test(
          'a bank account says its currency and takes no other',
          async () => {
            const dollars: readonly (readonly [string, 'D' | 'C', number])[] = [
              ['1020', 'D', 100],
              ['3000', 'C', 100],
            ];
            await assert.rejects(
              f.write(COMPANY, day, dollars, 'USD'),
              /ledger\.accountCurrency: 1020 Dollar bank, CAD, USD/u,
            );
            for (const [code, currency] of [
              ['1020', 'USD'],
              ['1030', 'eur'],
            ] as const)
              assert.match(
                (
                  await on(says.actionId).yes(
                    await on(says.actionId).review({
                      company: COMPANY,
                      account: code,
                      currency,
                    }),
                  )
                ).text,
                /Done/u,
              );
            await assert.rejects(
              f.write(COMPANY, day, dollars),
              /ledger\.accountCurrency: 1020 Dollar bank, USD, CAD/u,
            );
            for (const [asked, words] of [
              [
                { account: '1010', currency: 'USD' },
                /1010 Bank holds CAD already/u,
              ],
              [{ account: '4000', currency: 'USD' }, /says no currency/u],
              [
                { account: '1000', currency: 'XYZ' },
                /kept in CAD\. Set up XYZ/u,
              ],
            ] as const) {
              const refused = await on(says.actionId).yes(
                await on(says.actionId).review({ company: COMPANY, ...asked }),
              );
              assert.notEqual(refused.status, 200);
              assert.match(refused.text, words);
            }
            assert.equal((await entries()).length, 1);
          },
        );

        await t.test(
          '1,392.40 left, 1,000.00 USD arrived: no gain, no loss',
          async () => {
            const at = on(change.actionId);
            assert.match(
              (await at.review(bought)).text,
              /Put one of the kind currency_clearing first/u,
            );
            await account('1070', 'currency_clearing', 'On its way');
            const review = await at.review(bought);
            assert.equal(review.status, 200, review.text.slice(0, 600));
            assert.match(review.text, /CAD 1392\.40.*USD 1000/su);
            assert.match(review.text, /neither gain nor loss/u);
            assert.equal((await entries()).length, 1, 'the review posted');
            const key = randomUUID();
            await Promise.all([at.yes(review, key), at.yes(review, key)]);
            assert.match((await at.yes(review, key)).text, /done already/u);
            assert.deepEqual((await entries()).slice(1), [
              '2 CAD currency.exchange: 1070D139240=139240 1010C139240=139240',
              '3 USD currency.exchange: 1020D100000=139240 1070C100000=139240',
            ]);
          },
        );

        await t.test('refused in words, and nothing is booked', async () => {
          for (const [more, words] of [
            [{ to: '1000' }, /Both accounts are in CAD/u],
            [{ to: '4000' }, /“4000” is no cash or bank account/u],
            [{ left: '1,392' }, /are numbers/u],
            [{ date: firstOf(1) }, /Name today or an earlier day/u],
          ] as const) {
            const refused = await on(change.actionId).review({
              ...bought,
              ...more,
            });
            assert.notEqual(refused.status, 200, refused.text.slice(0, 300));
            assert.match(refused.text, words);
          }
          assert.equal((await entries()).length, 3);
        });

        await t.test(
          'dollars to euros: both worth what left, at the rate that was shown',
          async () => {
            const asked = {
              ...bought,
              from: '1020',
              to: '1030',
              left: '100.00',
              arrived: '91.23',
            };
            const at = on(change.actionId);
            const early = await at.review(asked);
            assert.match(early.text, /USD 100\.00 at 1\.35/u);
            await w.asOwner(
              "SELECT north_star_internal.dated_factor_record($1,'currency','USD','CAD',$2,1.4,'person',NULL,gen_random_uuid())",
              [COMPANY, day],
            );
            const stale = await at.yes(early);
            assert.notEqual(
              stale.status,
              200,
              'another rate than was shown was booked',
            );
            // And the ledger itself, for whoever is past the button's own reading.
            const behind = await w.world
              .invoke('bookkeeping_currency_exchange', {
                recordId: COMPANY,
                expectedRevision: 1,
                arguments: {
                  from: '1020',
                  to: '1030',
                  left: '100.00',
                  arrived: '91.23',
                  date: day,
                  expectedRate: randomUUID(),
                },
              } as never)
              .then(
                () => 'another rate than was shown was booked',
                (error: unknown) => (error as Error).message,
              );
            assert.match(behind, /^ledger\.previewChanged/u);
            assert.match((await at.yes(await at.review(asked))).text, /Done/u);
            assert.deepEqual((await entries()).slice(3), [
              '4 USD currency.exchange: 1070D10000=14000 1020C10000=14000',
              '5 EUR currency.exchange: 1030D9123=14000 1070C9123=14000',
            ]);
          },
        );

        await t.test('half of it is nothing, whoever writes', async () => {
          await assert.rejects(
            w.asOwner(
              `INSERT INTO platform.currency_exchanges(tenant_id,environment_id,company_id,exchange_id,moved_on,from_account_id,to_account_id,
                 between_account_id,from_currency,to_currency,left_amount,arrived_amount,home_amount,principal_id,invocation_id)
               SELECT tenant_id,environment_id,company_id,gen_random_uuid(),moved_on,from_account_id,to_account_id,between_account_id,from_currency,
                 to_currency,left_amount,arrived_amount,home_amount,principal_id,invocation_id FROM platform.currency_exchanges LIMIT 1`,
            ),
            /ledger\.exchangeHalf/u,
          );
          // An entry that names an exchange of another moment.
          await assert.rejects(
            w.asOwner(
              `SELECT north_star_internal.ledger_write_entry(gen_random_uuid(),$1,'manual',$2,'USD',$3,
                 jsonb_build_object('operationReceiptId',gen_random_uuid(),'entryOrdinal',1,'reasonCode','currency.exchange',
                   'exchangeId',(SELECT exchange_id FROM platform.currency_exchanges LIMIT 1)),NULL)`,
              [
                COMPANY,
                JSON.stringify({ civil: day }),
                JSON.stringify([
                  {
                    accountId: w.accounts.get(`${COMPANY} 1020`),
                    side: 'D',
                    amount: 100_000,
                  },
                  {
                    accountId: w.accounts.get(`${COMPANY} 1070`),
                    side: 'C',
                    amount: 100_000,
                  },
                ]),
              ],
            ),
            /ledger\.exchangeUnbound/u,
          );
          assert.equal((await entries()).length, 5);
        });

        await t.test(
          'taken back whole, today, once, each at its own worth',
          async () => {
            const at = on(back.actionId);
            const review = await at.review({
              company: COMPANY,
              entryNumber: '3',
              reason: 'Wrong day',
            });
            assert.match(
              review.text,
              /CAD 1392\.40 left 1010 Bank/u,
              review.text.slice(0, 500),
            );
            const twin = await at.review({
              company: COMPANY,
              entryNumber: '2',
              reason: 'Wrong day',
            });
            const both = await Promise.all([at.yes(review), at.yes(twin)]);
            assert.equal(
              both.filter(({ text }) => /Done/u.test(text)).length,
              1,
              both.map(({ text }) => text.slice(0, 300)).join('\n'),
            );
            assert.deepEqual((await entries()).slice(5), [
              '6 CAD currency.exchangeVoid: 1070C139240=139240 1010D139240=139240',
              '7 USD currency.exchangeVoid: 1020C100000=139240 1070D100000=139240',
            ]);
            const again = await at.review({
              company: COMPANY,
              entryNumber: '3',
              reason: 'Again',
            });
            assert.match(again.text, /taken back already/u);
            const [between] = await w.asOwner(
              `SELECT sum(CASE l.side WHEN 'D' THEN l.home_amount ELSE -l.home_amount END)::int AS home, max(x.accounting_date)::text AS last
               FROM platform.ledger_lines l JOIN platform.ledger_entries x USING (tenant_id,environment_id,entry_id) WHERE l.account_id=$1`,
              [w.accounts.get(`${COMPANY} 1070`)],
            );
            assert.deepEqual(between, { home: 0, last: today() });
          },
        );

        await t.test('another company finds none of it', async () => {
          const at = on(back.actionId);
          const theirs = await at.review({
            company: other,
            entryNumber: '4',
            reason: 'Not mine',
          });
          assert.match(theirs.text, /is no money that changed its currency/u);
          const cross = await on(change.actionId).review({
            ...bought,
            company: other,
          });
          assert.notEqual(cross.status, 200);
          assert.deepEqual(await entries(other), []);
        });
      },
    );
  },
);
