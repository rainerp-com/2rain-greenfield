// postgres-suite: postgres-699 (estimate 600 s)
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

import {
  ACCOUNTS_COLUMNS,
  ACCOUNTS_SOURCE,
  CURRENCIES_SOURCE,
} from '../../packages/canonical-model/src/accounts-source.js';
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
import { ownStockDesign, withOwnStock } from '../helpers/own-stock-world.js';
import { supplyChanges } from '../helpers/part-for-record-designs.js';
import { everyColumnToldTruly } from '../helpers/source-rights.js';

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
    // An item's cost is told where something brings goods in at one.
    const chain = [supplierTypes(), ...JOBS, ...supplyChanges(baseAuthored())];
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
      // BOOKS-EASE-1: the accounts and the currencies are among them.
      const accounts = seen.get(ACCOUNTS_SOURCE) ?? [];
      for (const column of ['account', 'kind', 'currency'] as const)
        assert.ok(accounts.includes(ACCOUNTS_COLUMNS[column]), column);
      assert.ok(seen.get(CURRENCIES_SOURCE)?.includes(BOOKS_COLUMNS.currency));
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
    const design = ownStockDesign(STOCK_LISTS);
    await withOwnStock('stock-rights', design, async (w) => {
      const filter = await w.item('FILTER', {
        tracking: `${NS}:option.item_tracking_batch`,
      });
      await w.arrives(filter, [['F-1', '12', '4.9']]);
      const { wrong, taken, seen } = await everyColumnToldTruly({
        runtime: w.runtime,
        pool: w.pool,
        authored: design,
        company: COMPANY,
      });
      assert.deepEqual(wrong, [], 'a figure changed without a word');
      const lots = seen.get('northstar.stock:source.lots_now') ?? [];
      assert.ok(lots.includes(STOCK_COLUMNS.number));
      assert.ok(taken > 20, String(taken));
      // The same of a list, which reads one row for each lot or place.
      const { asked } = await oneListAway({
        admin: w.pool,
        gateway: w.runtime.queryGateway,
        run: (work) =>
          w.runtime.entry.run(
            { headers: { cookie: 'northstar-demo-actor=manager' } },
            (view) => work(view as never),
          ),
        company: COMPANY,
      });
      assert.deepEqual(
        [...asked].sort(),
        STOCK_LISTS.map(({ surface }) => surface).sort(),
      );
    });
  },
);
