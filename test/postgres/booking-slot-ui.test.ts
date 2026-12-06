// postgres-suite: postgres-59 (estimate 240 s)
/**
 * BOOKING-SLOT-UI slice 1 (docs/design-notes/BOOKING-SLOT-UI.md §3.2, §4 P),
 * on the Visit -> Equipment role built by the Customize members
 * (test/helpers/booking-rule-fixture.ts), whose record page now carries the
 * Hold, Confirm and Cancel Tasks and whose owner has `<own>_bookings`.
 *
 * The live answer (orchestrator ruling, option A): platform.booking_owner_live,
 * selected by `usage: {live: true}`, answering `booking.ownerLive/v1`. The
 * full-mode read (booking_owner_usage, `booking.ownerUsage/v1`) is unchanged.
 */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { after, before, test } from 'node:test';
import pg from 'pg';

import {
  loadSurfaceComposition,
  renderCompositionActions,
  submitCompositionAction,
} from '../../apps/web/src/surface-composition.js';
import { readCompiledSurfaceManifest } from '../../apps/web/src/surface-contract.js';
import { BookingOwnerLiveSchema } from '../../packages/canonical-model/src/booking-binding-schema.js';
import { rolePool } from '../../packages/postgres-provider/src/composed-application-runtime.js';
import { withTrustedRequestRead } from '../../packages/postgres-provider/src/request-context.js';
import {
  trustedContextForRequestRuntimeView,
  type RequestRuntimeView,
} from '../../packages/runtime/src/request-runtime-view.js';
import { SEMANTIC_QUERY_REQUEST_VERSION } from '../../packages/runtime/src/semantic-query-gateway.js';
import {
  COMPANY,
  NS,
  withAgentWorlds,
  type AgentWorld,
  type AgentWorlds,
} from '../agent/agent-world.js';
import {
  bookingRuleRelease,
  statusValue,
} from '../helpers/booking-rule-fixture.js';

type World = AgentWorld & { close(): Promise<void> };
const BOOKINGS = `${NS}:query.custom_visit_bookings`;
const BOOKINGS_PERMISSION = `${NS}:permission.custom_visit_bookings`;
const SCOPE = `${NS}:parameter.custom_visit_get_legal_entity_scope`;
const PAGE = `${NS}:surface.custom_visit_detail`;
const task = (verb: string) =>
  `${NS}:action.custom_visit_equipment_${verb}` as const;
const WHEN = `${NS}:input.custom_visit_equipment_hold_when`;
const WHICH = `${NS}:input.custom_visit_equipment_hold_resource`;
const day = '2031-03-04';
const interval = (start: string, end: string) => ({
  kind: 'time',
  start: `${day}T${start}`,
  end: `${day}T${end}`,
});
const manager = { headers: { cookie: 'northstar-demo-actor=manager' } };

// One container for the file; each test takes a fresh world from it.
let worlds!: AgentWorlds;
let release!: () => void;
let running!: Promise<unknown>;
before(async () => {
  await new Promise<void>((ready, failed) => {
    running = withAgentWorlds('booking-slot-ui', async (w) => {
      worlds = w;
      ready();
      await new Promise<void>((done) => (release = done));
    }).catch(failed);
  });
});
after(async () => {
  release?.();
  await running;
});

async function visitWorld(name: string) {
  const world = (await worlds.fresh(name, bookingRuleRelease())) as World;
  const unit = (label: string) =>
    world.create('custom_equipment', {
      name: label,
      status: statusValue('ready'),
      zone: 'East',
    });
  return { world, unit };
}
const run = <T>(world: World, body: (view: RequestRuntimeView) => Promise<T>) =>
  world.runtime.entry.run(manager, body);

function liveRead(world: World, recordId: string, usage: unknown) {
  return run(world, async (view) => {
    const result = await world.runtime.queryGateway.invoke(view, {
      schemaVersion: SEMANTIC_QUERY_REQUEST_VERSION,
      queryId: BOOKINGS,
      arguments: { recordId, [SCOPE]: COMPANY, usage } as never,
    });
    return result.records[0]!.values[`${NS}:metric.custom_visit_bookings`];
  });
}
const hold = (
  world: World,
  visit: { recordId: string; revision: number },
  resourceId: string,
  start: string,
  end: string,
) =>
  world
    .invoke('custom_visit_equipment_hold', {
      recordId: visit.recordId,
      expectedRevision: visit.revision,
      arguments: { resourceId, quantity: '1', interval: interval(start, end) },
    })
    .then(
      (r) =>
        r.capabilityResult as {
          bookingId: string;
          revision: number;
          state: string;
        },
    );
const verb = async (
  world: World,
  name: 'confirm' | 'cancel',
  recordId: string,
  bookingId: string,
  bookingRevision: number,
) =>
  world.invoke('custom_visit_equipment_' + name, {
    recordId,
    expectedRevision: (await world.read('custom_visit', recordId)).revision,
    arguments: {
      bookingId,
      bookingRevision,
      ...(name === 'cancel' ? { reason: null } : {}),
    },
  });

