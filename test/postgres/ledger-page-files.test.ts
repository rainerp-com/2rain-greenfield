// postgres-suite: postgres-730 (estimate 90 s)
/**
 * LEDGER-FILE-1 on PostgreSQL, each page of the ledger as a file: the rows and
 * amounts of the page, a report of several pages to its end, and the same
 * words as the page where there is nothing for this person.
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';

import { cents, ledgerFileWorld, sum } from '../helpers/ledger-file-world.js';
import {
  NS,
  showsCashFlow,
  supplierTypes,
  withMonthlyBooks,
} from '../helpers/monthly-books-world.js';
import { withoutTags } from '../helpers/visible-text.js';

/** The body rows of the tables of a page. */
const tableRows = (html: string) =>
  [...html.matchAll(/<tr[^>]*>([\s\S]*?)<\/tr>/gu)]
    .map(([, row]) =>
      [...row!.matchAll(/<t[dh][^>]*>([\s\S]*?)<\/t[dh]>/gu)].map(([, c]) =>
        withoutTags(c!).trim(),
      ),
    )
    .filter((cells) => cells.length > 1);
/** As the page has it: 1,234.50. */
const plain = (rows: readonly (readonly string[])[]) =>
  rows.map((row) =>
    row.map((cell) =>
      /^-?[\d,]+\.\d\d$/u.test(cell) ? cell.replaceAll(',', '') : cell,
    ),
  );
const DAYS = { from: '2025-03-01', asOf: '2025-03-31' };

