// postgres-suite: postgres-149 (estimate 421 s)
/**
 * THREE-IN-ONE-1, ONE company finishes all three: with one item master, one
 * stock, one invoice series and one set of books, goods are sold and paid, a
 * customer's job is repaired with a technician's clocked time, and a unit
 * goes out on rental against a deposit. The books are read twice: once with
 * everything open, and once when the unit is back and billed, the deposit
 * settled, the job paid and the sold goods returned and refunded.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import { netByRole } from '../helpers/from-blank-journey.js';
import {
  clickedDocument,
  stockMovements,
} from '../helpers/owner-clicks-journey.js';
import { clockedEntries } from '../helpers/owner-clicks-repair.js';
import {
  agreeRental,
  applyTo,
  bookInThePast,
  buy,
  daysAgo,
  giveMoneyBack,
  handOverInThePast,
  invitePerson,
  issue,
  issueDraftInvoice,
  money,
  move,
  newFleetUnit,
  newItem,
  newJob,
  newParty,
  publishRentalPrices,
  quoteRental,
  returnedAt,
  sell,
  setUpCompany,
  settleDeposit,
  shipWhole,
  stockOf,
  takeBack,
  takeDeposit,
  takeParts,
  task,
  trialBalance,
  withThreeInOne,
} from '../helpers/three-in-one.js';
import {
  APPROVER_ROLE,
  TECHNICIAN_ROLE,
  TYPES,
} from '../helpers/three-in-one-setup.js';

/** "Stock by location" declares no order, so places are compared by code. */
const byPlace = (a: readonly string[], b: readonly string[]) =>
  a[0]! < b[0]! ? -1 : 1;

