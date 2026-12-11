// postgres-suite: postgres-64 (estimate 90 s)
/**
 * SCHED-2a (docs/design-notes/SCHEDULER-SHARED.md §3, §5; design read amendments
 * 13, 16, 23, 25; migration 0141): the schedule store. One migrated database;
 * every test declares its own tenant and runs the worker over its own scopes only.
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test, { after, before } from 'node:test';
import pg from 'pg';

import { AuthenticatedRequestEntryAdapter } from '../../packages/runtime/src/request-context.js';
import {
  runSchedulePass,
  scheduledWorkBanner,
  scheduleRecurrenceFrom,
  SCHEDULES_NOT_RUNNING,
  type ScheduleKindHandler,
  type ScheduleScope,
  type ScheduleWorkPort,
} from '../../packages/runtime/src/schedule-work.js';
import {
  loadMigrations,
  runMigrations,
} from '../../packages/postgres-provider/src/migrations.js';
import {
  PostgresSchedules,
  postgresScheduleWorkPort,
} from '../../packages/postgres-provider/src/schedules.js';
import { withTrustedRequestTransaction } from '../../packages/postgres-provider/src/request-context.js';
import { seedBusinessCalendar } from '../helpers/business-calendar-seed.js';
import {
  type EphemeralPostgres,
  withEphemeralPostgres,
} from '../helpers/postgres.js';
import {
  dailyAtRecurrence,
  installTestEffects,
  TEST_RECORD_KIND,
  testRecordKind,
} from '../helpers/schedule-test-kind.js';

let database: Promise<
  EphemeralPostgres & { runtime: pg.Pool; worker: pg.Pool }
>;
let finish: () => void = () => undefined;
let finished: Promise<void> = Promise.resolve();
before(() => {
  database = new Promise((resolve, reject) => {
    finished = withEphemeralPostgres('schedule-store', async (opened) => {
      const client = await opened.pool.connect();
      try {
        await runMigrations(client, await loadMigrations('db/migrations'));
      } finally {
        client.release();
      }
      await installTestEffects(opened.pool);
      const runtime = new pg.Pool({
        ...opened.connection,
        user: 'north_star_runtime',
      });
      const worker = new pg.Pool({
        ...opened.connection,
        user: 'north_star_workflow_worker',
      });
      resolve({ ...opened, runtime, worker });
      await new Promise<void>((done) => {
        finish = done;
      });
      await Promise.all([runtime.end(), worker.end()]);
    }).catch(reject);
  });
});
after(async () => {
  finish();
  await finished;
});

const recurrence = scheduleRecurrenceFrom(
  dailyAtRecurrence,
  (date) => date.getTime(),
  (instant) => new Date(instant),
);
const MINUTE = 60_000;

/** A tenant, an environment and staff with live memberships (null company: all companies). */
async function world(
  timeZone: string | null = 'America/Toronto',
  ids: { principal?: string; company?: string } = {},
) {
  const { pool: admin, runtime, worker } = await database;
  const tenantId = randomUUID(),
    environmentId = randomUUID(),
    role = randomUUID();
  const west = ids.company ?? randomUUID(),
    east = randomUUID();
  await admin.query('INSERT INTO platform.tenants(id,slug) VALUES ($1,$2)', [
    tenantId,
    'sched-' + tenantId,
  ]);
  await admin.query(
    "INSERT INTO platform.environments(tenant_id,id,slug) VALUES ($1,$2,'demo')",
    [tenantId, environmentId],
  );
  await admin.query(
    "INSERT INTO platform.current_policy_roles(tenant_id,environment_id,role_id,role_key) VALUES ($1,$2,$3,'books')",
    [tenantId, environmentId, role],
  );
  if (timeZone) await seedBusinessCalendar(admin, { tenantId, timeZone });
  const staff = async (companies: readonly (string | null)[], id?: string) => {
    const principalId = id ?? randomUUID();
    await admin.query(
      `INSERT INTO platform.staff_accounts(tenant_id,environment_id,principal_id,user_handle,display_name,recovery_contact,status)
       VALUES ($1,$2,$3::uuid,sha256(convert_to($1::uuid::text||$3::uuid::text,'UTF8')),'Staff','local','active')`,
      [tenantId, environmentId, principalId],
    );
    for (const company of companies)
      await admin.query(
        `INSERT INTO platform.current_policy_memberships(tenant_id,environment_id,role_id,principal_id,membership_id,legal_entity_id)
         VALUES ($1,$2,$3,$4,gen_random_uuid(),$5)`,
        [tenantId, environmentId, role, principalId, company],
      );
    return new AuthenticatedRequestEntryAdapter(async () => ({
      tenantId,
      environmentId,
      principalId,
    })).enter({});
  };
  const owner = await staff([west], ids.principal);
  const scope: ScheduleScope = { tenantId, environmentId };
  const port = postgresScheduleWorkPort(worker);
  /** The worker port, over this test's scope only. */
  const scoped: ScheduleWorkPort = {
    scopes: async () => [scope],
    claim: (s, at, decide) => port.claim(s, at, decide),
    finish: (o, outcome) => port.finish(o, outcome),
  };
  const schedules = new PostgresSchedules(runtime, recurrence, [
    TEST_RECORD_KIND,
  ]);
  const pass = (
    at: Date,
    kinds: ScheduleKindHandler[] = [testRecordKind(admin)],
  ) => runSchedulePass(scoped, { kinds, recurrence, clock: () => at });
  const row = async (id: string) =>
    (
      await admin.query<{
        state: string;
        next_key: string | null;
        next_due_at: Date | null;
        armed_at: Date;
        revision: number;
      }>(
        'SELECT state, next_key::text AS next_key, next_due_at, armed_at, revision FROM platform.schedules WHERE schedule_id=$1',
        [id],
      )
    ).rows[0]!;
  const occurrences = async (id: string) =>
    (
      await admin.query<{
        occurrence_key: string;
        state: string;
        attempts: number;
        outcome: Record<string, unknown> | null;
      }>(
        'SELECT occurrence_key::text AS occurrence_key, state, attempts, outcome FROM platform.schedule_occurrences WHERE schedule_id=$1 ORDER BY occurrence_key',
        [id],
      )
    ).rows;
  const effects = async (id: string) =>
    Number(
      (
        await admin.query(
          'SELECT count(*) AS n FROM public.schedule_test_effects WHERE schedule_id=$1',
          [id],
        )
      ).rows[0]!.n,
    );
  /** Save a daily schedule as the owner, then move it as if time had passed. */
  const savedDue = async (dueAgoMinutes: number, company = west) => {
    const id = randomUUID();
    await schedules.save(owner, {
      companyId: company,
      scheduleId: id,
      kind: TEST_RECORD_KIND,
      rule: { at: '08:00', start: '2026-01-01' },
      payload: {},
      expectedRevision: 0,
    });
    // Today's date as the key: the occurrence after it (tomorrow 08:00 Toronto)
    // is never due at a clock at or before now.
    const dueAt = new Date(Date.now() - dueAgoMinutes * MINUTE);
    const key = new Date().toISOString().slice(0, 10);
    await admin.query(
      "UPDATE platform.schedules SET next_key=$3::date, next_due_at=$2, armed_at=$2::timestamptz - interval '1 day' WHERE schedule_id=$1",
      [id, dueAt, key],
    );
    return { id, dueAt, key };
  };
  return {
    admin,
    runtime,
    worker,
    tenantId,
    environmentId,
    west,
    east,
    owner,
    staff,
    scope,
    port,
    schedules,
    pass,
    row,
    occurrences,
    effects,
    savedDue,
  };
}

