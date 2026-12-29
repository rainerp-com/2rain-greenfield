// postgres-suite: postgres-699 (estimate 300 s)
/**
 * BOOKS-REPORT-1, BATCH-283-NOTES 54: over every source there is and every
 * column of it, one right after the other is taken away, in a company with
 * supplier bills, payments and jobs in its books, and in a shop with lots.
 * Nobody reads another figure without a word. Before the cure a line on "Customer or
 * supplier" counted 0.00 for who may not read the bills.
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';

import { BOOKS_COLUMNS } from '../../packages/canonical-model/src/books-sources.js';
import { STOCK_COLUMNS } from '../../packages/canonical-model/src/stock-sources.js';
import { engineCatalogue } from '../../packages/canonical-model/src/engine-sources.js';
import { offeredSourceColumns } from '../../packages/canonical-model/src/source-list.js';
import { COMPANY } from '../agent/agent-world.js';
import {
  baseAuthored,
  booksAuthored,
  firstOf,
  NS,
  supplierTypes,
  withMonthlyBooks,
} from '../helpers/monthly-books-world.js';
import { oneListAway } from '../helpers/one-list-away.js';
import { withOrderEntryFixture } from '../helpers/order-entry-fixture.js';
import { installableRelease } from '../helpers/combined-business.js';
import { everyColumnToldTruly } from '../helpers/source-rights.js';
import { trackedStockWorld } from '../helpers/tracked-stock-world.js';

const JOB = `${NS}:entity.custom_project`;
const JOBS = [
  {
    kind: 'addRecordType',
    label: 'Project',
    companyOwnership: 'entityOwned',
    fields: [{ label: 'Name', type: 'text', required: true }],
  },
  {
    kind: 'declareJournalCostObject',
    entityId: JOB,
    scope: 'line',
    relationId: `${NS}:relation.custom_journal_project`,
    operationId: `${NS}:operation.bookkeeping_draft_post`,
  },
];

test(
  'no right that goes changes a figure of the books without a word',
  { timeout: 1_200_000 },
  async () => {
    const chain = [supplierTypes(), ...JOBS];
    await withMonthlyBooks('source-rights', chain, async (w) => {
      const supplier = await w.supplier('Supplier A');
      const paint = await w.bill(supplier, 'Paint', '150');
      // CASH-BASIS-1: half of it is paid, so that there is something to follow.
      const payment = randomUUID();
      const own = (local: string) =>
        `${NS}:field.custom_office_payment_${local}`;
      const pays = await w.world.invoke('custom_office_payment_create', {
        recordId: payment,
        legalEntityId: COMPANY,
        values: {
          [own('name')]: 'Half',
          [own('currency')]: 'CAD',
          [own('document_date')]: new Date().toISOString().slice(0, 10),
          [own('amount')]: '75',
        },
        relations: {
          [`${NS}:relation.custom_office_payment_supplier`]: supplier,
        },
      } as never);
      assert.equal(pays.outcome, 'succeeded', JSON.stringify(pays));
      await w.issue(
        'custom_office_payment',
        payment,
        w.accounts.get(`${COMPANY} 1010`)!,
      );
      const used = await w.world.invoke('custom_office_allocation_create', {
        recordId: payment,
        expectedRevision: 2,
        arguments: {
          lines: [{ applicationId: randomUUID(), target: paint, amount: '75' }],
        },
      } as never);
      assert.equal(used.outcome, 'succeeded', JSON.stringify(used));
      const job = randomUUID();
      const made = await w.world.invoke('custom_project_create', {
        recordId: job,
        legalEntityId: COMPANY,
        relations: {},
        values: { [`${NS}:field.custom_project_name`]: 'Tower 12' },
      } as never);
      assert.equal(made.outcome, 'succeeded', JSON.stringify(made));
      const line = (
        code: string,
        side: string,
        amount: number,
        of?: string,
      ) => ({
        accountId: w.accounts.get(`${COMPANY} ${code}`),
        side,
        amount,
        ...(of && {
          costObject: {
            dimensionId: 'costObject',
            entityId: JOB,
            recordId: of,
          },
        }),
      });
      // The books ask who posts before they take a job.
      const principal = await w.app.runtime.entry.run(
        { headers: { cookie: 'northstar-demo-actor=manager' } },
        (view) => Promise.resolve(view.principalId),
      );
      await w.asOwner(
        `SELECT north_star_internal.ledger_write_entry($1,$2,'manual',$3,'CAD',$4,$5,NULL)
           FROM set_config('north_star.principal_id',$6,true)`,
        [
          w.releaseId,
          COMPANY,
          JSON.stringify({ civil: firstOf(-1) }),
          JSON.stringify([
            line('6000', 'D', 80_00, job),
            line('6100', 'D', 5_00),
            line('1010', 'C', 85_00),
          ]),
          { operationReceiptId: randomUUID(), entryOrdinal: 1 },
          principal,
        ],
      );
      const { wrong, taken, seen } = await everyColumnToldTruly({
        runtime: w.app.runtime,
        pool: w.pool,
        authored: booksAuthored(chain),
        company: COMPANY,
      });
      assert.deepEqual(wrong, [], 'a figure changed without a word');
      const lines = seen.get('northstar.ledger:source.posted_lines') ?? [];
      for (const column of ['party', 'job', 'from'] as const)
        assert.ok(lines.includes(BOOKS_COLUMNS[column]), column);
      // CASH-BASIS-1: both sources by when it was paid, with every name in them.
      const whenPaid = seen.get('northstar.ledger:source.when_paid') ?? [];
      for (const column of [
        'party',
        'job',
        'from',
        'paper',
        'paidBy',
        'paidByType',
      ] as const)
        assert.ok(whenPaid.includes(BOOKS_COLUMNS[column]), column);
      const why = seen.get('northstar.ledger:source.why_when_paid') ?? [];
      for (const column of ['party', 'from', 'paper'] as const)
        assert.ok(why.includes(BOOKS_COLUMNS[column]), column);
      assert.ok(taken > 20, String(taken));
    });
  },
);

/** A list over what the stock engine knows now, with every column it offers. */
const listOver = (sourceId: string, label: string) => {
  const source = engineCatalogue(baseAuthored()).sources.get(sourceId)!;
  return {
    kind: 'saveListView',
    surface: sourceId,
    listLabel: label,
    label: 'All',
    columns: offeredSourceColumns(source).map(({ columnId }) => columnId),
    sort: [],
    filters: [],
  };
};
const STOCK_LISTS = [
  listOver('northstar.stock:source.lots_now', 'Lots there now'),
  listOver('northstar.stock:source.free_now', 'Free at each place'),
];

