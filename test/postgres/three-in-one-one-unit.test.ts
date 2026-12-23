// postgres-suite: postgres-235 (estimate 240 s)
/**
 * THREE-IN-ONE-1, one unit wanted by several records at once, in its own copy
 * of the configured company. This file records what happens TODAY; the first
 * part is a gap, not a promise:
 *  1. two jobs hold one unit and one gives it back: it is bookable while the
 *     other job still says "Unit in repair" (the fix is BOOKING-EDGES-1's);
 *  2. a sales order cannot ship the booked unit (BOOKED-STOCK-1), and the
 *     customer who booked it is served.
 * When a fix joins, the part it closes goes red here and is rewritten.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import {
  agreeRental,
  bookSinceEarlier,
  buy,
  invitePerson,
  move,
  newFleetUnit,
  newItem,
  newJob,
  newParty,
  quoteRental,
  sell,
  setUpCompany,
  stockOf,
  twoDays,
  task,
  withThreeInOne,
} from '../helpers/three-in-one.js';
import { APPROVER_ROLE } from '../helpers/three-in-one-setup.js';

const UNIT = 'Loader 1';

test('one unit, two jobs, a booking and a sale: what each record says today', async (t) => {
  await withThreeInOne(
    t,
    async (shop) => {
      const { o, mark } = shop;
      const company = await setUpCompany(shop, ['sale', 'job']);
      await newItem(o, { sku: 'PART-AX19', name: 'Seal kit' });
      await newItem(o, { sku: 'LOADER', name: 'Compact loader' });
      for (const [number, name] of [
        ['S-01', 'Supplier A'],
        ['C-01', 'Customer A'],
        ['O-01', 'Own fleet'],
      ] as const)
        await newParty(o, number, name);
      await buy(o, {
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
      const agreed = twoDays();
      const rental = {
        name: 'Rental 1',
        address: await quoteRental(o, 'Rental 1', agreed),
      };
      await agreeRental(o, approver, rental);
      mark('company, stock, unit and an agreed rental');

      // 1. Two jobs take the same unit in; job A gives it back.
      const job = (name: string) =>
        newJob(o, {
          name,
          customer: 'Own fleet',
          parts: '1',
          charge: '0',
          unit: UNIT,
        });
      const [jobA, jobB] = [await job('Job A'), await job('Job B')];
      await o.visit(jobA.address);
      await move(o, 'Take unit in');
      await o.visit(jobB.address);
      await o.press('Take unit in');
      assert.match(
        await o.text(),
        /Loader 1 was already In repair\. Confirming records that; it is not moved again\./u,
      );
      await o.press('Confirm Take unit in');
      // BOOKING-EDGES-1: both have it now, so it stays until job B lets go.
      await o.visit(jobA.address);
      await o.press('Return unit to service');
      assert.match(
        await o.text(),
        /Loader 1 stays In repair: Jobs Job B still holds it\./u,
        'job A gave back a unit that job B still has',
      );
      await o.press('Confirm Return unit to service');
      await o.visit(jobB.address);
      assert.match(await o.text(), /Job B is Unit in repair\./u);
      await move(o, 'Return unit to service');
      await bookSinceEarlier(shop, UNIT, rental.address, agreed[1]);
      mark('two jobs had the unit; booked once both let it go');

      // 2. The booked unit is the only loader in stock: a sale cannot ship it.
      const stock = async () => {
        const { onHand, owed } = await stockOf(o, 'Compact loader');
        return [onHand, owed];
      };
      assert.deepEqual(await stock(), ['1', '0'], 'a booking moves no stock');
      await o.sidebar('Stock by item');
      assert.match(await o.text(), /Held by bookings/u);
      const sale = await sell(o, {
        name: 'Sale 1',
        item: 'Compact loader',
        quantity: '1',
        price: '9000',
      });
      await o.visit(sale);
      await task(o, 'Take order lines from stock');
      await o.press('Open order lines slip');
      await o.press('Take from stock');
      // The refusal is answered as one (422), which the watch would report.
      const refused = await shop.unwatched(async () => {
        o.stop();
        await o.press('Confirm Take from stock');
        const said = await o.text();
        await o.home();
        await o.watch();
        return said;
      });
      assert.match(
        refused,
        /This stock is booked, or is out with somebody on a booking, so it is not free to take\. Nothing was moved\./u,
      );
      await o.visit(rental.address);
      await o.press('Hand over Fleet unit');
      await o.press('Review Hand over Fleet unit');
      await o.press('Confirm Hand over Fleet unit');
      assert.match(await o.text(), /Hand over Fleet unit: done/u);
      mark('the sale was refused and the booked unit handed over');
    },
    { worker: true },
  );
});
