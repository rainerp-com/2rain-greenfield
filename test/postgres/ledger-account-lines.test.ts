// postgres-suite: postgres-730 (estimate 90 s)
/**
 * LEDGER-FILE-1 on PostgreSQL, all lines of an account in one read: the lines
 * and running balances of the ledger page to its end, held against that page's
 * own totals, and nothing where they do not reach them.
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';

import { trustedContextForRequestRuntimeView } from '../../packages/runtime/src/request-runtime-view.js';
import { cents, ledgerFileWorld, sum } from '../helpers/ledger-file-world.js';
import { withMonthlyBooks } from '../helpers/monthly-books-world.js';
import { useOtherCurrencies } from '../helpers/other-currency.js';

const DAYS = { from: '2025-03-01', asOf: '2025-03-31' };

test(
  'LEDGER-FILE-1: the lines of an account in one read',
  { timeout: 900_000 },
  async (t) => {
    await withMonthlyBooks('ledger-account-lines', [], async (books) => {
      const w = await ledgerFileWorld(books);
      const rental = await w.company('RENTAL', 'Harbour Rentals');
      const shop = await w.company('SHOP', 'Corner Repairs');
      await w.write(rental, '2025-02-10', [
        ['1000', 'D', 10500],
        ['3000', 'C', 10500],
      ]);
      await w.write(rental, '2025-03-05', [
        ['1000', 'D', 700],
        ['4000', 'C', 700],
      ]);
      const jobs = Array.from({ length: 120 }, (_, n) => 100_001 + n * 3);
      for (const amount of jobs)
        await w.write(shop, '2025-03-12', [
          ['1010', 'D', amount],
          ['4000', 'C', amount],
        ]);
      const dollars = randomUUID();
      await useOtherCurrencies(
        books.pool,
        shop,
        { USD: [['2025-03-15', '1.35']] },
        { accounts: { '1020': [dollars, 'USD'] } },
      );
      books.accounts.set(`${shop} 1020`, dollars);
      await w.write(
        shop,
        '2025-03-15',
        [
          ['1020', 'D', 5000],
          ['4000', 'C', 5000],
        ],
        'USD',
      );
      /** The first page of the ledger, and every line behind it. */
      const read = async (
        company: string,
        ask: Readonly<Record<string, string>>,
        actor = 'manager',
      ) => {
        const shown = await w.page(company, 'gl_detail', ask);
        const lines = await w.as(actor, (view) =>
          w.files.detail(view, {
            company,
            from: ask.from!,
            through: ask.asOf!,
            currency: ask.currency,
            account: ask.account,
            basis: ask.basis,
            totals: shown
              .filter((row) => row.length === 8)
              .map((row) => ({
                currency: row[0]!,
                code: row[1]!,
                opening: row[4]!,
                debits: row[5]!,
                credits: row[6]!,
                closing: row[7]!,
              })),
          }),
        );
        return { shown: shown.filter((row) => row.length === 15), lines };
      };

      await t.test('the cash account: 105, 7, 112', async () => {
        const { shown, lines } = await read(rental, {
          ...DAYS,
          account: w.accounts.get(`${rental} 1000`)!,
          currency: 'CAD',
        });
        assert.deepEqual(lines, shown);
        assert.deepEqual(
          lines!.map((row) => row.slice(10, 13)),
          [['7.00', '0.00', '112.00']],
        );
      });

      await t.test('a ledger of three pages is there to its end', async () => {
        const { shown, lines } = await read(shop, {
          ...DAYS,
          account: w.accounts.get(`${shop} 4000`)!,
          currency: 'CAD',
        });
        assert.equal(shown.length, 50, 'the page holds fifty lines');
        assert.equal(lines!.length, 120, 'the lines stop before the end');
        assert.equal(
          new Set(lines!.map((row) => row[2])).size,
          120,
          'a line stands there twice',
        );
        assert.equal(sum(lines!.map((row) => cents(row[11]!))), sum(jobs));
        assert.equal(cents(lines!.at(-1)![12]!), -sum(jobs));
      });

      await t.test(
        'its first lines are the page, on every basis and with all accounts',
        async () => {
          for (const ask of [
            { ...DAYS, account: w.accounts.get(`${shop} 4000`)! },
            { from: '2025-01-01', asOf: DAYS.asOf, basis: 'fiscal' },
            { ...DAYS, currency: 'CAD', basis: 'earnings' },
            DAYS,
          ]) {
            const { shown, lines } = await read(shop, ask);
            assert.ok(lines!.length > 100);
            assert.deepEqual(lines!.slice(0, 50), shown, JSON.stringify(ask));
          }
        },
      );

      await t.test('a ledger with a line missing is not sent', async () => {
        const text = (
          await w.pool.query<{ text: string }>(
            "SELECT pg_get_functiondef('platform.ledger_file_lines(uuid,uuid,bigint,text,date,date,text,uuid,boolean,jsonb,integer)'::regprocedure) AS text",
          )
        ).rows[0]!.text;
        const planted = text.replace(
          'AND (NOT only_flow OR',
          'AND x.entry_number <> 9 AND (NOT only_flow OR',
        );
        assert.notEqual(planted, text);
        await w.pool.query(planted);
        const ask = { ...DAYS, account: w.accounts.get(`${shop} 4000`)! };
        try {
          assert.equal(
            (await read(shop, ask)).lines,
            null,
            'a ledger with a line missing was sent',
          );
        } finally {
          await w.pool.query(text);
        }
        assert.equal((await read(shop, ask)).lines!.length, 121);
      });

      await t.test('who may not read the books gets no lines', async () => {
        await w.pool.query(
          `UPDATE platform.current_policy_permission_grants g SET revoked_at = transaction_timestamp()
             FROM platform.current_policy_memberships m
            WHERE g.tenant_id = $1 AND g.permission_id = 'northstar.ledger:permission.journal_read' AND g.revoked_at IS NULL
              AND m.role_id = g.role_id AND m.principal_id = $2`,
          [
            w.tenantId,
            await w.as('buyer', (view) =>
              Promise.resolve(
                trustedContextForRequestRuntimeView(view).principalId,
              ),
            ),
          ],
        );
        const ask = { ...DAYS, account: w.accounts.get(`${shop} 4000`)! };
        assert.equal((await read(shop, ask, 'buyer')).lines, null);
        assert.equal((await read(shop, ask)).lines!.length, 121);
      });
    });
  },
);
