// postgres-suite: postgres-138 (estimate 325 s)
/**
 * CI-SPEED-1: part 4 of 4 of resource-allocation.test.ts, split by top-level
 * test with no test changed; the shared world is ../helpers/resource-allocation-suite.ts.
 */
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import pg from 'pg';
import { COMPANY, NS } from '../agent/agent-world.js';
import { SEMANTIC_QUERY_REQUEST_VERSION } from '../../packages/runtime/src/semantic-query-gateway.js';
import {
  type Row,
  day,
  fresh,
  holdIn,
  holdOn,
  id,
  interval,
  raceTwo,
  settle,
  won,
} from '../helpers/resource-allocation-suite.js';

test('two sessions taking the last place: exactly one wins, for a capacity-1 plan and for the last of two places', async () => {
  const w = await fresh('allocation-last-place');
  const admin = new pg.Pool({ connectionString: w.databaseUrl });
  const holdOp = async (
    local: string,
    owner: string,
    recordId: string,
    resourceId: string,
  ) =>
    w.invoke(local, {
      recordId,
      expectedRevision: (await w.read(owner, recordId)).revision,
      arguments: {
        resourceId,
        quantity: '1',
        interval: interval('10:00', '11:00'),
      },
    });
  try {
    // Capacity 1 under a plan (the technician leaves the exclusion).
    const sam = await w.create('custom_technician', {
      name: 'Sam',
      skill: 'Electrical',
    });
    const orders = await Promise.all(
      [1, 2, 3].map((n) =>
        w.create('custom_work_order', {
          name: `Job ${n}`,
          skill: 'Electrical',
        }),
      ),
    );
    // A first booking elsewhere in the day creates the technician's diary row.
    await holdIn(
      w,
      'work_order',
      'technician',
      orders[0]!.recordId,
      sam.recordId,
      '14:00',
      '15:00',
    );
    const one = await raceTwo(
      w,
      admin,
      sam.recordId,
      () =>
        holdOp(
          'custom_work_order_technician_hold',
          'custom_work_order',
          orders[1]!.recordId,
          sam.recordId,
        ),
      () =>
        holdOp(
          'custom_work_order_technician_hold',
          'custom_work_order',
          orders[2]!.recordId,
          sam.recordId,
        ),
    );
    assert.equal(
      one.filter(won).length,
      1,
      `two sessions both took the only place of a planned technician: ${JSON.stringify(one).slice(0, 400)}`,
    );
    // Capacity 2, one place taken: the last place goes to one session only.
    const van = await w.create('custom_vehicle', {
      name: 'Van',
      capacity: '2',
    });
    const drops = await Promise.all(
      [1, 2, 3].map(() => w.create('custom_delivery', { name: 'Drop' })),
    );
    const first = await holdOp(
      'custom_delivery_vehicle_hold',
      'custom_delivery',
      drops[0]!.recordId,
      van.recordId,
    );
    assert.equal(first.outcome, 'succeeded');
    const two = await raceTwo(
      w,
      admin,
      van.recordId,
      () =>
        holdOp(
          'custom_delivery_vehicle_hold',
          'custom_delivery',
          drops[1]!.recordId,
          van.recordId,
        ),
      () =>
        holdOp(
          'custom_delivery_vehicle_hold',
          'custom_delivery',
          drops[2]!.recordId,
          van.recordId,
        ),
    );
    assert.equal(
      two.filter(won).length,
      1,
      `two sessions both took the last place of a capacity-2 vehicle: ${JSON.stringify(two).slice(0, 400)}`,
    );
    const { rows } = await admin.query<{ n: number }>(
      `SELECT count(*)::int AS n FROM platform.booking_commitments c JOIN platform.booking_resources d USING (tenant_id,environment_id,resource_key)
        WHERE d.record_id=$1 AND c.state IN ('hold','confirmed','inUse')`,
      [van.recordId],
    );
    assert.equal(rows[0]!.n, 2);
  } finally {
    await admin.end();
    await w.close();
  }
});