test('a saved schedule is armed after its save and creates nothing until a pass (S2, amendment 23)', async () => {
  const w = await world();
  const id = randomUUID();
  const revision = await w.schedules.save(w.owner, {
    companyId: w.west,
    scheduleId: id,
    kind: TEST_RECORD_KIND,
    rule: { at: '08:00', start: '2026-01-01' },
    payload: { note: 'rent' },
    expectedRevision: 0,
  });
  assert.equal(revision, 1);
  const saved = await w.row(id);
  assert.equal(saved.state, 'active');
  assert.ok(
    saved.next_due_at! > saved.armed_at,
    'a past start fired a backlog: the first occurrence is not after the save',
  );
  // Time passes with scheduled work off: nothing is created.
  await w.admin.query(
    "UPDATE platform.schedules SET next_due_at=clock_timestamp()-interval '1 hour', armed_at=clock_timestamp()-interval '2 days' WHERE schedule_id=$1",
    [id],
  );
  assert.deepEqual(await w.occurrences(id), []);
  assert.equal(
    scheduledWorkBanner({ schedulerOn: false, scheduleWorkRegistered: false }),
    SCHEDULES_NOT_RUNNING,
  );
  assert.equal(
    scheduledWorkBanner({ schedulerOn: true, scheduleWorkRegistered: false }),
    SCHEDULES_NOT_RUNNING,
  );
  const report = await w.pass(new Date());
  assert.equal(report.finished, 1);
  assert.deepEqual(
    (await w.occurrences(id)).map((o) => o.state),
    ['done'],
  );
  assert.deepEqual(
    (await w.schedules.list(w.owner, w.west)).map((s) => s.scheduleId),
    [id],
  );
});

