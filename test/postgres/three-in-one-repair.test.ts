// postgres-suite: postgres-412 (estimate 251 s)
/**
 * THREE-IN-ONE-1, repair: in its own copy of the configured company, a job
 * takes parts off stock at cost, confirmed by an invited technician, on the
 * signed-in staff pages, by two people. The technician's time, the invoice and
 * the payment are `three-in-one-repair-billed.test.ts`.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import { netByRole } from '../helpers/from-blank-journey.js';
import { stockMovements } from '../helpers/owner-clicks-journey.js';
import {
  jobWithTechnician,
  repairPeople,
} from '../helpers/three-in-one-repair.js';
import {
  buy,
  move,
  setUpCompany,
  stockOf,
  takeParts,
  trialBalance,
  withThreeInOne,
} from '../helpers/three-in-one.js';

test('the same company runs a repair job with parts at cost, taken by a technician', async (t) => {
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

      const { job, technician } = await jobWithTechnician(shop, {
        company,
        contact,
      });
      const slip = await takeParts(o, technician, job.address, {
        quantity: '3',
        value: 'CAD -7.50',
      });
      const page = await technician.text();
      assert.doesNotMatch(page, /Customer A|Pay rates|Profit and loss/u);
      mark('job, technician and parts');

      // The owner reads what the parts cost on the job.
      await o.visit(job.address);
      assert.deepEqual(
        (await o.tables()).find(
          (table) => table.caption === 'Posted to this record',
        )?.rows,
        [['CAD', '0.00', '7.50', '0.00', '7.50']],
      );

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
