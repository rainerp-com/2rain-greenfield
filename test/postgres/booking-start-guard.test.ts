// postgres-suite: postgres-286 (estimate 313 s)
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
import { createHash, randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import pg from 'pg';

import {
  loadMigrations,
  runMigrations,
} from '../../packages/postgres-provider/src/migrations.js';
import { seedBusinessCalendar } from '../helpers/business-calendar-seed.js';
import { withEphemeralPostgres } from '../helpers/postgres.js';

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
import { day, interval, visitWorld } from '../helpers/booking-slot-ui-world.js';
import { readCompiledRelease } from '../../apps/web/scripts/compiled-release-files.js';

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
    readCompiledRelease('apps/web/release/app.compiled'),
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

    // Fix round 1, C4: a booking entered by whole days, handed over, has its
    // end extended by a kind 'date' change; its agreed start stays.
    const u8 = await b.unit('U-8');
    const dayOrder = await b.world.create('custom_visit', { name: 'Order C' });
    const days = (end: string) => ({ kind: 'date', start: day, end });
    const dayHeld = await b.invokeOn(dayOrder.recordId, 'hold', {
      resourceId: u8.recordId,
      quantity: '1',
      interval: days('2031-03-05'),
    });
    const dayConfirmed = await b.invokeOn(dayOrder.recordId, 'confirm', {
      bookingId: dayHeld.bookingId,
      bookingRevision: dayHeld.revision,
    });
    const dayOut = await b.invokeOn(dayOrder.recordId, 'start', {
      bookingId: dayHeld.bookingId,
      bookingRevision: dayConfirmed.revision,
    });
    assert.equal(dayOut.state, 'inUse');
    const dayStart = async () =>
      (
        await b.admin.query<{ start: Date; end: Date }>(
          'SELECT lower(agreed_interval) AS start, upper(agreed_interval) AS "end" FROM platform.booking_commitments WHERE booking_id=$1',
          [dayHeld.bookingId],
        )
      ).rows[0]!;
    const dayBefore = await dayStart();
    const dayExtended = await b.invokeOn(dayOrder.recordId, 'change_interval', {
      bookingId: dayHeld.bookingId,
      bookingRevision: dayOut.revision,
      interval: days('2031-03-07'),
    });
    assert.equal(dayExtended.state, 'inUse');
    const dayAfter = await dayStart();
    assert.equal(
      dayAfter.start.toISOString(),
      dayBefore.start.toISOString(),
      'a kind date end extension moved the agreed start',
    );
    assert.equal(
      dayAfter.end.getTime() - dayBefore.end.getTime(),
      2 * 24 * 3600_000,
    );

    // C5: once returned, booking_apply keeps the last word: the booking is
    // closed, and the executor does not answer "handed over" for it.
    await b.admin.query('UPDATE public.booking_test_clock SET instant=$1', [
      b.at(120),
    ]);
    const back = await b.invoke('return', {
      bookingId: b.bookingId,
      bookingRevision: shortened.revision,
      reason: null,
    });
    assert.equal(back.state, 'returned');
    const closed = await b
      .invoke('change_interval', {
        bookingId: b.bookingId,
        bookingRevision: back.revision,
        interval: interval('11:00', '16:00'),
      })
      .then(
        () => null,
        (error: unknown) => error as { message: string; handedOverAt?: string },
      );
    assert.equal(closed?.message, 'booking.closed');
    assert.equal(closed.handedOverAt, undefined);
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

// ---------------------------------------------------------------------------
// Fix round 1 (C1, C2, C3, C6): the released writer and the friendly read on
// the SQL fixture every booking kind runs on (test/fixtures/booking-commitments.sql):
// a pool, a kit member, a class claim and its named place; the read's negatives.

const fixtureId = (label: string) =>
  createHash('md5')
    .update(label)
    .digest('hex')
    .replace(/^(.{8})(.{4})(.{4})(.{4})(.{12})$/u, '$1-$2-$3-$4-$5');
const T = fixtureId('tenant'),
  E = fixtureId('env'),
  STAFF = fixtureId('staff'),
  RELEASE = fixtureId('release');
const owner = (n: number) => fixtureId('owner' + String(n));
const resource = (n: number) => fixtureId('resource' + String(n));
// Local America/Denver wall time (UTC-7) on 2030-02-12.
const local = (time: string) => ({
  kind: 'time',
  start: '2030-02-12T' + time.slice(0, 5),
  end: '2030-02-12T' + time.slice(6),
});
interface Applied {
  bookingId: string;
  revision: number;
  state: string;
  refused?: string;
  groupId?: string;
}

async function fixtureWorld(
  pool: pg.Pool,
  run: (w: Awaited<ReturnType<typeof openFixture>>) => Promise<void>,
) {
  const w = await openFixture(pool);
  try {
    await run(w);
  } finally {
    w.release();
  }
}

async function openFixture(pool: pg.Pool) {
  const admin = await pool.connect(),
    left = await pool.connect(),
    issuer = await pool.connect();
  await runMigrations(admin, await loadMigrations('db/migrations'));
  await admin.query(
    await readFile('test/fixtures/booking-commitments.sql', 'utf8'),
  );
  await seedBusinessCalendar(admin, {
    tenantId: T,
    timeZone: 'America/Denver',
    boundary: '08:00',
  });
  await issuer.query('SET ROLE north_star_approval_issuer');
  const policy =
    'northstar.current-policy/' +
    String(
      (
        await admin.query(
          'SELECT policy_version FROM platform.current_policy_epochs WHERE tenant_id=$1',
          [T],
        )
      ).rows[0]!.policy_version,
    );
  let requestId = '';
  let who = STAFF;
  const as = async (principal: string) => {
    who = principal;
    requestId = randomUUID();
    await left.query(
      "SELECT set_config('north_star.tenant_id',$1,false),set_config('north_star.environment_id',$2,false),set_config('north_star.principal_id',$3,false),set_config('north_star.request_id',$4,false)",
      [T, E, principal, requestId],
    );
  };
  await left.query('SET ROLE north_star_runtime');
  await as(STAFF);
  const action = (verb: string, kind: string) =>
    'example.booking:operation.' + verb.toLowerCase() + '_' + kind;
  // One released command through platform.booking_apply; every verb but a
  // hold carries an exact approval.
  const apply = async (
    verb: string,
    args: object,
    kind: string,
    key = randomUUID(),
  ): Promise<Applied> => {
    let grantId: string | null = null;
    if (!['hold', 'holdTracked'].includes(verb)) {
      grantId = randomUUID();
      await issuer.query(
        'SELECT platform.attest_booking_approval($1,$2,$3,$4,$4,$5,$6,$7,$8,$9,$10)',
        [grantId, T, E, who, RELEASE, 1, action(verb, kind), key, args, 'UI'],
      );
    }
    return (
      await left.query<{ result: Applied }>(
        'SELECT platform.booking_apply($1,$6,$2,$3,$4,$5) AS result',
        [
          RELEASE,
          action(verb, kind),
          key,
          args,
          {
            executionPrincipal: { kind: 'HUMAN', principalId: who },
            requestId,
            channel: 'UI',
            policyVersion: policy,
            approvalGrantId: grantId,
          },
          1,
        ],
      )
    ).rows[0]!.result;
  };
  const ok = async (verb: string, args: object, kind: string) => {
    const result = await apply(verb, args, kind);
    assert.ok(!result.refused, `${verb}: ${String(result.refused)}`);
    return result;
  };
  const hold = (n: number, r: number, time: string, quantity = '1') => ({
    recordId: owner(n),
    expectedOwnerRevision: 1,
    resourceId: resource(r),
    expectedRevision: 0,
    quantity,
    interval: local(time),
  });
  const terms = (n: number, b: Applied) => ({
    recordId: owner(n),
    expectedOwnerRevision: 1,
    bookingId: b.bookingId,
    expectedRevision: b.revision,
  });
  /** The friendly read, as the executor calls it (release, fence, operation, command, key). */
  const handedOver = async (
    kind: string,
    command: object,
    options: { key?: string; fence?: number; release?: string } = {},
  ) =>
    (
      await left.query<{ at: Date | null }>(
        'SELECT north_star_internal.booking_start_after_handover($1,$2,$3,$4,$5) AS at',
        [
          options.release ?? RELEASE,
          options.fence ?? 1,
          action('changeInterval', kind),
          command,
          options.key ?? randomUUID(),
        ],
      )
    ).rows[0]!.at?.toISOString() ?? null;
  const clock = (instant: string) =>
    admin.query('UPDATE public.booking_test_clock SET instant=$1', [instant]);
  const row = async (bookingId: string) =>
    (
      await admin.query<{ state: string; start: Date }>(
        'SELECT state, lower(agreed_interval) AS start FROM platform.booking_commitments WHERE booking_id=$1',
        [bookingId],
      )
    ).rows[0]!;
  /** A direct write moving the start half an hour later, rolled back either way. */
  const directMove = async (bookingId: string, before = '') => {
    await admin.query('BEGIN');
    try {
      if (before) await admin.query(before, [bookingId]);
      await admin.query(
        `UPDATE platform.booking_commitments
           SET agreed_interval=tstzrange(lower(agreed_interval)+interval '30 minutes',upper(agreed_interval),'[)'),
               occupied_interval=tstzrange(lower(occupied_interval)+interval '30 minutes',upper(occupied_interval),'[)')
         WHERE booking_id=$1`,
        [bookingId],
      );
    } finally {
      await admin.query('ROLLBACK');
    }
  };
  return {
    admin,
    as,
    apply,
    ok,
    hold,
    terms,
    handedOver,
    clock,
    row,
    directMove,
    release() {
      admin.release();
      left.release();
      issuer.release();
    },
  };
}

test('fix round 1: a pool, a kit member, a class claim and its place; the friendly read answers only where booking_apply reaches the start check', async () => {
  await withEphemeralPostgres('booking-start-guard-kinds', ({ pool }) =>
    fixtureWorld(pool, async (w) => {
      // --- A pool (C1), handed over at 09:05 local.
      await w.ok(
        'setCapacity',
        {
          recordId: resource(69),
          resourceId: resource(69),
          expectedOwnerRevision: 1,
          expectedRevision: 0,
          quantity: '5',
          reason: 'capacity',
        },
        'pool',
      );
      const pooled = await w.ok(
        'confirm',
        w.terms(
          2,
          await w.ok('holdTracked', w.hold(2, 69, '09:00-11:00'), 'pool'),
        ),
        'pool',
      );
      // A kit of two units and a class claim with its place named, both
      // confirmed before the hours start.
      const kit = await w.ok(
        'kitHold',
        {
          recordId: owner(6),
          expectedOwnerRevision: 1,
          members: [6, 8].map((n, i) => ({
            ...w.hold(n, 71 + i, '09:00-11:00'),
            operationId: 'example.booking:operation.hold_unit',
          })),
        },
        'unit',
      );
      const members = (
        await w.admin.query<{
          booking_id: string;
          record_id: string;
          revision: number;
        }>(
          `SELECT f.booking_id,o.record_id,f.revision FROM platform.booking_commitments f
             JOIN platform.booking_owner_cursors o USING (owner_key) WHERE f.group_id=$1 ORDER BY o.record_id`,
          [kit.groupId],
        )
      ).rows;
      await w.ok(
        'kitConfirm',
        {
          recordId: owner(6),
          expectedOwnerRevision: 1,
          groupId: kit.groupId,
          members: members.map((m) => ({
            bookingId: m.booking_id,
            bookingRevision: m.revision,
            recordId: m.record_id,
            expectedOwnerRevision: 1,
            operationId: 'example.booking:operation.confirm_unit',
          })),
        },
        'unit',
      );
      for (const unit of [73])
        await w.ok(
          'addMember',
          {
            recordId: resource(70),
            expectedOwnerRevision: 1,
            resourceId: resource(unit),
            expectedRevision: 0,
            reason: 'fleet change',
          },
          'class',
        );
      let claim = await w.ok(
        'holdTracked',
        w.hold(10, 70, '09:00-11:00'),
        'class',
      );
      claim = await w.ok('confirm', w.terms(10, claim), 'class');
      claim = await w.ok(
        'assignUnit',
        { ...w.terms(10, claim), resourceId: resource(73), reason: 'dispatch' },
        'class',
      );
      await w.clock('2030-02-12T16:05Z');
      const startKey = randomUUID();
      const poolOut = await w.apply(
        'start',
        w.terms(2, pooled),
        'pool',
        startKey,
      );
      assert.equal(poolOut.state, 'inUse', String(poolOut.refused));
      const later = { ...w.terms(2, poolOut), interval: local('10:00-11:00') };
      assert.equal(
        await w.handedOver('pool', later),
        '2030-02-12T16:05:00.000Z',
        'the friendly read does not name a pool hand-over',
      );
      // C6: the database's refusal travels through booking_apply as {refused}.
      assert.equal(
        (await w.apply('changeInterval', later, 'pool')).refused,
        'booking.startHandedOver',
        'booking_apply did not answer the trigger refusal as a refused result',
      );
      const extended = await w.ok(
        'changeInterval',
        { ...w.terms(2, poolOut), interval: local('09:00-12:00') },
        'pool',
      );
      assert.equal(extended.state, 'inUse');

      // --- C3: the definer read's negatives on that handed-over pool booking.
      const moved = { ...w.terms(2, extended), interval: local('10:00-12:00') };
      assert.equal(
        await w.handedOver('pool', moved),
        '2030-02-12T16:05:00.000Z',
      );
      const negatives: [string, object, Parameters<typeof w.handedOver>[2]?][] =
        [
          ['a stale fence', moved, { fence: 0 }],
          ['another release', moved, { release: randomUUID() }],
          ['a replayed request key', moved, { key: startKey }],
          ['another owner record', { ...moved, recordId: owner(4) }],
          ['a stale booking revision', { ...moved, expectedRevision: 1 }],
          ['a stale owner revision', { ...moved, expectedOwnerRevision: 2 }],
          ['an end-only change', { ...moved, interval: local('09:00-13:00') }],
          ['a malformed interval', { ...moved, interval: { kind: 'time' } }],
          ['an unknown booking', { ...moved, bookingId: randomUUID() }],
        ];
      for (const [why, command, options] of negatives)
        assert.equal(
          await w.handedOver('pool', command, options),
          null,
          `the friendly read answered for ${why}`,
        );
      // Another company: 'scoped' works only in company1; owner 2 is company0's.
      // No permission: 'visit-only' may read company0 visits but not change hours.
      for (const principal of ['scoped', 'visit-only', 'usage-only']) {
        await w.as(fixtureId(principal));
        assert.equal(
          await w.handedOver('pool', moved),
          null,
          `the friendly read answered ${principal}, who could not change these hours`,
        );
      }
      await w.as(STAFF);
      // Only the runtime may call it.
      await w.admin.query('BEGIN');
      try {
        await w.admin.query('SET LOCAL ROLE north_star_module_runtime');
        await assert.rejects(
          w.admin.query(
            'SELECT north_star_internal.booking_start_after_handover($1,1,$2,$3,$4)',
            [RELEASE, 'x', {}, randomUUID()],
          ),
          /permission denied/u,
        );
      } finally {
        await w.admin.query('ROLLBACK');
      }

      // --- C2: a constructed row with an unvoided use leg but not in
      // inUse/returned (the OR branch alone) is still refused.
      await assert.rejects(
        w.directMove(
          poolOut.bookingId,
          "UPDATE platform.booking_commitments SET state='confirmed',out_quantity=NULL WHERE booking_id=$1",
        ),
        { message: 'booking.startHandedOver' },
        'a use leg alone does not guard the start',
      );

      // --- A kit member (C1): booking_apply answers groupOperationRequired
      // and the friendly read stays silent (L1b); the trigger still guards it.
      const member = members.find((m) => m.record_id === owner(6))!;
      // A kit's member operations are scheduled holds; the hand-over is
      // tracked. Constructed here (test only) so a member can go out.
      await w.admin.query(
        "UPDATE platform.booking_commitments SET fulfilment_mode='tracked' WHERE booking_id=$1",
        [member.booking_id],
      );
      const memberOut = await w.ok(
        'start',
        w.terms(6, { bookingId: member.booking_id, revision: 2 } as Applied),
        'unit',
      );
      const memberMove = {
        ...w.terms(6, memberOut),
        interval: local('10:00-11:00'),
      };
      assert.equal(
        await w.handedOver('unit', memberMove),
        null,
        'the friendly read answered for a kit member',
      );
      assert.equal(
        (await w.apply('changeInterval', memberMove, 'unit')).refused,
        'booking.groupOperationRequired',
      );
      await assert.rejects(w.directMove(member.booking_id), {
        message: 'booking.startHandedOver',
      });

      // --- A class claim and its named place (C1).
      claim = await w.ok('start', w.terms(10, claim), 'class');
      const claimMove = {
        ...w.terms(10, claim),
        interval: local('10:00-11:00'),
      };
      assert.equal(
        await w.handedOver('class', claimMove),
        '2030-02-12T16:05:00.000Z',
        'the friendly read does not name a class claim hand-over',
      );
      assert.equal(
        (await w.apply('changeInterval', claimMove, 'class')).refused,
        'booking.startHandedOver',
      );
      const place = (
        await w.admin.query<{ booking_id: string; revision: number }>(
          'SELECT booking_id,revision FROM platform.booking_commitments WHERE parent_id=$1',
          [claim.bookingId],
        )
      ).rows[0]!;
      const placeMove = {
        ...w.terms(10, {
          bookingId: place.booking_id,
          revision: place.revision,
        } as Applied),
        interval: local('10:00-11:00'),
      };
      assert.equal(
        await w.handedOver('unit', placeMove),
        null,
        'the friendly read answered for a class place',
      );
      assert.equal(
        (await w.apply('changeInterval', placeMove, 'unit')).refused,
        'booking.classPlaceOperationRequired',
      );
      // The place has no legs of its own: it reads its claim's
      // (coalesce(parent_id, booking_id)), whatever its own state says.
      await assert.rejects(
        w.directMove(
          place.booking_id,
          "UPDATE platform.booking_commitments SET state='confirmed',out_quantity=NULL WHERE booking_id=$1",
        ),
        { message: 'booking.startHandedOver' },
        "a class place does not read its claim's hand-over",
      );

      // --- Returned (C5 at the read): booking_apply answers closed; the read is silent.
      await w.clock('2030-02-12T17:00Z');
      const back = await w.ok('return', w.terms(2, extended), 'pool');
      assert.equal(back.state, 'returned');
      const backMove = { ...w.terms(2, back), interval: local('10:00-12:00') };
      assert.equal(await w.handedOver('pool', backMove), null);
      assert.equal(
        (await w.apply('changeInterval', backMove, 'pool')).refused,
        'booking.closed',
      );
      assert.equal(
        (await w.row(back.bookingId)).start.toISOString(),
        '2030-02-12T16:00:00.000Z',
      );
    }),
  );
});
