// postgres-suite: postgres-75 (estimate 240 s)
/**
 * BOOKING-START-GUARD-1 (owed by BOOKING-SLOT-2): once a booking has been
 * handed over, its start can no longer move. Change hours that moves the
 * start is refused with the hand-over named; extending or shortening the end
 * stays allowed under the existing overlap checks; a booking not yet handed
 * over moves as before. The refusal lives at the database write (a trigger on
 * platform.booking_commitments, so no caller bypasses it) and, with the
 * hand-over instant for the sentence, in BookingCapabilityExecutor.
 */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import pg from 'pg';

import type { ImmutableJsonValue } from '../../packages/runtime/src/request-runtime-view.js';
import { customPermissionBindings } from '../../packages/customization/src/apply.js';
import {
  applyCustomizationPatches,
  bookableResourceTargets,
  bookingOwnerTargets,
  draftBookingSlot,
  type CustomizationPatch,
} from '../../packages/customization/src/index.js';
import { nextPlatformRelease } from '../helpers/application-before-stock-count-workflow.js';
import {
  bookingRuleChain,
  equipmentId,
  visitId,
} from '../helpers/booking-rule-fixture.js';
import { interval, visitWorld } from '../helpers/booking-slot-ui-world.js';

type Row = Record<string, unknown>;
type Args = Readonly<Record<string, ImmutableJsonValue>>;
type Decision = { bookingId: string; revision: number; state: string };
const op = (verb: string) => `custom_visit_rental_${verb}`;

/** The Visit -> Equipment release plus a tracked role "Rental unit". */
function trackedRelease() {
  const base = JSON.parse(
    readFileSync('apps/web/release/app.authored.json', 'utf8'),
  ) as Row;
  const chain = bookingRuleChain(base);
  const before = applyCustomizationPatches(base, chain);
  assert.equal(before.status, 'applied');
  const a = before.authored as never;
  const slot = draftBookingSlot(
    bookableResourceTargets(a),
    bookingOwnerTargets(a),
    {
      kind: 'declareBookingSlot',
      bookingSlot: {
        action: 'declare',
        ownerEntityId: visitId,
        resourceEntityId: equipmentId,
        role: 'rental',
        roleLabel: 'Rental unit',
        fulfilment: 'tracked',
        maxBackdateDays: 1,
      },
    },
    [chain.at(-2)],
  );
  const result = applyCustomizationPatches(base, [
    ...chain,
    slot,
  ] as CustomizationPatch[]);
  assert.equal(result.status, 'applied', JSON.stringify(result).slice(0, 600));
  const authored = result.authored;
  authored.package = base.package;
  return nextPlatformRelease(
    JSON.parse(readFileSync('apps/web/release/app.compiled.json', 'utf8')),
    authored,
    customPermissionBindings(authored),
  );
}

/** A world with one unit, one order holding it 09:00-17:00, confirmed, and
 * the booking engine's clock pinned an hour into those hours. */
async function confirmedBooking(name: string) {
  const { world, unit } = await visitWorld(name, trackedRelease());
  const admin = new pg.Pool({ connectionString: world.databaseUrl });
  const u7 = await unit('U-7');
  const order = await world.create('custom_visit', { name: 'Order A' });
  const invokeOn = async (recordId: string, verb: string, args: Args) =>
    (
      await world.invoke(op(verb), {
        recordId,
        expectedRevision: (await world.read('custom_visit', recordId)).revision,
        arguments: args,
      })
    ).capabilityResult as Decision;
  const invoke = (verb: string, args: Args) =>
    invokeOn(order.recordId, verb, args);
  const held = await invoke('hold', {
    resourceId: u7.recordId,
    quantity: '1',
    interval: interval('09:00', '17:00'),
  });
  const confirmed = await invoke('confirm', {
    bookingId: held.bookingId,
    bookingRevision: held.revision,
  });
  const row = async () =>
    (
      await admin.query<{
        state: string;
        agreed: string;
        start: Date;
        end: Date;
        revision: number;
      }>(
        `SELECT state, agreed_interval::text AS agreed, lower(agreed_interval) AS start,
           upper(agreed_interval) AS "end", revision
         FROM platform.booking_commitments WHERE booking_id=$1`,
        [held.bookingId],
      )
    ).rows[0]!;
  const agreedStart = (await row()).start;
  const at = (minutes: number) =>
    new Date(agreedStart.getTime() + minutes * 60_000).toISOString();
  await admin.query(
    'CREATE TABLE public.booking_test_clock(instant timestamptz NOT NULL)',
  );
  await admin.query('INSERT INTO public.booking_test_clock VALUES ($1)', [
    at(60),
  ]);
  await admin.query(
    'CREATE OR REPLACE FUNCTION north_star_internal.booking_now() RETURNS timestamptz LANGUAGE sql VOLATILE SET search_path=pg_catalog,pg_temp AS $$ SELECT instant FROM public.booking_test_clock $$',
  );
  return {
    world,
    admin,
    unit,
    u7,
    order,
    invoke,
    invokeOn,
    bookingId: held.bookingId,
    confirmed,
    row,
    at,
    async handOver() {
      return invoke('start', {
        bookingId: held.bookingId,
        bookingRevision: confirmed.revision,
        effectiveAt: at(30),
        reason: 'Collected before the paperwork',
      });
    },
    async close() {
      await admin.end();
      await world.close();
    },
  };
}

