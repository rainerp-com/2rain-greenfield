// postgres-suite: postgres-212 (estimate 260 s)
/**
 * THREE-IN-ONE-1, what a short rental costs: three hours, and two days that
 * were agreed as five, collected late and brought back early. Two things a
 * person may try on the way are gaps and are recorded as they are today.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import {
  billRentals,
  type BilledRental,
} from '../helpers/three-in-one-rates.js';
import { daysAgo, wall } from '../helpers/three-in-one.js';

const RENTALS: readonly BilledRental[] = [
  {
    name: 'Three hours',
    agreed: [daysAgo(3), daysAgo(1)],
    out: [3, '10:00'],
    back: [3, '13:00'],
    cents: 7500,
    why: '3 hours: 3 x hourly rate 25.00.',
    billed: async ({ o }, rental) => {
      // Gap N10: one order, one hand-over; a replacement is a new order.
      await o.visit(rental.address);
      await o.press('Hold Fleet unit');
      for (const [label, value] of [
        ['Start', wall(2)],
        ['End', wall(2 * 24 * 60)],
        ['Which Fleet units', 'Loader 2'],
      ] as const)
        await o.fill(label, value);
      await o.press('Review Hold Fleet unit');
      await o.press('Confirm Hold Fleet unit');
      assert.match(
        await o.text(),
        /already had its Fleet unit out and returned\. Start a new Rental orders for the next rental\./u,
      );
    },
  },
  {
    // Agreed from day 9, collected on day 7, back on day 5 before the agreed
    // end: two days are 200. From the agreed start it would be four: 400.
    name: 'Collected late, back early',
    agreed: [daysAgo(9), daysAgo(4)],
    out: [7, '09:00'],
    back: [5, '09:00'],
    cents: 20000,
    why: '2 days: 2 x daily rate 100.00, cheaper than 48 x 25.00.',
    booked: async ({ o }, rental) => {
      // Gap N11: typed in after the booked time ended, it is refused.
      await o.press('Hand over Fleet unit');
      await o.fill('When it was handed over', daysAgo(...rental.out));
      await o.fill('Note', 'Written down later');
      await o.press('Review Hand over Fleet unit');
      await o.press('Confirm Hand over Fleet unit');
      assert.match(
        await o.text(),
        /This booking changed since you opened it\. Check it and try again\./u,
      );
      await o.press('Back to order');
    },
  },
];

test('a short rental is billed for the time the unit was out at the cheapest rate', (t) =>
  billRentals(t, RENTALS));
