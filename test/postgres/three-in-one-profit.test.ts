// postgres-suite: postgres-208 (estimate 190 s)
/**
 * COST-MANY-1 on the THREE-IN-ONE-1 company, the repair half: a job shows
 * what it was invoiced less what it cost (gap R4), and the unit it repaired,
 * which collects cost beside it (gap R5), shows the job as a linked record.
 * `three-in-one-profit-rental` adds the rental of the same unit. The records'
 * costs add up to the account, and reading posts nothing.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import { netByRole } from '../helpers/from-blank-journey.js';
import { stockMovements } from '../helpers/owner-clicks-journey.js';
import type { OwnerClicks } from '../helpers/owner-clicks.js';
import {
  buy,
  issueDraftInvoice,
  newFleetUnit,
  newItem,
  newJob,
  newParty,
  setUpCompany,
  takeParts,
  task,
  trialBalance,
  withThreeInOne,
} from '../helpers/three-in-one.js';

const UNIT = 'Loader 1';

/** The rows of one named table on the page. */
const rowsOf = async (o: OwnerClicks, caption: string) =>
  (await o.tables()).find((table) => table.caption === caption)?.rows;

test('a job shows its own profit, and the unit it repaired shows it too', async (t) => {
  await withThreeInOne(
    t,
    async (shop) => {
      const { f, o, mark } = shop;
      await setUpCompany(shop, ['job']);
      await newItem(o, { sku: 'PART-AX19', name: 'Seal kit' });
      await newItem(o, { sku: 'LOADER', name: 'Compact loader' });
      await newParty(o, 'S-01', 'Supplier A');
      await newParty(o, 'C-01', 'Customer A');
      await buy(o, {
        name: 'Lot 1',
        item: 'Seal kit',
        quantity: '10',
        cost: '2.5',
      });
      await buy(o, {
        name: 'Lot 2',
        item: 'Compact loader',
        quantity: '1',
        cost: '5000',
      });
      await newFleetUnit(o, UNIT, 'Compact loader');
      mark('company, stock and unit');

      const job = await newJob(o, {
        name: 'Job 1',
        customer: 'Customer A',
        parts: '3',
        charge: '45',
        unit: UNIT,
      });
      await takeParts(o, o, job.address, {
        quantity: '3',
        value: 'CAD -7.50',
      });
      await o.visit(job.address);
      await task(o, 'Bill lines');
      await issueDraftInvoice(o, 'Customer A');
      mark('repaired and billed');

      const net = await netByRole(f);
      const moves = await stockMovements(f);
      const figures = async (address: string) => {
        await o.visit(address);
        return {
          invoiced: await rowsOf(o, 'Invoiced from this record'),
          less: /Invoiced less cost: ([^.]*\.\d+)/u.exec(await o.text())?.[1],
        };
      };
      assert.deepEqual(
        await figures(job.address),
        { invoiced: [['CAD', '45.00', '0.00', '7.50']], less: 'CAD 37.50' },
        'the job does not show its own profit',
      );
      await o.sidebar('Fleet units');
      await o.open(UNIT);
      assert.deepEqual(
        await rowsOf(o, 'This record and the records linked to it'),
        [
          ['This record', 'CAD', '0.00', '0.00', '0.00'],
          ['Jobs (1)', 'CAD', '45.00', '7.50', '37.50'],
          ['Rental orders (0)', 'CAD', '0.00', '0.00', '0.00'],
          ['Together', 'CAD', '45.00', '7.50', '37.50'],
        ],
        'the unit does not show the job that repaired it',
      );
      mark('profit read on two pages');

      // The records' costs add up to the account, and reading posted nothing.
      assert.deepEqual(await trialBalance(o), [
        ['1100', 'Accounts receivable', '45.00', '0.00'],
        ['1200', 'Inventory', '5017.50', '0.00'],
        ['2400', 'Accrued liabilities', '0.00', '5025.00'],
        ['4000', 'Revenue', '0.00', '45.00'],
        ['5000', 'Cost of sales', '7.50', '0.00'],
      ]);
      assert.deepEqual(await netByRole(f), net);
      assert.deepEqual(await stockMovements(f), moves);
      mark('books and stock agree');
    },
    { costs: true },
  );
});
