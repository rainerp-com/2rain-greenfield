// postgres-suite: postgres-847 (estimate 130 s)
/**
 * CASH-BASIS-1 on PostgreSQL, by the real presses: a harbour bills its members and
 * pays its own bills; money is matched, taken back, written off. Its reports by
 * when it was paid are made on the form of Customize: the two ready ones, and one
 * of its own, on record types this test made, with its own lines and names.
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';

import {
  BOOKS_COLUMNS as C,
  BOOKS_WHEN_PAID_SOURCE,
} from '../../packages/canonical-model/src/books-sources.js';
import { COMPANY } from '../agent/agent-world.js';
import { booksGaps } from '../helpers/books-gaps-world.js';
import { ledgerFileWorld } from '../helpers/ledger-file-world.js';
import {
  baseAuthored,
  booksAuthored,
  NS,
  supplierTypes,
  today,
  withMonthlyBooks,
  type Json,
} from '../helpers/monthly-books-world.js';
import { ARRIVAL, supplyChanges } from '../helpers/part-for-record-designs.js';
import {
  booksReportUrl,
  reportRows,
  sourceReportPatch,
} from '../helpers/source-report-designs.js';
import {
  LOST,
  MOORING,
  mooringInvoice,
  mooringPayment,
  neverPaid,
  PAID,
} from '../helpers/write-off-designs.js';

const LIST = `${NS}:surface.bookkeeping_draft_list`;
/** What a person needs who may see what things cost, and one paper of ours. */
const COST_READS = [
  `${ARRIVAL}_read`,
  `${ARRIVAL}_lines_read`,
  'custom_office_bill_read',
];
const field = (type: string, local: string) => `${NS}:field.${type}_${local}`;