test('an ordinary booking row (a class placement keeps its class binding) never overlaps a plan row of the same resource', async () => {
  const w = await fresh('allocation-ordinary-vs-plan');
  const admin = new pg.Pool({ connectionString: w.databaseUrl });
  try {
    const van = await w.create('custom_vehicle', {
      name: 'Van',
      capacity: '2',
    });
    const drop = await w.create('custom_delivery', { name: 'Drop' });
    const held = await holdOn(
      w,
      'delivery',
      'custom_delivery_vehicle_hold',
      drop.recordId,
      van.recordId,
      day,
      '09:00',
      '12:00',
    );
    // A placement-shaped row (parent set, no plan stamped): every writer passes
    // the same trigger, so a direct insert is refused like a class placement.
    await assert.rejects(
      admin.query(
        `INSERT INTO platform.booking_commitments (tenant_id,environment_id,owner_key,slot_id,resource_key,kind,assigned_unit_key,parent_id,
           fulfilment_mode,binding,calendar,entered_interval,agreed_interval,occupied_interval,quantity,unit,state,deadline,revision)
         SELECT tenant_id,environment_id,owner_key,slot_id,resource_key,kind,assigned_unit_key,booking_id,
           fulfilment_mode,binding-'resourcePlan',calendar,entered_interval,agreed_interval,occupied_interval,1,unit,'confirmed',deadline,1
           FROM platform.booking_commitments WHERE booking_id=$1`,
        [held.bookingId],
      ),
      (error: unknown) =>
        /booking\.noLongerAvailable/u.test(String(error)) ||
        /exclusion/u.test(String(error)),
      'an ordinary row was written over a plan row of the same vehicle',
    );
    // A class placement on a planned technician (it keeps its class binding,
    // no plan of its own) still meets the technician's calendar: the plan is
    // read from the resource, whatever binding made the row.
    const sam = await w.create('custom_technician', {
      name: 'Sam',
      skill: 'Electrical',
    });
    const job = await w.create('custom_work_order', {
      name: 'Job',
      skill: 'Electrical',
    });
    const parent = await holdIn(
      w,
      'work_order',
      'technician',
      job.recordId,
      sam.recordId,
      '09:00',
      '10:00',
    );
    // The other row guards (fixed unit, eligibility) are switched off inside
    // this rolled-back transaction, so only the plan trigger answers.
    const client = await admin.connect();
    try {
      await client.query('BEGIN');
      await client.query(
        'ALTER TABLE platform.booking_commitments DISABLE TRIGGER booking_check_eligibility, DISABLE TRIGGER booking_guard_fixed_unit',
      );
      await assert.rejects(
        client.query(
          `INSERT INTO platform.booking_commitments (tenant_id,environment_id,owner_key,slot_id,resource_key,kind,assigned_unit_key,parent_id,
           fulfilment_mode,binding,calendar,entered_interval,agreed_interval,occupied_interval,quantity,unit,state,deadline,revision)
         SELECT tenant_id,environment_id,owner_key,slot_id,resource_key,kind,assigned_unit_key,booking_id,
           fulfilment_mode,binding-'resourcePlan',calendar,entered_interval,
           tstzrange(lower(agreed_interval)-interval '6 hours',upper(agreed_interval)-interval '6 hours','[)'),
           tstzrange(lower(occupied_interval)-interval '6 hours',upper(occupied_interval)-interval '6 hours','[)'),
           1,unit,'confirmed',deadline,1
           FROM platform.booking_commitments WHERE booking_id=$1`,
          [parent.bookingId],
        ),
        /booking\.outsideWorkingCalendar/u,
        'a class placement booked a planned technician outside working hours',
      );
    } finally {
      await client.query('ROLLBACK');
      client.release();
    }
  } finally {
    await admin.end();
    await w.close();
  }
});