test(
  'LEDGER-FILE-1: the pages of the ledger as files',
  { timeout: 900_000 },
  async (t) => {
    await withMonthlyBooks(
      'ledger-page-files',
      [supplierTypes(), showsCashFlow()],
      async (books) => {
        const w = await ledgerFileWorld(books);
        const rental = await w.company('RENTAL', '=Harbour, Rentals');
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
        const codes = await w.manyAccounts(shop, 60);
        for (const code of codes)
          await w.write(shop, '2025-03-14', [
            [code, 'D', 250],
            ['1010', 'C', 250],
          ]);
        await w.write(
          shop,
          '2025-03-15',
          [
            ['1010', 'D', 5000],
            ['4000', 'C', 5000],
          ],
          'USD',
        );
        /** Page and file of one report hold the same rows. */
        const same = async (
          owner: string,
          query: string,
          ask: Readonly<Record<string, string>>,
        ) => {
          const page = await w.report(owner, query, ask, false);
          assert.match(page.text, /data-ledger-file/u, `${query}: no Download`);
          const file = await w.report(owner, query, ask);
          assert.equal(file.status, 200);
          assert.ok(file.file, `${query} is not a file`);
          const from = page.text.indexOf('<nav aria-label="Record reports">');
          const shown = tableRows(page.text.slice(from));
          assert.ok(shown.length > 2);
          assert.deepEqual(
            file.cells().filter((row) => row.length > 2),
            shown,
            `${query}: the file is not the page`,
          );
          return file;
        };

        await t.test(
          'the ledger of the cash account: 105, 7, 112',
          async () => {
            const file = await same(rental, 'gl_detail', {
              ...DAYS,
              account: w.accounts.get(`${rental} 1000`)!,
              currency: 'CAD',
            });
            const cells = file.cells();
            assert.match(
              file.text,
              /^\uFEFFGeneral ledger detail,"'=Harbour, Rentals"\r\n/u,
              'a name that begins with = could become a formula',
            );
            const at = cells.findIndex((row) => row[0] === 'Account totals');
            assert.deepEqual(cells[at + 2]!.slice(4), [
              '105.00',
              '7.00',
              '0.00',
              '112.00',
            ]);
          },
        );

        await t.test(
          'a ledger of three pages is there to its end',
          async () => {
            const file = await w.report(shop, 'gl_detail', {
              ...DAYS,
              account: w.accounts.get(`${shop} 4000`)!,
              currency: 'CAD',
              // Wherever the reader stands, a file begins at the beginning.
              cursor: 'elsewhere',
            });
            const cells = file.cells();
            const at = cells.findIndex((row) => row[0] === 'Journal lines');
            const lines = cells.slice(at + 2);
            assert.equal(lines.length, 120, 'the file stops before the end');
            assert.equal(
              new Set(lines.map((row) => row[2])).size,
              120,
              'a line stands there twice',
            );
            assert.equal(sum(lines.map((row) => cents(row[11]!))), sum(jobs));
            assert.equal(cents(lines.at(-1)![12]!), -sum(jobs));
            // Its first page is the page, line for line, on every basis and
            // with the lines of all accounts mixed.
            for (const ask of [
              { ...DAYS, account: w.accounts.get(`${shop} 4000`)! },
              { from: '2025-01-01', asOf: DAYS.asOf, basis: 'fiscal' },
              { ...DAYS, currency: 'CAD', basis: 'earnings' },
              DAYS,
            ]) {
              const [page, whole] = [
                await w.report(shop, 'gl_detail', ask, false),
                await w.report(shop, 'gl_detail', ask),
              ];
              const shown = tableRows(page.text).slice(-50);
              const all = whole.cells().filter((row) => row.length === 15);
              assert.ok(all.length > 100);
              assert.deepEqual(all.slice(1, 51), shown, JSON.stringify(ask));
            }
          },
        );

        await t.test('a ledger with a line missing is not sent', async () => {
          const name =
            'platform.ledger_file_lines(uuid,uuid,bigint,text,date,date,text,uuid,boolean,jsonb,integer)';
          const text = (
            await w.pool.query<{ text: string }>(
              'SELECT pg_get_functiondef($1::regprocedure) AS text',
              [name],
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
            const lost = await w.report(shop, 'gl_detail', ask);
            assert.equal(
              lost.file,
              null,
              'a ledger with a line missing was sent',
            );
            assert.match(lost.text, /The books changed while the file/u);
          } finally {
            await w.pool.query(text);
          }
          assert.ok((await w.report(shop, 'gl_detail', ask)).file);
        });

        await t.test(
          'the trial balance, all 62 accounts and both sums',
          async () => {
            const file = await w.report(shop, 'trial_balance', {
              asOf: DAYS.asOf,
            });
            const cells = file.cells();
            const at = cells.findIndex((row) => row[0] === 'Account balances');
            const end = cells.findIndex(
              (row) => row[0] === 'Whole trial balance',
            );
            const accounts = cells.slice(at + 2, end - 1);
            assert.equal(accounts.length, 64, 'accounts are missing');
            for (const [currency, , , total] of [
              ['CAD', '', '', sum(jobs)],
              ['USD', '', '', 5000],
            ] as const) {
              const own = accounts.filter((row) => row[0] === currency);
              assert.deepEqual(
                [
                  sum(own.map((row) => cents(row[4]!))),
                  sum(own.map((row) => cents(row[5]!))),
                ],
                [total, total],
                `${currency} does not balance`,
              );
            }
            assert.equal(
              cells.filter((row) => row[0] === 'Whole trial balance').length,
              1,
            );
            // One currency asked for is one currency in the file.
            const usd = await same(shop, 'trial_balance', {
              asOf: DAYS.asOf,
              currency: 'USD',
            });
            assert.doesNotMatch(usd.text, /CAD/u);
            const page = await w.report(
              shop,
              'trial_balance',
              { asOf: DAYS.asOf },
              false,
            );
            assert.match(page.text, /Download the whole ledger/u);
            assert.match(
              page.text,
              new RegExp(`name="company" value="${shop}"`, 'u'),
            );
          },
        );

        await t.test('income statement and balance sheet', async () => {
          const income = await same(shop, 'income_statement', DAYS);
          assert.match(
            income.file ?? '',
            /^income-statement-corner-repairs-\d{4}-\d\d-\d\d\.csv$/u,
          );
          await same(shop, 'balance_sheet', DAYS);
          const other = await w.report(shop, 'income_statement', DAYS, false);
          assert.doesNotMatch(other.text, /Download the whole ledger/u);
        });

        await t.test(
          'the cash flow statement, amounts without commas',
          async () => {
            const ask = {
              surface: `${NS}:surface.legal_entity_detail`,
              record: shop,
              books: 'cash',
              from: DAYS.from,
              through: DAYS.asOf,
            };
            const page = await w.get(ask);
            assert.match(page.text, /data-ledger-file/u);
            const file = await w.get({ ...ask, export: 'csv' });
            assert.ok(file.file);
            const rows = file
              .cells()
              .filter((row) => row.length > 3 && row[0] !== 'Currency');
            assert.deepEqual(
              rows.map((row) => row.slice(1)),
              plain(
                tableRows(page.text).filter((row) =>
                  /\d\.\d\d$/u.test(row.at(-1)!),
                ),
              ),
            );
            const own = rows.filter((row) => row[0] === 'CAD');
            assert.equal(
              cents(own.at(-1)![4]!),
              sum(jobs) - 60 * 250,
              'the money at the end is not what was worked out by hand',
            );
          },
        );

        await t.test(
          'what we owe, and the statement of one supplier',
          async () => {
            const supplier = await w.supplier('Supplier A');
            await w.bill(supplier, 'Parts', '1234.5', '2025-03-10', rental);
            await w.bill(supplier, 'Rent', '100', '2025-03-20', rental);
            const ask = {
              openAccounts: 'payable',
              company: rental,
              day: '2025-03-31',
            };
            const page = await w.get(ask);
            assert.match(page.text, /data-ledger-file/u, page.text.slice(-900));
            const file = await w.get({ ...ask, export: 'csv' });
            assert.match(
              file.file ?? '',
              /^what-we-owe-harbour-rentals-2025-03-31-/u,
            );
            const row = file.cells().find((one) => one[1] === 'Supplier A')!;
            assert.deepEqual(
              [row[0], ...row.slice(-3)].map(String),
              ['CAD', '1334.50', '0.00', '1334.50'],
              'what we owe is not what was worked out by hand',
            );
            const one = await w.get({
              ...ask,
              party: supplier,
              since: '2025-03-15',
              export: 'csv',
            });
            assert.deepEqual(
              one
                .cells()
                .filter((cells) => cells[0] === 'CAD' && cells.length === 7)
                .map((cells) => [cells[1], cells.at(-1)]),
              [
                ['2025-03-15', '1234.50'],
                ['2025-03-20', '1334.50'],
                ['2025-03-31', '1334.50'],
              ],
            );
          },
        );

        await t.test(
          'where the page has nothing, there is no file',
          async () => {
            for (const owner of [randomUUID(), 'x']) {
              const [page, file] = [
                await w.report(owner, 'trial_balance', {}, false),
                await w.report(owner, 'trial_balance', {}),
              ];
              assert.equal(file.file, null);
              assert.equal(file.status, page.status);
            }
            const wrong = { from: '2025-04-01', asOf: '2025-03-01' };
            const file = await w.report(shop, 'gl_detail', wrong);
            assert.equal(file.file, null, 'a report that is refused is a file');
            assert.match(file.text, /Report unavailable/u);
          },
        );

        await t.test(
          'who may not read the ledger reports gets no file',
          async () => {
            await w.pool.query(
              `UPDATE platform.current_policy_permission_grants SET revoked_at = transaction_timestamp()
              WHERE tenant_id = $1 AND permission_id = 'northstar.ledger:permission.journal_read' AND revoked_at IS NULL`,
              [w.tenantId],
            );
            await w.pool.query(
              'UPDATE platform.current_policy_epochs SET policy_version = policy_version + 1 WHERE tenant_id = $1',
              [w.tenantId],
            );
            for (const query of [
              'trial_balance',
              'gl_detail',
              'income_statement',
              'balance_sheet',
            ]) {
              const none = await w.report(shop, query, {});
              assert.equal(
                none.file,
                null,
                `${query} was sent without the right`,
              );
              assert.doesNotMatch(none.text, /data-ledger-file/u);
            }
            assert.equal((await w.whole(shop)).file, null);
          },
        );
      },
    );
  },
);
