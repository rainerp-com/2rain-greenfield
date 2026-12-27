// postgres-suite: postgres-773 (estimate 240 s)
/**
 * BATCH-279: RENT-STOPS-1 beside KIND-COUNT-1. One of three pumps is out and two
 * are asked for by kind. The one that was collected is on its way back, not
 * home: it stays counted as out, none is free, and a third is not promised.
 * After its return one is free. LINES-MOVE-1: a line that asks by kind counts as
 * booked, so it does not go to another order. Machines are a test case only (rule 17).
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
import { LOST_WITHOUT_STOCK } from '../helpers/batch-277-kind-steps.js';
import { kindYard } from '../helpers/kind-count-world.js';
import { at as wall } from '../helpers/lost-unit-world.js';
import { at, withProofWorld } from '../helpers/proof-world.js';
import { ORDER, RULE, SLOT, UNIT } from '../helpers/several-units-steps.js';
import type { CustomizationPatch } from '../../packages/customization/src/index.js';
import { movingButton, movingDraft } from '../helpers/batch-279-lines.js';
import { linesMover } from '../helpers/lines-mover.js';
import { entity, relation } from '../helpers/proof-names.js';
import type { Step } from '../helpers/three-in-one-setup.js';

const STEPS: readonly Step[] = [
  ...LOST_WITHOUT_STOCK,
  {
    name: 'The charge can stop before the return',
    draft: (authored) =>
      draftSlotStop(slotStopTargets(authored), {
        action: 'allowChargeStop',
        slotId: SLOT,
      }),
  },
  {
    name: 'It is collected before it is back',
    draft: (authored) =>
      draftSlotMoments(slotMomentsTargets(authored), {
        action: 'allowCollection',
        slotId: SLOT,
      }),
  },
  {
    name: 'Lines go to another order',
    draft: (authored) =>
      movingDraft(
        authored,
        entity(ORDER),
        relation(`${UNIT}_parent`),
      ) as CustomizationPatch,
  },
];

test(
  'BATCH-279: one on its way back is not free, also where it is asked for by kind',
  { timeout: 900_000 },
  () =>
    withProofWorld('batch-279-kind-collected', STEPS, async (w) => {
      const start = wall(-3);
      const soon = [wall(1), wall(2)] as const;
      await w.clock(start);
      const y = await kindYard(w);
      const draft = await (
        await y.order(await w.party('Ash'))
      ).unit(start, wall(3));
      await w.publish(UNIT, draft.line, RULE, {
        day: '90',
        week: '630',
        fourWeek: '2520',
      });
      await w.clock(start);
      const alder = await y.lineOf('Alder', start, wall(3));
      await alder.unit.hold(y.pumps[0]!);
      await alder.unit.confirm();
      await w.clock(Date.now());
      await alder.unit.out(new Date(at(start)).toISOString());
      const press = async (
        verb: 'collected' | 'return',
        args: Record<string, unknown>,
      ) => {
        const { rows } = await w.pool.query<{ id: string; revision: number }>(
          `SELECT f.booking_id AS id, f.revision FROM platform.booking_commitments f
             JOIN platform.booking_owner_cursors o USING (owner_key)
            WHERE o.record_id=$1 AND f.slot_id=$2 AND f.state='inUse'`,
          [alder.unit.line, SLOT],
        );
        return w.tried(
          `${UNIT}_pump_${verb}`,
          await w.onRecord(UNIT, alder.unit.line, {
            bookingId: rows[0]!.id,
            bookingRevision: rows[0]!.revision,
            reason: null,
            ...args,
          }),
        );
      };
      const free = () => y.free(...soon);
      assert.equal(await free(), 2);
      const birk = await y.lineOf('Birk', ...soon);
      assert.equal(await birk.asks.hold('2', ...soon), 'succeeded');
      assert.equal(await birk.asks.confirm(), 'succeeded');
      assert.equal(await free(), 0);

      assert.equal(
        await press('collected', { pauseReason: 'collected' }),
        'succeeded',
      );
      assert.equal(await free(), 0, 'one on its way back is counted as free');
      const cedar = await y.lineOf('Cedar', ...soon);
      assert.match(
        await cedar.asks.hold('1', ...soon),
        /booking\.classCapacityTaken/u,
      );

      assert.equal(await press('return', {}), 'succeeded');
      assert.equal(await free(), 1);
      assert.equal(await cedar.asks.hold('1', ...soon), 'succeeded');
      assert.equal(await free(), 0);

      const { review } = linesMover(
        w.world.runtime,
        movingButton(w.authored(), ORDER),
        (id) => w.revision(ORDER, id),
      );
      const shown = await review(birk.order.id);
      assert.ok(
        shown?.kind === 'refused' && shown.lineMove,
        JSON.stringify(shown),
      );
      assert.deepEqual(
        shown.lineMove.lines.map(({ stop }) => stop),
        ['it has a booking'],
      );
    }),
);
