// postgres-suite: postgres-198 (estimate 376 s)
/**
 * HIRE-CORRECT-1 beside DELIVER-UNIT-1: a delivery put a unit that is stock out
 * by mistake, and that is taken back. The delivery that really takes it later,
 * and the pickup that brings it back, move it as the booking's own buttons do:
 * once each, on a way out of its own.
 */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import pg from 'pg';

import { withAgentWorlds } from '../agent/agent-world.js';
import {
  applySlotCorrections,
  slotCorrectionsMember,
} from '../../packages/customization/src/booking-slot-corrections.js';
import { deliveredUnitAuthored } from '../helpers/delivered-unit-fixture.js';
import { jobsWorld } from '../helpers/delivered-unit-world.js';
import { corrector } from '../helpers/hire-correct-world.js';
import { unitStockRelease } from '../helpers/unit-stock-fixture.js';
import { unitStockWorld } from '../helpers/unit-stock-world.js';

const SLOT = 'northstar.app:slot.custom_visit_rental';
const release = () => {
  const authored = deliveredUnitAuthored();
  const { choices } = slotCorrectionsMember(SLOT, true);
  assert.equal(
    applySlotCorrections(authored as never, SLOT, choices, 'Rental unit'),
    null,
  );
  return unitStockRelease(authored);
};

test('delivered by mistake and taken back: the next delivery and its pickup move the unit once each, and stock says what the hire says', async () => {
  await withAgentWorlds('hire-corrections-delivered', async (worlds) => {
    const world = await worlds.fresh('hire-corrections-delivered', release());
    const admin = new pg.Pool({ connectionString: world.databaseUrl });
    try {
      const u = await unitStockWorld(world, admin);
      const j = jobsWorld(world, admin);
      const { correct, last } = corrector(world, 'custom_visit', 'rental');
      const s = await u.stockedUnit();
      const v = await u.confirmedVisit(s.unit);
      const wrong = await j.job('delivery', v.visit);
      assert.equal((await wrong.press()).outcome, 'succeeded');
      assert.deepEqual(await u.sides(s), [0, 1]);
      await correct(v.visit, { takeBack: true });
      assert.equal((await u.booked(v.bookingId)).state, 'confirmed');
      assert.deepEqual(await u.sides(s), [1, 0], 'it is on its shelf again');

      const real = await j.job('delivery', v.visit);
      const review = await real.review();
      const [line] = review.review.lines;
      assert.equal(line!.outcome, 'handOver', JSON.stringify(line));
      assert.deepEqual(
        [line!.stock!.from.recordId, line!.stock!.to.recordId],
        [s.from, s.out],
      );
      const key = crypto.randomUUID();
      assert.equal((await real.confirm(review, key)).outcome, 'succeeded');
      assert.deepEqual(await u.sides(s), [0, 1], 'it did not leave stock');
      // The same press again moves nothing.
      await real.confirm(review, key).catch(() => undefined);
      assert.deepEqual(await u.sides(s), [0, 1], 'it left twice');
      assert.equal((await last(v.visit)).state, 'inUse');

      // That one is taken back too, and the booking's own button goes on.
      await correct(v.visit, { takeBack: true });
      assert.deepEqual(await u.sides(s), [1, 0]);
      const third = await j.job('delivery', v.visit);
      assert.equal((await third.press()).outcome, 'succeeded');
      assert.deepEqual(await u.sides(s), [0, 1]);

      const pickup = await j.job('pickup', v.visit);
      assert.equal((await pickup.press()).outcome, 'succeeded');
      assert.equal((await u.booked(v.bookingId)).state, 'returned');
      assert.deepEqual(await u.sides(s), [1, 0], 'it did not come back');
      // Three times out, three times back, and nothing else.
      const left = (await u.transfers(v.bookingId)).filter(
        ({ effect, location }) =>
          effect === 'transferOut' && location === s.from,
      );
      assert.equal(left.length, 3);
    } finally {
      await admin.end();
      await world.close();
    }
  });
});
