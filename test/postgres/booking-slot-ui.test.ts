// postgres-suite: postgres-527 (estimate 113 s)
/**
 * BOOKING-SLOT-UI slice 1 (docs/design-notes/BOOKING-SLOT-UI.md §3.2, §4 P):
 * the live answer of the owner's bookings read (orchestrator ruling, option
 * A): platform.booking_owner_live, selected by `usage: {live: true}`,
 * answering `booking.ownerLive/v1`. The full-mode read (booking_owner_usage,
 * `booking.ownerUsage/v1`) is unchanged. The record Tasks: test file
 * booking-slot-ui-tasks.test.ts.
 */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import pg from 'pg';

import { BookingOwnerLiveSchema } from '../../packages/canonical-model/src/booking-binding-schema.js';
import { rolePool } from '../../packages/postgres-provider/src/composed-application-runtime.js';
import { withTrustedRequestRead } from '../../packages/postgres-provider/src/request-context.js';
import { trustedContextForRequestRuntimeView } from '../../packages/runtime/src/request-runtime-view.js';
import { NS } from '../agent/agent-world.js';
import {
  BOOKINGS,
  BOOKINGS_PERMISSION,
  hold,
  liveRead,
  preparedId,
  run,
  task,
  taskDriver,
  verb,
  visitWorld,
} from '../helpers/booking-slot-ui-world.js';

import { bookingRoleFigureId } from '../../packages/canonical-model/src/booking-facts-source.js';
import { bookingRoleFigureRows } from '../../packages/postgres-provider/src/booking-role-figure.js';
import {
  applyCustomizationPatches,
  type CustomizationPatch,
} from '../../packages/customization/src/index.js';
import { customPermissionBindings } from '../../packages/customization/src/apply.js';
import { nextPlatformRelease } from '../helpers/application-before-stock-count-workflow.js';
import { bookingRuleBase } from '../helpers/booking-rule-fixture.js';
import { readCompiledRelease } from '../../apps/web/scripts/compiled-release-files.js';
import { COMPANY } from '../agent/agent-world.js';

test('APP-QUALITY-1: the ordinary booking role figure respects both reads and actual state', async () => {
  const authored = bookingRuleBase(
    JSON.parse(readFileSync('apps/web/release/app.authored.json', 'utf8')),
  );
  const figure = bookingRoleFigureId(`${NS}:slot.custom_visit_equipment`);
  const surface = (authored.surfaces as Record<string, unknown>[]).find(
    (s) => s.surfaceId === `${NS}:surface.custom_visit_list`,
  );
  assert.ok(surface);
  const title = (
    (surface.list as Record<string, unknown>).columns as Record<
      string,
      unknown
    >[]
  ).find((column) => column.role === 'title');
  assert.ok(title);
  const changed = applyCustomizationPatches(authored, [
    {
      kind: 'saveListView',
      surface: String(surface.surfaceId),
      label: 'All',
      columns: [String(title.columnId), figure],
      sort: [],
      filters: [],
    } as CustomizationPatch,
  ]);
  assert.equal(changed.status, 'applied', JSON.stringify(changed));
  if (changed.status !== 'applied') throw new Error('list not configured');
  // The surrounding synthetic first-party test fixture follows bookingRuleBase:
  // install the tested design as fixture data, not as a tenant release.
  // No production provenance rule or compiler gate is changed.
  changed.authored.package = authored.package;
  const release = nextPlatformRelease(
    readCompiledRelease('apps/web/release/app.compiled'),
    changed.authored,
    customPermissionBindings(changed.authored),
  );
  const { world, unit } = await visitWorld('booking-role-list', release);
  const pool = rolePool(world.databaseUrl, 'north_star_runtime', 2);
  const admin = new pg.Pool({ connectionString: world.databaseUrl });
  try {
    const equipment = await unit('Actual U-7');
    const visit = await world.create('custom_visit', { name: 'Order B' });
    const read = async (company: string = COMPANY, revision?: number) => {
      const actual = await world.read('custom_visit', visit.recordId);
      return run(world, async (view) => {
        const rows = await bookingRoleFigureRows(
          { view, company, pool, queryGateway: world.runtime.queryGateway },
          figure,
          [{ recordId: visit.recordId, revision: revision ?? actual.revision }],
        );
        return rows.get(visit.recordId)?.[figure];
      });
    };
    assert.equal(await read(), 'No current booking');
    const held = await hold(world, visit, equipment.recordId, '09:00', '12:00');
    assert.equal(await read(), 'Actual U-7 · Held');
    assert.equal(await read(COMPANY, 999999), null);
    assert.equal(await read('00000000-0000-4000-8000-000000000001'), null);
    await verb(world, 'confirm', visit.recordId, held.bookingId, 1);
    assert.equal(await read(), 'Actual U-7 · Booked');
    const tenant = world.runtime.identity.tenantId;
    for (const permission of [
      BOOKINGS_PERMISSION,
      `${NS}:permission.custom_equipment_read`,
    ]) {
      const grant = await admin.query(
        'UPDATE platform.current_policy_permission_grants SET revoked_at=statement_timestamp() WHERE tenant_id=$1 AND permission_id=$2 AND revoked_at IS NULL',
        [tenant, permission],
      );
      assert.ok(grant.rowCount, permission);
      assert.equal(await read(), null, permission);
      await admin.query(
        'UPDATE platform.current_policy_permission_grants SET revoked_at=NULL WHERE tenant_id=$1 AND permission_id=$2',
        [tenant, permission],
      );
    }
    await verb(world, 'cancel', visit.recordId, held.bookingId, 2);
    assert.equal(await read(), 'No current booking');
  } finally {
    await pool.end();
    await admin.end();
    await world.close();
  }
});

