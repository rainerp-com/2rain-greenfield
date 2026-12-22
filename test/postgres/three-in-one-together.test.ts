// postgres-suite: postgres-206 (estimate 270 s)
/**
 * THREE-IN-ONE-1, all three at once: in ONE company, on one day, with one
 * item master, one stock, one invoice series and one set of books, goods are
 * sold, a customer's job is repaired and a unit goes out on rental. Nothing
 * is finished on purpose: an invoice is unpaid, a deposit is held and the
 * unit is still out, and every figure must say so exactly.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import { netByRole } from '../helpers/from-blank-journey.js';
import {
  clickedDocument,
  stockMovements,
} from '../helpers/owner-clicks-journey.js';
import {
  agreeRental,
  applyTo,
  bookUnit,
  buy,
  handOver,
  invitePerson,
  issue,
  issueDraftInvoice,
  money,
  move,
  newFleetUnit,
  newItem,
  newJob,
  newParty,
  ownList,
  quoteRental,
  setUpCompany,
  stockOf,
  takeDeposit,
  takeParts,
  task,
  trialBalance,
  withThreeInOne,
} from '../helpers/three-in-one.js';
import { APPROVER_ROLE, TYPES } from '../helpers/three-in-one-setup.js';

test('one company sells, repairs and rents at the same time in one stock and one set of books', async (t) => {
  await withThreeInOne(
    t,
    async (shop) => {
      const { f, o, mark } = shop;
      const company = await setUpCompany(shop, ['sale', 'job']);
      await newItem(o, { sku: 'PART-AX19', name: 'Seal kit' });
      await newItem(o, {
        sku: 'LABOUR',
        name: 'Bench work',
        unit: 'HR',
        policy: 'Non-stocked',
      });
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
      await newFleetUnit(o, 'Loader 1', 'Compact loader');
      const approver = await invitePerson(shop, {
        name: 'Alex Approver',
        role: APPROVER_ROLE.name,
        company,
      });
      await approver.home();
      mark('company, stock and people');

      // Rental: approved, booked, deposit held; it goes out further down.
      const rental = {
        name: 'Rental 1',
        address: await quoteRental(o, 'Rental 1'),
      };
      await agreeRental(o, approver, rental);
      const opens = await bookUnit(o, 'Loader 1', rental.address);
      await takeDeposit(shop, rental.name, '300', 'RCPT-000001');
      mark('rental booked, deposit held');

      // Sale: four kits, shipped whole, billed by the button and paid.
      await ownList(o, 'Sales orders');
      await o.press('New');
      await o.fill('Name', 'Sale 1');
      await o.fill('Currency', 'CAD');
      await o.choose('Location', 'North', 'North depot');
      await o.choose('Customer', 'Customer', 'Customer A');
      await o.fill('Line 1 description', 'Four kits');
      await o.fill('Line 1 ordered', '4');
      await o.fill('Line 1 unit price', '10');
      await o.fill('Line 1 amount', '40');
      await o.choose('Line 1 product', 'Seal', 'Seal kit');
      await o.press('Save draft');
      const sale = o.address();
      await move(o, 'Open');
      await task(o, 'Take order lines from stock');
      await o.press('Open order lines slip');
      await o.press('Take from stock');
      await o.press('Confirm Take from stock');
      await o.visit(sale);
      await task(o, 'Bill lines');
      const sold = await issueDraftInvoice(o, 'Customer A');
      await money(o, 'Customer payments', {
        name: 'Transfer 1',
        customer: 'Customer A',
        amount: '40',
      });
      await issue(o);
      await applyTo(o, `${sold.number} · CAD 40.00`, '40.00');
      mark('sold, shipped, billed and paid');

      // Repair: three kits from the same stock, billed on the same series.
      const job = await newJob(o, {
        name: 'Job 1',
        customer: 'Customer A',
        parts: '3',
        charge: '45',
        labour: '120',
      });
      await takeParts(o, o, job.address, {
        quantity: '3',
        value: 'CAD -7.50',
      });
      await o.visit(job.address);
      await task(o, 'Bill lines');
      const repaired = await issueDraftInvoice(o, 'Customer A');
      assert.deepEqual(
        [sold.number, repaired.number],
        ['INV-000001', 'INV-000002'],
      );
      mark('repaired and billed, not paid');
      await handOver(o, rental.address, opens);

      // The pages: 3 kits left and one loader, which is with the customer.
      assert.deepEqual(await stockOf(o, 'Seal kit'), {
        onHand: '3',
        owed: '0',
        value: 'CAD 7.50',
      });
      assert.equal((await stockOf(o, 'Compact loader')).onHand, '1');
      await o.sidebar('Stock by location');
      assert.deepEqual(
        (await o.table()).rows
          .filter((row) => row.includes('Compact loader'))
          .map((row) => row.slice(2, 4))
          // The list is sorted by item; two places of one item have no order.
          .sort(),
        [
          ['NORTH', '0'],
          ['OUT', '1'],
        ],
        'the unit is not shown where it is',
      );
      assert.deepEqual(await trialBalance(o), [
        ['1050', 'Undeposited funds', '340.00', '0.00'],
        ['1100', 'Accounts receivable', '165.00', '0.00'],
        ['1200', 'Inventory', '5007.50', '0.00'],
        ['2400', 'Accrued liabilities', '0.00', '5025.00'],
        ['2500', 'Other current liabilities', '0.00', '300.00'],
        ['4000', 'Revenue', '0.00', '205.00'],
        ['5000', 'Cost of sales', '17.50', '0.00'],
      ]);

      // The same as stored: movements, ledger and documents.
      const moves = await stockMovements(f);
      assert.deepEqual(moves.map((m) => [m.quantity, m.value]).slice(0, 4), [
        ['10', '25'],
        ['1', '5000'],
        ['-4', '-10'],
        ['-3', '-7.5'],
      ]);
      assert.equal(moves.length, 6, 'the unit went out once');
      const value = moves.reduce((sum, m) => sum + Number(m.value ?? 0), 0);
      const net = await netByRole(f);
      assert.equal(net.inventory_asset, String(value * 100));
      assert.deepEqual(net, {
        accrued_liability: '-502500',
        cost_of_sales: '1750',
        inventory_asset: '500750',
        other_current_liability: '-30000',
        receivable: '16500',
        revenue: '-20500',
        undeposited_funds: '34000',
      });
      assert.deepEqual(
        await clickedDocument(f, TYPES.invoice, repaired.record),
        {
          state: 'open',
          number: 'INV-000002',
          balance: '165',
        },
      );
      mark('books and stock agree');
    },
    { worker: true },
  );
});