test(
  'no right that goes changes a figure of stock without a word',
  { timeout: 1_200_000 },
  async () => {
    await withOrderEntryFixture(
      async (f) => {
        const w = await trackedStockWorld(f);
        const filter = await w.item('batch', 'Filter');
        const order = await w.buy([[filter, '12', '4.9']]);
        const line = order.lines[0]!;
        await (
          await w.task(w.purchasePage(order.orderId), 'receive_lines_known', {
            receive_lines_location: f.location,
            receive_lines_currency: 'CAD',
            [`receive_lines_quantity@${line}`]: '12',
            [`receive_lines_cost@${line}`]: '4.9',
            [`receive_lines_numbers@${line}`]: 'F-1',
          })
        ).confirm();
        const { wrong, taken, seen } = await everyColumnToldTruly({
          runtime: f.app.runtime,
          pool: f.pool,
          authored: booksAuthored(STOCK_LISTS),
          company: f.scope,
        });
        assert.deepEqual(wrong, [], 'a figure changed without a word');
        const lots = seen.get('northstar.stock:source.lots_now') ?? [];
        assert.ok(lots.includes(STOCK_COLUMNS.number));
        assert.ok(taken > 20, String(taken));
        // The same of a list, which reads one row for each lot or place.
        const { asked } = await oneListAway({
          admin: f.pool,
          gateway: f.app.runtime.queryGateway,
          run: (work) =>
            f.app.runtime.entry.run(
              { headers: { cookie: 'northstar-demo-actor=manager' } },
              (view) => work(view as never),
            ),
          company: f.scope,
        });
        assert.deepEqual(
          [...asked].sort(),
          STOCK_LISTS.map(({ surface }) => surface).sort(),
        );
      },
      'demo',
      0,
      0,
      installableRelease(STOCK_LISTS as never),
    );
  },
);
