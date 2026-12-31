// postgres-suite: postgres-388 (estimate 313 s)
/**
 * CI-SPEED-1: part 3 of 4 of resource-allocation.test.ts, split by top-level
 * test with no test changed; the shared world is ../helpers/resource-allocation-suite.ts.
 */
import assert from 'node:assert/strict';
import { test } from 'node:test';
import pg from 'pg';
import { parsePinnedOperationCatalog } from '../../packages/runtime/src/semantic-operation-gateway.js';
import {
  type Booking,
  type Row,
  commandIn,
  day,
  fresh,
  holdIn,
  holdOn,
  id,
  interval,
  settle,
  viewOf,
} from '../helpers/resource-allocation-suite.js';

test('a vehicle with capacity two takes two overlapping deliveries and refuses a third; only the Overbook action, under its own permission, exceeds it', async () => {
  const w = await fresh('allocation-capacity');
  try {
    const van = await w.create('custom_vehicle', {
      name: 'Van',
      capacity: '2',
    });
    const delivery = () => w.create('custom_delivery', { name: 'Drop' });
    const hold = 'custom_delivery_vehicle_hold';
    const on = 'delivery' as const;
    const a = await holdOn(
      w,
      on,
      hold,
      (await delivery()).recordId,
      van.recordId,
      day,
      '09:00',
      '12:00',
    );
    const b = await holdOn(
      w,
      on,
      hold,
      (await delivery()).recordId,
      van.recordId,
      day,
      '10:00',
      '11:00',
    );
    assert.deepEqual([a.state, b.state], ['hold', 'hold']);
    const third = await delivery();
    await assert.rejects(
      holdOn(w, on, hold, third.recordId, van.recordId, day, '10:30', '11:30'),
      { message: 'booking.noLongerAvailable' },
      'a third overlapping delivery was allocated on a capacity-2 vehicle',
    );
    // After 11:00 one place is free again.
    const c = await holdOn(
      w,
      on,
      hold,
      (await delivery()).recordId,
      van.recordId,
      day,
      '11:00',
      '12:00',
    );
    assert.equal(c.state, 'hold');
    // The Overbook action exceeds the capacity; it runs under its own
    // permission, not the delivery's edit permission.
    const over = await holdOn(
      w,
      on,
      `${hold}_overbook`,
      third.recordId,
      van.recordId,
      day,
      '10:30',
      '11:30',
    );
    assert.equal(over.state, 'hold');
    const view = await viewOf(w);
    const catalog = parsePinnedOperationCatalog(
      view.projections.operation.payload,
    );
    const permissionOf = (local: string) =>
      catalog.find((o) => o.operationId === id(`operation.${local}`))!
        .permissionId;
    assert.equal(
      permissionOf(`${hold}_overbook`),
      id('permission.custom_delivery_vehicle_hold_overbook'),
    );
    assert.notEqual(permissionOf(`${hold}_overbook`), permissionOf(hold));
  } finally {
    await w.close();
  }
});

// ---------------------------------------------------------------------------
// Review fixes (RESOURCE-ALLOCATION-1 fix lane, orchestrator rulings 1-5).

test('the plan binds the technician, not the role: a Technician role added after the plan refuses 07:00, a non-working day and a day off', async () => {
  const w = await fresh('allocation-later-role');
  const admin = new pg.Pool({ connectionString: w.databaseUrl });
  try {
    const sam = await w.create('custom_technician', {
      name: 'Sam',
      skill: 'Electrical',
    });
    const inspection = () => w.create('custom_inspection', { name: 'Check' });
    const hold = 'custom_inspection_technician_hold';
    // The later role's own Hold carries no plan (it was declared afterwards).
    const view = await viewOf(w);
    const later = parsePinnedOperationCatalog(
      view.projections.operation.payload,
    ).find((o) => o.operationId === id(`operation.${hold}`))! as unknown as {
      booking: Row;
    };
    assert.equal(later.booking.resourcePlan, undefined);
    const holdInspection = async (date: string, start: string, end: string) => {
      const record = await inspection();
      return (
        await w.invoke(hold, {
          recordId: record.recordId,
          expectedRevision: (await w.read('custom_inspection', record.recordId))
            .revision,
          arguments: {
            resourceId: sam.recordId,
            quantity: '1',
            interval: {
              kind: 'time',
              start: `${date}T${start}`,
              end: `${date}T${end}`,
            },
          },
        })
      ).capabilityResult as Booking;
    };
    await assert.rejects(
      holdInspection(day, '03:00', '04:00'),
      { message: 'booking.outsideWorkingCalendar' },
      'a role added after the plan booked the technician outside working hours',
    );
    await assert.rejects(
      holdInspection('2031-05-11', '09:00', '10:00'),
      { message: 'booking.outsideWorkingCalendar' },
      'a role added after the plan booked the technician on a Sunday',
    );
    await w.create(
      'custom_time_off',
      { name: 'Leave', from: '2031-05-08', to: '2031-05-08' },
      { technician: sam.recordId },
    );
    await assert.rejects(
      holdInspection('2031-05-08', '09:00', '10:00'),
      { message: 'booking.resourceTimeOff' },
      'a role added after the plan booked the technician on his day off',
    );
    const ok = await holdInspection(day, '09:00', '10:00');
    assert.equal(ok.state, 'hold');
    // The row carries the resource's current plan, so the count sees it.
    const { rows } = await admin.query<{ planned: boolean }>(
      `SELECT binding ? 'resourcePlan' AS planned FROM platform.booking_commitments WHERE booking_id=$1`,
      [ok.bookingId],
    );
    assert.equal(rows[0]!.planned, true);
    // And a work order's role meets the inspection's booking (one technician).
    await assert.rejects(
      holdIn(
        w,
        'work_order',
        'technician',
        (
          await w.create('custom_work_order', {
            name: 'Job',
            skill: 'Electrical',
          })
        ).recordId,
        sam.recordId,
        '09:30',
        '10:30',
      ),
      { message: 'booking.noLongerAvailable' },
    );
  } finally {
    await admin.end();
    await w.close();
  }
});

