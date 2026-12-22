// postgres-suite: postgres-205 (estimate 270 s)
/**
 * THREE-IN-ONE-1, rental: in the same configured company as the sale and the
 * repair, a quote is approved by the person whose role is named for it, a
 * unit that is stock is booked, a deposit is held, the unit goes out and
 * comes back, its time and one fee are billed once, and the deposit pays the
 * invoice with the rest given back.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import { netByRole } from '../helpers/from-blank-journey.js';
import { stockMovements } from '../helpers/owner-clicks-journey.js';
import {
  agreeRental,
  applyTo,
  bookUnit,
  buy,
  handOver,
  invitePerson,
  issueDraftInvoice,
  issueFrom,
  money,
  move,
  newFleetUnit,
  newItem,
  newParty,
  ownList,
  publishRentalPrices,
  quoteRental,
  setUpCompany,
  stockOf,
  takeDeposit,
  task,
  trialBalance,
  withThreeInOne,
} from '../helpers/three-in-one.js';
import { APPROVER_ROLE } from '../helpers/three-in-one-setup.js';

const UNIT = 'Loader 1';

test('the same company rents a unit out and back, billed once, its deposit used and given back', async (t) => {
  await withThreeInOne(
    t,
    async (shop) => {
      const { f, o, page, mark } = shop;
      const company = await setUpCompany(shop, []);
      await newItem(o, { sku: 'LOADER', name: 'Compact loader' });
      for (const [number, name] of [
        ['S-01', 'Supplier A'],
        ['C-01', 'Customer A'],
      ] as const)
        await newParty(o, number, name);
      const loaders = await buy(o, {
        name: 'Lot 1',
        item: 'Compact loader',
        quantity: '1',
        cost: '5000',
      });
      await newFleetUnit(o, UNIT, 'Compact loader');
      const approver = await invitePerson(shop, {
        name: 'Alex Approver',
        role: APPROVER_ROLE.name,
        company,
      });
      await approver.home();
      mark('company, stock, unit and approver');

      // PLACE FOR CONTRACT-DRAFT-1 / SIGNED-MOVE-1: the customer signs the
      // quote here, and the signature makes the move. Until they join, a
      // person presses Agree once the named role has approved.
      const first = {
        name: 'Rental 1',
        address: await quoteRental(o, 'Rental 1'),
      };
      await publishRentalPrices(o);
      await agreeRental(o, approver, first);
      const opens = await bookUnit(o, UNIT, first.address);
      await takeDeposit(shop, first.name, '300', 'RCPT-000001');
      mark('quoted, approved, booked, deposit held');
      await handOver(o, first.address, opens);
      assert.equal((await stockOf(o, 'Compact loader')).value, 'CAD 5000.00');
      await o.visit(first.address);
      assert.match(await o.text(), /CAD 300\.00 still held for this record/u);
      await task(o, 'Return Fleet unit');
      mark('out and back');

      // One started day at 45 and the fee once; a second press adds nothing.
      // PLACE FOR BOOKED-STAGES-1: billing by stage of the booking.
      assert.match(
        await task(o, 'Generate charges'),
        // BOOKING-EDGES-1 (N5): out and back, beside the agreed time.
        /Total CAD 70\.00\. .*Daily rate \S+ \S+ \(agreed \S+ \S+\) \S+ \S+ \(agreed \S+ \S+\) CAD 45\.00 Delivery fee .* CAD 25\.00/u,
        'the rental was not billed for the time it was out',
      );
      assert.match(
        await task(o, 'Generate charges'),
        /Nothing new to charge\./u,
        'the same rental was charged twice',
      );
      const invoice = await issueDraftInvoice(o, 'Customer A');
      assert.equal(invoice.rows[0]!.at(-2), '70.00');

      // The deposit: released, its hold voided, 70 used and 230 given back.
      await ownList(o, 'Customer payments');
      await o.open('Deposit in');
      await o.press('Show held amounts');
      await o.press('Release');
      await o.press('Confirm release of an applied amount');
      await o.sidebar('Deposits held');
      await o.open('Deposit 1');
      await move(o, 'Void');
      await ownList(o, 'Customer payments');
      await o.open('Deposit in');
      await applyTo(o, `${invoice.number} · CAD 70.00`, '70.00');
      await money(o, 'Customer refunds', {
        name: 'Deposit back',
        customer: 'Customer A',
        amount: '230',
      });
      await issueFrom(o, page, 'Deposit in · RCPT-000001');
      await o.visit(first.address);
      await move(o, 'Close');
      mark('billed, deposit used and given back');

      assert.equal((await stockOf(o, 'Compact loader')).onHand, '1');
      assert.deepEqual(await trialBalance(o), [
        ['1010', 'Bank', '0.00', '230.00'],
        ['1050', 'Undeposited funds', '300.00', '0.00'],
        ['1200', 'Inventory', '5000.00', '0.00'],
        ['2400', 'Accrued liabilities', '0.00', '5000.00'],
        ['4000', 'Revenue', '0.00', '70.00'],
      ]);
      const [received, ...moves] = await stockMovements(f);
      assert.deepEqual(received, {
        record: loaders,
        quantity: '1',
        value: '5000',
      });
      // Out and back: four moves of one unit, and no value on any of them.
      assert.deepEqual(moves.map((m) => [m.quantity, m.value]).sort(), [
        ['-1', null],
        ['-1', null],
        ['1', null],
        ['1', null],
      ]);
      assert.deepEqual(await netByRole(f), {
        accrued_liability: '-500000',
        cash: '-23000',
        inventory_asset: '500000',
        other_current_liability: '0',
        receivable: '0',
        revenue: '-7000',
        undeposited_funds: '30000',
      });
      mark('books and stock agree');
    },
    { worker: true },
  );
});
