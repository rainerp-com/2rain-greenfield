// postgres-suite: postgres-246 (estimate 154 s)
import assert from 'node:assert/strict';
import { createHash, randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { setTimeout as delay } from 'node:timers/promises';
import { performance } from 'node:perf_hooks';
import test from 'node:test';
import type { PoolClient } from 'pg';
import {
  loadMigrations,
  runMigrations,
} from '../../packages/postgres-provider/src/migrations.js';
import { withEphemeralPostgres } from '../helpers/postgres.js';
import { seedBusinessCalendar } from '../helpers/business-calendar-seed.js';

const uuid = (s: string) =>
  createHash('md5')
    .update(s)
    .digest('hex')
    .replace(/^(.{8})(.{4})(.{4})(.{4})(.{12})$/u, '$1-$2-$3-$4-$5');
const tenant = uuid('tenant'),
  env = uuid('env'),
  release = uuid('release'),
  actor = uuid('staff');
const company = (n: number) => uuid('company' + String(n % 2));
const job = (n: number) => uuid('owner' + String(n));
const op = (name: string) => 'example.booking:operation.' + name;
const calendar = uuid('office calendar');
const hours = [
  ['08:00', '11:00'],
  ['08:00', '11:00'],
  ['08:30', '10:30'],
  ['08:30', '10:30'],
  ['07:30', '11:30'],
] as const;
interface Member {
  bookingId: string;
  revision: number;
  state: string;
  slotId: string;
  resourceId: string;
  start: string;
  end: string;
}
type Op = {
  operationId: string;
  booking: Record<string, unknown> & { slots?: string[] };
} & Record<string, unknown>;
interface Result {
  refused?: string;
  groupId: string;
  members: Member[];
  invocationId: string;
  deadline: string;
  state: string;
}
function proposal(owner: number, resources: string[]) {
  return {
    recordId: job(owner),
    expectedOwnerRevision: 1,
    companyId: company(owner),
    calendar: { id: owner % 2 === 0 ? calendar : tenant, version: 1 },
    members: resources.map((resourceId, i) => {
      const [start, end] = hours[i]!.map((h) => '2030-02-11T' + h);
      const offset = owner % 2 === 0 ? '-05:00' : 'Z';
      return {
        recordId: job(owner),
        expectedOwnerRevision: 1,
        operationId: op('hold_' + String(i + 1)),
        resourceId,
        quantity: '1',
        interval: { kind: 'time', start, end },
        reviewed: { start: start + ':00' + offset, end: end + ':00' + offset },
      };
    }),
  };
}
function change(owner: number, held: Result, verb: string) {
  return {
    recordId: job(owner),
    companyId: company(owner),
    expectedOwnerRevision: 1,
    groupId: held.groupId,
    members: held.members.map((m) => ({
      recordId: job(owner),
      expectedOwnerRevision: 1,
      operationId: op(verb + '_' + m.slotId.split('_').at(-1)!),
      bookingId: m.bookingId,
      bookingRevision: m.revision,
    })),
  };
}

async function fixture(
  run: (f: Awaited<ReturnType<typeof setup>>) => Promise<void>,
  matchWork = false,
) {
  await withEphemeralPostgres('exact-set', async ({ pool }) => {
    const admin = await pool.connect(),
      a = await pool.connect(),
      b = await pool.connect();
    try {
      await run(await setup(admin, a, b, matchWork));
    } finally {
      a.release();
      b.release();
      admin.release();
    }
  });
}
async function setup(
  admin: PoolClient,
  a: PoolClient,
  b: PoolClient,
  matchWork: boolean,
) {
  await runMigrations(admin, await loadMigrations('db/migrations'));
  const marker =
    "  FOREACH family IN ARRAY ARRAY['operation-catalog','query-catalog','storage-target'] LOOP";
  let src = readFileSync('test/fixtures/booking-commitments.sql', 'utf8');
  if (matchWork) {
    await admin.query(
      readFileSync('test/fixtures/booking-eligibility.sql', 'utf8'),
    );
    src = src
      .replace(
        '    chunk :=',
        '    payload:=pg_temp.work_matching_payload(family,payload,false);\n    chunk :=',
      )
      .replace("'minimumVersion',22", "'minimumVersion',23")
      .replace(
        "'north_star.operation_reader','22'",
        "'north_star.operation_reader','23'",
      );
  }
  assert.ok(src.includes(marker));
  await admin.query(
    src.replace(
      marker,
      () =>
        readFileSync('test/fixtures/booking-exact-sets.sql', 'utf8') +
        '\n' +
        marker,
    ),
  );
  if (matchWork)
    await admin.query(`ALTER TABLE north_star_module.test_booking_owners ADD COLUMN required_value text DEFAULT 'east', ADD COLUMN alternate_value text;
    ALTER TABLE north_star_module.test_booking_resources ADD COLUMN offered_value text DEFAULT 'east';`);
  await seedBusinessCalendar(admin, {
    tenantId: tenant,
    timeZone: 'UTC',
    boundary: '00:00',
  });
  await admin.query(
    'INSERT INTO platform.business_calendars(calendar_id,tenant_id,environment_id,company_id) VALUES ($1,$2,$3,$4)',
    [calendar, tenant, env, company(2)],
  );
  await admin.query(
    "INSERT INTO platform.business_calendar_versions(tenant_id,calendar_id,version,effective_from,time_zone,business_day_boundary) VALUES ($1,$2,1,'2020-01-01','America/New_York','00:00')",
    [tenant, calendar],
  );
  const {
    rows: [policy],
  } = await admin.query<{ version: string }>(
    "SELECT 'northstar.current-policy/'||policy_version AS version FROM platform.current_policy_epochs WHERE tenant_id=$1",
    [tenant],
  );
  const requestId = randomUUID();
  const active = { release, fence: 1 };
  // Activate a copy of the active release whose operation catalog is revised.
  const activate = async (
    revise: (ops: Op[]) => Op[],
    /** UPGRADE-REPAIR-1 stops a design that could not end what is held; the
     * writer has to hold as well, so a test may go past it. */
    pastWhatIsUnderWay = false,
  ) => {
    const next = randomUUID();
    const {
      rows: [catalog],
    } = await admin.query<{ doc: { operations: Op[] } }>(
      "SELECT north_star_internal.booking_projection($1,$2,$3,'operationCatalogPayload') AS doc",
      [tenant, env, active.release],
    );
    const text = JSON.stringify({
      ...catalog!.doc,
      operations: revise(structuredClone(catalog!.doc.operations)),
    });
    const {
      rows: [chunk],
    } = await admin.query<{ hash: string }>(
      `INSERT INTO platform.release_artifact_blobs SELECT h,'projectionChunk',
        'operation-catalog','application/vnd.northstar.canonical+json',convert_to($1,'UTF8'),octet_length($1)
        FROM (SELECT encode(sha256(convert_to($1,'UTF8')),'hex') AS h) x
        WHERE NOT EXISTS (SELECT FROM platform.release_artifact_blobs WHERE content_hash=h)
        RETURNING content_hash AS hash`,
      [text],
    );
    await admin.query(
      `INSERT INTO platform.tenant_releases
        (tenant_id,environment_id,release_id,app_package_revision_id,compiler_version,compiler_semantic_profile_version,
         output_protocol_version,content_hash,compiler_attestation_digest,verification_evidence_id,created_by)
        SELECT tenant_id,environment_id,$2,app_package_revision_id,compiler_version,compiler_semantic_profile_version,
         output_protocol_version,content_hash,compiler_attestation_digest,gen_random_uuid(),created_by
        FROM platform.tenant_releases WHERE release_id=$1`,
      [active.release, next],
    );
    const old = await admin.query<{ hash: string }>(
      "SELECT chunk_hash AS hash FROM platform.tenant_release_chunk_links WHERE release_id=$1 AND projection_instance_id='operation-catalog'",
      [active.release],
    );
    await admin.query(
      `INSERT INTO platform.tenant_release_artifact_links
        SELECT tenant_id,environment_id,$2,CASE WHEN content_hash=$3 THEN $4 ELSE content_hash END,artifact_kind
        FROM platform.tenant_release_artifact_links WHERE release_id=$1`,
      [active.release, next, old.rows[0]!.hash, chunk!.hash],
    );
    await admin.query(
      `INSERT INTO platform.tenant_release_projection_links
        SELECT tenant_id,environment_id,$2,projection_instance_id,projection_family_id,projection_manifest_hash,artifact_kind
        FROM platform.tenant_release_projection_links WHERE release_id=$1`,
      [active.release, next],
    );
    await admin.query(
      `INSERT INTO platform.tenant_release_chunk_links
        SELECT tenant_id,environment_id,$2,projection_instance_id,chunk_id,
          CASE WHEN projection_instance_id='operation-catalog' THEN $3 ELSE chunk_hash END,artifact_kind
        FROM platform.tenant_release_chunk_links WHERE release_id=$1`,
      [active.release, next, chunk!.hash],
    );
    await admin.query(
      "SELECT set_config('north_star.operation_reader','23',false)",
    );
    const swap = () =>
      admin.query<{ fence: string }>(
        'UPDATE platform.active_release_pointers SET release_id=$3,fence=fence+1 WHERE tenant_id=$1 AND environment_id=$2 RETURNING fence',
        [tenant, env, next],
      );
    const trigger = (state: 'DISABLE' | 'ENABLE') =>
      admin.query(
        `ALTER TABLE platform.active_release_pointers ${state} TRIGGER under_way_kept`,
      );
    if (pastWhatIsUnderWay) {
      await assert.rejects(swap(), /release\.underWay/u);
      await trigger('DISABLE');
    }
    const moved = await swap();
    if (pastWhatIsUnderWay) await trigger('ENABLE');
    Object.assign(active, {
      release: next,
      fence: Number(moved.rows[0]!.fence),
    });
  };
  for (const client of [a, b]) {
    await client.query('SET ROLE north_star_runtime');
    await client.query(
      "SELECT set_config('north_star.tenant_id',$1,false),set_config('north_star.environment_id',$2,false),set_config('north_star.principal_id',$3,false),set_config('north_star.request_id',$4,false)",
      [tenant, env, actor, requestId],
    );
  }
  const call = async (
    client: PoolClient,
    verb: string,
    input: object,
    key: string = randomUUID(),
    policyVersion: string = policy!.version,
  ) => {
    const grant = randomUUID(),
      action = op(verb);
    await admin.query(
      "SELECT platform.attest_booking_approval($1,$2,$3,$4,$4,$5,$9,$6,$7,$8,'UI')",
      [
        grant,
        tenant,
        env,
        actor,
        active.release,
        action,
        key,
        input,
        active.fence,
      ],
    );
    const { rows } = await client.query<{ result: Result }>(
      'SELECT platform.booking_apply($1,$6,$2,$3,$4,$5) AS result',
      [
        active.release,
        action,
        key,
        input,
        {
          executionPrincipal: { kind: 'HUMAN', principalId: actor },
          requestId,
          channel: 'UI',
          policyVersion,
          approvalGrantId: grant,
        },
        active.fence,
      ],
    );
    return rows[0]!.result;
  };
  const readPolicy = async () =>
    (
      await admin.query<{ version: string }>(
        "SELECT 'northstar.current-policy/'||policy_version AS version FROM platform.current_policy_epochs WHERE tenant_id=$1",
        [tenant],
      )
    ).rows[0]!.version;
  const count = async (sql: string, args: unknown[]) =>
    Number((await admin.query<{ n: string }>(sql, args)).rows[0]!.n);
  const members = (...owners: number[]) =>
    count(
      'SELECT count(*) AS n FROM platform.booking_commitments c JOIN platform.booking_owner_cursors o USING(owner_key) WHERE o.record_id=ANY($1::uuid[])',
      [owners.map(job)],
    );
  const receipts = (key: string) =>
    count(
      'SELECT count(*) AS n FROM platform.booking_receipts WHERE request_key=$1 AND NOT system_expiry',
      [key],
    );
  const assets = Array.from({ length: 40 }, (_, i) =>
    uuid('resource' + String(i + 1)),
  ).sort();
  return {
    admin,
    a,
    b,
    call,
    members,
    receipts,
    assets,
    activate,
    readPolicy,
  };
}

test('the declared three slots must all commit together', async () =>
  fixture(async ({ a, call, members, assets }) => {
    const input = proposal(2, assets.slice(0, 2));
    const refused = await call(a, 'three_hold', input).catch((e: Error) => ({
      refused: e.message,
    }));
    assert.equal(
      await members(2),
      0,
      'an incomplete declared slot set committed',
    );
    assert.equal(refused.refused, 'booking.incompleteSlotSet');
  }));
test('every declared slot belongs to the reviewed job', async () =>
  fixture(async ({ a, call, members, assets }) => {
    const input = proposal(2, assets.slice(0, 3));
    input.members[1]!.recordId = job(4);
    const refused = await call(a, 'three_hold', input).catch((e: Error) => ({
      refused: e.message,
    }));
    assert.equal(
      await members(2, 4),
      0,
      'a second job received a member of the exact set',
    );
    assert.equal(refused.refused, 'booking.invalidGroupOwner');
  }));
test('a late truck conflict leaves the losing diaries empty', async () =>
  fixture(async ({ a, b, call, members, receipts, assets }) => {
    const truck = assets.at(-1)!;
    const held = await call(
      a,
      'set_hold',
      proposal(2, [...assets.slice(0, 4), truck]),
    );
    assert.equal(held.members.length, 5);
    assert.equal(
      (await call(a, 'set_confirm', change(2, held, 'confirm'))).state,
      'confirmed',
    );
    const key = randomUUID();
    const lost = await call(
      b,
      'set_hold',
      proposal(4, [...assets.slice(5, 9), truck]),
      key,
    );
    assert.equal(
      await members(4),
      0,
      'the late truck conflict retained earlier member writes',
    );
    assert.equal(lost.refused, 'booking.noLongerAvailable');
    assert.equal(await receipts(key), 0);
  }));
test('two companies race for only the truck in separate sessions', async () =>
  fixture(async ({ admin, a, b, call, assets, members, receipts }) => {
    const truck = assets.at(-1)!,
      left = proposal(2, [...assets.slice(0, 4), truck]),
      right = proposal(3, [...assets.slice(5, 9), truck]);
    // The two companies have different calendars. Race the same physical instants.
    right.members.forEach((m, i) => {
      m.interval.start =
        left.members[i]!.reviewed.start.slice(0, 11) +
        new Date(left.members[i]!.reviewed.start).toISOString().slice(11, 16);
      m.interval.end = new Date(left.members[i]!.reviewed.end)
        .toISOString()
        .slice(0, 16);
      m.reviewed = { ...left.members[i]!.reviewed };
    });
    right.members.reverse();
    const win = randomUUID(),
      lose = randomUUID();
    const pid = (
      await b.query<{ pid: number }>('SELECT pg_backend_pid() AS pid')
    ).rows[0]!.pid;
    await a.query('BEGIN');
    try {
      assert.equal((await call(a, 'set_hold', left, win)).members.length, 5);
      const waiter = call(b, 'set_hold', right, lose);
      void waiter.catch(() => undefined);
      const start = performance.now();
      while (
        !(
          await admin.query<{ waiting: boolean }>(
            'SELECT cardinality(pg_blocking_pids($1))>0 AS waiting',
            [pid],
          )
        ).rows[0]!.waiting
      ) {
        assert.ok(
          performance.now() - start < 10000,
          'the second booking session never waited',
        );
        await delay(10);
      }
      await a.query('COMMIT');
      assert.ok(
        ['booking.noLongerAvailable', 'booking.tryAgain'].includes(
          (await waiter).refused!,
        ),
      );
      assert.deepEqual(
        [
          await members(2),
          await members(3),
          await receipts(lose),
          await receipts(win),
        ],
        [5, 0, 0, 1],
      );
    } finally {
      await a.query('ROLLBACK');
    }
  }));
test('the authorized company and its reviewed calendar are pinned at Hold', async () =>
  fixture(async ({ admin, a, call, assets, members }) => {
    const input = proposal(2, assets.slice(0, 3));
    const wrong = await call(a, 'three_hold', {
      ...input,
      companyId: company(3),
    }).catch((e: Error) => ({ refused: e.message }));
    assert.equal(
      await members(2),
      0,
      'another company accepted the prepared job',
    );
    assert.equal(wrong.refused, 'booking.endpointUnavailable');
    const shifted = structuredClone(input);
    shifted.members[0]!.reviewed.start = '2030-02-11T09:00:00-05:00';
    const result = await call(a, 'three_hold', shifted);
    assert.equal(await members(2), 0, 'an unreviewed instant was held');
    assert.equal(result.refused, 'booking.calendarChanged');
    const badRevision = {
      ...input,
      expectedOwnerRevision: 2,
      members: input.members.map((m) => ({ ...m, expectedOwnerRevision: 2 })),
    };
    assert.equal(
      (await call(a, 'three_hold', badRevision)).refused,
      'booking.staleOwnerRevision',
    );
    assert.equal(await members(2), 0);
    await admin.query(
      "INSERT INTO platform.business_calendar_versions(tenant_id,calendar_id,version,effective_from,time_zone,business_day_boundary) VALUES ($1,$2,2,'2029-01-01','America/New_York','00:00')",
      [tenant, calendar],
    );
    const staleCalendar = await call(a, 'three_hold', input);
    assert.equal(
      await members(2),
      0,
      'the previous calendar version was allowed to allocate resources',
    );
    assert.equal(staleCalendar.refused, 'booking.calendarChanged');
    input.calendar.version = 2;
    const held = await call(a, 'three_hold', input);
    assert.equal(held.members.length, 3);
    const pins = await admin.query<{
      id: string;
      version: number;
      slots: string[];
    }>(
      "SELECT calendar->>'id' AS id,(calendar->>'version')::int AS version,binding#>'{exactSet,slots}' AS slots FROM platform.booking_commitments WHERE group_id=$1",
      [held.groupId],
    );
    assert.equal(pins.rowCount, 3);
    assert.ok(
      pins.rows.every(
        (r) => r.id === calendar && r.version === 2 && r.slots.length === 3,
      ),
      'a booking lost its company calendar or declared slots',
    );
  }));
test('group revisions, receipt replay, cancellation and expiry use all members', async () =>
  fixture(async ({ admin, a, call, assets, members, receipts }) => {
    const input = proposal(2, assets.slice(0, 3)),
      key = randomUUID();
    const held = await call(a, 'three_hold', input, key);
    assert.equal(held.state, 'hold');
    const confirm = change(2, held, 'confirm'),
      stale = structuredClone(confirm);
    stale.members[1]!.bookingRevision = 9;
    assert.equal(
      (await call(a, 'three_confirm', stale)).refused,
      'booking.staleRevision',
    );
    const confirmed = await call(a, 'three_confirm', confirm);
    assert.deepEqual(
      confirmed.members.map((m) => [m.revision, m.state]),
      Array(3).fill([2, 'confirmed']),
    );
    assert.deepEqual(await call(a, 'three_hold', input, key), held);
    await assert.rejects(
      call(
        a,
        'three_hold',
        {
          ...input,
          expectedOwnerRevision: 3,
          members: input.members.map((m) => ({
            ...m,
            expectedOwnerRevision: 3,
          })),
        },
        key,
      ),
      /booking.requestKeyConflict/u,
    );
    const cancel = change(2, confirmed, 'cancel'),
      cancelKey = randomUUID();
    const cancelled = await call(a, 'three_cancel', cancel, cancelKey);
    assert.deepEqual(
      await call(a, 'three_cancel', cancel, cancelKey),
      cancelled,
    );
    assert.equal(await receipts(cancelKey), 1);
    assert.equal(await members(2), 3);
    const groups = await admin.query<{
      revision: number;
      n: number;
      receipts: number;
    }>(
      "SELECT revision,count(*)::int AS n,count(DISTINCT receipt_id)::int AS receipts FROM platform.booking_history WHERE after_fact->>'group_id'=$1 GROUP BY revision ORDER BY revision",
      [held.groupId],
    );
    assert.deepEqual(
      groups.rows,
      [1, 2, 3].map((revision) => ({ revision, n: 3, receipts: 1 })),
    );
    const due = await call(a, 'three_hold', input);
    await admin.query('UPDATE public.booking_test_clock SET instant=$1', [
      due.deadline,
    ]);
    await admin.query('SELECT platform.booking_sweep_due(16)');
    assert.deepEqual(
      (
        await admin.query(
          'SELECT state,revision FROM platform.booking_commitments WHERE group_id=$1',
          [due.groupId],
        )
      ).rows,
      Array(3).fill({ state: 'cancelled', revision: 2 }),
    );
  }));
test('a blocked member refuses the whole set', async () =>
  fixture(async ({ admin, a, call, assets, members }) => {
    const input = proposal(2, assets.slice(0, 3));
    await admin.query(
      "UPDATE north_star_module.test_booking_resources SET service_state='down' WHERE record_id=$1",
      [input.members[1]!.resourceId],
    );
    assert.equal(
      (await call(a, 'three_hold', input)).refused,
      'booking.resourceBlocked',
    );
    assert.equal(await members(2), 0);
  }));

test('a resource that lacks the required work qualification refuses the group', async () =>
  fixture(async ({ admin, a, call, assets, members }) => {
    const input = proposal(2, assets.slice(0, 3));
    await admin.query(
      "UPDATE north_star_module.test_booking_resources SET offered_value='west' WHERE record_id=$1",
      [input.members[1]!.resourceId],
    );
    assert.equal(
      (await call(a, 'three_hold', input)).refused,
      'booking.resourceIneligible',
    );
    assert.equal(await members(2), 0);
  }, true));

test('group detail withholds the resource identities after the resource read is revoked', async () =>
  fixture(async ({ admin, a, call, assets }) => {
    const held = await call(a, 'three_hold', proposal(2, assets.slice(0, 3)));
    assert.equal(held.members.length, 3);
    const read = async () =>
      (
        await a.query<{ detail: { bookings: { resourceId?: string }[] } }>(
          "SELECT platform.booking_owner_usage($1,1,'example.booking:query.usage',$2,'2030-02-11','2030-02-12',NULL,NULL,64) AS detail",
          [release, job(2)],
        )
      ).rows[0]!.detail.bookings;
    assert.deepEqual(
      (await read()).map((b) => b.resourceId).sort(),
      assets.slice(0, 3),
    );
    await admin.query(
      "UPDATE platform.current_policy_permission_grants SET revoked_at=statement_timestamp() WHERE tenant_id=$1 AND role_id=$2 AND permission_id='example.booking:permission.asset'",
      [tenant, uuid('role')],
    );
    assert.equal(
      (await read()).filter((b) => b.resourceId !== undefined).length,
      0,
      'a denied resource identity escaped through owner usage',
    );
  }));

test('a skipped or repeated civil hour must resolve to the endpoints the dispatcher reviewed', async () =>
  fixture(async ({ a, call, assets, members }) => {
    const input = proposal(2, assets.slice(0, 3));
    const position = input.members[0]!;
    Object.assign(position, {
      interval: {
        kind: 'time',
        start: '2030-03-10T02:30',
        end: '2030-03-10T03:45',
      },
      reviewed: { start: '2030-03-10T07:30:00Z', end: '2030-03-10T07:45:00Z' },
    });
    assert.equal(
      (await call(a, 'three_hold', input)).refused,
      'booking.unresolvedBoundary',
    );
    Object.assign(position, {
      interval: {
        kind: 'time',
        start: '2030-11-03T01:30',
        end: '2030-11-03T02:15',
      },
      reviewed: { start: '2030-11-03T06:30:00Z', end: '2030-11-03T07:15:00Z' },
    });
    assert.equal(
      (await call(a, 'three_hold', input)).refused,
      'booking.unresolvedBoundary',
    );
    assert.equal(await members(2), 0);
    Object.assign(position.interval, { startOffsetSeconds: -18000 });
    const held = await call(a, 'three_hold', input);
    assert.equal(
      new Date(
        held.members.find((m) => m.resourceId === position.resourceId)!.start,
      ).toISOString(),
      '2030-11-03T06:30:00.000Z',
    );
  }));

test('a completed member prevents cancellation of every still-confirmed position', async () =>
  fixture(async ({ a, admin, call, assets, receipts }) => {
    const hold = await call(a, 'set_hold', proposal(2, assets.slice(0, 5)));
    const confirmed = await call(a, 'set_confirm', change(2, hold, 'confirm'));
    await admin.query(
      "UPDATE public.booking_test_clock SET instant='2030-02-11T15:45Z'",
    );
    await admin.query('SELECT platform.booking_sweep_due(20)');
    const states = async () =>
      (
        await admin.query<{
          bookingId: string;
          revision: number;
          state: string;
        }>(
          'SELECT booking_id AS "bookingId",revision,state FROM platform.booking_commitments WHERE group_id=$1 ORDER BY slot_id',
          [hold.groupId],
        )
      ).rows;
    const before = await states();
    assert.ok(
      before.some((m) => m.state === 'completed') &&
        before.some((m) => m.state === 'confirmed'),
    );
    const cancel = change(2, confirmed, 'cancel'),
      key = randomUUID();
    cancel.members.forEach((m) => {
      m.bookingRevision = before.find(
        (current) => current.bookingId === m.bookingId,
      )!.revision;
    });
    const result = await call(a, 'set_cancel', cancel, key);
    assert.ok(result.refused);
    assert.deepEqual(await states(), before);
    assert.equal(await receipts(key), 0);
  }));

const SET_OP = /\.set_(?:hold|confirm|cancel)$/u;
const reviseSet = (edit: (booking: Op['booking']) => void) => (ops: Op[]) =>
  ops.map((o) => {
    if (SET_OP.test(o.operationId)) edit(o.booking);
    return o;
  });
const role6 = 'example.booking:slot.role_6';
const addSixthSlot = (ops: Op[]) => {
  for (const verb of ['hold', 'confirm', 'cancel']) {
    const fifth = ops.find((o) => o.operationId === op(verb + '_5'))!;
    ops.push({
      ...fifth,
      operationId: op(verb + '_6'),
      booking: {
        ...fifth.booking,
        slotId: role6,
        slotRevision: 'example.booking:revision.role_6',
      },
    });
  }
  return reviseSet((b) => {
    const verb = String(b.operation);
    b.slots = [...b.slots!, role6];
    b.memberOperations = [...(b.memberOperations as string[]), op(verb + '_6')];
    b.setRevision = 'example.booking:revision.repair_2';
  })(ops);
};
test('a release that revises the set keeps Confirm and Cancel on the set pinned at Hold', async () =>
  fixture(async ({ admin, a, call, assets, receipts, activate }) => {
    const states = async (groupId: string) =>
      (
        await admin.query<{ state: string }>(
          'SELECT state FROM platform.booking_commitments WHERE group_id=$1 ORDER BY slot_id',
          [groupId],
        )
      ).rows.map((r) => r.state);
    const confirmA = await call(
      a,
      'set_confirm',
      change(
        2,
        await call(a, 'set_hold', proposal(2, assets.slice(0, 5))),
        'confirm',
      ),
    );
    const heldB = await call(a, 'set_hold', proposal(4, assets.slice(5, 10)));
    const confirmC = await call(
      a,
      'set_confirm',
      change(
        6,
        await call(a, 'set_hold', proposal(6, assets.slice(10, 15))),
        'confirm',
      ),
    );
    assert.deepEqual(
      [confirmA.state, heldB.state, confirmC.state],
      ['confirmed', 'hold', 'confirmed'],
    );
    // A sixth slot and a new set revision.
    await activate(addSixthSlot);
    const confirmB = await call(a, 'set_confirm', change(4, heldB, 'confirm'));
    assert.equal(confirmB.refused, undefined, JSON.stringify(confirmB));
    assert.deepEqual(await states(heldB.groupId), Array(5).fill('confirmed'));
    const cancelKey = randomUUID();
    const cancelledA = await call(
      a,
      'set_cancel',
      change(2, confirmA, 'cancel'),
      cancelKey,
    );
    assert.equal(cancelledA.refused, undefined, JSON.stringify(cancelledA));
    assert.deepEqual(
      await states(confirmA.groupId),
      Array(5).fill('cancelled'),
      'a release that added a slot stranded the confirmed set',
    );
    assert.equal(await receipts(cancelKey), 1);
    // Only the set revision is renamed, relative to the pin.
    await activate(
      reviseSet((b) => {
        b.slots = b.slots!.filter((s) => s !== role6);
        b.memberOperations = (b.memberOperations as string[]).filter(
          (id) => !id.endsWith('_6'),
        );
        b.setRevision = 'example.booking:revision.repair_3';
      }),
    );
    const renameKey = randomUUID();
    const cancelledC = await call(
      a,
      'set_cancel',
      change(6, confirmC, 'cancel'),
      renameKey,
    );
    assert.equal(cancelledC.refused, undefined, JSON.stringify(cancelledC));
    assert.deepEqual(
      await states(confirmC.groupId),
      Array(5).fill('cancelled'),
    );
    assert.equal(await receipts(renameKey), 1);
    // Another set over the same job and slots may not move this group.
    await activate(
      reviseSet((b) => {
        b.setId = 'example.booking:set.other';
      }),
      true,
    );
    const otherKey = randomUUID();
    const other = await call(
      a,
      'set_cancel',
      change(4, confirmB, 'cancel'),
      otherKey,
    );
    assert.deepEqual(
      await states(heldB.groupId),
      Array(5).fill('confirmed'),
      'another set moved the group pinned at Hold',
    );
    assert.equal(other.refused, 'booking.setRevisionChanged');
    assert.equal(await receipts(otherKey), 0);
    // A loose kit Cancel over the same member operations carries no set pin.
    await activate((ops) => {
      const setCancel = ops.find((o) => o.operationId === op('set_cancel'))!;
      const kit = { ...setCancel.booking } as Record<string, unknown>;
      for (const key of ['setId', 'setRevision', 'slots']) delete kit[key];
      return [
        ...ops,
        {
          ...setCancel,
          operationId: op('loose_cancel'),
          booking: { ...kit, bindingVersion: 'booking.kit/v1' },
        },
      ];
    });
    const looseKey = randomUUID();
    const loose = await call(
      a,
      'loose_cancel',
      change(4, confirmB, 'cancel'),
      looseKey,
    );
    assert.equal(loose.refused, 'booking.setRevisionChanged');
    assert.deepEqual(
      await states(heldB.groupId),
      Array(5).fill('confirmed'),
      'a loose kit Cancel moved a group pinned to an exact set',
    );
    assert.equal(await receipts(looseKey), 0);
  }));
test('a swapped set member shows only its replacement', async () =>
  fixture(async ({ a, call, assets, receipts }) => {
    const held = await call(a, 'set_hold', proposal(2, assets.slice(0, 5)));
    const confirmed = await call(a, 'set_confirm', change(2, held, 'confirm'));
    const truck = confirmed.members.find((m) => m.slotId.endsWith('role_5'))!;
    assert.equal(truck.resourceId, assets[4]);
    const replacement = assets[20]!;
    const swapped = await call(a, 'swap_5', {
      recordId: job(2),
      expectedOwnerRevision: 1,
      bookingId: truck.bookingId,
      expectedRevision: truck.revision,
      replacementResourceId: replacement,
    });
    assert.equal(swapped.refused, undefined, JSON.stringify(swapped));
    const usage = (
      await a.query<{
        detail: { bookings: { resourceId?: string; terms?: unknown }[] };
      }>(
        "SELECT platform.booking_owner_usage($1,$2,'example.booking:query.usage',$3,'2030-02-11','2030-02-12',NULL,NULL,64) AS detail",
        [
          (
            await a.query<{ r: string; f: number }>(
              'SELECT release_id AS r FROM platform.active_release_pointers LIMIT 1',
            )
          ).rows[0]!.r,
          1,
          job(2),
        ],
      )
    ).rows[0]!.detail.bookings;
    assert.deepEqual(
      usage.map((b) => b.resourceId).sort(),
      [...assets.slice(0, 4), replacement].sort(),
      'the usage read still names the swapped-out resource',
    );
    // History keeps the earlier revisions under the swapped-out resource's own grant.
    const current = usage.map((row) => ({ ...row, terms: undefined }));
    assert.ok(
      !JSON.stringify(current).includes(assets[4]!),
      'the current terms still name the swapped-out resource',
    );
    const cancel = change(2, confirmed, 'cancel'),
      key = randomUUID();
    cancel.members.find(
      (m) => m.bookingId === truck.bookingId,
    )!.bookingRevision = truck.revision + 1;
    const cancelled = await call(a, 'set_cancel', cancel, key);
    assert.equal(cancelled.refused, undefined, JSON.stringify(cancelled));
    assert.deepEqual(
      cancelled.members.map((m) => m.state),
      Array(5).fill('cancelled'),
    );
    assert.equal(
      cancelled.members.find((m) => m.bookingId === truck.bookingId)!
        .resourceId,
      replacement,
    );
    assert.equal(await receipts(key), 1);
  }));
test('an exact replay follows the current permission grant', async () =>
  fixture(async ({ admin, a, call, assets, receipts, readPolicy }) => {
    const input = proposal(2, assets.slice(0, 5)),
      key = randomUUID();
    const held = await call(a, 'set_hold', input, key);
    assert.equal(held.state, 'hold');
    assert.deepEqual(await call(a, 'set_hold', input, key), held);
    await admin.query(
      "UPDATE platform.current_policy_permission_grants SET revoked_at=statement_timestamp() WHERE tenant_id=$1 AND permission_id='example.booking:permission.hold_unit'",
      [tenant],
    );
    const replay = await call(
      a,
      'set_hold',
      input,
      key,
      await readPolicy(),
    ).catch((e: Error) => ({ refused: e.message }) as Partial<Result>);
    assert.notDeepEqual(
      replay,
      held,
      'a replay returned the receipt after its permission was revoked',
    );
    assert.equal(replay.refused, 'booking.endpointUnavailable');
    assert.equal(await receipts(key), 1);
  }));