test(
  'income and costs when paid, by the real presses and the forms of Customize',
  { timeout: 900_000 },
  async (t) => {
    const types: Json[] = [...supplyChanges(baseAuthored()), mooringInvoice()];
    types.push(mooringPayment(types));
    types.push(neverPaid(types), supplierTypes());
    const made = booksAuthored(types);
    const ready = (id: string, goods: string) =>
      sourceReportPatch(made, LIST, { ready: id }, { chosen0: goods });
    const PAID_REPORT = ready('when_paid', 'paid');
    const WHY = ready('why_when_paid', 'paid');
    const SOLD = sourceReportPatch(
      made,
      LIST,
      { ready: 'when_paid' },
      { chosen0: 'sold', label: 'When paid, goods when sold' },
    );
    const OWN = sourceReportPatch(
      made,
      LIST,
      { reads: BOOKS_WHEN_PAID_SOURCE },
      {
        label: 'What members gave the harbour',
        chosen0: 'sold',
        rows: 'lines',
        'line0.label': 'Berths',
        'line0.when0.column': C.from,
        'line0.when0.answers': 'Mooring invoice',
        'line1.label': 'Our own bills',
        'line1.when0.column': C.from,
        'line1.when0.answers': 'Office bill',
        rest: 'Anything else',
        'figure0.column': C.paidAmount,
        'figure0.label': 'Money',
        total: 'All money',
      },
    );
    const NAMES = sourceReportPatch(
      made,
      LIST,
      { reads: BOOKS_WHEN_PAID_SOURCE },
      {
        label: 'Paper by paper',
        chosen0: 'paid',
        'by0.column': C.what,
        'by1.column': C.paper,
        'by2.column': C.paidBy,
        'by3.column': C.party,
        'figure0.column': C.paidAmount,
        'figure0.label': 'Money',
        total: '',
      },
    );
    await t.test('nobody chooses for the company how goods count', () => {
      for (const id of ['when_paid', 'why_when_paid'])
        assert.throws(
          () => sourceReportPatch(made, LIST, { ready: id }),
          /Say first: “Goods count” when paid for or when sold or used\. Ask your accountant which one your business uses\./u,
        );
    });
    await withMonthlyBooks(
      'when-paid-real',
      [...types, PAID_REPORT, WHY, SOLD, OWN, NAMES],
      async (w) => {
        const g = booksGaps(w);
        const day = today();
        const member = await w.supplier('Member One');
        const chandler = await w.supplier('Chandler');
        const lost = randomUUID();
        await w.asOwner(
          'SELECT north_star_internal.ledger_put_account($1,$2,$3,$4,$5,true)',
          [
            COMPANY,
            lost,
            '6950',
            'northstar.ledger:role.other_expense',
            'Never paid by members',
          ],
        );
        /** A paper with one line, typed and issued. */
        const lined = async (
          type: string,
          party: string,
          amount: string,
          more: Json = {},
        ) => {
          const recordId = randomUUID();
          await g.done(`${type}_create`, {
            recordId,
            legalEntityId: COMPANY,
            values: {
              [field(type, 'name')]: 'Berth 7',
              [field(type, 'currency')]: 'CAD',
              [field(type, 'document_date')]: day,
            },
            relations: { [`${NS}:relation.${type}_customer`]: party },
          });
          await g.done(`${type}_lines_create`, {
            recordId: randomUUID(),
            legalEntityId: COMPANY,
            values: {
              [field(type, 'lines_line_number')]: '1',
              [field(type, 'lines_item')]: 'Berth',
              [field(type, 'lines_amount')]: amount,
              ...more,
            },
            relations: { [`${NS}:relation.${type}_lines_parent`]: recordId },
          });
          await w.issue(type, recordId);
          return recordId;
        };
        const money = async (
          type: string,
          link: string,
          party: string,
          amount: string,
        ) => {
          const recordId = randomUUID();
          await g.done(`${type}_create`, {
            recordId,
            legalEntityId: COMPANY,
            values: {
              [field(type, 'name')]: `Money ${amount}`,
              [field(type, 'currency')]: 'CAD',
              [field(type, 'document_date')]: day,
              [field(type, 'amount')]: amount,
            },
            relations: { [`${NS}:relation.${type}_${link}`]: party },
          });
          await w.issue(type, recordId, w.accounts.get(`${COMPANY} 1010`));
          return recordId;
        };
        const use = async (
          application: string,
          recordId: string,
          target: string,
          amount: string,
          expectedRevision = 2,
        ) => {
          const applicationId = randomUUID();
          await g.done(`${application}_create`, {
            recordId,
            expectedRevision,
            arguments: { lines: [{ applicationId, target, amount }] },
          });
          return applicationId;
        };
        const read = async (
          report: Json,
          company: string = COMPANY,
          status = 200,
        ) => {
          const page = await w.visit(
            booksReportUrl(w.app.baseUrl, report, company, {
              from: `${day.slice(0, 7)}-01`,
              through: day,
            }),
          );
          assert.equal(page.status, status, page.text.slice(0, 600));
          return { ...page, rows: reportRows(page.html) };
        };

        const berth = await lined(MOORING, member, '100');
        const first = await money(PAID, 'customer', member, '40');
        const matched = await use('custom_payment_use', first, berth, '40');
        const bill = await w.bill(chandler, 'Rope', '30');
        const paid = await money(
          'custom_office_payment',
          'supplier',
          chandler,
          '30',
        );
        await use('custom_office_allocation', paid, bill, '30');
        await money(PAID, 'customer', member, '7');

        await t.test(
          'what was paid, and why it differs from the books',
          async () => {
            assert.deepEqual((await read(PAID_REPORT)).rows, [
              ['Income', '40.00'],
              ['Costs', '-30.00'],
              ['Profit when paid', '10.00'],
              [
                'Not matched to a paper yet. Match these payments first; money that came in counts when it is matched.',
                '7.00',
              ],
            ]);
            assert.deepEqual((await read(WHY)).rows, [
              ['Profit in the books', '70.00'],
              ['Not paid yet, or written off', '-60.00'],
              ['Profit when paid', '10.00'],
            ]);
          },
        );

        await t.test(
          'a report of the company’s own, on types nobody here knows',
          async () => {
            const page = await read(OWN);
            assert.deepEqual(page.rows, [
              ['Berths', '40.00'],
              ['Our own bills', '-30.00'],
              ['Anything else', '7.00'],
              ['All money', '17.00'],
            ]);
            assert.match(page.text, /Goods count when sold or used\./u);
            const { rows } = await read(NAMES);
            const [income] = rows.filter(([what]) => what === 'Income');
            assert.match(
              income!.join(' | '),
              /^Income \| Berth 7 .*\| Money 40 .*\| Member One \(MEMBER-ONE\) \| 40\.00 CAD$/u,
            );
          },
        );

        await t.test(
          'an undone payment leaves the invoice and waits again',
          async () => {
            await g.done('custom_payment_use_archive', {
              recordId: first,
              expectedRevision: 3,
              arguments: { applicationIds: [matched] },
            });
            assert.deepEqual((await read(PAID_REPORT)).rows.slice(0, 4), [
              ['Income', '0.00'],
              ['Costs', '-30.00'],
              ['Profit when paid', '-30.00'],
              [
                'Not matched to a paper yet. Match these payments first; money that came in counts when it is matched.',
                '47.00',
              ],
            ]);
            assert.deepEqual((await read(WHY)).rows, [
              ['Profit in the books', '70.00'],
              ['Not paid yet, or written off', '-100.00'],
              ['Profit when paid', '-30.00'],
            ]);
            await use('custom_payment_use', first, berth, '40', 4);
          },
        );

        await t.test(
          'what is never paid: 40.00 of profit, not 100.00',
          async () => {
            const off = await lined(LOST, member, '60', {
              [field(LOST, 'lines_account_number')]: '6950',
            });
            await use('custom_never_paid_use', off, berth, '60');
            const { rows } = await read(PAID_REPORT);
            assert.deepEqual(rows.slice(0, 3), [
              ['Income', '40.00'],
              ['Costs', '-30.00'],
              ['Profit when paid', '10.00'],
            ]);
            assert.deepEqual((await read(WHY)).rows, [
              ['Profit in the books', '10.00'],
              ['Not paid yet, or written off', '0.00'],
              ['Profit when paid', '10.00'],
            ]);
          },
        );

        await t.test('another company’s money is not here', async () => {
          const f = await ledgerFileWorld(w);
          const quay = await f.company('QUAY', 'New Quay');
          const page = await read(PAID_REPORT, quay);
          assert.deepEqual(
            page.rows,
            [],
            'another company’s money is told here',
          );
          assert.match(page.text, /There is nothing to list for this/u);
          await w.asOwner(
            `SELECT north_star_internal.ledger_write_entry($1,$2,'manual',$3,'CAD',$4,$5,NULL)`,
            [
              w.releaseId,
              quay,
              JSON.stringify({ civil: day }),
              JSON.stringify([
                {
                  accountId: w.accounts.get(`${quay} 1010`),
                  side: 'D',
                  amount: 500,
                },
                {
                  accountId: w.accounts.get(`${quay} 4000`),
                  side: 'C',
                  amount: 500,
                },
              ]),
              { operationReceiptId: randomUUID(), entryOrdinal: 1 },
            ],
          );
          assert.deepEqual((await read(PAID_REPORT, quay)).rows, [
            ['Income', '5.00'],
            ['Profit when paid', '5.00'],
          ]);
          assert.deepEqual((await read(PAID_REPORT)).rows[0], [
            'Income',
            '40.00',
          ]);
        });

        await t.test(
          'who may not see what things cost: the same here as in the income statement',
          async () => {
            const cost = randomUUID();
            const stock = randomUUID();
            for (const [id, code, kind] of [
              [cost, '5900', 'cost_of_sales'],
              [stock, '1290', 'inventory_asset'],
            ] as const)
              await w.asOwner(
                'SELECT north_star_internal.ledger_put_account($1,$2,$3,$4,$5,true)',
                [COMPANY, id, code, `northstar.ledger:role.${kind}`, 'Ropes'],
              );
            await w.asOwner(
              `SELECT north_star_internal.ledger_write_entry($1,$2,'manual',$3,'CAD',$4,$5,NULL)`,
              [
                w.releaseId,
                COMPANY,
                JSON.stringify({ civil: day }),
                JSON.stringify([
                  { accountId: cost, side: 'D', amount: 2_345 },
                  { accountId: stock, side: 'C', amount: 2_345 },
                ]),
                { operationReceiptId: randomUUID(), entryOrdinal: 1 },
              ],
            );
            const statement = () =>
              w.visit(
                `${w.app.baseUrl}/?${new URLSearchParams({
                  surface: `${NS}:surface.legal_entity_detail`,
                  record: COMPANY,
                  inquiry: `${NS}:query.bookkeeping_income_statement`,
                  'inquiry.from': `${day.slice(0, 7)}-01`,
                  'inquiry.asOf': day,
                }).toString()}`,
              );
            /** The cost of what was sold, on both, and who was paid. */
            const seen = async () => ({
              statement: (await statement()).text.includes('23.45'),
              report: (await read(SOLD)).rows.some(
                ([line, amount]) =>
                  line === 'Cost of goods' && amount === '-23.45',
              ),
              names: (await read(NAMES)).text.includes('Chandler'),
            });
            assert.deepEqual(await seen(), {
              statement: true,
              report: true,
              names: true,
            });
            // No right to what items cost: neither bills nor receipts.
            const costs = COST_READS.map((one) => `${NS}:permission.${one}`);
            await g.holds('manager', null, costs);
            // The right to the statements is the right to their sums; whom a
            // cost was paid to goes by the right to that paper, as in the list.
            assert.deepEqual(await seen(), {
              statement: true,
              report: true,
              names: false,
            });
            // Without the statements neither of the two tells anything.
            await g.holds('manager', null, [
              ...costs,
              `${NS}:permission.bookkeeping_report_read`,
            ]);
            assert.doesNotMatch((await statement()).text, /23\.45/u);
            for (const report of [SOLD, PAID_REPORT, WHY])
              assert.doesNotMatch(
                (await read(report, COMPANY, 403)).text,
                /\d\.\d\d/u,
              );
            await g.holds('manager', null);
          },
        );

        await t.test(
          'a payment nobody can follow: nothing is told, and it is said',
          async () => {
            const client = await w.pool.connect();
            try {
              await client.query('BEGIN');
              await client.query(
                'SET LOCAL session_replication_role = replica',
              );
              await client.query(
                `UPDATE platform.trust_domain_events SET payload=payload-'applications' WHERE payload#>'{applications,value}' ? $1`,
                [matched],
              );
              await client.query('COMMIT');
            } finally {
              client.release();
            }
            for (const report of [PAID_REPORT, WHY]) {
              const page = await read(report, COMPANY, 422);
              assert.deepEqual(page.rows, []);
              assert.match(
                page.text,
                /cannot be followed to the paper it settled/u,
              );
            }
          },
        );

        await t.test(
          'without the right to the statements there is no figure',
          async () => {
            await g.holds('manager', null, [
              'northstar.ledger:permission.journal_read',
            ]);
            const page = await w.visit(
              booksReportUrl(w.app.baseUrl, PAID_REPORT, COMPANY),
            );
            assert.doesNotMatch(page.text, /\d\.\d\d/u);
          },
        );
      },
    );
  },
);
