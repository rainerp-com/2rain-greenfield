// postgres-suite: postgres-261 (estimate 328 s)
/**
 * THREE-IN-ONE-1, in its own copy of the configured company, a unit's repair between two rentals: the unit that a
 * rental order books is the unit a job repairs, with parts from the stock
 * goods are sold from. While the job has it the unit cannot be booked, and a
 * booking made before it went in cannot be handed over; once the job gives
 * it back, the next rental books it.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import { stockMovements } from '../helpers/owner-clicks-journey.js';
import {
  agreeRental,
  bookSinceEarlier,
  bookUnit,
  buy,
  handOver,
  invitePerson,
  move,
  newFleetUnit,
  newItem,
  newJob,
  newParty,
  quoteRental,
  setUpCompany,
  stockOf,
  takeParts,
  task,
  trialBalance,
  wall,
  twoDays,
  withThreeInOne,
} from '../helpers/three-in-one.js';
import { APPROVER_ROLE } from '../helpers/three-in-one-setup.js';

const UNIT = 'Loader 1';

test('a rented unit is repaired between two rentals and cannot be booked meanwhile', async (t) => {
  await withThreeInOne(
    t,
    async (shop) => {
      const { f, o, mark } = shop;
      const company = await setUpCompany(shop, ['job']);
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
      mark('company, stock, unit and approver');

      // The first rental, out and back.
      const agreed = twoDays();
      const first = {
        name: 'Rental 1',
        address: await quoteRental(o, 'Rental 1', agreed),
      };
      await agreeRental(o, approver, first);
      await bookSinceEarlier(shop, UNIT, first.address, agreed[1]);
      await buy(o, {
        name: 'Lot 2',
        item: 'Seal kit',
        quantity: '10',
        cost: '2.5',
      });
      const next = twoDays();
      const second = {
        name: 'Rental 2',
        address: await quoteRental(o, 'Rental 2', next),
      };
      await agreeRental(o, approver, second);
      const job = await newJob(o, {
        name: 'Service 1',
        customer: 'Own fleet',
        parts: '2',
        charge: '0',
        unit: UNIT,
      });
      // Sent to repair on the unit itself before it leaves, the booking stays
      // and the hand-over is refused until the unit is back in service.
      const press = async (label: string) => {
        await o.sidebar('Fleet units');
        await o.open(UNIT);
        await move(o, label);
      };
      await press('Send to repair');
      await o.visit(first.address);
      await o.press('Hand over Fleet unit');
      await o.press('Review Hand over Fleet unit');
      await o.press('Confirm Hand over Fleet unit');
      assert.match(
        await o.text(),
        /Loader 1 is In repair now, so it is not handed over\. Nothing was changed\./u,
        'a unit in repair was handed over',
      );
      await press('Back in service');
      await handOver(o, first.address);
      await task(o, 'Return Fleet unit');
      mark('first rental out and back');

      // The job takes the unit in: one press moves both records.
      await o.visit(job.address);
      await o.press('Take unit in');
      assert.match(
        await o.text(),
        /This will also move Fleet units Loader 1 from Available to In repair/u,
      );
      await o.press('Confirm Take unit in');

      // Booked while in repair: refused in words, and nothing is held.
      await o.visit(second.address);
      await o.press('Hold Fleet unit');
      for (const [label, value] of [
        ['Start', wall(2)],
        ['End', next[1]],
        // BOOKING-EDGES-1 (N7): the list itself says it is not free.
        ['Which Fleet units', `${UNIT} (not available: In repair now)`],
      ] as const)
        await o.fill(label, value);
      await o.press('Review Hold Fleet unit');
      assert.match(
        await o.text(),
        /Loader 1 is not available: In repair now\./u,
      );
      await o.press('Confirm Hold Fleet unit');
      assert.match(
        await o.text(),
        /Loader 1 is marked unavailable and cannot be booked\./u,
        'a unit in repair was booked',
      );
      const slip = await takeParts(o, o, job.address, {
        quantity: '2',
        value: 'CAD -5.00',
      });
      await o.visit(job.address);
      await move(o, 'Return unit to service');
      mark('repaired, not bookable meanwhile');

      // Back in service: the next rental books it.
      await bookUnit(o, UNIT, second.address, next[1]);
      mark('booked again');

      assert.deepEqual(await stockOf(o, 'Seal kit'), {
        onHand: '8',
        owed: '0',
        value: 'CAD 20.00',
      });
      assert.deepEqual(await stockOf(o, 'Compact loader'), {
        onHand: '1',
        owed: '0',
        value: 'CAD 5000.00',
      });
      assert.deepEqual(await trialBalance(o), [
        ['1200', 'Inventory', '5020.00', '0.00'],
        ['2400', 'Accrued liabilities', '0.00', '5025.00'],
        ['5000', 'Cost of sales', '5.00', '0.00'],
      ]);
      const moves = await stockMovements(f);
      // Two receipts, out, back and the parts: a move of the unit is two rows.
      assert.equal(moves.length, 2 + 2 + 2 + 1);
      assert.deepEqual(
        moves.filter((one) => one.record === slip),
        [{ record: slip, quantity: '-2', value: '-5' }],
      );
      mark('books and stock agree');
    },
    { worker: true },
  );
});
