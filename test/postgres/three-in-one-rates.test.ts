// postgres-suite: postgres-208 (estimate 270 s)
/**
 * THREE-IN-ONE-1, what a rental costs: in its own copy of the configured
 * company, with 25 an hour, 100 a day, 400 a week and 1,000 a month in one
 * price rule, four units go out for three hours, two days, nine days and
 * three weeks. Each is billed for the time it was OUT, at the cheapest
 * combination, and the page says why.
 *
 * Nobody can wait three weeks: the units are booked with the booking engine's
 * clock set back, both times are typed into the page's own fields, and this
 * company may record stock 60 days late instead of 7 (all three named under
 * Fixtures in the record).
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import { netByRole } from '../helpers/from-blank-journey.js';
import { chargesOf } from '../helpers/owner-clicks-rental-reads.js';
import {
  agreeRental,
  allowLateStock,
  bookInThePast,
  buy,
  daysAgo,
  handOverInThePast,
  invitePerson,
  issueDraftInvoice,
  newFleetUnit,
  newItem,
  newParty,
  publishRentalPrices,
  quoteRental,
  returnedAt,
  setUpCompany,
  wall,
  withThreeInOne,
} from '../helpers/three-in-one.js';
import { APPROVER_ROLE } from '../helpers/three-in-one-setup.js';

const RENTALS = [
  {
    name: 'Three hours',
    agreed: [daysAgo(3), daysAgo(1)],
    out: [3, '10:00'],
    back: [3, '13:00'],
    cents: '7500',
    why: '3 hours: hourly rate 3 x 25.00.',
  },
  {
    // Agreed from day 9, collected on day 7, back on day 5 before the agreed
    // end: two days are 200. From the agreed start it would be four: 400.
    name: 'Collected late, back early',
    agreed: [daysAgo(9), daysAgo(4)],
    out: [7, '09:00'],
    back: [5, '09:00'],
    cents: '20000',
    why: '2 days: daily rate 2 x 100.00.',
  },
  {
    name: 'Agreed two days, back after nine',
    agreed: [daysAgo(25), daysAgo(23)],
    out: [25, '09:00'],
    back: [16, '09:00'],
    cents: '60000',
    why: '9 days: weekly rate 400.00 + 2 x daily rate 100.00, cheaper than 9 x 100.00.',
  },
  {
    name: 'Three weeks',
    agreed: [daysAgo(28), daysAgo(7)],
    out: [28, '09:00'],
    back: [7, '09:00'],
    cents: '100000',
    why: '3 weeks: monthly rate 1,000.00, cheaper than 3 x 400.00.',
  },
] as const;

test('a rental is billed for the time the unit was out at the cheapest of four rates', async (t) => {
  await withThreeInOne(
    t,
    async (shop) => {
      const { f, o, mark } = shop;
      const company = await setUpCompany(shop, []);
      await allowLateStock(shop, 60);
      await newItem(o, { sku: 'LOADER', name: 'Compact loader' });
      await newParty(o, 'S-01', 'Supplier A');
      await newParty(o, 'C-01', 'Customer A');
      await buy(o, {
        name: 'Lot 1',
        item: 'Compact loader',
        quantity: '4',
        cost: '5000',
        receivedAt: () => Promise.resolve(daysAgo(40)),
      });
      for (const index of RENTALS.keys())
        await newFleetUnit(
          o,
          `Loader ${String(index + 1)}`,
          'Compact loader',
          index > 0,
        );
      const approver = await invitePerson(shop, {
        name: 'Alex Approver',
        role: APPROVER_ROLE.name,
        company,
      });
      await approver.home();
      mark('company, four units and approver');

      for (const [index, rental] of RENTALS.entries()) {
        const address = await quoteRental(o, rental.name, rental.agreed);
        if (index === 0) await publishRentalPrices(o);
        await agreeRental(o, approver, { name: rental.name, address });
        const past = {
          address,
          unit: `Loader ${String(index + 1)}`,
          agreed: rental.agreed,
          out: rental.out,
        };
        await bookInThePast(shop, past);
        if (index === 1) {
          // Gap N10: typed in after the booked time ended, it is refused.
          await o.press('Hand over Fleet unit');
          await o.fill(
            'When it was handed over',
            daysAgo(rental.out[0], rental.out[1]),
          );
          await o.fill('Note', 'Written down later');
          await o.press('Review Hand over Fleet unit');
          await o.press('Confirm Hand over Fleet unit');
          assert.match(
            await o.text(),
            /This booking changed since you opened it\. Check it and try again\./u,
          );
          await o.press('Back to order');
        }
        await handOverInThePast(shop, past);
        await returnedAt(o, rental.back[0], rental.back[1]);
        const record = o.record();
        await o.press('Generate charges');
        await o.press('Review Generate charges');
        const { rows } = await o.table();
        assert.deepEqual(
          rows.map((row) => [row[0], row[3], row[4]]),
          [
            ['Delivery fee', 'CAD 25.00', ''],
            [
              'Time rates',
              `CAD ${(Number(rental.cents) / 100).toFixed(2)}`,
              rental.why,
            ],
          ],
          'not billed at the cheapest rate for the time it was out',
        );
        await o.press('Confirm Generate charges');
        assert.match(await o.text(), /Generate charges: done/u);
        assert.deepEqual(
          (await chargesOf(f, record)).map((one) => [one.plan, one.cents]),
          [
            ['Delivery fee', '2500'],
            ['Time rates', rental.cents],
          ],
        );
        const invoice = await issueDraftInvoice(o, 'Customer A');
        assert.equal(
          invoice.rows[0]!.at(-2)!.replaceAll(',', ''),
          (Number(rental.cents) / 100 + 25).toFixed(2),
        );
        if (index === 0) {
          // Gap N11: one order, one hand-over; a replacement is a new order.
          await o.visit(address);
          await o.press('Hold Fleet unit');
          for (const [label, value] of [
            ['Start', wall(2)],
            ['End', wall(2 * 24 * 60)],
            ['Which Fleet units', 'Loader 4'],
          ] as const)
            await o.fill(label, value);
          await o.press('Review Hold Fleet unit');
          await o.press('Confirm Hold Fleet unit');
          assert.match(
            await o.text(),
            /already had its Fleet unit out and returned\. Start a new Rental orders for the next rental\./u,
          );
        }
        mark(rental.name);
      }
      // 75 + 200 + 600 + 1,000 and four times the fee of 25.
      const net = await netByRole(f);
      assert.deepEqual(
        [net.receivable, net.revenue],
        ['197500', '-197500'],
        'the books do not hold what the rentals cost',
      );
    },
    { worker: true },
  );
});
