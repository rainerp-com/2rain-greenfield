// postgres-suite: postgres-222 (estimate 205 s)
/**
 * COST-MANY-1 on the THREE-IN-ONE-1 company, the rental half: a rental takes
 * supplies from stock at cost and is billed, and a job repairs the same unit
 * at cost (`three-in-one-profit` bills a job). The unit then shows what its
 * rental was invoiced beside what its repair cost, each once. Every rental must name its unit here and no booking names
 * another, so the page may say a plain "Together". Reading posts nothing.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import { netByRole } from '../helpers/from-blank-journey.js';
import {
  clickFirstLocation,
  stockMovements,
} from '../helpers/owner-clicks-journey.js';
import type { OwnerClicks } from '../helpers/owner-clicks.js';
import {
  bookUnit,
  buyTogether,
  handOver,
  move,
  issueDraftInvoice,
  newFleetUnit,
  newItem,
  newJob,
  newParty,
  publishRentalPrices,
  setUpBooks,
  takeParts,
  task,
  trialBalance,
  twoDays,
  withThreeInOne,
} from '../helpers/three-in-one.js';

const UNIT = 'Loader 1';

/** The rows of one named table on the page. */
const rowsOf = async (o: OwnerClicks, caption: string) =>
  (await o.tables()).find((table) => table.caption === caption)?.rows;

test('a rental shows its own profit, and its unit shows it beside a repair', async (t) => {
  await withThreeInOne(
    t,
    async (shop) => {
      const { f, o, mark } = shop;
      await clickFirstLocation(o);
      await newItem(o, { sku: 'PART-AX19', name: 'Seal kit' });
      await newItem(o, { sku: 'LOADER', name: 'Compact loader' });
      await newParty(o, 'S-01', 'Supplier A');
      await newParty(o, 'C-01', 'Customer A');
      await newFleetUnit(o, UNIT, 'Compact loader');
      mark('company and unit');

      // The rental names its unit and one kit that goes out with it.
      await o.sidebar('Rental orders');
      await o.press('New');
      await o.fill('Name', 'Rental 1');
      await o.choose('Customer', 'Customer', 'Customer A');
      await o.fill('Currency', 'CAD');
      const agreed = twoDays();
      await o.fill('Starts at', agreed[0]);
      await o.fill('Ends at', agreed[1]);
      await o.choose('Rented unit', 'Loader', UNIT);
      await o.fill('Line 1 quantity', '1');
      await o.fill('Line 1 unit', 'EA');
      await o.choose('Line 1 product', 'Seal', 'Seal kit');
      await o.choose('Line 1 location', 'North', 'North depot');
      await o.press('Save draft');
      const rental = { name: 'Rental 1', address: o.address() };
      await publishRentalPrices(o);
      mark('rental quoted');

      await o.visit(rental.address);
      await move(o, 'Agree');
      // Booked before the books, the goods and the job: that work fills the
      // wait for the booked minute.
      const opens = await bookUnit(o, UNIT, rental.address, agreed[1]);
      mark('agreed and booked');
      await setUpBooks(shop, ['job', 'rental']);
      await buyTogether(o, 'Lot 1', [
        { item: 'Seal kit', quantity: '10', cost: '2.5' },
        { item: 'Compact loader', quantity: '1', cost: '5000' },
      ]);
      await o.visit(rental.address);
      await task(o, 'Take supplies from stock');
      await o.press('Open supplies slip');
      await o.press('Take from stock');
      assert.equal((await o.preview()).rows[0]?.at(-2), 'CAD -2.50');
      await o.press('Confirm Take from stock');
      assert.match(await o.text(), /Take from stock complete\./u);
      mark('books, goods and supplies');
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
      mark('repaired');
      await handOver(o, rental.address, opens);
      mark('handed over');
      await task(o, 'Return Fleet unit');
      // One started hour at 25.00 and the fee of 25.00.
      assert.match(await task(o, 'Generate charges'), /Total CAD 50\.00\./u);
      assert.equal(
        (await issueDraftInvoice(o, 'Customer A')).rows[0]!.at(-2),
        '50.00',
      );
      mark('returned and billed');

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
        await figures(rental.address),
        { invoiced: [['CAD', '50.00', '0.00', '2.50']], less: 'CAD 47.50' },
        'the rental does not show its own profit',
      );
      await o.sidebar('Fleet units');
      await o.open(UNIT);
      assert.deepEqual(
        await rowsOf(o, 'This record and the records linked to it'),
        [
          ['This record', 'CAD', '0.00', '0.00', '0.00'],
          ['Jobs (1)', 'CAD', '0.00', '7.50', '-7.50'],
          ['Rental orders (1)', 'CAD', '50.00', '2.50', '47.50'],
          ['Together', 'CAD', '50.00', '10.00', '40.00'],
        ],
        'the unit does not show its rentals beside its repairs',
      );
      const said = await o.text();
      assert.match(
        said,
        /Rental orders: counts only records whose Rented unit names this record\./u,
      );
      assert.doesNotMatch(said, /Left out:|names no such link/u);
      mark('profit read on two pages');

      // The records' costs add up to the account, and reading posted nothing.
      assert.deepEqual(await trialBalance(o), [
        ['1100', 'Accounts receivable', '50.00', '0.00'],
        ['1200', 'Inventory', '5015.00', '0.00'],
        ['2400', 'Accrued liabilities', '0.00', '5025.00'],
        ['4000', 'Revenue', '0.00', '50.00'],
        ['5000', 'Cost of sales', '10.00', '0.00'],
      ]);
      assert.deepEqual(await netByRole(f), net);
      assert.deepEqual(await stockMovements(f), moves);
      mark('books and stock agree');
    },
    { costs: true },
  );
});
