// postgres-suite: postgres-64 (estimate 200 s)
/**
 * BOOKING-SLOT-2 (docs/design-notes/BOOKING-SLOT.md §3.2, test P): a tracked
 * role built by the Customize members hands a unit over (Start) and takes it
 * back (Return), each confirmed by a person, a late record bounded by the
 * role's days; the record page offers each step only in its state; and the
 * hand-over and return are the use facts billing from possession reads
 * (docs/design-notes/BILLING-BINDINGS.md §3, `bookingPossession`).
 */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import pg from 'pg';

import { BOOKING_USAGE_BINDING } from '../../packages/canonical-model/src/index.js';
import {
  serviceUseProvider,
  type ServiceUseSnapshot,
} from '../../packages/canonical-model/src/service-evidence.js';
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
import {
  interval,
  liveRead,
  run,
  taskDriver,
  visitWorld,
} from '../helpers/booking-slot-ui-world.js';
import {
  readCompiledSurfaceDataBinding,
  readCompiledSurfaceManifest,
  surfaceSourceEntityId,
} from '../../apps/web/src/surface-contract.js';

type Row = Record<string, unknown>;
type Args = Readonly<Record<string, ImmutableJsonValue>>;
const op = (verb: string) => `custom_visit_rental_${verb}`;
const label = (verb: string) => `${verb} Rental unit`;

/** The Visit -> Equipment release plus a tracked role "Rental unit" (one
 * day late at most), drafted and applied through the members. */
function trackedRelease(maxBackdateDays = 1) {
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
        maxBackdateDays,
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
  return {
    slotId: slot.slotId,
    release: nextPlatformRelease(
      JSON.parse(readFileSync('apps/web/release/app.compiled.json', 'utf8')),
      authored,
      customPermissionBindings(authored),
    ),
  };
}

test('a tracked role hands a unit over and takes it back; late records are bounded; billing reads the use', async () => {
  const { slotId, release } = trackedRelease();
  const { world, unit } = await visitWorld('booking-slot-tracked', release);
  const admin = new pg.Pool({ connectionString: world.databaseUrl });
  try {
    const u7 = await unit('U-7');
    const order = await world.create('custom_visit', { name: 'Order A' });
    const invoke = async (verb: string, args: Args) =>
      (
        await world.invoke(op(verb), {
          recordId: order.recordId,
          expectedRevision: (await world.read('custom_visit', order.recordId))
            .revision,
          arguments: args,
        })
      ).capabilityResult as {
        bookingId: string;
        revision: number;
        state: string;
      };
    const held = await invoke('hold', {
      resourceId: u7.recordId,
      quantity: '1',
      interval: interval('09:00', '17:00'),
    });
    assert.equal(held.state, 'hold');
    const confirmed = await invoke('confirm', {
      bookingId: held.bookingId,
      bookingRevision: held.revision,
    });
    assert.equal(confirmed.state, 'confirmed');
    // A bare button cannot carry the booking: Hand over and Return are never
    // plain record-page commands (BOOKING-SLOT-1 DEFECT 2, extended).
    const bare = await run(world, async (view) =>
      readCompiledSurfaceManifest(view)
        .surfaces.filter((s) => surfaceSourceEntityId(view, s) === visitId)
        .flatMap((s) => readCompiledSurfaceDataBinding(view, s).operations)
        .filter((o) => /_rental_(start|return)$/u.test(o.operationId))
        .map((o) => o.operationId),
    );
    assert.deepEqual(
      bare,
      [],
      'the record page offers a bare hand-over or return button',
    );
    const page = taskDriver(world, order.recordId);
    const offered = async () => {
      const html = await page.page();
      return ['Hand over', 'Return', 'Cancel', 'Confirm'].filter((v) =>
        html.includes(label(v)),
      );
    };
    // Confirmed: Hand over and Cancel, not Return.
    assert.deepEqual(await offered(), ['Hand over', 'Cancel']);

    const agreed = (
      await admin.query<{ lower: Date }>(
        'SELECT lower(agreed_interval) FROM platform.booking_commitments WHERE booking_id=$1',
        [held.bookingId],
      )
    ).rows[0]!.lower;
    const at = (minutes: number) =>
      new Date(agreed.getTime() + minutes * 60_000).toISOString();
    // The booking engine's clock, an hour into the booked hours.
    await admin.query(
      'CREATE TABLE public.booking_test_clock(instant timestamptz NOT NULL)',
    );
    await admin.query('INSERT INTO public.booking_test_clock VALUES ($1)', [
      at(60),
    ]);
    await admin.query(
      'CREATE OR REPLACE FUNCTION north_star_internal.booking_now() RETURNS timestamptz LANGUAGE sql VOLATILE SET search_path=pg_catalog,pg_temp AS $$ SELECT instant FROM public.booking_test_clock $$',
    );
    const start = (effectiveAt: string, reason: string | null) =>
      invoke('start', {
        bookingId: held.bookingId,
        bookingRevision: confirmed.revision,
        effectiveAt,
        reason,
      });
    // Bounded backdating: two days back is past the role's one day.
    await assert.rejects(start(at(-2 * 24 * 60), 'Forgot to record it'), {
      message: 'booking.effectiveTimeOutsideBound',
    });
    // Recording earlier than now needs a reason.
    await assert.rejects(start(at(30), null), {
      message: 'booking.backdateReasonRequired',
    });
    const out = await start(at(30), 'Collected before the paperwork');
    assert.equal(out.state, 'inUse');
    // Handed over: Return only; Cancel is gone while the unit is out.
    assert.deepEqual(await offered(), ['Return']);

    // Change hours while the unit is out (review nit d): the engine has no
    // state check on it. Record what it does to the booking, the diary row and
    // the actual use billing reads; BOOKING-SLOT-2 Owed blocks the Change
    // hours page Task on the answer.
    const moved = await invoke('change_interval', {
      bookingId: held.bookingId,
      bookingRevision: out.revision,
      interval: interval('10:00', '18:00'),
    }).then(
      (r) => ({ accepted: true as const, r }),
      (e: unknown) => ({ accepted: false as const, message: String(e) }),
    );
    const afterMove = (
      await admin.query<{ state: string; agreed: string; occupied: string }>(
        'SELECT state, agreed_interval::text AS agreed, occupied_interval::text AS occupied FROM platform.booking_commitments WHERE booking_id=$1',
        [held.bookingId],
      )
    ).rows[0]!;
    console.log(
      'CHANGE-HOURS-WHILE-OUT ' +
        JSON.stringify({ moved, before: agreed.toISOString(), afterMove }),
    );
    assert.equal(afterMove.state, 'inUse', 'Change hours moved the state');
    const outRevision = moved.accepted ? moved.r.revision : out.revision;

    await admin.query('UPDATE public.booking_test_clock SET instant=$1', [
      at(180),
    ]);
    const back = await invoke('return', {
      bookingId: held.bookingId,
      bookingRevision: outRevision,
      reason: null,
    });
    assert.equal(back.state, 'returned');
    assert.deepEqual(await offered(), []);

    // The facts billing from possession reads: the owner's bookings read in
    // full mode, decoded by the public service-use provider.
    const usage = await liveRead(world, order.recordId, {
      from: at(-24 * 60),
      until: at(48 * 60),
    });
    const snapshot: ServiceUseSnapshot = serviceUseProvider(
      BOOKING_USAGE_BINDING,
    )!.decode(usage);
    const engagement = snapshot.engagements.find(
      (e) => e.id === held.bookingId,
    );
    assert.ok(engagement, JSON.stringify(snapshot).slice(0, 800));
    assert.equal(engagement.subjectId, slotId);
    assert.equal(engagement.mode, 'actual');
    assert.equal(engagement.unit, 'each');
    assert.deepEqual(
      engagement.legs.map((l) => [Date.parse(l.start), Date.parse(l.end!)]),
      [[Date.parse(at(30)), Date.parse(at(180))]],
    );
  } finally {
    await admin.end();
    await world.close();
  }
});