test('a booking not yet handed over moves its start as before', async () => {
  const b = await confirmedBooking('booking-start-guard-not-out');
  try {
    const moved = await b.invoke('change_interval', {
      bookingId: b.bookingId,
      bookingRevision: b.confirmed.revision,
      interval: interval('11:00', '18:00'),
    });
    assert.equal(moved.state, 'confirmed');
    assert.equal(
      (await b.row()).start.toISOString(),
      b.at(120),
      'the start of a booking not yet handed over did not move',
    );
  } finally {
    await b.close();
  }
});

test('once handed over, Change hours cannot move the start and names the hand-over; the end still moves under the overlap checks', async () => {
  const b = await confirmedBooking('booking-start-guard-out');
  try {
    const out = await b.handOver();
    assert.equal(out.state, 'inUse');
    const before = await b.row();

    // Moving the start later while the unit is out (BOOKING-SLOT-2 Owed).
    const later = await b
      .invoke('change_interval', {
        bookingId: b.bookingId,
        bookingRevision: out.revision,
        interval: interval('11:00', '18:00'),
      })
      .then(
        () => null,
        (error: unknown) => error as { message: string; handedOverAt?: string },
      );
    assert.ok(later, 'a handed-over booking had its start moved');
    assert.equal(later.message, 'booking.startHandedOver');
    // The executor names when the unit went out, for the sentence.
    assert.equal(
      later.handedOverAt && new Date(later.handedOverAt).toISOString(),
      b.at(30),
      'the refusal does not name the hand-over',
    );
    assert.deepEqual(await b.row(), before, 'the refused change wrote');

    // Extending the end of a running rental stays allowed.
    const extended = await b.invoke('change_interval', {
      bookingId: b.bookingId,
      bookingRevision: out.revision,
      interval: interval('09:00', '19:00'),
    });
    assert.equal(extended.state, 'inUse');
    let now = await b.row();
    assert.equal(now.start.toISOString(), before.start.toISOString());
    assert.equal(now.end.toISOString(), b.at(10 * 60));

    // So does shortening it.
    const shortened = await b.invoke('change_interval', {
      bookingId: b.bookingId,
      bookingRevision: extended.revision,
      interval: interval('09:00', '16:00'),
    });
    now = await b.row();
    assert.equal(now.end.toISOString(), b.at(7 * 60));

    // The overlap checks still hold: another order has U-7 from 18:00, so
    // extending past it is refused as before.
    const other = await b.world.create('custom_visit', { name: 'Order B' });
    await b.invokeOn(other.recordId, 'hold', {
      resourceId: b.u7.recordId,
      quantity: '1',
      interval: interval('18:00', '20:00'),
    });
    await assert.rejects(
      b.invoke('change_interval', {
        bookingId: b.bookingId,
        bookingRevision: shortened.revision,
        interval: interval('09:00', '19:00'),
      }),
      { message: 'booking.noLongerAvailable' },
    );
  } finally {
    await b.close();
  }
});

test('the database refuses a moved start on a handed-over booking whichever caller writes it', async () => {
  const b = await confirmedBooking('booking-start-guard-db');
  try {
    // Not yet handed over: a direct write may move the start (rolled back).
    const client = await b.admin.connect();
    try {
      await client.query('BEGIN');
      await client.query(
        `UPDATE platform.booking_commitments
           SET agreed_interval=tstzrange(lower(agreed_interval)+interval '2 hours',upper(agreed_interval),'[)'),
               occupied_interval=tstzrange(lower(occupied_interval)+interval '2 hours',upper(occupied_interval),'[)')
         WHERE booking_id=$1`,
        [b.bookingId],
      );
      await client.query('ROLLBACK');
    } finally {
      client.release();
    }

    const out = await b.handOver();
    assert.equal(out.state, 'inUse');
    const moveStart = (bookingId: string) =>
      b.admin.query(
        `UPDATE platform.booking_commitments
           SET agreed_interval=tstzrange(lower(agreed_interval)+interval '2 hours',upper(agreed_interval),'[)'),
               occupied_interval=tstzrange(lower(occupied_interval)+interval '2 hours',upper(occupied_interval),'[)')
         WHERE booking_id=$1`,
        [bookingId],
      );
    await assert.rejects(
      moveStart(b.bookingId),
      { message: 'booking.startHandedOver' },
      'a direct write moved the start of a handed-over booking',
    );
    // Extending the end by a direct write is still allowed.
    await b.admin.query(
      `UPDATE platform.booking_commitments
         SET agreed_interval=tstzrange(lower(agreed_interval),upper(agreed_interval)+interval '1 hour','[)'),
             occupied_interval=tstzrange(lower(occupied_interval),upper(occupied_interval)+interval '1 hour','[)')
       WHERE booking_id=$1`,
      [b.bookingId],
    );

    // Returned: still handed over, still refused.
    await b.admin.query('UPDATE public.booking_test_clock SET instant=$1', [
      b.at(180),
    ]);
    const back = await b.invoke('return', {
      bookingId: b.bookingId,
      bookingRevision: out.revision,
      reason: null,
    });
    assert.equal(back.state, 'returned');
    await assert.rejects(moveStart(b.bookingId), {
      message: 'booking.startHandedOver',
    });
  } finally {
    await b.close();
  }
});