test('find first available: the earliest start each technician can take, past bookings, days off and closed days', async () => {
  const w = await fresh('allocation-first-available');
  const admin = new pg.Pool({ connectionString: w.databaseUrl });
  try {
    const sam = await w.create('custom_technician', {
      name: 'Sam',
      skill: 'Electrical',
    });
    const kim = await w.create('custom_technician', {
      name: 'Kim',
      skill: 'Electrical',
    });
    const plumber = await w.create('custom_technician', {
      name: 'Pat',
      skill: 'Plumbing',
    });
    await w.create(
      'custom_time_off',
      { name: 'Leave', from: day, to: day },
      { technician: sam.recordId },
    );
    const busy = await w.create('custom_work_order', {
      name: 'Busy',
      skill: 'Electrical',
    });
    await holdIn(
      w,
      'work_order',
      'technician',
      busy.recordId,
      kim.recordId,
      '08:00',
      '12:00',
    );
    const job = await w.create('custom_work_order', {
      name: 'Job',
      skill: 'Electrical',
    });
    const { rows } = await admin.query<{ zone: string }>(
      `SELECT time_zone AS zone FROM platform.inventory_tenant_calendars LIMIT 1`,
    );
    const zone = rows[0]!.zone;
    const local = async (at: string | null) =>
      at === null
        ? null
        : (
            await admin.query<{ x: string }>(
              `SELECT to_char($1::timestamptz AT TIME ZONE $2,'YYYY-MM-DD"T"HH24:MI') AS x`,
              [at, zone],
            )
          ).rows[0]!.x;
    const bound = async (date: string) =>
      (
        await admin.query<{ x: string }>(
          `SELECT to_char(($1::timestamp AT TIME ZONE $2) AT TIME ZONE 'UTC','YYYY-MM-DD"T"HH24:MI:SS"Z"') AS x`,
          [`${date}T00:00`, zone],
        )
      ).rows[0]!.x;
    const result = await w.runtime.entry.run(
      { headers: { cookie: 'northstar-demo-actor=manager' } },
      async (view) =>
        w.runtime.queryGateway.invoke(view, {
          schemaVersion: SEMANTIC_QUERY_REQUEST_VERSION,
          queryId: `${NS}:query.custom_technician_availability`,
          arguments: {
            recordId: sam.recordId,
            [`${NS}:parameter.custom_technician_get_legal_entity_scope`]:
              COMPANY,
            availability: {
              from: await bound(day),
              until: await bound('2031-05-10'),
              among: [kim.recordId, plumber.recordId],
              work: {
                operationId: id('operation.custom_work_order_technician_hold'),
                recordId: job.recordId,
                companyId: COMPANY,
              },
              first: { seconds: 2 * 3600 },
            },
          },
        }),
    );
    assert.equal(result.outcome, 'exact', JSON.stringify(result).slice(0, 600));
    const value = Object.values(result.records[0]!.values).find(
      (v) => v && typeof v === 'object' && 'firstAvailable' in (v as object),
    ) as {
      firstAvailable: {
        resources: { recordId: string; start: string | null }[];
        first: { recordId: string; start: string } | null;
      };
    };
    assert.ok(value, 'no find-first-available answer on the availability read');
    const byId = new Map(
      value.firstAvailable.resources.map((r) => [
        r.recordId.toLowerCase(),
        r.start,
      ]),
    );
    // Pat lacks the skill: never offered.
    assert.equal(
      byId.has(plumber.recordId.toLowerCase()),
      false,
      'an ineligible technician was offered',
    );
    assert.equal(
      await local(byId.get(kim.recordId.toLowerCase()) ?? null),
      `${day}T12:00`,
      'Kim: the first working hour after the morning booking (never before opening)',
    );
    assert.equal(
      await local(byId.get(sam.recordId.toLowerCase()) ?? null),
      '2031-05-07T08:00',
      'Sam: the working day after his day off',
    );
    assert.equal(
      value.firstAvailable.first?.recordId.toLowerCase(),
      kim.recordId.toLowerCase(),
    );
    // The answer is what the writer accepts: Kim at 12:00-14:00 holds.
    const taken = await holdIn(
      w,
      'work_order',
      'technician',
      job.recordId,
      kim.recordId,
      '12:00',
      '14:00',
    );
    assert.equal(taken.state, 'hold');
  } finally {
    await admin.end();
    await w.close();
  }
});