test('a calendar and a day off are checked again on Confirm and on Change hours', async () => {
  const w = await fresh('allocation-recheck');
  try {
    const sam = await w.create('custom_technician', {
      name: 'Sam',
      skill: 'Electrical',
    });
    const order = await w.create('custom_work_order', {
      name: 'Job',
      skill: 'Electrical',
    });
    const held = await holdIn(
      w,
      'work_order',
      'technician',
      order.recordId,
      sam.recordId,
      '09:00',
      '10:00',
    );
    // Change hours to start before opening: refused, nothing moves.
    await assert.rejects(
      w.invoke('custom_work_order_technician_change_interval', {
        recordId: order.recordId,
        expectedRevision: (await w.read('custom_work_order', order.recordId))
          .revision,
        arguments: {
          bookingId: held.bookingId,
          bookingRevision: held.revision,
          interval: interval('06:00', '10:00'),
        },
      }),
      { message: 'booking.outsideWorkingCalendar' },
      'Change hours moved a booking outside the working calendar',
    );
    // A day off recorded after the hold: Confirm is refused.
    await w.create(
      'custom_time_off',
      { name: 'Sick', from: day, to: day },
      { technician: sam.recordId },
    );
    await assert.rejects(
      commandIn(w, 'work_order', 'technician', 'confirm', order.recordId, held),
      { message: 'booking.resourceTimeOff' },
      'a booking was confirmed on a day off',
    );
    // BATCH-303: since a minute ago the business lives in another time zone, half
    // a day away. A booking that is moved keeps to the hours of that zone.
    const admin = new pg.Pool({ connectionString: w.databaseUrl });
    try {
      await admin.query(
        `INSERT INTO platform.business_calendar_versions
           (tenant_id, calendar_id, version, effective_from, time_zone, business_day_boundary)
         SELECT tenant_id, calendar_id, max(version) + 1, clock_timestamp() - interval '1 minute', 'Asia/Tokyo', '00:00'
           FROM platform.business_calendar_versions GROUP BY tenant_id, calendar_id`,
      );
    } finally {
      await admin.end();
    }
    const move = async (start: string, end: string) =>
      settle(
        w.invoke('custom_work_order_technician_change_interval', {
          recordId: order.recordId,
          expectedRevision: (await w.read('custom_work_order', order.recordId))
            .revision,
          arguments: {
            bookingId: held.bookingId,
            bookingRevision: held.revision,
            interval: {
              kind: 'time',
              start: `2031-05-07T${start}`,
              end: `2031-05-07T${end}`,
            },
          },
        }),
      );
    const night = await move('23:00', '23:30');
    assert.ok(
      !night.ok && /outsideWorkingCalendar/u.test(String(night.error)),
      'BATCH-303 a booking was moved into the night',
    );
    const inHours = await move('10:00', '11:00');
    assert.ok(
      inHours.ok,
      `BATCH-303 refused within the working hours: ${String(!inHours.ok && inHours.error)}`,
    );
  } finally {
    await w.close();
  }
});

test('a day-off record whose To is before its From refuses that technician with a readable code, and never another technician', async () => {
  const w = await fresh('allocation-bad-day-off');
  try {
    const sam = await w.create('custom_technician', {
      name: 'Sam',
      skill: 'Electrical',
    });
    const kim = await w.create('custom_technician', {
      name: 'Kim',
      skill: 'Electrical',
    });
    await w.create(
      'custom_time_off',
      { name: 'Typo', from: '2031-05-09', to: '2031-05-01' },
      { technician: sam.recordId },
    );
    const order = () =>
      w.create('custom_work_order', { name: 'Job', skill: 'Electrical' });
    await assert.rejects(
      holdIn(
        w,
        'work_order',
        'technician',
        (await order()).recordId,
        sam.recordId,
        '09:00',
        '10:00',
      ),
      { message: 'booking.invalidResourceTimeOff' },
      'a malformed day off was ignored or answered with a range error',
    );
    const held = await holdIn(
      w,
      'work_order',
      'technician',
      (await order()).recordId,
      kim.recordId,
      '09:00',
      '10:00',
    );
    assert.equal(
      held.state,
      'hold',
      "another technician's bad day off broke Kim",
    );
  } finally {
    await w.close();
  }
});