/** Drives the record page's Task exactly as a form post does. */
function taskDriver(world: World, recordId: string) {
  const url = `/?surface=${encodeURIComponent(PAGE)}&record=${recordId}&${encodeURIComponent(SCOPE)}=${COMPANY}`;
  const gateways = {
    queryGateway: world.runtime.queryGateway,
    operationGateway: world.runtime.operationGateway,
    operationMediation: world.runtime.operationMediation,
  };
  const surfaceOf = (view: RequestRuntimeView) =>
    readCompiledSurfaceManifest(view).surfaces.find(
      (s) => s.surfaceId === PAGE,
    )!;
  let token = '';
  return {
    async page() {
      return run(world, async (view) => {
        const surface = surfaceOf(view);
        const record = await world.read('custom_visit', recordId);
        const data = await loadSurfaceComposition(
          view,
          surface,
          record,
          url,
          COMPANY,
          gateways,
        );
        return renderCompositionActions(surface, data, view);
      });
    },
    async post(submission: Record<string, string>) {
      const response = await run(world, (view) =>
        submitCompositionAction(
          view,
          surfaceOf(view),
          url,
          { ...(token ? { taskToken: token } : {}), ...submission },
          gateways,
          (html, _data, statusCode) => ({ html, statusCode }),
        ),
      );
      token =
        /name="taskToken" value="([^"]+)"/u.exec(response.html)?.[1] ?? token;
      return response.html;
    },
    reset() {
      token = '';
    },
  };
}
const preparedId = (html: string) =>
  /name="preparedId" value="([^"]+)"/u.exec(html)?.[1] ?? '';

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
    'db/migrations/0062_booking_recovery.sql',
  'north_star_internal.booking_usage_terms(jsonb)':
    'db/migrations/0126_booking_exact_sets.sql',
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

/** Copies a closed booking `count` times into the owner's history (fixture). */
async function pastBookings(admin: pg.Pool, bookingId: string, count: number) {
  await admin.query(
    `WITH src AS (SELECT * FROM platform.booking_commitments WHERE booking_id=$1)
     INSERT INTO platform.booking_commitments
     SELECT (jsonb_populate_record(NULL::platform.booking_commitments,
       to_jsonb(src)||jsonb_build_object('booking_id',md5(src.booking_id::text||g)::uuid))).*
     FROM src, generate_series(1,$2) g`,
    [bookingId, count],
  );
  await admin.query(
    `WITH src AS (SELECT * FROM platform.booking_history WHERE booking_id=$1 ORDER BY revision DESC LIMIT 1),
       top AS (SELECT max(h.cursor_value) AS c FROM platform.booking_history h JOIN src USING (owner_key))
     INSERT INTO platform.booking_history
     SELECT (jsonb_populate_record(NULL::platform.booking_history,
       to_jsonb(src)||jsonb_build_object('booking_id',md5(src.booking_id::text||g)::uuid,
         'cursor_value',top.c+g,'after_fact',src.after_fact||jsonb_build_object('booking_id',md5(src.booking_id::text||g)::uuid)))).*
     FROM src, top, generate_series(1,$2) g`,
    [bookingId, count],
  );
  await admin.query(
    `UPDATE platform.booking_owner_cursors o SET cursor_value=(SELECT max(cursor_value) FROM platform.booking_history h WHERE h.owner_key=o.owner_key)
     WHERE owner_key=(SELECT owner_key FROM platform.booking_commitments WHERE booking_id=$1)`,
    [bookingId],
  );
}