test('Overbook is explicit-only: a role with every permission does not hold it until it is granted by name', async () => {
  const w = await fresh('allocation-overbook-explicit');
  const admin = new pg.Pool({ connectionString: w.databaseUrl });
  try {
    const overbook = id('permission.custom_delivery_vehicle_hold_overbook');
    const { tenantId, environmentId } = w.runtime.identity;
    // The staff role catalog: every "all" role leaves the Overbook permission out.
    const roles = await admin.query<{
      role_key: string;
      grants: [string, string][];
    }>(
      `SELECT role_key, grants FROM north_star_internal.staff_role_catalog($1,$2)`,
      [tenantId, environmentId],
    );
    const authored = JSON.parse(
      readFileSync('apps/web/release/app.authored.json', 'utf8'),
    ) as Row;
    const allRoles = ((authored.staffRoles ?? []) as Row[])
      .filter((r) => r.applicationPermissions === 'all')
      .map((r) => String(r.roleKey));
    assert.ok(
      allRoles.length > 0,
      'the release declares no role with every permission',
    );
    for (const key of allRoles) {
      const role = roles.rows.find((r) => r.role_key === key);
      assert.ok(role, `role ${key} missing from the staff role catalog`);
      const granted = role.grants.map(([p]) => p);
      assert.ok(
        granted.some((p) => p.includes('custom_delivery')),
        `role ${key} holds no delivery permission at all`,
      );
      assert.equal(
        granted.includes(overbook),
        false,
        `a role with every permission (${key}) holds Overbook without being granted it by name`,
      );
    }
  } finally {
    await admin.end();
    await w.close();
  }
});

test('a person whose role lacks the Overbook permission is refused the Overbook action, and still holds within the capacity', async () => {
  const w = await fresh('allocation-overbook-refused');
  const admin = new pg.Pool({ connectionString: w.databaseUrl });
  try {
    const overbook = id('permission.custom_delivery_vehicle_hold_overbook');
    const { tenantId, environmentId } = w.runtime.identity;
    // A person whose role lacks the Overbook permission is refused it, and can
    // still hold within the capacity.
    const revoked = await admin.query(
      `UPDATE platform.current_policy_permission_grants AS g SET revoked_at=transaction_timestamp()
         FROM platform.current_policy_roles AS r
        WHERE (g.tenant_id,g.environment_id,g.role_id)=(r.tenant_id,r.environment_id,r.role_id)
          AND (g.tenant_id,g.environment_id,g.permission_id)=($1,$2,$3)
          AND r.role_key='local-demo-full-release' AND g.revoked_at IS NULL`,
      [tenantId, environmentId, overbook],
    );
    assert.equal(revoked.rowCount, 1);
    const van = await w.create('custom_vehicle', {
      name: 'Van',
      capacity: '1',
    });
    const a = await w.create('custom_delivery', { name: 'A' });
    const b = await w.create('custom_delivery', { name: 'B' });
    const asBuyer = async (local: string, recordId: string) =>
      w.invoke(
        local,
        {
          recordId,
          expectedRevision: (await w.read('custom_delivery', recordId))
            .revision,
          arguments: {
            resourceId: van.recordId,
            quantity: '1',
            interval: interval('09:00', '10:00'),
          },
        },
        { actor: 'buyer' },
      );
    assert.equal(
      (await asBuyer('custom_delivery_vehicle_hold', a.recordId)).outcome,
      'succeeded',
    );
    const refused = await settle(
      asBuyer('custom_delivery_vehicle_hold_overbook', b.recordId),
    );
    assert.ok(
      !won(refused),
      `a person without the Overbook permission overbooked the vehicle: ${JSON.stringify(refused).slice(0, 300)}`,
    );
    const { rows } = await admin.query<{ n: number }>(
      `SELECT count(*)::int AS n FROM platform.booking_commitments c JOIN platform.booking_resources d USING (tenant_id,environment_id,resource_key)
        WHERE d.record_id=$1 AND c.state IN ('hold','confirmed','inUse')`,
      [van.recordId],
    );
    assert.equal(rows[0]!.n, 1);
  } finally {
    await admin.end();
    await w.close();
  }
});
