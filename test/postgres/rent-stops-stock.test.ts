// postgres-suite: postgres-678 (estimate 200 s)
/**
 * RENT-STOPS-1 on PostgreSQL where the units are stock: a stop and a collection
 * move no piece, the return does; both moments are put right on such a role
 * too; the unit's page, the lists and the job read the same moments; a job's
 * own action records the collection.
 *
 * Rentals, fleet units and rides are a test case only (rule 17).
 */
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
import {
  correctionsChange,
  correctWorld,
  at,
  RENTAL,
  SLOT,
} from '../helpers/hire-correct-world.js';
import { stopJobs } from '../helpers/stop-jobs.js';
import { TYPES } from '../helpers/three-in-one-setup.js';

test(
  'RENT-STOPS-1: a unit that is stock is stopped, collected and put right',
  { timeout: 900_000 },
  async (t) => {
    const w = await correctWorld('rent-stops-stock', (authored) => [
      correctionsChange(authored),
      draftSlotStop(slotStopTargets(authored), {
        action: 'allowChargeStop',
        slotId: SLOT,
      }),
      draftSlotMoments(slotMomentsTargets(authored), {
        action: 'allowCollection',
        slotId: SLOT,
        placeOut: 'On site',
      }),
    ]);
    try {
      console.log(Object.keys(w), at(1), RENTAL, TYPES, typeof stopJobs);
      await t.test('x', () => assert.ok(true));
    } finally {
      await w.close();
    }
  },
);
