// postgres-suite: postgres-92 (estimate 420 s)
/**
 * BOOKING-SLOT-UI slice 3 (docs/design-notes/BOOKING-SLOT-UI.md §3.6, §4):
 * the business decides when a role may be booked. The Visit -> Equipment role
 * is limited to Contract (Quote -> Order -> Contract, Reopen back to Quote) by
 * `limitBookingStates`. The booking writer (migration 0138) refuses a Hold or
 * Confirm outside Contract on every channel, after the receipt replay and the
 * owner revision check; Cancel is never limited; the record page offers Hold
 * only at Contract (T5) and a forged or stale Task gets the plain sentence.
 * Controls: test/evidence/BOOKING-SLOT-UI-3.expected-red.json.
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { test } from 'node:test';
import pg from 'pg';

import { allowedStatesWords } from '../../apps/web/src/surface-composition.js';
import {
  WHEN,
  WHICH,
  day,
  hold,
  run,
  preparedId,
  task,
  taskDriver,
  verb,
  visitWorld,
  type World,
} from '../helpers/booking-slot-ui-world.js';
import {
  MOVE,
  STATE,
  bookingStatesRelease,
} from '../helpers/booking-states-fixture.js';
import { NS } from '../agent/agent-world.js';

const HOLD = `${NS}:operation.custom_visit_equipment_hold`;
const STATE_FIELD = `${NS}:derived_state_field.machine.custom_visit`;
const world = (name: string) => visitWorld(name, bookingStatesRelease());
const move = async (
  w: World,
  recordId: string,
  verb: 'accept' | 'sign' | 'reopen',
) =>
  w.invoke(MOVE(verb), {
    recordId,
    expectedRevision: (await w.read('custom_visit', recordId)).revision,
  });
const stateOf = async (w: World, recordId: string) =>
  (await w.read('custom_visit', recordId)).values[STATE_FIELD];
const liveCount = (admin: pg.Pool, recordId: string) =>
  admin
    .query<{ n: number }>(
      `SELECT count(*)::int AS n FROM platform.booking_commitments c
         JOIN platform.booking_owner_cursors o USING (tenant_id,environment_id,owner_key)
        WHERE o.record_id=$1 AND c.state IN ('hold','confirmed','inUse')`,
      [recordId],
    )
    .then((r) => r.rows[0]!.n);

test('API hold of a Quote visit is booking.ownerStateNotAllowed; at Contract it holds', async () => {
  const { world: w, unit } = await world('booking-states-api');
  const admin = new pg.Pool({ connectionString: w.databaseUrl });
  try {
    const u7 = await unit('U-7');
    const visit = await w.create('custom_visit', { name: 'Visit 1' });
    assert.equal(await stateOf(w, visit.recordId), STATE('quote'));
    // The API (and the assistant) call the writer directly, past every button.
    await assert.rejects(
      hold(w, visit, u7.recordId, '09:00', '12:00'),
      { message: 'booking.ownerStateNotAllowed' },
      'a Quote visit was held',
    );
    await move(w, visit.recordId, 'accept');
    await assert.rejects(
      hold(
        w,
        await w.read('custom_visit', visit.recordId),
        u7.recordId,
        '09:00',
        '12:00',
      ),
      { message: 'booking.ownerStateNotAllowed' },
    );
    assert.equal(await liveCount(admin, visit.recordId), 0);
    await move(w, visit.recordId, 'sign');
    assert.equal(await stateOf(w, visit.recordId), STATE('contract'));
    const held = await hold(
      w,
      await w.read('custom_visit', visit.recordId),
      u7.recordId,
      '09:00',
      '12:00',
    );
    assert.equal(held.state, 'hold');
    assert.equal(await liveCount(admin, visit.recordId), 1);
  } finally {
    await admin.end();
    await w.close();
  }
});

test('cancel of a confirmed booking succeeds outside the allowed states; confirm of a hold waits for Contract', async () => {
  const { world: w, unit } = await world('booking-states-cancel');
  const admin = new pg.Pool({ connectionString: w.databaseUrl });
  try {
    const u7 = await unit('U-7');
    const u9 = await unit('U-9');
    const a = await w.create('custom_visit', { name: 'Visit A' });
    const b = await w.create('custom_visit', { name: 'Visit B' });
    for (const v of [a, b]) {
      await move(w, v.recordId, 'accept');
      await move(w, v.recordId, 'sign');
    }
    const heldA = await hold(
      w,
      await w.read('custom_visit', a.recordId),
      u7.recordId,
      '09:00',
      '12:00',
    );
    const heldB = await hold(
      w,
      await w.read('custom_visit', b.recordId),
      u9.recordId,
      '09:00',
      '12:00',
    );
    await verb(w, 'confirm', a.recordId, heldA.bookingId, 1);
    // Both move back to Quote: the bookings are kept (design §3.6).
    await move(w, a.recordId, 'reopen');
    await move(w, b.recordId, 'reopen');
    assert.equal(await liveCount(admin, a.recordId), 1);
    assert.equal(await liveCount(admin, b.recordId), 1);
    // Confirm of B's hold is limited, Cancel of A's confirmed booking is not (C1).
    await assert.rejects(verb(w, 'confirm', b.recordId, heldB.bookingId, 1), {
      message: 'booking.ownerStateNotAllowed',
    });
    const cancelled = await verb(w, 'cancel', a.recordId, heldA.bookingId, 2);
    assert.equal(cancelled.outcome, 'succeeded');
    assert.equal(await liveCount(admin, a.recordId), 0);
  } finally {
    await admin.end();
    await w.close();
  }
});

test('retry of a committed confirm after a transition returns the receipt', async () => {
  const { world: w, unit } = await world('booking-states-retry');
  try {
    const u7 = await unit('U-7');
    const v = await w.create('custom_visit', { name: 'Visit R' });
    await move(w, v.recordId, 'accept');
    await move(w, v.recordId, 'sign');
    const held = await hold(
      w,
      await w.read('custom_visit', v.recordId),
      u7.recordId,
      '09:00',
      '12:00',
    );
    const input = {
      recordId: v.recordId,
      expectedRevision: (await w.read('custom_visit', v.recordId)).revision,
      arguments: { bookingId: held.bookingId, bookingRevision: 1 },
    };
    const idempotencyKey = randomUUID();
    const first = await w.invoke('custom_visit_equipment_confirm', input, {
      idempotencyKey,
    });
    assert.equal(first.outcome, 'succeeded');
    await move(w, v.recordId, 'reopen');
    // S7: the receipt is returned before the state is read again.
    const again = await w.invoke('custom_visit_equipment_confirm', input, {
      idempotencyKey,
    });
    assert.equal(again.outcome, 'succeeded');
    assert.deepEqual(again.capabilityResult, first.capabilityResult);
  } finally {
    await w.close();
  }
});

test('transition between check and write answers staleOwnerRevision or waits', async () => {
  const { world: w, unit } = await world('booking-states-race');
  const admin = new pg.Pool({ connectionString: w.databaseUrl });
  const blocker = await admin.connect();
  try {
    const u7 = await unit('U-7');
    const v = await w.create('custom_visit', { name: 'Visit C' });
    await move(w, v.recordId, 'accept');
    await move(w, v.recordId, 'sign');
    const contract = await w.read('custom_visit', v.recordId);
    // S2 rests on a transition moving the owner revision: pinned first.
    await move(w, v.recordId, 'reopen');
    const reopened = await w.read('custom_visit', v.recordId);
    assert.ok(reopened.revision > contract.revision);
    await move(w, v.recordId, 'accept');
    await move(w, v.recordId, 'sign');
    const signed = await w.read('custom_visit', v.recordId);
    // A transition holds the visit row while the hold is in flight: the
    // visit's own table and state column, found by the row's own values.
    let table = '';
    let column = '';
    for (const { t } of (
      await admin.query<{ t: string }>(
        `SELECT table_name AS t FROM information_schema.columns
          WHERE table_schema='north_star_module' AND column_name='record_id'`,
      )
    ).rows) {
      const row = (
        await admin.query<{ r: Record<string, unknown> }>(
          `SELECT to_jsonb(x) AS r FROM north_star_module."${t}" x WHERE record_id=$1`,
          [v.recordId],
        )
      ).rows[0]?.r;
      const key =
        row && Object.keys(row).find((k) => row[k] === STATE('contract'));
      if (key) [table, column] = [t, key];
    }
    assert.ok(table && column, 'the visit row and its state column');
    await blocker.query('BEGIN');
    await blocker.query(
      `UPDATE north_star_module."${table}" SET "${column}"=$2, revision=revision+1 WHERE record_id=$1`,
      [v.recordId, STATE('quote')],
    );
    const pending = hold(w, signed, u7.recordId, '09:00', '12:00').then(
      () => 'held',
      (error: Error) => error.message,
    );
    await new Promise((done) => setTimeout(done, 500));
    await blocker.query('COMMIT');
    const outcome = await pending;
    assert.ok(
      ['booking.staleOwnerRevision', 'booking.ownerStateNotAllowed'].includes(
        outcome,
      ),
      `a hold raced past a transition: ${outcome}`,
    );
    assert.equal(await liveCount(admin, v.recordId), 0);
  } finally {
    await blocker.query('ROLLBACK').catch(() => undefined);
    blocker.release();
    await admin.end();
    await w.close();
  }
});

test('the record page offers Hold only at Contract; a stale or forged Task never books at Quote', async () => {
  const { world: w, unit } = await world('booking-states-page');
  const admin = new pg.Pool({ connectionString: w.databaseUrl });
  try {
    const u7 = await unit('U-7');
    const v = await w.create('custom_visit', { name: 'Visit P' });
    const driver = taskDriver(w, v.recordId);
    const holdFields = {
      compositionAction: task('hold'),
      [`${WHEN}:start`]: `${day}T09:00`,
      [`${WHEN}:end`]: `${day}T12:00`,
      [WHICH]: u7.recordId,
    };
    // T5: Hold is not offered while the visit is a Quote, and a forged post
    // of the Task is not run.
    assert.ok(!(await driver.offered()).includes(task('hold')));
    assert.ok((await driver.offered()).includes(task('cancel')));
    const forged = await driver.post({ ...holdFields, taskStage: 'prepare' });
    assert.match(forged, /COMPOSITION_TASK_UNAVAILABLE/u);
    // The refusal sentence names the allowed states in the record's words.
    assert.equal(
      await run(w, async (view) => allowedStatesWords(view, HOLD)),
      'Contract',
    );
    await move(w, v.recordId, 'accept');
    await move(w, v.recordId, 'sign');
    driver.reset();
    assert.ok((await driver.offered()).includes(task('hold')));
    // A page reviewed at Contract, confirmed after the visit was reopened.
    await driver.post({ compositionAction: task('hold') });
    const review = await driver.post({ ...holdFields, taskStage: 'prepare' });
    await move(w, v.recordId, 'reopen');
    const stale = await driver.post({
      compositionAction: task('hold'),
      taskStage: 'confirm',
      preparedId: preparedId(review),
    });
    assert.match(
      stale,
      /This Visit was changed since you opened it\. Reload it and try again\./u,
      stale.slice(-1200),
    );
    assert.equal(await liveCount(admin, v.recordId), 0);
  } finally {
    await admin.end();
    await w.close();
  }
});