test('the live answer pins its shape and is selected by usage:{live:true}', async () => {
  const { world, unit } = await visitWorld('booking-live-shape');
  const admin = new pg.Pool({ connectionString: world.databaseUrl });
  const runtimePool = rolePool(world.databaseUrl, 'north_star_runtime', 2);
  try {
    const u7 = await unit('U-7');
    const visit = await world.create('custom_visit', { name: 'Order A' });
    const empty = BookingOwnerLiveSchema.parse(
      await liveRead(world, visit.recordId, { live: true }),
    );
    assert.deepEqual(
      empty.bookings,
      [],
      'a record with no booking is not empty',
    );
    assert.equal(empty.ownerScope.kind, 'company');
    const held = await hold(world, visit, u7.recordId, '09:00', '12:00');
    const answer = (await liveRead(world, visit.recordId, {
      live: true,
    })) as Record<string, unknown>;
    // The answer: versioned, no cursor, no history, no evidence.
    assert.deepEqual(Object.keys(answer).sort(), [
      'asOf',
      'bookings',
      'ownerRef',
      'ownerScope',
      'schemaVersion',
      'zone',
    ]);
    assert.equal(answer.schemaVersion, 'booking.ownerLive/v1');
    const [booking, ...rest] = answer.bookings as Record<string, unknown>[];
    assert.deepEqual(rest, [], 'more than one live booking for one role');
    // The plain slot's terms, completed with its resource and deadline;
    // terms[].operation and the history list belong to full mode only.
    assert.deepEqual(Object.keys(booking!).sort(), [
      'agreed',
      'assignedUnitKey',
      'bookingId',
      'deadline',
      'fulfilmentMode',
      'groupId',
      'groupKind',
      'occupied',
      'quantity',
      'requestedTarget',
      'resourceId',
      'revision',
      'slotId',
      'state',
      'unit',
    ]);
    assert.equal(booking!.bookingId, held.bookingId);
    assert.equal(booking!.revision, 1);
    assert.equal(booking!.state, 'hold');
    assert.equal(booking!.groupId, null);
    assert.equal(booking!.resourceId, u7.recordId);
    assert.equal(typeof booking!.deadline, 'string');
    assert.equal(booking!.slotId, `${NS}:slot.custom_visit_equipment`);
    BookingOwnerLiveSchema.parse(answer);

    // The owner and permission check of booking_usage_owner runs in the
    // live function itself, not only in the query gateway in front of it.
    const direct = () =>
      run(world, (view) =>
        withTrustedRequestRead(
          runtimePool,
          trustedContextForRequestRuntimeView(view),
          async (client) =>
            (
              await client.query<{ usage: unknown }>(
                'SELECT platform.booking_owner_live($1,$2,$3,$4) AS usage',
                [
                  view.release.releaseId,
                  view.pointer.fence,
                  BOOKINGS,
                  visit.recordId,
                ],
              )
            ).rows[0]!.usage,
        ),
      );
    assert.equal(
      BookingOwnerLiveSchema.parse(await direct()).bookings.length,
      1,
    );
    const tenant = world.runtime.identity.tenantId;
    await admin.query(
      'UPDATE platform.current_policy_permission_grants SET revoked_at=statement_timestamp() WHERE tenant_id=$1 AND permission_id=$2',
      [tenant, BOOKINGS_PERMISSION],
    );
    await assert.rejects(
      direct(),
      { message: 'booking.endpointUnavailable' },
      'the live answer was served without the bookings permission',
    );
    await admin.query(
      'UPDATE platform.current_policy_permission_grants SET revoked_at=NULL WHERE tenant_id=$1 AND permission_id=$2',
      [tenant, BOOKINGS_PERMISSION],
    );
    // Confirmed stays live; cancelled leaves the live answer.
    await verb(world, 'confirm', visit.recordId, held.bookingId, 1);
    const confirmed = BookingOwnerLiveSchema.parse(
      await liveRead(world, visit.recordId, { live: true }),
    );
    assert.equal(confirmed.bookings[0]?.state, 'confirmed');
    await verb(world, 'cancel', visit.recordId, held.bookingId, 2);
    assert.deepEqual(
      BookingOwnerLiveSchema.parse(
        await liveRead(world, visit.recordId, { live: true }),
      ).bookings,
      [],
    );
  } finally {
    await runtimePool.end();
    await admin.end();
    await world.close();
  }
});

