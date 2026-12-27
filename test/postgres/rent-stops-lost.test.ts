// postgres-suite: postgres-737 (estimate 160 s)
/**
 * RENT-STOPS-1 beside LOST-UNIT-1B: what was collected cannot have been lost by
 * the customer before that; one that is lost on its way back is charged until
 * its charge stopped, and no day after it. 100.00 a day, 400.00 a week and a
 * replacement price of 9,400.00, worked out by hand.
 *
 * Rentals and fleet units are a test case only (rule 17).
 */
import '../helpers/use-orders-design.js';
import assert from 'node:assert/strict';
import test from 'node:test';

import {
  draftSlotMoments,
  slotMomentsTargets,
} from '../../packages/customization/src/booking-slot-moments.js';
import {
  draftSlotStop,
  slotStopTargets,
} from '../../packages/customization/src/booking-slot-stop.js';
import { SLOT } from '../helpers/hire-correct-world.js';
import { at, lostWorld, REPORT } from '../helpers/lost-unit-world.js';

test(
  'RENT-STOPS-1: lost before it was collected is refused; lost on its way back is charged until the stop',
  { timeout: 600_000 },
  async () => {
    const w = await lostWorld('rent-stops-lost', {
      more: (authored) => [
        draftSlotStop(slotStopTargets(authored), {
          action: 'allowChargeStop',
          slotId: SLOT,
        }),
        draftSlotMoments(slotMomentsTargets(authored), {
          action: 'allowCollection',
          slotId: SLOT,
        }),
      ],
    });
    try {
      await w.receive(['9400']);
      const rental = await w.out('Hire 1', await w.unit('Loader 1'), 10);
      const moment = async (verb: string, reason: string, day: number) => {
        const { id, revision } = await w.booking(rental);
        await w.press(rental, verb, {
          bookingId: id,
          bookingRevision: revision,
          pauseReason: reason,
          reason: 'Told by phone',
          effectiveAt: await w.instant(at(day)),
        });
      };
      await moment('charge_stop', 'operatorRequested', -5);
      await moment('collected', 'collected', -4);
      const stock = await w.stock();
      const early = await w.review(REPORT, rental, w.lostOn(w.day(-6)));
      assert.equal(early.grant, undefined, w.said(early));
      assert.match(
        w.said(early),
        new RegExp(
          `It was collected on ${w.day(-4)}, so it was not lost before that\\. Enter a day from ${w.day(-4)} on, or take the collection back first\\.`,
          'u',
        ),
      );
      assert.deepEqual(await w.stock(), stock);
      // Out for 5 days until the stop: 400.00, where 8 days would be 500.00.
      const known = new Set((await w.bills()).map(({ id }) => id));
      const reviewed = await w.review(REPORT, rental, w.lostOn(w.day(-3)));
      assert.ok(reviewed.grant, w.said(reviewed));
      assert.match(w.said(reviewed), /Total CAD 11725\.00/u);
      await w.report(rental, w.day(-3));
      const bills = (await w.bills()).filter(({ id }) => !known.has(id));
      assert.equal(bills.length, 1);
      assert.equal(Number(bills[0]!.total), 11725);
    } finally {
      await w.admin.end();
    }
  },
);