test('a re-saved wall time on a fired civil date adds no second occurrence (C1)', async () => {
  const w = await world();
  const { id, dueAt, key } = await w.savedDue(60);
  await w.pass(dueAt);
  assert.equal(await w.effects(id), 1);
  // The owner moves the time later on the day that already fired: the
  // recurrence offers that civil date again, later the same day.
  await w.admin.query(
    "UPDATE platform.schedules SET next_key=$3::date, next_due_at=$2::timestamptz + interval '30 minutes' WHERE schedule_id=$1",
    [id, dueAt, key],
  );
  await w.pass(new Date(dueAt.getTime() + 30 * MINUTE));
  const fired = await w.occurrences(id);
  assert.equal(
    fired.length,
    1,
    'C1 a civil date fired twice: ' + JSON.stringify(fired),
  );
  assert.equal(await w.effects(id), 1, 'C1 a civil date made a second effect');
  assert.ok((await w.row(id)).next_key! > key);
});

test('a reclaim after a crash finds the effect it already made (C2)', async () => {
  const w = await world();
  const { id, dueAt, key } = await w.savedDue(60);
  const kind = testRecordKind(w.admin, new Set([id + '@' + key]));
  await assert.rejects(w.pass(dueAt, [kind]), /Schedule pass failed/u);
  assert.deepEqual(
    (await w.occurrences(id)).map((o) => [o.state, o.attempts]),
    [['claimed', 1]],
  );
  await w.pass(new Date(dueAt.getTime() + MINUTE), [kind]);
  assert.equal((await w.occurrences(id))[0]!.state, 'claimed', 'lease held');
  await w.pass(new Date(dueAt.getTime() + 6 * MINUTE), [kind]);
  const [occurrence] = await w.occurrences(id);
  assert.deepEqual([occurrence!.state, occurrence!.attempts], ['done', 2]);
  assert.equal(
    await w.effects(id),
    1,
    'C2 a reclaimed occurrence repeated its effect',
  );
});

test('only the current lease token finishes an occurrence (amendment 13)', async () => {
  const w = await world();
  const { id, dueAt } = await w.savedDue(60);
  const next = (o: { occurrenceKey: string }) => {
    const day = Date.parse(o.occurrenceKey) + 86_400_000;
    return {
      next: {
        key: new Date(day).toISOString().slice(0, 10),
        dueAt: new Date(day + 86_400_000),
      },
    };
  };
  const [first] = await w.port.claim(w.scope, dueAt, next);
  assert.equal(first!.scheduleId, id);
  const [second] = await w.port.claim(
    w.scope,
    new Date(dueAt.getTime() + 6 * MINUTE),
    next,
  );
  assert.equal(second!.occurrenceKey, first!.occurrenceKey);
  assert.notEqual(second!.leaseToken, first!.leaseToken);
  assert.equal(
    await w.port.finish(first!, { state: 'done', outcome: {} }),
    false,
    'amendment 13 a stale claimer finished after a reclaim',
  );
  assert.equal(
    await w.port.finish(second!, { state: 'done', outcome: {} }),
    true,
  );
  assert.equal(
    await w.port.finish(second!, { state: 'failed', outcome: {} }),
    false,
  );
});

