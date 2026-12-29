// postgres-suite: postgres-272 (estimate 100 s)
/**
 * BATCH-272, the second join: a normal month (BOOKS-MONTH-1) with tax
 * (SALES-TAX-T7A, T8). Invented: tax A 10 % and claimed back, tax B 4 % and not.
 * By hand: bills of 100.00 with tax A, 110.00, and of 50.00 with both, 57.00,
 * are paid with one yes, 167.00; the report says 15.00 to claim back before and
 * after. A journal with a tax line repeats without its tax, and says so.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import { ledgerRefusalSentence } from '../../apps/web/src/ledger-refusals.js';
import { COMPANY } from '../agent/agent-world.js';
import {
  BILL_TYPE,
  DRAFT,
  firstOf,
  NS,
  PAYMENT_TYPE,
  ticksToPay,
  repeats,
  supplierTypes,
  today,
  withMonthlyBooks,
} from '../helpers/monthly-books-world.js';
import { supplierTaxes, TAX_A, TAX_B } from '../helpers/supplier-tax-world.js';

const LINE = 'bookkeeping_draft_line';

test(
  'BATCH-272: a month with tax: bills paid together, a journal that repeats',
  { timeout: 900_000 },
  async (t) => {
    await withMonthlyBooks(
      'batch-272-monthly',
      [
        supplierTypes(),
        { kind: 'declareDocumentTax', schemaVersion: 'v6', entity: BILL_TYPE },
        { kind: 'declareJournalTax', entity: DRAFT },
        ticksToPay(),
        repeats(),
      ],
      async (w) => {
        const taxes = await supplierTaxes(w.pool, [
          w.tenantId,
          w.environmentId,
          COMPANY,
        ]);
        await taxes.account('1300', [TAX_A]);
        await taxes.account('1310', [TAX_B]);
        const report = () =>
          w.app.runtime.entry.run(
            { headers: { cookie: 'northstar-demo-actor=manager' } },
            async (view) => {
              const answer = await w.app.runtime.taxReport.read(view, {
                company: COMPANY,
                from: firstOf(-3),
                through: today(),
              });
              assert.ok(answer.kind === 'report', JSON.stringify(answer));
              assert.equal(answer.ties, true, JSON.stringify(answer.broken));
              return answer.taxes.map((r) => [
                r.label,
                r.claimed,
                r.claimedByHand,
              ]);
            },
          );

        await t.test(
          'two taxed bills, one yes: 167.00 leaves the bank, and the report stays',
          async () => {
            const supplier = await w.supplier('Supplier A');
            const day = firstOf(-1);
            const bills = [
              await w.bill(supplier, 'Paper', '100', day, COMPANY, 'ONLY-A'),
              await w.bill(supplier, 'Tools', '50', day, COMPANY, 'BOTH'),
            ];
            const owed = {
              1300: '1500',
              2000: '-16700',
              6000: '15200',
            };
            assert.deepEqual(await w.books(), owed);
            const before = await report();
            assert.deepEqual(before[0], ['Tax A', '15.00', '0.00']);
            const page = w.listUrl('custom_office_bill');
            const open = await w.visit(page);
            const read = await w.visit(page, {
              ...Object.fromEntries(
                bills.map((id) => [
                  `tick_${id}`,
                  new RegExp(
                    `name="tick_${id}" type="checkbox" value="([^"]+)"`,
                    'u',
                  ).exec(open.html)![1]!,
                ]),
              ),
              tickButton: 'Pay the ticked bills',
              ask_date: today(),
              ask_account: w.accounts.get(`${COMPANY} 1010`)!,
              tickStep: 'review',
            });
            assert.match(read.text, /rows?, CAD 167\.00/u);
            const paid = await w.visit(page, {
              ...read.fields,
              tickStep: 'press',
            });
            assert.match(paid.text, /Done: \d rows?, CAD 167\.00/u);
            assert.deepEqual(
              (await w.documents(PAYMENT_TYPE)).map((p) => [p.total, p.state]),
              [['167', 'settled']],
            );
            const { 2000: payable, ...rest } = await w.books();
            assert.equal(payable, '0');
            assert.deepEqual(rest, {
              1010: '-16700',
              1300: '1500',
              6000: '15200',
            });
            assert.deepEqual(await report(), before, 'a payment moved tax');
          },
        );

        await t.test(
          'the month’s draft holds no tax: it is not posted before a person says which',
          async () => {
            const lines = w.table(`northstar.app:entity.${LINE}`);
            const field = (name: string) => `${NS}:field.${name}`;
            const change = async (
              id: string,
              expectedRevision: number,
              patch: Record<string, string>,
            ) => {
              const done = await w.world.invoke(`${LINE}_update`, {
                recordId: id,
                expectedRevision,
                patch,
              } as never);
              assert.equal(done.outcome, 'succeeded', JSON.stringify(done));
            };
            const taxLine = async (draft: string) =>
              (
                await w.pool.query<{ id: string; revision: string }>(
                  `SELECT record_id AS id, revision::text FROM ${lines.name}
                    WHERE ${lines.column(`${NS}:relation.${LINE}_draft`)}=$1 AND ${lines.column(field(`${LINE}_account_code`))}='1300'`,
                  [draft],
                )
              ).rows[0]!;
            const named = {
              [field(`custom_${LINE}_tax`)]: 'Tax A',
              [field(`custom_${LINE}_tax_use`)]:
                `${NS}:option.custom_${LINE}_tax_use_claimed_back`,
            };
            const first = await w.journal(firstOf(-1), 'Licence', [
              ['6000', 'D', '20'],
              ['1300', 'D', '2'],
              ['1010', 'C', '22'],
            ]);
            const typed = await taxLine(first);
            await change(typed.id, Number(typed.revision), named);
            const setUp = w.listUrl('bookkeeping_draft', {
              books: 'repeat',
              journal: first,
            });
            const form = await w.visit(setUp);
            assert.match(
              form.text,
              /Not copied, so fill it in on each draft: Tax, Tax is\./u,
              'the page does not say in words that the tax is not copied',
            );
            const done = await w.visit(setUp, {
              ...form.fields,
              repeatUntil: firstOf(1).slice(0, 7),
              booksStep: 'setUp',
            });
            assert.equal(done.status, 200, done.text.slice(0, 600));
            const page = w.listUrl('bookkeeping_draft', { books: 'repeat' });
            const due = await w.visit(page);
            await w.visit(page, { ...due.fields, booksStep: 'make' });
            const made = (await w.drafts('Licence')).find(
              ({ day }) => day === firstOf(0),
            );
            assert.deepEqual(made?.lines, [
              '6000 D 20',
              '1300 D 2',
              '1010 C 22',
            ]);
            const press = async (name: string) => {
              const done = await w.world.invoke(`bookkeeping_draft_${name}`, {
                recordId: made!.id,
                expectedRevision: (
                  await w.world.read('bookkeeping_draft', made!.id)
                ).revision,
              } as never);
              assert.equal(done.outcome, 'succeeded', JSON.stringify(done));
            };
            await press('ready');
            const books = await w.books();
            assert.match(
              await press('post').then(
                () => 'posted',
                (error: unknown) => String(ledgerRefusalSentence(error)),
              ),
              /is the account of a sales tax.*fill in Tax and Tax is/u,
            );
            assert.deepEqual(await w.books(), books);
            assert.deepEqual((await report())[0], ['Tax A', '15.00', '0.00']);
          },
        );
      },
    );
  },
);
