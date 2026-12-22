// postgres-suite: postgres-204 (estimate 190 s)
/**
 * THREE-IN-ONE-1, repair: in its own copy of the configured company, a job
 * takes parts off stock at cost and an invited technician clocks time at a pay
 * rate, on the signed-in staff pages, by two people. The job is billed and
 * paid in `three-in-one-repair-billed.test.ts`.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import { netByRole } from '../helpers/from-blank-journey.js';
import { stockMovements } from '../helpers/owner-clicks-journey.js';
import { clockedJob, repairPeople } from '../helpers/three-in-one-repair.js';
import {
  buy,
  move,
  setUpCompany,
  stockOf,
  takeParts,
  trialBalance,
  withThreeInOne,
} from '../helpers/three-in-one.js';

test('the same company runs a repair job with parts at cost and technician time', async (t) => {
  await withThreeInOne(
    t,
    async (shop) => {
      const { f, o, mark } = shop;
      const company = await setUpCompany(shop, ['job']);
      const contact = await repairPeople(o, true);
      const receipt = await buy(o, {
        name: 'Lot 1',
        item: 'Seal kit',
        quantity: '10',
        cost: '2.5',
      });
      mark('company, items, people and parts');

      const { job, technician, seconds } = await clockedJob(shop, {
        company,
        contact,
      });
      const slip = await takeParts(o, technician, job.address, {
        quantity: '3',
        value: 'CAD -7.50',
      });
      const page = await technician.text();
      assert.doesNotMatch(page, /Customer A|Pay rates|Profit and loss/u);
      mark('time and parts');

      // The owner reads both costs on the job.
      await o.visit(job.address);
      const shown = await o.tables();
      const rows = (caption: string) =>
        shown.find((table) => table.caption === caption)?.rows;
      assert.deepEqual(rows('Margin'), [
        ['CAD', '0.00', '7.50', '0.00', '7.50', '-7.50'],
      ]);
      assert.deepEqual(rows('Labour'), [
        [
          'CAD',
          (seconds / 100).toFixed(2),
          (-(750 + seconds) / 100).toFixed(2),
        ],
      ]);

      await move(o, 'Close');
      assert.deepEqual(await stockOf(o, 'Seal kit'), {
        onHand: '7',
        owed: '0',
        value: 'CAD 17.50',
      });
      assert.deepEqual(await trialBalance(o), [
        ['1200', 'Inventory', '17.50', '0.00'],
        ['2400', 'Accrued liabilities', '0.00', '25.00'],
        ['5000', 'Cost of sales', '7.50', '0.00'],
      ]);
      assert.deepEqual(await stockMovements(f), [
        { record: receipt, quantity: '10', value: '25' },
        { record: slip, quantity: '-3', value: '-7.5' },
      ]);
      assert.deepEqual(await netByRole(f), {
        accrued_liability: '-2500',
        cost_of_sales: '750',
        inventory_asset: '1750',
      });
      mark('books and stock agree');
    },
    { worker: true },
  );
});