test('a 0-day role records an earlier time on the same business day with a reason, never on a previous day', async () => {
  const { release } = trackedRelease(0);
  const { world, unit } = await visitWorld('booking-slot-tracked-0', release);
  const admin = new pg.Pool({ connectionString: world.databaseUrl });
  try {
    const u7 = await unit('U-7');
    const order = await world.create('custom_visit', { name: 'Order B' });
    const invoke = async (verb: string, args: Args) =>
      (
        await world.invoke(op(verb), {
          recordId: order.recordId,
          expectedRevision: (await world.read('custom_visit', order.recordId))
            .revision,
          arguments: args,
        })
      ).capabilityResult as {
        bookingId: string;
        revision: number;
        state: string;
      };
    const held = await invoke('hold', {
      resourceId: u7.recordId,
      quantity: '1',
      interval: interval('09:00', '17:00'),
    });
    const confirmed = await invoke('confirm', {
      bookingId: held.bookingId,
      bookingRevision: held.revision,
    });
    const agreed = (
      await admin.query<{ lower: Date }>(
        'SELECT lower(agreed_interval) FROM platform.booking_commitments WHERE booking_id=$1',
        [held.bookingId],
      )
    ).rows[0]!.lower;
    const at = (minutes: number) =>
      new Date(agreed.getTime() + minutes * 60_000).toISOString();
    await admin.query(
      'CREATE TABLE public.booking_test_clock(instant timestamptz NOT NULL)',
    );
    await admin.query('INSERT INTO public.booking_test_clock VALUES ($1)', [
      at(60),
    ]);
    await admin.query(
      'CREATE OR REPLACE FUNCTION north_star_internal.booking_now() RETURNS timestamptz LANGUAGE sql VOLATILE SET search_path=pg_catalog,pg_temp AS $$ SELECT instant FROM public.booking_test_clock $$',
    );
    const start = (effectiveAt: string, reason: string | null) =>
      invoke('start', {
        bookingId: held.bookingId,
        bookingRevision: confirmed.revision,
        effectiveAt,
        reason,
      });
    // The previous business day is past a 0-day bound, reason or not.
    await assert.rejects(start(at(-24 * 60), 'Forgot to record it'), {
      message: 'booking.effectiveTimeOutsideBound',
    });
    // The same day, earlier, needs a reason.
    await assert.rejects(start(at(30), null), {
      message: 'booking.backdateReasonRequired',
    });
    // The preview sentence for a 0-day role says exactly this: later the same
    // day, with a reason, is accepted.
    const out = await start(at(30), 'Collected before the paperwork');
    assert.equal(out.state, 'inUse');
  } finally {
    await admin.end();
    await world.close();
  }
});