test('nothing is claimed one second before its due instant (S2, amendment 13)', async () => {
  const w = await world();
  const { id, dueAt } = await w.savedDue(60);
  await w.pass(new Date(dueAt.getTime() - 1000));
  assert.deepEqual(
    await w.occurrences(id),
    [],
    'S2 an occurrence was claimed before its due instant',
  );
  await w.pass(dueAt);
  assert.deepEqual(
    (await w.occurrences(id)).map((o) => o.state),
    ['done'],
  );
});

test("the worker never claims another tenant's occurrence (tenant wall)", async () => {
  const a = await world();
  const b = await world();
  const { id, dueAt, key } = await b.savedDue(60);
  const crash = testRecordKind(b.admin, new Set([id + '@' + key]));
  await assert.rejects(b.pass(dueAt, [crash]));
  // B's lease has expired; A's scope still sees nothing of B's, fresh or reclaimable.
  const seen = await a.port.claim(
    a.scope,
    new Date(dueAt.getTime() + 10 * MINUTE),
    () => ({ next: null, unarmed: null }),
  );
  assert.deepEqual(
    seen.map((o) => o.scheduleId),
    [],
    "tenant wall: the worker claimed another tenant's occurrence",
  );
  assert.deepEqual(
    (await b.occurrences(id)).map((o) => o.attempts),
    [1],
  );
});

test('a person saves only in a company of their live membership (company wall)', async () => {
  const w = await world();
  // The definer itself, not only the service's calendar read before it.
  const saved = await withTrustedRequestTransaction(
    w.runtime,
    w.owner,
    (client) =>
      client.query(
        "SELECT platform.schedule_save($1,$2,'test.record','{}','{}',0,'2099-01-01',$3,NULL)",
        [w.east, randomUUID(), new Date('2099-01-01T13:00:00Z')],
      ),
  ).then(
    () => 'saved',
    (error: Error) => error.message,
  );
  assert.match(
    saved,
    /schedule\.unavailable/u,
    'company wall: a schedule was saved in a company the person is not a member of',
  );
  await assert.rejects(
    w.schedules.save(w.owner, {
      companyId: w.east,
      scheduleId: randomUUID(),
      kind: TEST_RECORD_KIND,
      rule: { at: '08:00', start: '2026-01-01' },
      payload: {},
      expectedRevision: 0,
    }),
    /schedule\.unavailable/u,
  );
  // A schedule of one company is never revised or re-created under another.
  const both = await w.staff([null]);
  const id = randomUUID();
  const input = {
    companyId: w.west,
    scheduleId: id,
    kind: TEST_RECORD_KIND,
    rule: { at: '08:00', start: '2026-01-01' },
    payload: {},
    expectedRevision: 0,
  };
  await w.schedules.save(both, input);
  await assert.rejects(
    w.schedules.save(both, {
      ...input,
      companyId: w.east,
      expectedRevision: 1,
    }),
    /schedule\.conflict|schedule\.unavailable/u,
  );
  await assert.rejects(
    w.schedules.save(both, { ...input, companyId: w.east }),
    /schedule\.unavailable/u,
  );
  // Someone else's schedule is not theirs to revise.
  await assert.rejects(
    w.schedules.save(w.owner, { ...input, expectedRevision: 1 }),
    /schedule\.unavailable/u,
  );
  assert.equal(
    await w.schedules.save(both, { ...input, expectedRevision: 1 }),
    2,
  );
});

test("a person's schedule list is one company's (company wall)", async () => {
  const w = await world();
  const both = await w.staff([null]);
  const save = (companyId: string) =>
    w.schedules.save(both, {
      companyId,
      scheduleId: randomUUID(),
      kind: TEST_RECORD_KIND,
      rule: { at: '08:00', start: '2026-01-01' },
      payload: {},
      expectedRevision: 0,
    });
  await save(w.west);
  await save(w.east);
  const listed = await w.schedules.list(both, w.west);
  assert.equal(
    listed.length,
    1,
    "company wall: one company's list shows another company's schedules",
  );
  assert.deepEqual(await w.schedules.list(w.owner, w.west), []);
});

