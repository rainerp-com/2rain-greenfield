// postgres-suite: postgres-866 (estimate 45 s)
/**
 * CURRENCY-1 slice 3 on PostgreSQL: a company in CAD with a dollar and a euro
 * account. Every report of the books adds up in CAD, with the figures worked
 * out by hand below, or in the one currency it is asked for, and never adds two.
 * The same books without a home currency stay apart in every report.
 *
 *   1  CAD 1,000.00  bank       from the owner
 *   2  USD   100.00  dollars    a sale            at 1.35   135.00
 *   3  USD    40.00  dollars    a cost paid       at 1.35    54.00
 *   4  EUR    10.00  euros      a sale            at 1.5     15.00
 *   5  CAD   139.24 to USD 100.00, bought (two entries)     139.24
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';

import { COMPANY } from '../agent/agent-world.js';
import {
  bookButton,
  cellsOf,
  LOG,
  logType,
} from '../helpers/books-gaps-world.js';
import { cents, ledgerFileWorld } from '../helpers/ledger-file-world.js';
import { firstOf, withMonthlyBooks } from '../helpers/monthly-books-world.js';
import {
  useOtherCurrencies,
  withoutHomeCurrency,
} from '../helpers/other-currency.js';
import {
  booksReportUrl,
  cashFlowReport,
} from '../helpers/source-report-designs.js';

const REPORT = cashFlowReport();

test(
  'every report of the books adds up in one currency',
  { timeout: 600_000 },
  async (t) => {
    const change = bookButton([logType], LOG, 'changeMoney', 'Buy dollars');
    const work = bookButton(
      [logType, change.button],
      LOG,
      'workOutOpenAmounts',
      'Month done',
    );
    await withMonthlyBooks(
      'currency-readers',
      [logType, change.button, work.button, REPORT],
      async (w) => {
        const f = await ledgerFileWorld(w);
        const day = firstOf(-1);
        const last = new Date(Date.parse(firstOf(0)) - 86_400_000)
          .toISOString()
          .slice(0, 10);
        const [dollars, euros, between] = [
          randomUUID(),
          randomUUID(),
          randomUUID(),
        ];
        await useOtherCurrencies(
          w.pool,
          COMPANY,
          { EUR: [[day, '1.5']], USD: [[day, '1.35']] },
          { accounts: { '1020': [dollars, 'USD'], '1030': [euros, 'EUR'] } },
        );
        w.accounts.set(`${COMPANY} 1020`, dollars);
        w.accounts.set(`${COMPANY} 1030`, euros);
        await w.asOwner(
          "SELECT north_star_internal.ledger_put_account($1,$2,'1070','northstar.ledger:role.currency_clearing','On its way',true)",
          [COMPANY, between],
        );
        await f.write(COMPANY, day, [
          ['1010', 'D', 100_000],
          ['3000', 'C', 100_000],
        ]);
        for (const [debit, credit, amount, currency] of [
          ['1020', '4000', 10_000, 'USD'],
          ['6000', '1020', 4_000, 'USD'],
          ['1030', '4000', 1_000, 'EUR'],
        ] as const)
          await f.write(
            COMPANY,
            day,
            [
              [debit, 'D', amount],
              [credit, 'C', amount],
            ],
            currency,
          );
        const bought = await w.world.invoke('bookkeeping_currency_exchange', {
          recordId: COMPANY,
          expectedRevision: 1,
          arguments: {
            from: '1010',
            to: '1020',
            left: '139.24',
            arrived: '100.00',
            date: day,
          },
        } as never);
        assert.equal(bought.outcome, 'succeeded', JSON.stringify(bought));

        const trial = async (currency?: string) =>
          (
            await f.page(COMPANY, 'trial_balance', {
              asOf: last,
              ...(currency && { currency }),
            })
          )
            .filter((row) => row.length === 6)
            .map((row) => [row[0], row[1], cents(row[4]!) - cents(row[5]!)]);
        const HOME = [
          ['CAD', '1010', 86_076],
          ['CAD', '1020', 13_500 - 5_400 + 13_924],
          ['CAD', '1030', 1_500],
          ['CAD', '3000', -100_000],
          ['CAD', '4000', -15_000],
          ['CAD', '6000', 5_400],
        ];

        await t.test(
          'the trial balance, in CAD, or in dollars alone',
          async () => {
            assert.deepEqual(await trial(), HOME);
            assert.deepEqual(await trial('CAD'), HOME);
            assert.deepEqual(await trial('USD'), [
              ['USD', '1020', 16_000],
              ['USD', '1070', -10_000],
              ['USD', '4000', -10_000],
              ['USD', '6000', 4_000],
            ]);
          },
        );
        await t.test('income and balance', async () => {
          const said = async (statement: string, currency?: string) =>
            (
              await f.page(COMPANY, statement, {
                from: day,
                asOf: last,
                ...(currency && { currency }),
              })
            )
              .filter((row) => row.length === 7 && /^\d{4}$/u.test(row[2]!))
              .map((row) => [row[0], row[2], cents(row[4]!)]);
          assert.deepEqual(await said('income_statement'), [
            ['CAD', '4000', 15_000],
            ['CAD', '6000', 5_400],
          ]);
          assert.deepEqual(await said('income_statement', 'USD'), [
            ['USD', '4000', 10_000],
            ['USD', '6000', 4_000],
          ]);
          assert.deepEqual(await said('balance_sheet'), [
            ['CAD', '1010', 86_076],
            ['CAD', '1020', 22_024],
            ['CAD', '1030', 1_500],
            ['CAD', '3000', 100_000],
          ]);
        });
        await t.test(
          'a line says what it was in its own currency, and its rate',
          async () => {
            const lines = (
              await f.page(COMPANY, 'gl_detail', { from: day, asOf: last })
            ).filter((row) => row.length > 12);
            assert.ok(lines.every(([currency]) => currency === 'CAD'));
            const sale = lines.filter((row) => row[2] === '2');
            assert.deepEqual(
              sale.map((row) => [row[4], row[8], row[10], row[11]]),
              [
                ['1020', 'manual, USD 100.00 at 1.35', '135.00', '0.00'],
                ['4000', 'manual, USD 100.00 at 1.35', '0.00', '135.00'],
              ],
            );
          },
        );
        await t.test(
          'the file for the accountant is the trial balance',
          async () => {
            const { rows } = await f.whole(COMPANY, {
              from: day,
              through: last,
            });
            assert.deepEqual(
              rows
                .filter(
                  ({ row, balance }) => row === 'closing' && cents(balance),
                )
                .map((one) => [one.currency, one.code, cents(one.balance)]),
              HOME,
            );
            const words = rows.flatMap(({ line }) =>
              line ? [line.words] : [],
            );
            assert.ok(words.includes('EUR 10.00 at 1.5'), words.join(' | '));
          },
        );
        await t.test(
          'money in and out: bought dollars came from nowhere',
          async () => {
            const report = await w.visit(
              booksReportUrl(w.app.baseUrl, REPORT, COMPANY, {
                from: day,
                through: last,
              }),
            );
            const told = cellsOf(report.html).map((cells) => cells.join(' '));
            for (const line of [
              'Customers and sales 150.00 0.00 150.00',
              'Costs paid directly 0.00 54.00 -54.00',
              'Owner 1,000.00 0.00 1,000.00',
              'Movement 1,150.00 54.00 1,096.00',
              'Together 0.00 1,096.00 1,096.00',
            ])
              assert.ok(
                told.includes(line),
                `${line} is not in ${told.join(' | ')}`,
              );
            assert.doesNotMatch(
              report.text.split('How it is made')[0]!,
              /139\.24|Not sorted|On its way/u,
            );
          },
        );
        await t.test(
          'the end of the month: at home it counts, in dollars and when paid it is nothing',
          async () => {
            const whenPaid = async () =>
              (
                (await w.asOwner(
                  `SELECT r.currency||' '||r.what||' '||r.counts||' '||sum(r.amount) AS one
                     FROM north_star_internal.ledger_cash_rows($1,$2,'paid',$3,$4,
                       ARRAY(SELECT s FROM north_star_internal.ledger_cash_settled($1,$2) s),true) r
                    GROUP BY r.currency,r.what,r.counts ORDER BY 1`,
                  [COMPANY, w.releaseId, day, last],
                )) as unknown as readonly { readonly one: string }[]
              ).map(({ one }) => one);
            const before = [await trial('USD'), await whenPaid()];
            assert.ok(before[1]!.length > 1);
            for (const [currency, rate] of [
              ['EUR', '1.45'],
              ['USD', '1.4'],
            ])
              await w.asOwner(
                "SELECT north_star_internal.dated_factor_record($1,'currency',$2,'CAD',$3,$4,'person',NULL,gen_random_uuid())",
                [COMPANY, currency, last, rate],
              );
            const [{ digest }] = (await w.asOwner(
              "SELECT encode(sha256(convert_to(north_star_internal.currency_month_end_told($1,$2)::text,'UTF8')),'hex') AS digest",
              [COMPANY, last],
            )) as unknown as readonly [{ readonly digest: string }];
            const done = await w.world.invoke(
              'bookkeeping_currency_month_end',
              {
                recordId: COMPANY,
                expectedRevision: 1,
                arguments: { date: last, expectedRows: digest },
              } as never,
            );
            assert.equal(done.outcome, 'succeeded', JSON.stringify(done));
            // USD 160.00 at 1.4 is 224.00 and stood at 220.24; EUR 10.00 at 1.45 is 14.50 and stood at 15.00.
            assert.deepEqual(
              (await trial()).filter(([, code]) =>
                ['1020', '1030', '7100', '7200'].includes(String(code)),
              ),
              [
                ['CAD', '1020', 22_400],
                ['CAD', '1030', 1_450],
                ['CAD', '7100', -376],
                ['CAD', '7200', 50],
              ],
            );
            assert.deepEqual([await trial('USD'), await whenPaid()], before);
            const report = await w.visit(
              booksReportUrl(w.app.baseUrl, REPORT, COMPANY, {
                from: day,
                through: last,
              }),
            );
            const told = cellsOf(report.html).map((cells) => cells.join(' '));
            for (const line of [
              /^Movement 1,150\.00 54\.00 1,099\.26$/u,
              /^What exchange rates did to money held .*3\.26$/u,
              /^Together 0\.00 1,099\.26 1,099\.26$/u,
            ])
              assert.ok(
                told.some((one) => line.test(one)),
                `${String(line)} is not in ${told.join(' | ')}`,
              );
          },
        );
        await t.test(
          'without a home currency nothing is added up',
          async () => {
            await withoutHomeCurrency(w.pool, COMPANY);
            const apart = await trial();
            assert.deepEqual(
              apart.filter(([currency]) => currency !== 'CAD'),
              [
                ['EUR', '1030', 1_000],
                ['EUR', '4000', -1_000],
                ['USD', '1020', 16_000],
                ['USD', '1070', -10_000],
                ['USD', '4000', -10_000],
                ['USD', '6000', 4_000],
              ],
            );
            const report = await w.visit(
              booksReportUrl(w.app.baseUrl, REPORT, COMPANY, {
                from: day,
                through: last,
              }),
            );
            for (const currency of ['CAD', 'EUR', 'USD'])
              assert.match(
                report.text,
                new RegExp(`Cash flow statement, ${currency}`, 'u'),
              );
            assert.doesNotMatch(report.text, /150\.00/u);
          },
        );
      },
    );
  },
);
