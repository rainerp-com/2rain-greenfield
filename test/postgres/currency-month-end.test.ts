// postgres-suite: postgres-743 (estimate 49 s)
/**
 * CURRENCY-1 slice 3 on PostgreSQL: the end of a month. A loan and a dollar
 * account over three months, an open invoice whose part is turned back every
 * time, a corrected rate, two presses at once, the account in between, and the
 * books that are not closed before it is done. In CAD, worked out by hand:
 *
 *   USD 1,000.00 loan into the dollar account, USD 500.00 invoiced, both at 1.35
 *   end of   rate   bank and loan        invoice (at 675.00 again each time)
 *   month 1  1.36   +10.00 / -10.00      680.00   +5.00
 *   month 2  1.40   +40.00 / -40.00      700.00  +25.00
 *   month 3  1.38   -20.00 / +20.00      690.00  +15.00
 *   again    1.39   +10.00 / -10.00      695.00   +5.00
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

const dayBefore = (day: string) =>
  new Date(Date.parse(day) - 86_400_000).toISOString().slice(0, 10);

test(
  'the end of a month in another currency',
  { timeout: 600_000 },
  async (t) => {
    const work = bookButton([logType], LOG, 'workOutOpenAmounts', 'Month done');
    const close = bookButton(
      [logType, work.button],
      LOG,
      'closeBooks',
      'Shut the month',
    );
    const change = bookButton(
      [logType, work.button, close.button],
      LOG,
      'changeMoney',
      'Buy dollars',
    );
    await withMonthlyBooks(
      'currency-month-end',
      [logType, work.button, close.button, change.button] as Json[],
      async (w) => {
        const g = booksGaps(w);
        const f = await ledgerFileWorld(w);
        const record = await g.log('Low tide');
        const at = g.at(LOG, record, work.actionId);
        const shut = g.at(LOG, record, close.actionId);
        const start = firstOf(-3);
        const [first, second, third] = [-2, -1, 0].map((n) =>
          dayBefore(firstOf(n)),
        ) as [string, string, string];
        const [dollars, loan, between] = [
          randomUUID(),
          randomUUID(),
          randomUUID(),
        ];
        await useOtherCurrencies(
          w.pool,
          COMPANY,
          {
            USD: [
              [start, '1.35'],
              [first, '1.36'],
              [second, '1.4'],
            ],
          },
          { accounts: { '1020': [dollars, 'USD'] } },
        );
        for (const [id, code, kind] of [
          [loan, '2700', 'loan'],
          [between, '1070', 'currency_clearing'],
        ])
          await w.asOwner(
            'SELECT north_star_internal.ledger_put_account($1,$2,$3,$4,$5,true)',
            [COMPANY, id, code, `northstar.ledger:role.${kind!}`, kind],
          );
        w.accounts.set(`${COMPANY} 1020`, dollars);
        w.accounts.set(`${COMPANY} 2700`, loan);
        await f.write(
          COMPANY,
          start,
          [
            ['1020', 'D', 100_000],
            ['2700', 'C', 100_000],
          ],
          'USD',
        );
        const receivable = (
          (await w.asOwner(
            `SELECT account_id AS id, account_code AS code FROM platform.ledger_accounts
              WHERE company_id=$1 AND kind_role_id='northstar.ledger:role.receivable'`,
            [COMPANY],
          )) as unknown as readonly { id: string; code: string }[]
        )[0]!;
        await w.asOwner(
          "SELECT north_star_internal.ledger_write_entry($1,$2,'posting',$3,'USD',$4,$5,NULL)",
          [
            w.releaseId,
            COMPANY,
            JSON.stringify({ civil: start }),
            JSON.stringify([
              {
                accountId: receivable.id,
                roleId: 'northstar.ledger:role.receivable',
                side: 'D',
                amount: 50_000,
              },
              {
                accountId: w.accounts.get(`${COMPANY} 4000`),
                roleId: 'northstar.ledger:role.revenue',
                side: 'C',
                amount: 50_000,
              },
            ]),
            {
              reasonCode: 'openItem.issue',
              sourceTypeId: LOG,
              recordId: record,
              sourceHeaderRevision: 1,
              sourceLineSetVersion: 1,
              ruleId: 'northstar.app:rule.invoice',
              ruleVersion: 1,
              mapVersion: 1,
            },
          ],
        );
        const R = receivable.code;
        /** The entries of the month's end from a number on: day, reason, its lines at home. */
        const booked = async (after: number) =>
          (
            (await w.asOwner(
              `SELECT x.accounting_date||' '||x.currency_code||' '||x.reason_code||' '||sum(l.amount)||': '||
                 string_agg(a.account_code||l.side||l.home_amount,' ' ORDER BY l.line_number) AS one
                 FROM platform.ledger_entries x JOIN platform.ledger_lines l USING (tenant_id,environment_id,entry_id)
                 JOIN platform.ledger_accounts a ON (a.company_id,a.account_id)=(l.company_id,l.account_id)
                WHERE x.company_id=$1 AND x.entry_number>$2
                GROUP BY x.entry_number,x.accounting_date,x.currency_code,x.reason_code ORDER BY x.entry_number`,
              [COMPANY, after],
            )) as unknown as readonly { readonly one: string }[]
          ).map(({ one }) => one);
        const press = async (date: string) => {
          const review = await at.review({ company: COMPANY, date });
          assert.equal(review.status, 200, review.text.slice(0, 600));
          const done = await at.yes(review);
          assert.match(done.text, /Done/u, done.text.slice(0, 600));
          return review;
        };
        const closing = async (date: string) =>
          shut.yes(await shut.review({ company: COMPANY, date }));

        await t.test(
          'month one: said before the yes, booked, and what papers settle turned back',
          async () => {
            const early = await closing(first);
            assert.match(
              early.text,
              /USD 1000\.00 on account 1020 .* is not at the rate of .* Work out open amounts through/u,
              early.text.slice(0, 600),
            );
            const review = await press(first);
            assert.match(
              review.text,
              /USD 1000\.00 at 1\.36 of .*CAD 1350\.00 becomes CAD 1360\.00/u,
            );
            assert.match(review.text, /turned back the next day/u);
            assert.deepEqual(await booked(2), [
              `${first} USD currency.monthEnd 0: 1020D1000 ${R}D500 2700C1000 7100C1500 7200D1000`,
              `${firstOf(-2)} USD currency.monthEndBack 0: ${R}C500 7100D500`,
            ]);
            const again = await at.review({ company: COMPANY, date: first });
            assert.match(again.text, /Nothing is left to work out through/u);
            const done = await closing(first);
            assert.match(done.text, /Done/u, done.text.slice(0, 600));
          },
        );

        await t.test(
          'months two and three: the loan and the money are not worked out twice',
          async () => {
            await press(second);
            const missing = await at.review({ company: COMPANY, date: third });
            assert.match(
              missing.text,
              /The last rate for USD is of .*Type one/u,
            );
            await w.asOwner(
              "SELECT north_star_internal.dated_factor_record($1,'currency','USD','CAD',$2,1.38,'person',NULL,gen_random_uuid())",
              [COMPANY, third],
            );
            await press(third);
            assert.deepEqual(await booked(4), [
              `${second} USD currency.monthEnd 0: 1020D4000 ${R}D2500 2700C4000 7100C6500 7200D4000`,
              `${firstOf(-1)} USD currency.monthEndBack 0: ${R}C2500 7100D2500`,
              `${third} USD currency.monthEnd 0: 1020C2000 ${R}D1500 2700D2000 7100C3500 7200D2000`,
              `${firstOf(0)} USD currency.monthEndBack 0: ${R}C1500 7100D1500`,
            ]);
            // The invoice stands at what it was issued at again; the loan at the rate of the third.
            const [stands] = await w.asOwner(
              `SELECT sum(CASE l.side WHEN 'D' THEN l.home_amount ELSE -l.home_amount END) FILTER (WHERE l.account_id=$1)::int AS invoice,
                 sum(CASE l.side WHEN 'D' THEN l.home_amount ELSE -l.home_amount END) FILTER (WHERE l.account_id=$2)::int AS loan
                 FROM platform.ledger_lines l`,
              [receivable.id, loan],
            );
            assert.deepEqual(stands, { invoice: 67_500, loan: -138_000 });
          },
        );

        await t.test(
          'a corrected rate books only what is missing, and of two at once one',
          async () => {
            await w.asOwner(
              "SELECT north_star_internal.dated_factor_record($1,'currency','USD','CAD',$2,1.39,'person',NULL,gen_random_uuid())",
              [COMPANY, third],
            );
            const [one, two] = [
              await at.review({ company: COMPANY, date: third }),
              await at.review({ company: COMPANY, date: third }),
            ];
            const both = await Promise.all([at.yes(one), at.yes(two)]);
            assert.equal(
              both.filter(({ text }) => /Done/u.test(text)).length,
              1,
              both.map(({ text }) => text.slice(0, 300)).join('\n'),
            );
            assert.deepEqual(await booked(8), [
              `${third} USD currency.monthEnd 0: 1020D1000 ${R}D500 2700C1000 7100C1500 7200D1000`,
              `${firstOf(0)} USD currency.monthEndBack 0: ${R}C500 7100D500`,
            ]);
            // Past the button: other figures than were shown, and nothing left to book.
            for (const [rate, words] of [
              [null, /^ledger\.monthEndNothing/u],
              ['1.391', /^ledger\.previewChanged/u],
            ] as const) {
              if (rate)
                await w.asOwner(
                  "SELECT north_star_internal.dated_factor_record($1,'currency','USD','CAD',$2,$3,'person',NULL,gen_random_uuid())",
                  [COMPANY, third, rate],
                );
              const behind = await w.world
                .invoke('bookkeeping_currency_month_end', {
                  recordId: COMPANY,
                  expectedRevision: 1,
                  arguments: { date: third, expectedRows: '0'.repeat(64) },
                } as never)
                .then(
                  () => 'it was booked',
                  (error: unknown) => (error as Error).message,
                );
              assert.match(behind, words);
            }
            await press(third);
            assert.equal((await booked(10)).length, 2);
          },
        );

        await t.test('the account in between is never worked out', async () => {
          await f.write(COMPANY, third, [
            ['1010', 'D', 50_000],
            ['3000', 'C', 50_000],
          ]);
          const moved = await w.world.invoke('bookkeeping_currency_exchange', {
            recordId: COMPANY,
            expectedRevision: 1,
            arguments: {
              from: '1010',
              to: '1020',
              left: '139.24',
              arrived: '100.00',
              date: third,
            },
          } as never);
          assert.equal(moved.outcome, 'succeeded', JSON.stringify(moved));
          // USD 1,100.00 at 1.391 is 1,530.10; it stands at 1,391.00 and 139.24.
          await press(third);
          assert.deepEqual(await booked(15), [
            `${third} USD currency.monthEnd 0: 1020C14 7200D14`,
          ]);
        });

        await t.test(
          'the bank is never asked for what a rate did',
          async () => {
            // Every line of the dollar account the bank is asked for: what came, never what a rate did.
            const [asked] = await w.asOwner(
              `SELECT string_agg(o.amount::text,' ' ORDER BY o.entry_number) AS lines FROM north_star_internal.bank_open_lines(
                 jsonb_populate_record(NULL::platform.bank_reconciliations,jsonb_build_object('tenant_id',north_star_internal.trusted_tenant_id(),
                   'environment_id',north_star_internal.trusted_environment_id(),'company_id',$1::uuid,'bank_account_id',$2::uuid,
                   'currency_code','USD','period_start',$3::date,'period_end',$4::date))) o`,
              [COMPANY, dollars, start, today()],
            );
            assert.deepEqual(asked, { lines: '100000 10000' });
          },
        );

        await t.test('refused in words, and past every door', async () => {
          assert.match(
            (await at.review({ company: COMPANY, date: today() })).text,
            /Name a day before today/u,
          );
          // An entry that names a month's end of another moment.
          await assert.rejects(
            w.asOwner(
              `SELECT north_star_internal.ledger_write_entry(gen_random_uuid(),$1,'manual',$2,'USD',$3,
                 jsonb_build_object('operationReceiptId',gen_random_uuid(),'entryOrdinal',1,'reasonCode','currency.monthEnd',
                   'monthEndId',(SELECT month_end_id FROM platform.currency_month_ends LIMIT 1)),NULL)`,
              [
                COMPANY,
                JSON.stringify({ civil: third }),
                JSON.stringify([
                  { accountId: dollars, side: 'D', amount: 0 },
                  {
                    accountId: w.accounts.get(`${COMPANY} 4000`),
                    side: 'C',
                    amount: 0,
                  },
                ]),
              ],
            ),
            /ledger\.monthEndUnbound/u,
          );
          // A row without its entries, and an amount of nothing in an entry by hand.
          await assert.rejects(
            w.asOwner(
              `INSERT INTO platform.currency_month_ends(tenant_id,environment_id,company_id,month_end_id,worked_day,currency_code,
                 booked,turned_back,principal_id,invocation_id)
               SELECT tenant_id,environment_id,company_id,gen_random_uuid(),worked_day,currency_code,booked,turned_back,principal_id,invocation_id
                 FROM platform.currency_month_ends LIMIT 1`,
            ),
            /ledger\.monthEndHalf/u,
          );
          await assert.rejects(
            f.write(
              COMPANY,
              third,
              [
                ['1020', 'D', 0],
                ['4000', 'C', 0],
              ],
              'USD',
            ),
            /ledger\.homeAmountZero|ledger_lines_amount_positive/u,
          );
          assert.equal((await booked(16)).length, 0);
        });
      },
    );
  },
);
