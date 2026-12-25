/**
 * THREE-IN-ONE-1, what a rental costs: one copy of the configured company with
 * 25 an hour, 100 a day, 400 a week and 1,000 a month in one price rule, and
 * one unit for each rental. Each is billed for the time its unit was OUT, at
 * the cheapest combination, and the page says why.
 *
 * Nobody can wait three weeks: the units are booked with the booking engine's
 * clock set back, both times are typed into the page's own fields, and this
 * company may record stock 60 days late instead of 7 (all three named under
 * Fixtures in the record).
 */
import assert from 'node:assert/strict';
import type { TestContext } from 'node:test';

import { reading } from '../../packages/canonical-model/src/billing-refusals.js';
import { netByRole } from './from-blank-journey.js';
import { chargesOf } from './owner-clicks-rental-reads.js';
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
  withThreeInOne,
  type PastRental,
  type Shop,
} from './three-in-one.js';
import { APPROVER_ROLE } from './three-in-one-setup.js';

/** A day, whole days before today, and the time that day. */
type Day = readonly [days: number, time: string];
export interface BilledRental {
  readonly name: string;
  readonly agreed: readonly [from: string, until: string];
  readonly out: Day;
  readonly back: Day;
  /** What its time costs, without the fee. */
  readonly cents: number;
  readonly why: string;
  /** Its hand-over, where it is not typed that evening (HIRE-RIGHT-1). */
  readonly handOver?: (shop: Shop, rental: PastRental) => Promise<void>;
  /** What else is tried once it is billed. */
  readonly billed?: (shop: Shop, rental: PastRental) => Promise<void>;
}

export async function billRentals(
  t: TestContext,
  rentals: readonly BilledRental[],
) {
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
      for (const index of rentals.keys())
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

      for (const [index, rental] of rentals.entries()) {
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
        await (rental.handOver ?? handOverInThePast)(shop, past);
        await returnedAt(o, rental.back[0], rental.back[1]);
        const record = o.record();
        await o.press('Generate charges');
        await o.press('Review Generate charges');
        const { rows } = await o.table();
        // BOOKING-EDGES-1 (N5): the time says when it went out, beside the
        // agreed start where the two differ; the fee has only the agreed one.
        const from = rental.agreed[0].replace('T', ' ');
        const out = daysAgo(...rental.out).replace('T', ' ');
        assert.deepEqual(
          // The page declares no order of the rules.
          rows.map((row) => [row[0], row[1], row[3], row[4]]).sort(),
          [
            ['Delivery fee', from, 'CAD 25.00', ''],
            [
              'Time rates',
              out === from ? from : `${out} (agreed ${from})`,
              `CAD ${(rental.cents / 100).toFixed(2)}`,
              // RATE-START-1: the whole time is one stretch from the hand-over,
              // and the reason names that moment.
              rental.why.replace(
                ': ',
                `, counted from the hand-over on ${reading('UTC', true)(daysAgo(...rental.out) + 'Z')}: `,
              ),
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
            ['Time rates', String(rental.cents)],
          ],
        );
        const invoice = await issueDraftInvoice(o, 'Customer A');
        assert.equal(
          invoice.rows[0]!.at(-2)!.replaceAll(',', ''),
          (rental.cents / 100 + 25).toFixed(2),
        );
        await rental.billed?.(shop, past);
        mark(rental.name);
      }
      // The books hold exactly the rentals and one fee of 25 for each.
      const total = rentals.reduce((sum, one) => sum + one.cents + 2500, 0);
      const net = await netByRole(f);
      assert.deepEqual(
        [net.receivable, net.revenue],
        [String(total), String(-total)],
        'the books do not hold what the rentals cost',
      );
    },
    { worker: true },
  );
}
