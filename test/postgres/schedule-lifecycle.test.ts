// postgres-suite: postgres-68 (estimate 60 s)
/**
 * SCHED-2b (docs/design-notes/SCHEDULER-SHARED.md §5, §6; design read amendments
 * 14, 15, 24, 31; SCHED-2a confirm item 13; migration 0149): pause, resume, end,
 * catch-up, the switch-on bound and retry. One migrated database; every test
 * declares its own tenant and runs the worker over its own scope only. Time
 * passing is simulated by moving a schedule's stored next occurrence back, and
 * each pass decides at an injected instant (the claim can only hold back).
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test, { after, before } from 'node:test';
import pg from 'pg';

import { localWallInstant } from '../../packages/canonical-model/src/workflow-schedule.js';
import {
  loadMigrations,
  runMigrations,
} from '../../packages/postgres-provider/src/migrations.js';
import {
  PostgresSchedules,
  postgresScheduleWorkPort,
} from '../../packages/postgres-provider/src/schedules.js';
import { withWorkflowTransaction } from '../../packages/postgres-provider/src/workflow-consumer.js';
import { AuthenticatedRequestEntryAdapter } from '../../packages/runtime/src/request-context.js';
import {
  runSchedulePass,
  scheduleCatchUp,
  scheduleMissedWords,
  scheduleRecurrenceFrom,
  type ScheduleKindHandler,
  type ScheduleKindPolicy,
  type ScheduleScope,
  type ScheduleRecurrence,
  type ScheduleWorkPort,
} from '../../packages/runtime/src/schedule-work.js';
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
    finished = withEphemeralPostgres('schedule-lifecycle', async (opened) => {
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
const DAY = 86_400_000;
const ZONE = 'America/Toronto';
const keyOf = (ms: number) => new Date(ms).toISOString().slice(0, 10);
/** The civil date `days` before today (UTC date of the real clock). */
const today = Date.now();
const daysAgo = (days: number) => keyOf(today - days * DAY);
/** When the test rule (daily 08:00, company zone) is due on a civil date. */
const dueOf = (key: string) =>
  new Date(localWallInstant(Date.parse(key + 'T08:00:00Z'), ZONE));
const EACH: ScheduleKindPolicy = { id: TEST_RECORD_KIND, catchUp: 'each' };