/** The full-mode functions and the migration that last created each. */
const FULL_MODE_SOURCES = {
  'platform.booking_owner_usage(uuid,bigint,text,uuid,timestamp with time zone,timestamp with time zone,bigint,bigint,integer)':
    'db/migrations/0336_booking_owner_page.sql',
  // CHARGE-FAST-1: the answer itself, 0062's, for one record and for a page;
  // charge-fast.test.ts compares both with the texts before.
  'north_star_internal.booking_usage_answer(platform.booking_owner_cursors,timestamp with time zone,timestamp with time zone,bigint,bigint,integer,timestamp with time zone)':
    'db/migrations/0336_booking_owner_page.sql',
  'north_star_internal.booking_usage_terms(jsonb)':
    'db/migrations/0336_booking_owner_page.sql',
} as const;

test('the windowed read and its refusals are byte-identical to before', async () => {
  const { world, unit } = await visitWorld('booking-window-unchanged');
  const admin = new pg.Pool({ connectionString: world.databaseUrl });
  try {
    // Byte-identical: no later migration redefines either function, so its
    // stored source is still the one its own migration created.
    for (const [signature, created] of Object.entries(FULL_MODE_SOURCES)) {
      const { rows } = await admin.query<{ src: string }>(
        'SELECT prosrc AS src FROM pg_proc WHERE oid=$1::regprocedure',
        [signature],
      );
      assert.ok(
        readFileSync(created, 'utf8').includes(rows[0]!.src),
        `${signature} no longer has the source ${created} gave it`,
      );
    }
    const u7 = await unit('U-7');
    const visit = await world.create('custom_visit', { name: 'Order W' });
    await hold(world, visit, u7.recordId, '09:00', '12:00');
    const windowed = (await liveRead(world, visit.recordId, {
      from: '0001-01-01T00:00:00Z',
      until: '9999-12-30T00:00:00Z',
    })) as Record<string, unknown>;
    assert.equal(windowed.schemaVersion, 'booking.ownerUsage/v1');
    assert.deepEqual(Object.keys(windowed).sort(), [
      'asOf',
      'bookings',
      'changes',
      'cursor',
      'evidence',
      'hasMore',
      'highWater',
      'ownerRef',
      'ownerScope',
      'schemaVersion',
    ]);
    const [full] = windowed.bookings as Record<string, unknown>[];
    // A plain slot's full-mode terms still carry no resource and no deadline.
    assert.equal('resourceId' in full!, false);
    assert.equal('deadline' in full!, false);
    assert.equal((full!.terms as unknown[]).length, 1);
    // Every refusal of the window stands as before.
    await assert.rejects(liveRead(world, visit.recordId, undefined));
    await assert.rejects(liveRead(world, visit.recordId, {}), (error: Error) =>
      /"from"|from/u.test(error.message),
    );
    await assert.rejects(
      liveRead(world, visit.recordId, {
        from: '2031-03-04T10:00:00Z',
        until: '2031-03-04T10:00:00Z',
      }),
      { message: 'booking.invalidUsageWindow' },
    );
    // Neither shape accepts the other's keys.
    await assert.rejects(
      liveRead(world, visit.recordId, {
        live: true,
        from: '0001-01-01T00:00:00Z',
      }),
    );
    await assert.rejects(liveRead(world, visit.recordId, { live: false }));
  } finally {
    await admin.end();
    await world.close();
  }
});

test('confirm after a concurrent change is booking.staleRevision', async () => {
  const { world, unit } = await visitWorld('booking-confirm-pinned');
  try {
    const u7 = await unit('U-7');
    const visit = await world.create('custom_visit', { name: 'Order S' });
    const held = await hold(world, visit, u7.recordId, '09:00', '12:00');
    const page = taskDriver(world, visit.recordId);
    await page.post({ compositionAction: task('confirm') });
    const review = await page.post({
      compositionAction: task('confirm'),
      taskStage: 'prepare',
    });
    assert.match(review, /data-task-booking><strong>U-7<\/strong>/u);
    assert.match(review, /held until/u);
    // Another person confirms the same hold between review and confirm.
    await verb(world, 'confirm', visit.recordId, held.bookingId, 1);
    const result = await page.post({
      compositionAction: task('confirm'),
      taskStage: 'confirm',
      preparedId: preparedId(review),
    });
    assert.match(
      result,
      /This booking changed since you opened it\./u,
      'the Task confirmed a booking other than the one reviewed',
    );
  } finally {
    await world.close();
  }
});
