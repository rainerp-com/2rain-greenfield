// postgres-suite: postgres-213 (estimate 260 s)
/**
 * THREE-IN-ONE-1, what a short rental costs: three hours, and two days that
 * were agreed as five, collected late, written down after the agreed end and
 * brought back early. A second hand-over on one order is a gap and is recorded
 * as it is today.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import {
  billRentals,
  type BilledRental,
} from '../helpers/three-in-one-rates.js';
import { ownerClicks } from '../helpers/owner-clicks.js';
import { daysAgo, task, wall } from '../helpers/three-in-one.js';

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
    // HIRE-RIGHT-1 (S20) closed gap N11: typed in after the booked time ended,
    // it is recorded for the time it happened. Only the clock's own step may
    // lie between: whoever still has the page from before it is stopped.
    handOver: async (shop, rental) => {
      const { f, o, page } = shop;
      const late = {
        'When it was handed over': daysAgo(...rental.out),
        Note: 'Written down later',
      };
      const tab = await page.context().newPage();
      tab.setDefaultTimeout(15000);
      const other = ownerClicks(tab, f.realm.erpOrigin, f.realm.identityOrigin);
      await other.watch();
      shop.joins(other);
      await other.visit(rental.address);
      await other.press('Hand over Fleet unit');
      for (const [label, value] of Object.entries(late))
        await other.fill(label, value);
      await other.press('Review Hand over Fleet unit');
      await task(o, 'Hand over Fleet unit', late);
      const events = () =>
        f.pool
          .query<{ operation: string }>(
            `SELECT operation FROM platform.booking_history
              WHERE booking_id=(SELECT booking_id FROM platform.booking_commitments
                WHERE state='inUse') ORDER BY revision`,
          )
          .then(({ rows }) => rows.map(({ operation }) => operation));
      const recorded = await events();
      assert.equal(recorded.at(-2), 'markNoShow', 'not behind the clock');
      assert.match(recorded.at(-1)!, /_unit_start$/u);
      await other.press('Confirm Hand over Fleet unit');
      assert.match(
        await other.text(),
        /This booking changed since you opened it\. Check it and try again\./u,
      );
      assert.deepEqual(await events(), recorded, 'the old page was taken');
    },
  },
];

test('a short rental is billed for the time the unit was out at the cheapest rate', (t) =>
  billRentals(t, RENTALS));