async function world(
  kinds: readonly (string | ScheduleKindPolicy)[] = [EACH],
  decide: ScheduleRecurrence = recurrence,
) {
  const { pool: admin, runtime, worker, connection } = await database;
  const tenantId = randomUUID(),
    environmentId = randomUUID(),
    role = randomUUID(),
    company = randomUUID();
  await admin.query('INSERT INTO platform.tenants(id,slug) VALUES ($1,$2)', [
    tenantId,
    'sched2b-' + tenantId,
  ]);
  await admin.query(
    "INSERT INTO platform.environments(tenant_id,id,slug) VALUES ($1,$2,'demo')",
    [tenantId, environmentId],
  );
  await admin.query(
    "INSERT INTO platform.current_policy_roles(tenant_id,environment_id,role_id,role_key) VALUES ($1,$2,$3,'books')",
    [tenantId, environmentId, role],
  );
  await seedBusinessCalendar(admin, { tenantId, timeZone: ZONE });
  const staff = async () => {
    const principalId = randomUUID();
    await admin.query(
      `INSERT INTO platform.staff_accounts(tenant_id,environment_id,principal_id,user_handle,display_name,recovery_contact,status)
       VALUES ($1,$2,$3::uuid,sha256(convert_to($1::uuid::text||$3::uuid::text,'UTF8')),'Staff','local','active')`,
      [tenantId, environmentId, principalId],
    );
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
  const owner = await staff();
  const scope: ScheduleScope = { tenantId, environmentId };
  const scopedPort = (pool: pg.Pool): ScheduleWorkPort => {
    const port = postgresScheduleWorkPort(pool);
    return {
      scopes: async () => [scope],
      claim: (s, at, decide) => port.claim(s, at, decide),
      finish: (o, outcome) => port.finish(o, outcome),
    };
  };
  const port = scopedPort(worker);
  const schedules = new PostgresSchedules(runtime, decide, kinds);
  const pass = (
    at: Date,
    handlers: ScheduleKindHandler[] = [testRecordKind(admin)],
    through: ScheduleWorkPort = port,
  ) =>
    runSchedulePass(through, {
      kinds: handlers,
      recurrence: decide,
      clock: () => at,
    });
  const save = async (rule = { at: '08:00', start: '2026-01-01' }) => {
    const id = randomUUID();
    await schedules.save(owner, {
      companyId: company,
      scheduleId: id,
      kind: TEST_RECORD_KIND,
      rule,
      payload: {},
      expectedRevision: 0,
    });
    return id;
  };
  /** As if the schedule had been saved long ago and its next date is `days` back. */
  const backdate = async (id: string, days: number) => {
    const key = daysAgo(days);
    await admin.query(
      "UPDATE platform.schedules SET next_key=$2::date, next_due_at=$3, armed_at=$3::timestamptz - interval '1 hour' WHERE schedule_id=$1",
      [id, key, dueOf(key)],
    );
    return key;
  };
  const schedule = async (id: string) =>
    (
      await admin.query<{
        state: string;
        suspended_reason: string | null;
        suspended_code: string | null;
        next_key: string | null;
        next_due_at: Date | null;
        armed_at: Date;
      }>(
        'SELECT state, suspended_reason, suspended_code, next_key::text AS next_key, next_due_at, armed_at FROM platform.schedules WHERE schedule_id=$1',
        [id],
      )
    ).rows[0]!;
  const occurrences = async (id: string) =>
    (
      await admin.query<{
        occurrence_key: string;
        state: string;
        skip_reason: string | null;
        retries: number;
      }>(
        'SELECT occurrence_key::text AS occurrence_key, state, skip_reason, retries FROM platform.schedule_occurrences WHERE schedule_id=$1 ORDER BY occurrence_key',
        [id],
      )
    ).rows;
  const effects = async (id: string) =>
    (
      await admin.query<{ occurrence_key: string }>(
        'SELECT occurrence_key::text AS occurrence_key FROM public.schedule_test_effects WHERE schedule_id=$1 ORDER BY created_at, occurrence_key',
        [id],
      )
    ).rows.map((row) => row.occurrence_key);
  return {
    admin,
    worker,
    connection,
    company,
    owner,
    staff,
    scope,
    port,
    scopedPort,
    schedules,
    pass,
    save,
    backdate,
    schedule,
    occurrences,
    effects,
  };
}

test('a paused schedule never fires (pause)', async () => {
  const w = await world();
  const id = await w.save();
  await w.schedules.pause(w.owner, w.company, id);
  const key = await w.backdate(id, 3);
  const at = new Date(dueOf(key).getTime() + MINUTE);
  // The claim definer itself: a paused schedule's next occurrence is not claimed.
  const claimed = await withWorkflowTransaction(
    w.worker,
    { tenant_id: w.scope.tenantId, environment_id: w.scope.environmentId },
    (client) =>
      client.query(
        'SELECT schedule_id FROM platform.schedule_claim_due(10, $1)',
        [at],
      ),
  );
  assert.deepEqual(
    claimed.rows,
    [],
    "paused: a paused schedule's occurrence was claimed",
  );
  await w.pass(at);
  assert.deepEqual(await w.effects(id), [], 'paused: a paused schedule fired');
  assert.deepEqual(await w.occurrences(id), []);
  // A paused schedule is not revised (a save would re-arm it unrecorded).
  await assert.rejects(
    w.schedules.save(w.owner, {
      companyId: w.company,
      scheduleId: id,
      kind: TEST_RECORD_KIND,
      rule: { at: '09:00', start: '2026-01-01' },
      payload: {},
      expectedRevision: 1,
    }),
    /schedule\.paused/u,
  );
});

test('resuming fires none of the dates that fell while paused; each is recorded skipped (C11)', async () => {
  const w = await world();
  const id = await w.save();
  await w.schedules.pause(w.owner, w.company, id);
  const first = await w.backdate(id, 4);
  await w.schedules.resume(w.owner, w.company, id);
  const resumed = await w.schedule(id);
  assert.equal(resumed.state, 'active');
  assert.ok(resumed.next_due_at! > resumed.armed_at);
  await w.pass(new Date());
  assert.deepEqual(
    await w.effects(id),
    [],
    'C11 resume fired the paused backlog',
  );
  const skipped = await w.occurrences(id);
  assert.ok(skipped.length >= 4, JSON.stringify(skipped));
  assert.equal(skipped[0]!.occurrence_key, first);
  assert.ok(
    skipped.every((o) => o.state === 'skipped' && o.skip_reason === 'paused'),
  );
  assert.deepEqual(
    scheduleMissedWords(
      skipped.map((o) => ({ state: o.state, skipReason: o.skip_reason })),
    ),
    [
      `${String(skipped.length)} runs did not run while this schedule was paused.`,
    ],
  );
  const history = await w.schedules.history(w.owner, w.company, id);
  assert.deepEqual(
    history.map((a) => a.actorPrincipalId),
    [w.owner.principalId, w.owner.principalId],
  );
  assert.deepEqual(
    history.map((a) => [a.action, a.previousState, a.skipped]),
    [
      ['resume', 'paused', skipped.length],
      ['pause', 'active', 0],
    ],
  );
});

test('a claim whose lease expires after its schedule is paused is skipped, never run again', async () => {
  const w = await world();
  const id = await w.save();
  const key = await w.backdate(id, 1);
  let runs = 0;
  const crashing: ScheduleKindHandler = {
    id: TEST_RECORD_KIND,
    async run() {
      runs += 1;
      throw new Error('crashes before its effect');
    },
  };
  const at = new Date(dueOf(key).getTime() + MINUTE);
  await assert.rejects(w.pass(at, [crashing]), /Schedule pass failed/u);
  await w.schedules.pause(w.owner, w.company, id);
  await w
    .pass(new Date(at.getTime() + 6 * MINUTE), [crashing])
    .catch(() => undefined);
  assert.equal(
    runs,
    1,
    'paused: an expired claim of a paused schedule ran again',
  );
  assert.deepEqual(
    (await w.occurrences(id)).map((o) => [o.state, o.skip_reason]),
    [['skipped', 'paused']],
  );
});

test('ending a schedule is final: nothing fires and it is never resumed or saved again', async () => {
  const w = await world();
  const id = await w.save();
  const key = await w.backdate(id, 2);
  await w.schedules.end(w.owner, w.company, id);
  await w.pass(new Date(dueOf(key).getTime() + DAY + MINUTE));
  assert.deepEqual(await w.effects(id), [], 'ended: an ended schedule fired');
  assert.deepEqual(
    [(await w.schedule(id)).state, (await w.schedule(id)).next_key],
    ['ended', null],
  );
  await assert.rejects(
    w.schedules.resume(w.owner, w.company, id),
    /schedule\.resumeRefused/u,
  );
  await assert.rejects(
    w.schedules.save(w.owner, {
      companyId: w.company,
      scheduleId: id,
      kind: TEST_RECORD_KIND,
      rule: { at: '08:00', start: '2026-01-01' },
      payload: {},
      expectedRevision: 1,
    }),
    /schedule\.conflict/u,
  );
  await assert.rejects(
    w.schedules.end(w.owner, w.company, id),
    /schedule\.notActive/u,
  );
});

test('latest only: seven missed runs fire once, the latest; the others are skipped superseded (C12a)', async () => {
  const w = await world([TEST_RECORD_KIND]);
  const id = await w.save();
  await w.backdate(id, 7);
  const latest = daysAgo(1);
  await w.pass(new Date(dueOf(latest).getTime() + MINUTE));
  assert.deepEqual(
    await w.effects(id),
    [latest],
    'C12a latest only fired more than the latest',
  );
  const all = await w.occurrences(id);
  assert.deepEqual(
    all.map((o) => [o.occurrence_key, o.state, o.skip_reason]),
    [
      ...[7, 6, 5, 4, 3, 2].map((d) => [daysAgo(d), 'skipped', 'superseded']),
      [latest, 'done', null],
    ],
  );
  assert.deepEqual(
    scheduleMissedWords(
      all.map((o) => ({ state: o.state, skipReason: o.skip_reason })),
    ),
    ['6 runs did not run because a newer date was due.'],
  );
  assert.ok((await w.schedule(id)).next_key! > latest);
});

test('each: missed drafts within the switch-on bound all fire, oldest first (C12b)', async () => {
  const w = await world();
  const id = await w.save();
  await w.backdate(id, 3);
  await w.pass(new Date(dueOf(daysAgo(1)).getTime() + MINUTE));
  assert.deepEqual(
    await w.effects(id),
    [daysAgo(3), daysAgo(2), daysAgo(1)],
    'C12b each dropped a missed draft',
  );
  assert.deepEqual(
    (await w.occurrences(id)).map((o) => o.state),
    ['done', 'done', 'done'],
  );
});

test('after a long gap, each fires at most the bound and holds the rest for a person (amendment 15)', async () => {
  const w = await world();
  const id = await w.save();
  await w.backdate(id, 12);
  await w.pass(new Date(dueOf(daysAgo(1)).getTime() + MINUTE));
  assert.deepEqual(
    await w.effects(id),
    [daysAgo(3), daysAgo(2), daysAgo(1)],
    'amendment 15 a long gap created every missed draft unasked',
  );
  const all = await w.occurrences(id);
  assert.deepEqual(
    all.filter((o) => o.state === 'skipped').map((o) => o.skip_reason),
    Array(9).fill('backlog'),
  );
  assert.deepEqual(
    scheduleMissedWords(
      all.map((o) => ({ state: o.state, skipReason: o.skip_reason })),
    ),
    ['9 runs exceeded the catch-up limit.'],
  );
  // A person runs one of the held drafts: same key, once.
  await w.schedules.retry(w.owner, w.company, id, daysAgo(12));
  await w.pass(new Date(dueOf(daysAgo(1)).getTime() + 2 * MINUTE));
  assert.deepEqual((await w.effects(id)).sort(), [
    daysAgo(12),
    daysAgo(3),
    daysAgo(2),
    daysAgo(1),
  ]);
});

test('a past start fires no backlog: the first occurrence is the first after the save (C12c)', async () => {
  const w = await world();
  const id = randomUUID();
  const start = daysAgo(40);
  const saved = await w.schedules
    .save(w.owner, {
      companyId: w.company,
      scheduleId: id,
      kind: TEST_RECORD_KIND,
      rule: { at: '08:00', start },
      payload: {},
      expectedRevision: 0,
    })
    .then(
      () => 'saved',
      (error: Error) => error.message,
    );
  assert.equal(
    saved,
    'saved',
    'C12c a past start offered its backlog to the store: ' + saved,
  );
  const row = await w.schedule(id);
  assert.ok(row.next_due_at! > row.armed_at);
  await w.pass(new Date());
  assert.deepEqual(await w.effects(id), []);
  assert.deepEqual(await w.occurrences(id), []);
});

test('an occurrence later than its stale window is skipped, not fired', async () => {
  const w = await world([
    { id: TEST_RECORD_KIND, catchUp: 'latestOnly', staleAfterMinutes: 60 },
  ]);
  const id = await w.save();
  const key = await w.backdate(id, 1);
  await w.pass(new Date(dueOf(key).getTime() + 3 * 60 * MINUTE));
  assert.deepEqual(
    await w.effects(id),
    [],
    'stale: an occurrence past its stale window fired',
  );
  assert.deepEqual(
    (await w.occurrences(id)).map((o) => [o.state, o.skip_reason]),
    [['skipped', 'stale']],
  );
});

test('the next occurrence waits while the previous one is claimed (amendment 31)', async () => {
  const w = await world();
  const id = await w.save();
  const key = await w.backdate(id, 1);
  const decide = (
    o: Parameters<typeof scheduleCatchUp>[1],
    calendar: Parameters<typeof scheduleCatchUp>[2],
  ) => scheduleCatchUp(recurrence, o, calendar);
  // Claimed now; its lease runs five minutes from now.
  const [first] = await w.port.claim(
    w.scope,
    new Date(Date.now() - 1000),
    decide,
  );
  assert.equal(first!.occurrenceKey, key);
  // Time passes: the next occurrence is due while the first is still running.
  await w.admin.query(
    "UPDATE platform.schedules SET next_due_at=clock_timestamp() - interval '10 seconds', armed_at='2000-01-01' WHERE schedule_id=$1",
    [id],
  );
  const overlapping = await w.port.claim(w.scope, new Date(), decide);
  assert.deepEqual(
    overlapping.map((o) => o.occurrenceKey),
    [],
    'amendment 31 the next occurrence ran while the previous was claimed',
  );
  assert.equal(
    await w.port.finish(first!, { state: 'done', outcome: {} }),
    true,
  );
  const [next] = await w.port.claim(w.scope, new Date(), decide);
  assert.ok(next!.occurrenceKey > key);
});

test('a failed occurrence is retried under its own key: no second effect, three retries at most, each recorded (amendment 14)', async () => {
  const w = await world();
  const id = await w.save();
  const key = await w.backdate(id, 1);
  // Makes its effect, then reports failure (as a partly done delivery would).
  const failing: ScheduleKindHandler = {
    id: TEST_RECORD_KIND,
    async run(occurrence, context) {
      await w.admin.query(
        `INSERT INTO public.schedule_test_effects (effect_key, schedule_id, occurrence_key, attempt)
         VALUES ($1, $2, $3::date, $4) ON CONFLICT (effect_key) DO NOTHING`,
        [
          context.idempotencyKey('create'),
          occurrence.scheduleId,
          occurrence.occurrenceKey,
          occurrence.attempts,
        ],
      );
      return { state: 'failed', outcome: { reason: 'test.partly' } };
    },
  };
  await w.pass(new Date(dueOf(key).getTime() + MINUTE), [failing]);
  assert.deepEqual(
    (await w.occurrences(id)).map((o) => o.state),
    ['failed'],
  );
  // Before today's own occurrence is due, so only the retried one runs.
  const later = new Date(dueOf(key).getTime() + 2 * MINUTE);
  // Nothing but a failed (or held) occurrence of an active schedule is retried.
  for (let retry = 1; retry <= 3; retry += 1) {
    assert.equal(await w.schedules.retry(w.owner, w.company, id, key), retry);
    await w.pass(later, [failing]);
    assert.deepEqual(
      await w.effects(id),
      [key],
      'amendment 14 a retry created a second effect',
    );
  }
  await assert.rejects(
    w.schedules.retry(w.owner, w.company, id, key),
    /schedule\.retryExhausted/u,
    'retry: a fourth retry was accepted',
  );
  const [occurrence] = await w.occurrences(id);
  assert.deepEqual([occurrence!.state, occurrence!.retries], ['failed', 3]);
  const history = await w.schedules.history(w.owner, w.company, id);
  assert.deepEqual(
    history.map((a) => [
      a.action,
      a.occurrenceKey,
      a.retryNumber,
      a.previousOutcome,
    ]),
    [3, 2, 1].map((n) => ['retry', key, n, { reason: 'test.partly' }]),
  );
  // A done occurrence is not retried; a paused schedule's is not either.
  const done = await w.save();
  const doneKey = await w.backdate(done, 1);
  await w.pass(new Date(dueOf(doneKey).getTime() + MINUTE));
  await assert.rejects(
    w.schedules.retry(w.owner, w.company, done, doneKey),
    /schedule\.retryRefused/u,
  );
  await w.schedules.pause(w.owner, w.company, done);
  await assert.rejects(
    w.schedules.retry(w.owner, w.company, done, doneKey),
    /schedule\.notActive/u,
  );
});

test('a transient error while deciding the next occurrence rolls the claim back and suspends nothing (confirm item 13)', async () => {
  const w = await world();
  const id = await w.save();
  const key = await w.backdate(id, 1);
  const impatient = new pg.Pool({
    ...w.connection,
    user: 'north_star_workflow_worker',
    options: '-c lock_timeout=200',
  });
  const blocker = await w.admin.connect();
  try {
    await blocker.query('BEGIN');
    await blocker.query(
      'LOCK TABLE platform.business_calendar_versions IN ACCESS EXCLUSIVE MODE',
    );
    // The claim rolls back (the pass reports it); nothing is decided.
    const failed = await w
      .pass(
        new Date(dueOf(key).getTime() + MINUTE),
        undefined,
        w.scopedPort(impatient),
      )
      .then(
        () => null,
        (error: AggregateError) => (error.errors[0] as { code?: string }).code,
      );
    await blocker.query('ROLLBACK');
    const row = await w.schedule(id);
    assert.deepEqual(
      [row.state, row.suspended_code, (await w.occurrences(id)).length],
      ['active', null, 0],
      'item 13 a transient error failed the run or suspended the schedule',
    );
    assert.equal(failed, '55P03');
    await w.pass(
      new Date(dueOf(key).getTime() + MINUTE),
      undefined,
      w.scopedPort(impatient),
    );
    assert.deepEqual(await w.effects(id), [key]);
  } finally {
    await blocker.query('ROLLBACK').catch(() => undefined);
    blocker.release();
    await impatient.end();
  }
});

test('a schedule stepped past keeps its reason even when its date already had an occurrence (confirm item 13)', async () => {
  const w = await world();
  const id = await w.save();
  const key = await w.backdate(id, 1);
  const at = new Date(dueOf(key).getTime() + MINUTE);
  await w.pass(at);
  // The date fires again (a re-saved wall time) with a rule the recurrence refuses.
  await w.admin.query(
    "UPDATE platform.schedules SET next_key=$2::date, next_due_at=$3, recurrence='{}' WHERE schedule_id=$1",
    [id, key, new Date(at.getTime() + MINUTE)],
  );
  await w.pass(new Date(at.getTime() + 2 * MINUTE));
  const row = await w.schedule(id);
  assert.deepEqual(
    [row.state, row.suspended_reason, row.suspended_code],
    ['suspended', 'recurrence', 'schedule.recurrenceInvalid'],
    'item 13 a stepped-past schedule kept no reason',
  );
  assert.deepEqual(
    (await w.occurrences(id)).map((o) => o.state),
    ['done'],
  );
});

test("only a schedule's owner, in its own company, pauses, resumes, ends, retries or reads its history (company wall)", async () => {
  const w = await world();
  const id = await w.save();
  const colleague = await w.staff();
  for (const act of [
    () => w.schedules.pause(colleague, w.company, id),
    () => w.schedules.end(colleague, w.company, id),
    () => w.schedules.resume(colleague, w.company, id),
    () => w.schedules.retry(colleague, w.company, id, daysAgo(1)),
  ])
    await assert.rejects(
      act(),
      /schedule\.unavailable/u,
      "company wall: a colleague acted on another person's schedule",
    );
  assert.equal(
    (await w.schedule(id)).state,
    'active',
    "company wall: a colleague paused or ended another person's schedule",
  );
  await w.schedules.pause(w.owner, w.company, id);
  assert.deepEqual(
    await w.schedules.history(colleague, w.company, id),
    [],
    "company wall: a colleague read another person's schedule history",
  );
  assert.equal((await w.schedules.history(w.owner, w.company, id)).length, 1);
});

// Save first, then move the stored rule's cursor back as for a worker outage.
// The next call after the last date exhausts the rule.
const finite: ScheduleRecurrence = (rule, calendar, after, through) =>
  after !== null && after >= daysAgo(1)
    ? null
    : recurrence(rule, calendar, after, through);
const atDay = (days: number, minutes = 1) =>
  new Date(dueOf(daysAgo(days)).getTime() + minutes * MINUTE);
const claimNext: Parameters<ScheduleWorkPort['claim']>[2] = (
  occurrence,
  calendar,
) => scheduleCatchUp(recurrence, occurrence, calendar);
const fail: ScheduleKindHandler = {
  id: TEST_RECORD_KIND,
  async run() {
    return { state: 'failed', outcome: {} };
  },
};

test('run-out drains every recorded occurrence', async () => {
  const w = await world([EACH], finite);
  const id = await w.save();
  await w.backdate(id, 3);
  await w.pass(atDay(1));
  assert.equal((await w.schedule(id)).state, 'ended');
  assert.deepEqual(
    await w.effects(id),
    [daysAgo(3), daysAgo(2), daysAgo(1)],
    'run-out dropped a waiting occurrence',
  );
});

test('run-out reclaims a crashed final date and permits retry until the owner ends it', async () => {
  const w = await world([EACH], finite);
  const id = await w.save();
  const key = await w.backdate(id, 1);
  const crash = testRecordKind(w.admin, new Set([id + '@' + key]));
  await assert.rejects(w.pass(atDay(1), [crash]), /Schedule pass failed/u);
  assert.equal((await w.schedule(id)).state, 'ended');
  await w.pass(atDay(1, 7), [fail]);
  assert.equal(
    (await w.occurrences(id))[0]!.state,
    'failed',
    'run-out lost the final lease',
  );
  assert.equal(await w.schedules.retry(w.owner, w.company, id, key), 1);
  await w.pass(atDay(1, 8), [fail]);
  await w.schedules.end(w.owner, w.company, id);
  await assert.rejects(
    w.schedules.retry(w.owner, w.company, id, key),
    /schedule.notActive/u,
    'owner-ended schedule accepted retry',
  );
  assert.deepEqual(await w.effects(id), [key]);
});

test('an all-past rule saves its policy without a first run', async () => {
  const w = await world([{ ...EACH, backlogLimit: 7 }], () => null);
  const id = await w.save();
  assert.deepEqual(
    (
      await w.admin.query(
        'SELECT state, catch_up, backlog_limit, next_key FROM platform.schedules WHERE schedule_id=$1',
        [id],
      )
    ).rows,
    [{ state: 'ended', catch_up: 'each', backlog_limit: 7, next_key: null }],
  );
  await assert.rejects(
    w.schedules.setCatchUp(w.owner, w.company, id, EACH),
    /schedule.notActive/u,
  );
  await w.pass(atDay(1));
  assert.deepEqual(await w.occurrences(id), []);
});

test('the retry transition requires a matching action under the same key', async () => {
  const w = await world();
  const id = await w.save();
  const key = await w.backdate(id, 2);
  await w.pass(atDay(1), [fail]);
  await w.schedules.retry(w.owner, w.company, id, key);
  await assert.rejects(
    w.admin.query(
      "UPDATE platform.schedule_occurrences SET state='due', finished_at=NULL, retries=1, outcome=NULL WHERE schedule_id=$1 AND occurrence_key=$2",
      [id, daysAgo(1)],
    ),
    /schedule.occurrenceFinal/u,
    'unpaired retry passed the trigger',
  );
});

test('the stale window also covers owner retries', async () => {
  const w = await world([{ ...EACH, staleAfterMinutes: 60 }]);
  const id = await w.save();
  const key = await w.backdate(id, 3);
  await w.pass(atDay(3), [fail]);
  await assert.rejects(
    w.schedules.retry(w.owner, w.company, id, key),
    /schedule.retryStale/u,
    'a stale retry was accepted',
  );
  assert.deepEqual(await w.schedules.history(w.owner, w.company, id), []);
});

test('a waiting occurrence can become stale behind a claim', async () => {
  const w = await world([{ ...EACH, staleAfterMinutes: 1500 }]);
  const id = await w.save();
  await w.backdate(id, 4);
  const [first] = await w.port.claim(w.scope, atDay(3), claimNext);
  assert.equal(first!.occurrenceKey, daysAgo(4));
  await w.port.finish(first!, { state: 'done', outcome: {} });
  await w.pass(atDay(2, 61));
  assert.equal(
    (await w.occurrences(id))[1]!.skip_reason,
    'stale',
    'waiting stale run was dispatched',
  );
});

test('waiting runs cannot overtake another waiting or claimed run', async () => {
  const w = await world();
  const id = await w.save();
  await w.backdate(id, 3);
  const [first] = await w.port.claim(w.scope, atDay(1), claimNext);
  assert.deepEqual(
    await w.port.claim(w.scope, atDay(1, 2), claimNext),
    [],
    'waiting run overtook a claimed run',
  );
  await w.port.finish(first!, { state: 'done', outcome: {} });
  const claimed = await withWorkflowTransaction(
    w.worker,
    { tenant_id: w.scope.tenantId, environment_id: w.scope.environmentId },
    (client) =>
      client.query(
        'SELECT occurrence_key::text AS key FROM platform.schedule_claim_due(10,$1)',
        [atDay(1, 3)],
      ),
  );
  assert.deepEqual(
    claimed.rows,
    [{ key: daysAgo(2) }],
    'more than one waiting run was claimed',
  );
});

for (const action of ['pause', 'end'] as const) {
  test(action + ' clears waiting runs immediately', async () => {
    const w = await world();
    const id = await w.save();
    await w.backdate(id, 3);
    const [first] = await w.port.claim(w.scope, atDay(1), claimNext);
    await w.schedules[action](w.owner, w.company, id);
    const reason = action === 'pause' ? 'paused' : 'ended';
    assert.deepEqual(
      (await w.occurrences(id)).map((o) => [o.state, o.skip_reason]),
      [
        ['claimed', null],
        ['skipped', reason],
        ['skipped', reason],
      ],
      action + ' left waiting runs',
    );
    assert.equal(
      await w.port.finish(first!, { state: 'done', outcome: {} }),
      true,
    );
  });
}

test('a pause followed by resume still cancels lease recovery', async () => {
  const w = await world();
  const id = await w.save();
  const key = await w.backdate(id, 2);
  const crash = testRecordKind(w.admin, new Set([id + '@' + key]));
  await assert.rejects(w.pass(atDay(2), [crash]), /Schedule pass failed/u);
  await w.schedules.pause(w.owner, w.company, id);
  await w.schedules.resume(w.owner, w.company, id);
  await w.pass(atDay(2, 7));
  const row = (await w.occurrences(id))[0]!;
  assert.deepEqual(
    [row.state, row.skip_reason],
    ['skipped', 'paused'],
    'resume revived a cancelled lease',
  );
  assert.deepEqual(await w.effects(id), [key]);
});

test('stale dates outrank backlog and can never be offered as held runs', async () => {
  const w = await world([
    { ...EACH, backlogLimit: 1, staleAfterMinutes: 1500 },
  ]);
  const id = await w.save();
  await w.backdate(id, 3);
  await w.pass(atDay(1));
  assert.deepEqual(
    (await w.occurrences(id)).map((o) => o.skip_reason),
    ['stale', 'backlog', null],
    'stale date held as backlog',
  );
});

test('worker catch-up counts older dates even on an existing first key', async () => {
  const w = await world();
  const id = await w.save({ at: '08:00', start: daysAgo(502) });
  // The first date already fired on a prior revision. No fresh claim token
  // exists on the second advance to carry the count of omitted dates.
  await w.backdate(id, 410);
  await w.pass(atDay(410));
  await w.backdate(id, 410);
  await w.pass(atDay(1));
  const history = await w.schedules.history(w.owner, w.company, id);
  assert.deepEqual(
    history.map((a) => [a.action, a.notListed, a.actorPrincipalId]),
    [['catchUp', 9, null]],
    'worker overflow count missing',
  );
  assert.equal((await w.occurrences(id)).length, 401);
  assert.deepEqual(await w.effects(id), [
    daysAgo(410),
    daysAgo(3),
    daysAgo(2),
    daysAgo(1),
  ]);
});

test('a missing calendar suspends even the advance that discovers it', async () => {
  const w = await world();
  const id = await w.save();
  const key = await w.backdate(id, 2);
  const [result] = await w.port.claim(w.scope, atDay(1), () => ({
    next: null,
    unarmed: 'calendar',
    missed: [{ key: daysAgo(1), dueAt: dueOf(daysAgo(1)) }],
  }));
  assert.equal(
    result!.leaseToken,
    null,
    'calendar suspension fired a recorded date',
  );
  assert.equal((await w.schedule(id)).state, 'suspended');
  assert.deepEqual(
    (await w.occurrences(id)).map((o) => o.skip_reason),
    ['suspended', 'suspended'],
  );
  await assert.rejects(
    w.schedules.retry(w.owner, w.company, id, key),
    /schedule.notActive/u,
  );
  await w.schedules.resume(w.owner, w.company, id);
  await w.pass(atDay(1, 7));
  assert.deepEqual(await w.effects(id), []);
});

test('thrown recurrence suspends with a bounded reason', async () => {
  const w = await world();
  const id = await w.save();
  await w.backdate(id, 1);
  await w.port.claim(w.scope, atDay(1), () => {
    throw new Error('internal detail');
  });
  const row = await w.schedule(id);
  assert.deepEqual(
    [row.state, row.suspended_code],
    ['suspended', 'schedule.recurrenceThrew'],
  );
  const [o] = await w.schedules.occurrences(w.owner, w.company, id);
  assert.deepEqual(o!.outcome, {
    reason: 'schedule.advanceFailed',
    code: 'schedule.recurrenceThrew',
  });
});

test('a catch-up change applies to the next pass and is scoped by owner, company and tenant', async () => {
  const w = await world();
  const id = await w.save();
  await w.schedules.setCatchUp(w.owner, w.company, id, {
    catchUp: 'latestOnly',
  });
  await w.backdate(id, 3);
  await w.pass(atDay(1));
  assert.deepEqual(await w.effects(id), [daysAgo(1)]);
  await w.schedules.pause(w.owner, w.company, id);
  const foreign = await world();
  for (const [person, company] of [
    [await w.staff(), w.company],
    [w.owner, randomUUID()],
    [foreign.owner, foreign.company],
  ] as const) {
    for (const act of [
      () => w.schedules.pause(person, company, id),
      () => w.schedules.resume(person, company, id),
      () => w.schedules.end(person, company, id),
      () => w.schedules.retry(person, company, id, daysAgo(1)),
      () => w.schedules.setCatchUp(person, company, id, EACH),
    ])
      await assert.rejects(act(), /schedule.unavailable/u);
    assert.deepEqual(await w.schedules.history(person, company, id), []);
  }
  assert.equal((await w.schedule(id)).state, 'paused');
  assert.equal((await w.schedules.history(w.owner, w.company, id)).length, 1);
});