test('a record with more than 512 past bookings, and one with more than 4,096 history rows, still offers Cancel (and Confirm of a live hold)', async () => {
  const { world, unit } = await visitWorld('booking-busy-record');
  const admin = new pg.Pool({ connectionString: world.databaseUrl });
  try {
    const u7 = await unit('U-7');
    const u9 = await unit('U-9');
    const window = {
      from: '0001-01-01T00:00:00Z',
      until: '9999-12-30T00:00:00Z',
    };
    const busy = async (name: string, resource: string, past: number) => {
      const visit = await world.create('custom_visit', { name });
      const first = await hold(world, visit, resource, '06:00', '07:00');
      await verb(world, 'cancel', visit.recordId, first.bookingId, 1);
      await pastBookings(admin, first.bookingId, past);
      // Full mode refuses this record whatever its window.
      await assert.rejects(liveRead(world, visit.recordId, window), {
        message: 'booking.usageLimit',
      });
      return visit;
    };
    const many = await busy('Order 600', u7.recordId, 600);
    const long = await busy('Order 4100', u9.recordId, 4100);
    // Order 600 holds U-7; Order 4100 holds and confirms U-9.
    await hold(
      world,
      await world.read('custom_visit', many.recordId),
      u7.recordId,
      '09:00',
      '12:00',
    );
    const held = await hold(
      world,
      await world.read('custom_visit', long.recordId),
      u9.recordId,
      '09:00',
      '12:00',
    );
    await verb(world, 'confirm', long.recordId, held.bookingId, 1);
    const manyPage = await taskDriver(world, many.recordId).page();
    assert.match(
      manyPage,
      /Confirm Equipment/u,
      'a record with more than 512 past bookings lost Confirm',
    );
    assert.match(manyPage, /Cancel Equipment/u);
    assert.doesNotMatch(manyPage, /Hold Equipment/u);
    const longDriver = taskDriver(world, long.recordId);
    const longPage = await longDriver.page();
    assert.match(
      longPage,
      /Cancel Equipment/u,
      'a record with more than 4,096 history rows lost Cancel',
    );
    assert.doesNotMatch(longPage, /Confirm Equipment|Hold Equipment/u);
    // And the Cancel runs, with its booking id from the live answer.
    await longDriver.post({ compositionAction: task('cancel') });
    const review = await longDriver.post({
      compositionAction: task('cancel'),
      taskStage: 'prepare',
    });
    assert.match(review, /U-9/u);
    const done = await longDriver.post({
      compositionAction: task('cancel'),
      taskStage: 'confirm',
      preparedId: preparedId(review),
    });
    assert.match(done, /Cancel Equipment: done/u);
  } finally {
    await admin.end();
    await world.close();
  }
});

test('staff hold, confirm and cancel through the record Tasks; an overlapping hold returns to the entry step', async () => {
  const { world, unit } = await visitWorld('booking-task-walkthrough');
  try {
    const u7 = await unit('U-7');
    const first = await world.create('custom_visit', { name: 'Order A' });
    const second = await world.create('custom_visit', { name: 'Order B' });
    const a = taskDriver(world, first.recordId);
    const before = await a.page();
    assert.match(before, /Hold Equipment/u);
    assert.doesNotMatch(before, /Confirm Equipment|Cancel Equipment/u);
    const entry = await a.post({ compositionAction: task('hold') });
    assert.match(entry, /Times are in [A-Za-z_/]+, the business calendar\./u);
    const holdFields = (start: string, end: string) => ({
      compositionAction: task('hold'),
      [`${WHEN}:start`]: `${day}T${start}`,
      [`${WHEN}:end`]: `${day}T${end}`,
      [WHICH]: u7.recordId,
    });
    const review = await a.post({
      ...holdFields('09:00', '12:00'),
      taskStage: 'prepare',
    });
    assert.match(review, /U-7/u);
    const held = await a.post({
      compositionAction: task('hold'),
      taskStage: 'confirm',
      preparedId: preparedId(review),
    });
    assert.match(held, /Hold Equipment: done/u);
    const after = await taskDriver(world, first.recordId).page();
    assert.match(after, /Confirm Equipment/u);
    assert.match(after, /Cancel Equipment/u);
    assert.doesNotMatch(after, /Hold Equipment/u);

    // Order B: the same unit for overlapping hours.
    const b = taskDriver(world, second.recordId);
    await b.post({ compositionAction: task('hold') });
    const reviewB = await b.post({
      ...holdFields('11:00', '13:00'),
      taskStage: 'prepare',
    });
    const refused = await b.post({
      compositionAction: task('hold'),
      taskStage: 'confirm',
      preparedId: preparedId(reviewB),
    });
    assert.match(
      refused,
      /U-7 was taken for part of these hours while you were choosing\./u,
    );
    // Back at "1 · Enter details", the hours kept.
    assert.match(refused, new RegExp(`value="${day}T11:00"`, 'u'));
    assert.doesNotMatch(refused, /Retry same request/u);

    // Confirm, then Cancel, on Order A.
    a.reset();
    await a.post({ compositionAction: task('confirm') });
    const confirmReview = await a.post({
      compositionAction: task('confirm'),
      taskStage: 'prepare',
    });
    assert.match(confirmReview, /U-7/u);
    const confirmed = await a.post({
      compositionAction: task('confirm'),
      taskStage: 'confirm',
      preparedId: preparedId(confirmReview),
    });
    assert.match(confirmed, /Confirm Equipment: done/u);
    a.reset();
    await a.post({ compositionAction: task('cancel') });
    const cancelReview = await a.post({
      compositionAction: task('cancel'),
      taskStage: 'prepare',
      [`${NS}:input.custom_visit_equipment_cancel_reason`]:
        'Customer called off',
    });
    const cancelled = await a.post({
      compositionAction: task('cancel'),
      taskStage: 'confirm',
      preparedId: preparedId(cancelReview),
    });
    assert.match(cancelled, /Cancel Equipment: done/u);
    assert.match(
      await taskDriver(world, first.recordId).page(),
      /Hold Equipment/u,
    );
  } finally {
    await world.close();
  }
});