test("a person's schedule list is one tenant's (tenant wall)", async () => {
  const a = await world();
  const principal = randomUUID();
  const b = await world('America/Toronto', { principal, company: a.west });
  const twin = await a.staff([a.west], principal);
  await b.schedules.save(b.owner, {
    companyId: a.west,
    scheduleId: randomUUID(),
    kind: TEST_RECORD_KIND,
    rule: { at: '08:00', start: '2026-01-01' },
    payload: {},
    expectedRevision: 0,
  });
  assert.deepEqual(
    await a.schedules.list(twin, a.west),
    [],
    "tenant wall: one tenant's list shows another tenant's schedules",
  );
  assert.equal((await b.schedules.list(b.owner, a.west)).length, 1);
});

test('the stored key and instant are exactly what TypeScript computed across DST (amendment 16)', async () => {
  const w = await world('America/Toronto');
  const cases = [
    ['01:30', '2027-11-07', '2027-11-07T05:30:00.000Z'], // fold: the earlier instant (EDT)
    ['02:30', '2027-03-14', '2027-03-14T07:00:00.000Z'], // gap: the first valid instant (03:00 EDT)
  ] as const;
  for (const [at, start, instant] of cases) {
    const id = randomUUID();
    await w.schedules.save(w.owner, {
      companyId: w.west,
      scheduleId: id,
      kind: TEST_RECORD_KIND,
      rule: { at, start },
      payload: {},
      expectedRevision: 0,
    });
    const client = await w.admin.connect();
    try {
      await client.query("SET TimeZone='Pacific/Kiritimati'");
      const row = (
        await client.query<{ next_key: string; next_due_at: Date }>(
          'SELECT next_key::text AS next_key, next_due_at FROM platform.schedules WHERE schedule_id=$1',
          [id],
        )
      ).rows[0]!;
      assert.deepEqual(
        [row.next_key, row.next_due_at.toISOString()],
        [start, instant],
      );
    } finally {
      client.release();
    }
  }
});

test('no calendar suspends; an unknown kind fails visibly; finished is final; no delete path', async () => {
  const none = await world(null);
  const id = randomUUID();
  await none.schedules.save(none.owner, {
    companyId: none.west,
    scheduleId: id,
    kind: TEST_RECORD_KIND,
    rule: { at: '08:00', start: '2026-01-01' },
    payload: {},
    expectedRevision: 0,
  });
  assert.equal((await none.row(id)).state, 'suspended');
  await assert.rejects(
    none.schedules.save(none.owner, {
      companyId: none.west,
      scheduleId: randomUUID(),
      kind: 'report.deliver',
      rule: { at: '08:00', start: '2026-01-01' },
      payload: {},
      expectedRevision: 0,
    }),
    /schedule\.kindUnknown/u,
  );

  const w = await world();
  const due = await w.savedDue(60);
  await w.pass(due.dueAt, []);
  const [failed] = await w.occurrences(due.id);
  assert.deepEqual(
    [failed!.state, failed!.outcome],
    ['failed', { reason: 'kind.unknown' }],
  );
  await assert.rejects(
    w.admin.query(
      "UPDATE platform.schedule_occurrences SET state='done' WHERE schedule_id=$1",
      [due.id],
    ),
    /schedule\.occurrenceFinal/u,
  );
  await assert.rejects(
    w.admin.query('DELETE FROM platform.schedules WHERE schedule_id=$1', [
      due.id,
    ]),
    /schedule\.deleteRefused/u,
  );
  await assert.rejects(
    w.admin.query(
      'UPDATE platform.schedules SET company_id=gen_random_uuid() WHERE schedule_id=$1',
      [due.id],
    ),
    /schedule\.identityFixed|foreign key/u,
  );
  await assert.rejects(
    w.runtime.query('SELECT * FROM platform.schedules'),
    /permission denied/u,
  );
  await assert.rejects(
    w.worker.query('SELECT * FROM platform.schedule_occurrences'),
    /permission denied/u,
  );
  await assert.rejects(
    w.worker.query(
      "SELECT platform.schedule_save(gen_random_uuid(),gen_random_uuid(),'test.record','{}','{}',0,NULL,NULL,NULL)",
    ),
    /permission denied/u,
  );
});
