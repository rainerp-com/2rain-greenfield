// postgres-suite: postgres-93 (estimate 210 s)
/**
 * BOOKING-SLOT-UI-3 fix round 1 (docs/design-notes/BOOKING-SLOT-UI.md §3.6):
 * a class reservation and a pool Hold are limited like a unit role (the owner
 * rule "books only at contract, never at quote" covers every booking role),
 * and the writer's booking.ownerStateNotAllowed reaches the record page as its
 * plain sentence. Split from booking-slot-ui-states (shard 92) for the shard
 * time budget.
 */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import pg from 'pg';

import {
  WHEN,
  WHICH,
  day,
  interval,
  preparedId,
  task,
  taskDriver,
  visitWorld,
} from '../helpers/booking-slot-ui-world.js';
import {
  STATE,
  bookingStatesRelease,
  classPoolRelease,
} from '../helpers/booking-states-fixture.js';
import {
  liveCount,
  move,
  rowOf,
  stateOf,
} from '../helpers/booking-states-world.js';
import { NS } from '../agent/agent-world.js';

const world = (name: string) => visitWorld(name, bookingStatesRelease());

test('a class Hold and a pool Hold on a Quote visit are booking.ownerStateNotAllowed; at Contract they hold', async () => {
  // Fix round 1: every booking.commitment/v1 role is limited, not only a
  // unit's; the writer checks each (0138).
  const ids = classPoolRelease();
  const { world: w, unit } = await visitWorld(
    'booking-states-class-pool',
    ids.release,
  );
  const admin = new pg.Pool({ connectionString: w.databaseUrl });
  try {
    // The class: an Equipment type with one enrolled unit.
    const member = await unit('U-8');
    const type = await w.create('custom_equipment_type', {
      name: 'Excavators',
    });
    const enrolled = await w.invoke(ids.enroll, {
      recordId: type.recordId,
      expectedRevision: type.revision,
      arguments: {
        resourceId: member.recordId,
        membershipRevision: 0,
        reason: 'Enrol for the visit',
      },
    });
    assert.equal(enrolled.outcome, 'succeeded', JSON.stringify(enrolled));
    // The pool: an Equipment record booked by quantity, with capacity 5 (a
    // seed: no Customize member declares a pool's capacity; the row cites the
    // enrolment's receipt).
    const bin = await unit('Bin P');
    const { row } = await rowOf(admin, bin.recordId);
    await admin.query(
      `WITH diary AS (
         INSERT INTO platform.booking_resources(tenant_id,environment_id,entity_id,record_id,company_id,kind,unit,quantity_scale)
         VALUES ($1,$2,$3,$4,$5,'pool','each',0) RETURNING tenant_id,environment_id,resource_key)
       INSERT INTO platform.booking_pool_capacity(tenant_id,environment_id,resource_key,revision,valid_from,quantity,receipt_id)
         SELECT d.tenant_id,d.environment_id,d.resource_key,1,'2000-01-01Z',5,r.receipt_id FROM diary d
           JOIN platform.booking_receipts r USING (tenant_id,environment_id) WHERE r.operation_id=$6`,
      [
        row.tenant_id,
        row.environment_id,
        `${NS}:entity.custom_equipment`,
        bin.recordId,
        row.legal_entity_id,
        `${NS}:operation.${ids.enroll}`,
      ],
    );
    const v = await w.create('custom_visit', { name: 'Visit Q' });
    const book = async (local: string, resourceId: string) =>
      w
        .invoke(local, {
          recordId: v.recordId,
          expectedRevision: (await w.read('custom_visit', v.recordId)).revision,
          arguments: {
            resourceId,
            quantity: '1',
            interval: interval('09:00', '12:00'),
          },
        })
        .then((r) => (r.capabilityResult as { state: string }).state);
    for (const state of ['quote', 'order'] as const) {
      assert.equal(await stateOf(w, v.recordId), STATE(state));
      await assert.rejects(
        book(ids.classHold, type.recordId),
        { message: 'booking.ownerStateNotAllowed' },
        `a class was held on a ${state} visit`,
      );
      await assert.rejects(
        book(ids.poolHold, bin.recordId),
        { message: 'booking.ownerStateNotAllowed' },
        `a pool was held on a ${state} visit`,
      );
      await move(w, v.recordId, state === 'quote' ? 'accept' : 'sign');
    }
    assert.equal(await liveCount(admin, v.recordId), 0);
    assert.equal(await stateOf(w, v.recordId), STATE('contract'));
    assert.equal(await book(ids.classHold, type.recordId), 'hold');
    assert.equal(await book(ids.poolHold, bin.recordId), 'hold');
    assert.equal(await liveCount(admin, v.recordId), 2);
  } finally {
    await admin.end();
    await w.close();
  }
});

test('the writer’s booking.ownerStateNotAllowed reaches the page as its plain sentence', async () => {
  // T5 withholds Hold outside Contract and a transition moves the revision, so
  // a page reaches the writer's state refusal only if the state moved without
  // the revision: simulated here on the visit row, after the review.
  const { world: w, unit } = await world('booking-states-sentence');
  const admin = new pg.Pool({ connectionString: w.databaseUrl });
  try {
    const u7 = await unit('U-7');
    const v = await w.create('custom_visit', { name: 'Visit S' });
    await move(w, v.recordId, 'accept');
    await move(w, v.recordId, 'sign');
    const driver = taskDriver(w, v.recordId);
    await driver.post({ compositionAction: task('hold') });
    const review = await driver.post({
      compositionAction: task('hold'),
      taskStage: 'prepare',
      [`${WHEN}:start`]: `${day}T09:00`,
      [`${WHEN}:end`]: `${day}T12:00`,
      [WHICH]: u7.recordId,
    });
    const { table, column } = await rowOf(admin, v.recordId, STATE('contract'));
    await admin.query(
      `UPDATE north_star_module."${table}" SET "${column}"=$2 WHERE record_id=$1`,
      [v.recordId, STATE('quote')],
    );
    const refused = await driver.post({
      compositionAction: task('hold'),
      taskStage: 'confirm',
      preparedId: preparedId(review),
    });
    assert.match(
      refused,
      /Equipment can be booked only while this Visit is Contract\./u,
      refused.slice(-1200),
    );
    assert.doesNotMatch(refused, /ownerStateNotAllowed|state\.custom_visit/u);
    assert.equal(await liveCount(admin, v.recordId), 0);
  } finally {
    await admin.end();
    await w.close();
  }
});