test('one company finishes a sale, a repair and a rental in one stock and one set of books', async (t) => {
  await withThreeInOne(
    t,
    async (shop) => {
      const { f, o, mark } = shop;
      const company = await setUpCompany(shop, ['sale', 'saleBack', 'job']);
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
      await newParty(o, 'W-01', 'Terry Tech');
      await o.sidebar('Customers and suppliers');
      await o.open('Terry Tech');
      const contact = o.record();
      await o.taskWindow('Add role', { Role: 'Worker' });
      // The unit goes out three days ago, so it must be there before that.
      const receivedAt = () => Promise.resolve(daysAgo(6, '12:00'));
      await buy(o, {
        name: 'Lot 1',
        item: 'Seal kit',
        quantity: '10',
        cost: '2.5',
        receivedAt,
      });
      await buy(o, {
        name: 'Lot 2',
        item: 'Compact loader',
        quantity: '1',
        cost: '5000',
        receivedAt,
      });
      await newFleetUnit(o, 'Loader 1', 'Compact loader');
      const approver = await invitePerson(shop, {
        name: 'Alex Approver',
        role: APPROVER_ROLE.name,
        company,
      });
      await approver.home();
      const technician = await invitePerson(shop, {
        name: 'Terry Tech',
        role: TECHNICIAN_ROLE.name,
        company,
        contact,
        computer: '127.0.0.4',
      });
      await technician.home();
      mark('company, stock and people');

      // Rental: approved, booked, deposit held; agreed from five days ago,
      // collected three days ago.
      const agreed = [daysAgo(5), daysAgo(-1)] as const;
      const rental = {
        name: 'Rental 1',
        address: await quoteRental(o, 'Rental 1', agreed),
      };
      await publishRentalPrices(o);
      await agreeRental(o, approver, rental);
      const past = {
        address: rental.address,
        unit: 'Loader 1',
        agreed,
        out: [3],
      } as const;
      await bookInThePast(shop, past);
      await takeDeposit(shop, rental.name, '300', 'RCPT-000001');
      await o.visit(rental.address);
      await handOverInThePast(shop, past);
      mark('rental approved, booked and out, deposit held');

      // Sale: four kits, shipped whole, billed by the button and paid.
      const sale = await sell(o, {
        name: 'Sale 1',
        item: 'Seal kit',
        quantity: '4',
        price: '10',
      });
      const shipped = await shipWhole(o, sale);
      await o.visit(sale);
      await task(o, 'Bill lines');
      const sold = await issueDraftInvoice(o, 'Customer A');
      await money(o, 'Customer payments', {
        name: 'Transfer 1',
        customer: 'Customer A',
        amount: '40',
      });
      await issue(o);
      await applyTo(o, `${sold.called} · CAD 40.00`, '40.00');
      mark('sold, shipped, billed and paid');

      // Repair: three kits from the same stock, billed on the same series.
      const job = await newJob(o, {
        name: 'Job 1',
        customer: 'Customer A',
        parts: '3',
        charge: '45',
        labour: '120',
      });
      await task(o, 'Add a pay rate', {
        Person: 'Terry Tech',
        'From date (YYYY-MM-DD)': '2026-01-01',
        'Rate per hour': '36',
        'Currency (for example CAD)': 'CAD',
      });
      await technician.sidebar('Jobs');
      await technician.open('Job 1');
      await task(technician, 'Clock in as Terry Tech');
      await new Promise((resolve) => setTimeout(resolve, 2000));
      await task(technician, 'Clock out as Terry Tech');
      await takeParts(o, technician, job.address, {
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
          .sort(byPlace),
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
      // Received at cost, the unit out (two rows of one instant, in either
      // order), then the kits sold and the kits for the job.
      const rows = moves.map((m) => [m.quantity, m.value]);
      assert.deepEqual(
        [...rows.slice(0, 2), ...rows.slice(2, 4).sort(), ...rows.slice(4)],
        [
          ['10', '25'],
          ['1', '5000'],
          ['-1', null],
          ['1', null],
          ['-4', '-10'],
          ['-3', '-7.5'],
        ],
        'the unit went out more than once, or goods moved at another cost',
      );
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
      mark('the books with everything open');

      // The job: the technician's time stands on it, and it is paid.
      const [entry, ...more] = await clockedEntries(f);
      assert.deepEqual([entry?.person, more.length], ['Terry Tech', 0]);
      const cents = Number((entry!.entry as Record<string, unknown>).seconds);
      assert.ok(cents >= 2, 'the clock did not run');
      await o.visit(job.address);
      const shown = await o.tables();
      assert.deepEqual(shown.find((t) => t.caption === 'Labour')?.rows, [
        ['CAD', (cents / 100).toFixed(2)],
      ]);
      // One margin: billed 165.00 less the part and the technician's time.
      assert.deepEqual(shown.find((t) => t.caption === 'Margin')?.rows, [
        [
          'CAD',
          '165.00',
          '7.50',
          (cents / 100).toFixed(2),
          ((750 + cents) / 100).toFixed(2),
          ((15_750 - cents) / 100).toFixed(2),
        ],
      ]);
      await money(o, 'Customer payments', {
        name: 'Transfer 2',
        customer: 'Customer A',
        amount: '165',
      });
      await issue(o);
      await applyTo(o, `${repaired.called} · CAD 165.00`, '165.00');
      await o.visit(job.address);
      await move(o, 'Close');
      mark('job paid and closed');

      // The rental: back yesterday, out two days, billed once, the deposit
      // used and the rest given back. From the agreed start it would be 400.
      await o.visit(rental.address);
      await returnedAt(o, 1);
      assert.match(
        await task(o, 'Generate charges'),
        /Total CAD 225\.00\.(?=.*Delivery fee .* CAD 25\.00)(?=.*Time rates .* CAD 200\.00)/u,
        'the rental was not billed for the two days it was out',
      );
      const rented = await issueDraftInvoice(o, 'Customer A');
      assert.equal(rented.number, 'INV-000003');
      await settleDeposit(shop, rented.number, 'RCPT-000001', '225.00', '75');
      await o.visit(rental.address);
      await move(o, 'Close');
      mark('unit back, billed, deposit settled');

      // The goods come back, and their money goes back.
      await takeBack(o, shipped, 'CAD 10.00');
      await o.visit(sale);
      await move(o, 'Close');
      await giveMoneyBack(shop, {
        payment: 'Transfer 1',
        receipt: 'RCPT-000002',
        invoice: sold.address,
        amount: '40',
      });
      mark('goods returned and refunded');

      // Everything finished: 7 kits and the loader, both at the depot.
      assert.deepEqual(await stockOf(o, 'Seal kit'), {
        onHand: '7',
        owed: '0',
        value: 'CAD 17.50',
      });
      await o.sidebar('Stock by location');
      assert.deepEqual(
        (await o.table()).rows
          .filter((row) => row.includes('Compact loader'))
          .map((row) => row.slice(2, 4))
          .sort(byPlace),
        [
          ['NORTH', '1'],
          ['OUT', '0'],
        ],
      );
      assert.deepEqual(await trialBalance(o), [
        ['1010', 'Bank', '0.00', '115.00'],
        ['1050', 'Undeposited funds', '505.00', '0.00'],
        ['1200', 'Inventory', '5017.50', '0.00'],
        ['2400', 'Accrued liabilities', '0.00', '5025.00'],
        ['4000', 'Revenue', '0.00', '390.00'],
        ['5000', 'Cost of sales', '7.50', '0.00'],
      ]);
      const every = await stockMovements(f);
      assert.equal(
        every.reduce((sum, one) => sum + Number(one.value ?? 0), 0),
        5017.5,
      );
      assert.deepEqual(await netByRole(f), {
        accrued_liability: '-502500',
        cash: '-11500',
        cost_of_sales: '750',
        inventory_asset: '501750',
        other_current_liability: '0',
        receivable: '0',
        revenue: '-39000',
        undeposited_funds: '50500',
      });
      mark('the books with everything finished');
    },
    { worker: true },
  );
});
