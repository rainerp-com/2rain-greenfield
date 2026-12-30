// postgres-suite: postgres-242 (estimate 80 s)
/**
 * BOOKS-REPORT-1 on PostgreSQL: the cash flow statement as a report a company
 * made on the general form, beside its journal entries: 1,000.00 at the start; customers 300.00
 * in, suppliers 175.00 out, rent 100.00 out, and 400.00 from one own account to
 * another: 25.00 of movement and 1,025.00 at the end. What cannot be sorted
 * stands under its own name; a void is taken off where it stood; another
 * company's money is not here.
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';

import { COMPANY } from '../agent/agent-world.js';
import {
  firstOf,
  NS,
  PAYMENT_TYPE,
  supplierTypes,
  withMonthlyBooks,
} from '../helpers/monthly-books-world.js';
import {
  booksReportUrl,
  cashFlowReport,
} from '../helpers/source-report-designs.js';
import { withoutTags } from '../helpers/visible-text.js';
import { useOtherCurrencies } from '../helpers/other-currency.js';

const REPORT = cashFlowReport();

type Line = readonly [account: string, side: 'D' | 'C', cents: number];

test(
  'BOOKS-REPORT-1: money in and out by kind ties to what the accounts hold',
  { timeout: 900_000 },
  async (t) => {
    await withMonthlyBooks(
      'cash-flow',
      [supplierTypes(), REPORT],
      async (w) => {
        /** One entry by the ledger's one writer, dated a day of this month's
         * predecessor or before it. */
        const write = (
          day: string,
          lines: readonly Line[],
          currency = 'CAD',
          company: string = COMPANY,
        ) =>
          w.asOwner(
            `SELECT north_star_internal.ledger_write_entry($1,$2,'manual',$3,$4,$5,$6,NULL)`,
            [
              w.releaseId,
              company,
              JSON.stringify({ civil: day }),
              currency,
              JSON.stringify(
                lines.map(([code, side, amount]) => ({
                  accountId: w.accounts.get(`${company} ${code}`),
                  side,
                  amount,
                })),
              ),
              { operationReceiptId: randomUUID(), entryOrdinal: 1 },
            ],
          );
        const inside = firstOf(-1);
        const before = firstOf(-2);
        const last = new Date(Date.parse(firstOf(0)) - 86_400_000)
          .toISOString()
          .slice(0, 10);
        const page = (from = inside, through = last, company = COMPANY) =>
          w.visit(
            booksReportUrl(w.app.baseUrl, REPORT, company, { from, through }),
          );
        const rows = (html: string) =>
          [...html.matchAll(/<tr[^>]*>([\s\S]*?)<\/tr>/gu)]
            .map(([, row]) =>
              [...row!.matchAll(/<td[^>]*>([\s\S]*?)<\/td>/gu)].map(([, c]) =>
                withoutTags(c!),
              ),
            )
            .filter((cells) => cells.length);

        await write(before, [
          ['1010', 'D', 100000],
          ['3000', 'C', 100000],
        ]);
        await write(inside, [
          ['1050', 'D', 30000],
          ['4000', 'C', 30000],
        ]);
        await write(inside, [
          ['6000', 'D', 10000],
          ['1010', 'C', 10000],
        ]);
        // Banked later, and moved between own accounts: nothing came or went.
        await write(inside, [
          ['1010', 'D', 30000],
          ['1050', 'C', 30000],
        ]);
        await write(inside, [
          ['1000', 'D', 40000],
          ['1010', 'C', 40000],
        ]);
        const supplier = await w.supplier('Supplier A');
        const bank = w.accounts.get(`${COMPANY} 1010`)!;
        const paid = async (amount: string, date: string) => {
          const recordId = randomUUID();
          const own = (local: string) =>
            `${NS}:field.custom_office_payment_${local}`;
          const made = await w.world.invoke('custom_office_payment_create', {
            recordId,
            legalEntityId: COMPANY,
            values: {
              [own('name')]: 'Paid',
              [own('currency')]: 'CAD',
              [own('document_date')]: date,
              [own('amount')]: amount,
            },
            relations: {
              [`${NS}:relation.custom_office_payment_supplier`]: supplier,
            },
          } as never);
          assert.equal(made.outcome, 'succeeded');
          await w.issue('custom_office_payment', recordId, bank);
          return recordId;
        };
        await paid('175', inside);

        await t.test(
          'opening plus movement is closing, and a transfer is nothing',
          async () => {
            const flow = await page();
            assert.equal(flow.status, 200, flow.text.slice(0, 500));
            assert.deepEqual(
              rows(flow.html),
              [
                ['Customers and sales', '300.00', '0.00', '300.00'],
                ['Suppliers and costs owed', '0.00', '175.00', '-175.00'],
                ['Costs paid directly', '0.00', '100.00', '-100.00'],
                ['Movement', '300.00', '275.00', '25.00'],
                ['1000 Till', '0.00', '400.00', '400.00'],
                ['1010 Bank', '1,000.00', '-375.00', '625.00'],
                ['1050 Undeposited funds', '0.00', '0.00', '0.00'],
                ['Together', '1,000.00', '25.00', '1,025.00'],
              ],
              'the statement is not the one worked out by hand',
            );
            assert.match(
              flow.text,
              /1,000\.00 at the start, plus 25\.00 of movement\. At the end there is 1,025\.00, the same\./u,
            );
            const company = await w.visit(w.listUrl('bookkeeping_draft'));
            assert.match(company.text, /Cash flow statement/u);
          },
        );

        await t.test(
          'an entry for several kinds is not sorted; one side by side is, each by its own amount',
          async () => {
            // 80.00 left the bank: rent 100.00, of which 20.00 was borrowed.
            await write(inside, [
              ['6000', 'D', 10000],
              ['2500', 'C', 2000],
              ['1010', 'C', 8000],
            ]);
            // Rent and a loan repaid in one payment: both went out.
            await write(inside, [
              ['6000', 'D', 700],
              ['2500', 'D', 300],
              ['1010', 'C', 1000],
            ]);
            // Moved between own accounts, less the bank's fee.
            await write(inside, [
              ['1000', 'D', 4900],
              ['6100', 'D', 100],
              ['1010', 'C', 5000],
            ]);
            const flow = await page();
            const said = rows(flow.html);
            assert.deepEqual(
              said.slice(0, 6),
              [
                ['Customers and sales', '300.00', '0.00', '300.00'],
                ['Suppliers and costs owed', '0.00', '175.00', '-175.00'],
                ['Costs paid directly', '0.00', '108.00', '-108.00'],
                ['Loans', '0.00', '3.00', '-3.00'],
                ['Not sorted', '0.00', '80.00', '-80.00'],
                ['Movement', '300.00', '366.00', '-66.00'],
              ],
              'an entry for several kinds was sorted',
            );
            assert.deepEqual(said.at(-1), [
              'Together',
              '1,000.00',
              '-66.00',
              '934.00',
            ]);
            assert.match(flow.text, /Journal entry 7 of .*: CAD -80\.00/u);
            assert.doesNotMatch(flow.text, /not listed/u);
          },
        );

        await t.test(
          'a voided payment is taken off where it stood',
          async () => {
            const recordId = await paid('60', inside);
            assert.deepEqual(
              rows((await page()).html)[1],
              ['Suppliers and costs owed', '0.00', '235.00', '-235.00'],
              'the payment does not stand where it was made',
            );
            const gone = await w.world.invoke(
              'custom_office_payment_action_void',
              { recordId, expectedRevision: 2, arguments: {} },
            );
            assert.equal(gone.outcome, 'succeeded', JSON.stringify(gone));
            const [entry] = await w.asOwner<{ day: string }>(
              'SELECT accounting_date::text AS day FROM platform.ledger_entries ORDER BY entry_number DESC LIMIT 1',
            );
            const flow = await page(inside, entry!.day);
            assert.deepEqual(
              rows(flow.html)[1],
              ['Suppliers and costs owed', '0.00', '175.00', '-175.00'],
              'a voided payment still counts as money out',
            );
            assert.match(flow.text, /, the same\./u);
            assert.equal(
              (await w.documents(PAYMENT_TYPE)).filter(
                (p) => p.state === 'void',
              ).length,
              1,
            );
          },
        );

        await t.test(
          'another currency stands apart; another company is not here',
          async () => {
            const dollars = randomUUID();
            await useOtherCurrencies(
              w.pool,
              COMPANY,
              { USD: [[inside, '1.35']] },
              { accounts: { '1020': [dollars, 'USD'] } },
            );
            w.accounts.set(`${COMPANY} 1020`, dollars);
            await write(
              inside,
              [
                ['1020', 'D', 5000],
                ['4000', 'C', 5000],
              ],
              'USD',
            );
            const other = randomUUID();
            const made = await w.world.invoke('legal_entity_create', {
              recordId: other,
              relations: {},
              values: {
                [`${NS}:field.legal_entity_code`]: 'SECOND',
                [`${NS}:field.legal_entity_name`]: 'Second company',
                [`${NS}:field.legal_entity_is_default`]: false,
                [`${NS}:field.legal_entity_status`]: `${NS}:option.legal_entity_status_active`,
              },
            });
            assert.equal(made.outcome, 'succeeded');
            await w.openBooks(other);
            await write(
              inside,
              [
                ['1010', 'D', 999900],
                ['4000', 'C', 999900],
              ],
              'CAD',
              other,
            );
            const flow = await page();
            assert.match(flow.text, /Cash flow statement, USD/u);
            assert.deepEqual(rows(flow.html).at(-1), [
              'Together',
              '0.00',
              '50.00',
              '50.00',
            ]);
            assert.doesNotMatch(flow.text, /9,999/u);
            // Fifty more for several kinds: 51 in all, and one is not listed.
            for (let n = 0; n < 50; n += 1)
              await write(inside, [
                ['6000', 'D', 200],
                ['2500', 'C', 100],
                ['1010', 'C', 100],
              ]);
            assert.match(
              (await page()).text,
              /the first 50 of 51: 1 more is counted above and not listed/u,
              'the entries that are not listed are not counted',
            );
            const theirs = await page(inside, last, other as never);
            assert.match(theirs.text, /9,999\.00/u);
          },
        );

        await t.test('who may not read the books reads nothing', async () => {
          // A day that cannot be; one before the first moves it (NEW-YEAR-1).
          assert.equal((await page('2026-02-30', inside)).status, 422);
          assert.match((await page(last, inside)).text, /It was moved to/u);
          await w.pool.query(
            `UPDATE platform.current_policy_permission_grants SET revoked_at = transaction_timestamp()
              WHERE tenant_id = $1 AND permission_id = 'northstar.ledger:permission.journal_read' AND revoked_at IS NULL`,
            [w.tenantId],
          );
          await w.pool.query(
            'UPDATE platform.current_policy_epochs SET policy_version = policy_version + 1 WHERE tenant_id = $1',
            [w.tenantId],
          );
          const none = await page();
          assert.doesNotMatch(
            none.text,
            /300\.00|Movement/u,
            'the books were read without the right to',
          );
          assert.match(none.text, /you may not read it/u);
        });
      },
    );
  },
);
