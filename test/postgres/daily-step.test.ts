// postgres-suite: postgres-258 (estimate 25 s)
/**
 * DAILY-STEP (migration 0248): "every day, for each record where X is due, do Y",
 * on real logins and tables. Built switched off: X, Y and every run here are the
 * test's own. Each world has two companies and two owners.
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test, { after, before } from 'node:test';
import pg from 'pg';

import {
  loadMigrations,
  runMigrations,
} from '../../packages/postgres-provider/src/migrations.js';
import {
  dailyRunConfig,
  dailyWorkIdentity,
  startDailyRun,
} from '../../packages/postgres-provider/src/daily-items.js';
import {
  callTrustedDefiner,
  withTrustedRequestTransaction,
} from '../../packages/postgres-provider/src/request-context.js';
import {
  dailyRequestKey,
  dailyRunLines,
  type DailyAct,
} from '../../packages/runtime/src/daily-work.js';
import {
  dailyWorld,
  dueRecords,
  installDailyEffects,
  OTHER,
  recordNo,
  testDailyWork,
  TOUCH,
  type DailyWorld,
} from '../helpers/daily-step.js';
import { AuthenticatedRequestEntryAdapter } from '../../packages/runtime/src/request-context.js';
import {
  type EphemeralPostgres,
  withEphemeralPostgres,
} from '../helpers/postgres.js';

let database: Promise<
  EphemeralPostgres & { runtime: pg.Pool; worker: pg.Pool }
>;
let finish: () => void = () => undefined;
let finished: Promise<void> = Promise.resolve();
before(() => {
  database = new Promise((resolve, reject) => {
    finished = withEphemeralPostgres('daily-step', async (opened) => {
      const client = await opened.pool.connect();
      try {
        await runMigrations(client, await loadMigrations('db/migrations'));
      } finally {
        client.release();
      }
      await installDailyEffects(opened.pool);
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

async function withWorld(work: (w: DailyWorld) => Promise<void>) {
  const { pool, runtime, worker, connection } = await database;
  const w = await dailyWorld(pool, runtime, worker, connection);
  try {
    await work(w);
  } finally {
    await w.desk.close();
  }
}
const DAY = '2027-05-03';
const NEXT = '2027-05-04';
const outcomeOf = (work: Promise<unknown>) =>
  work.then(
    () => 'ok',
    (error: unknown) => (error instanceof Error ? error.message : 'error'),
  );
/** `act`, with `then` run once the record's own write is committed. */
const afterRecord =
  (act: DailyAct, record: string, then: () => Promise<unknown>): DailyAct =>
  async (view, request) => {
    const done = await act(view, request);
    if ((request.input as { recordId: string }).recordId === record)
      await then();
    return done;
  };
const lostConnection = () =>
  Object.assign(new Error('Connection terminated unexpectedly'), {
    code: 'ECONNRESET',
  });

test('the run lists, each record is done once, and two workers never do one twice', () =>
  withWorld(async (w) => {
    const { scheduleId } = await w.daily();
    const work = testDailyWork(() => dueRecords(60), { page: 25 });
    await w.list(work, scheduleId, DAY);
    assert.deepEqual(await w.tally(scheduleId), { waiting: 60 });
    assert.equal((await w.effects()).length, 0, 'the run itself only lists');
    const passes = await Promise.all([w.drain(work), w.drain(work)]);
    assert.equal(passes[0].done + passes[1].done, 60);
    assert.ok(passes[0].done > 0 && passes[1].done > 0, 'both workers worked');
    assert.deepEqual(await w.tally(scheduleId), { done: 60 });
    assert.equal((await w.effects()).length, 60);
    assert.ok((await w.items(scheduleId)).every((i) => i.attempts === 1));
  }));

test('the same day twice, and another day with the same cause, do nothing twice', () =>
  withWorld(async (w) => {
    const { scheduleId } = await w.daily();
    const work = testDailyWork(() => dueRecords(5));
    await w.list(work, scheduleId, DAY);
    // The next day is listed while the first day's items still wait.
    await w.list(work, scheduleId, NEXT);
    assert.deepEqual(
      await w.tally(scheduleId),
      { waiting: 5 },
      'one unfinished item per record and step, across all days',
    );
    await w.drain(work);
    await w.list(work, scheduleId, DAY);
    assert.deepEqual(await w.tally(scheduleId), { done: 5 });
    const third = '2027-05-05';
    await w.list(work, scheduleId, third);
    await w.drain(work);
    assert.deepEqual(await w.tally(scheduleId), { done: 10 });
    assert.equal((await w.effects()).length, 5, 'the same cause, one effect');
    // A new cause is new work.
    const again = testDailyWork(() => dueRecords(5, 'reached it again'));
    await w.list(again, scheduleId, '2027-05-06');
    await w.drain(again);
    assert.equal((await w.effects()).length, 10);
  }));

test('a crash after the commit and before the item is closed finds its receipt', () =>
  withWorld(async (w) => {
    const { scheduleId } = await w.daily();
    let revision = 1;
    const work = testDailyWork(() => dueRecords(3), {
      prepare: async ({ recordId }) => ({ input: { recordId, revision } }),
    });
    await w.list(work, scheduleId, DAY);
    await assert.rejects(
      w.drain(
        work,
        afterRecord(w.act(), recordNo(2), async () => {
          throw lostConnection();
        }),
      ),
      AggregateError,
    );
    assert.deepEqual(await w.tally(scheduleId), { done: 2, claimed: 1 });
    assert.equal((await w.effects()).length, 3);
    // The record moved on meanwhile; the retry still sends what was first tried.
    revision = 2;
    await w.expire(scheduleId);
    const sent: unknown[] = [];
    const act = w.act();
    await w.drain(work, async (view, request) => {
      sent.push(request.input);
      return act(view, request);
    });
    assert.deepEqual(sent, [{ recordId: recordNo(2), revision: 1 }]);
    assert.deepEqual(await w.tally(scheduleId), { done: 3 });
    assert.equal((await w.effects()).length, 3, 'nothing was done twice');
  }));

test('a lease that runs out in the middle carries no write, and three are the most', () =>
  withWorld(async (w) => {
    const { scheduleId } = await w.daily();
    const work = testDailyWork(() => dueRecords(1));
    await w.list(work, scheduleId, DAY);
    const act = w.act();
    let refused = '';
    await w.drain(work, async (view, request) => {
      await w.expire(scheduleId);
      assert.equal(
        await outcomeOf(
          act(view, { ...request, idempotencyKey: randomUUID() }),
        ),
        'standing.notOpen',
        'a lease that ran out carries no write',
      );
      // Another worker takes it, does it and closes it.
      await w.drain(work);
      refused = await outcomeOf(
        act(view, { ...request, idempotencyKey: randomUUID() }),
      );
      throw new Error(refused);
    });
    assert.equal(
      refused,
      'standing.notOpen',
      'the first worker writes nothing',
    );
    assert.deepEqual(await w.tally(scheduleId), { done: 1 });
    assert.equal((await w.effects()).length, 1);

    const again = testDailyWork(() => dueRecords(1, 'another cause'));
    await w.list(again, scheduleId, NEXT);
    for (let attempt = 0; attempt < 3; attempt += 1) {
      await assert.rejects(
        w.drain(again, async () => {
          throw lostConnection();
        }),
      );
      await w.expire(scheduleId);
    }
    await w.drain(again);
    const last = (await w.items(scheduleId)).at(-1)!;
    assert.equal(last.state, 'failed');
    assert.equal(
      last.reason,
      'It was tried three times and never finished. It may have been done all the same: look at the record before you do it by hand.',
    );
  }));

test('500 records with 3 failing: the other 497 are done, and each failure says why', () =>
  withWorld(async (w) => {
    const { scheduleId } = await w.daily();
    const bad = new Set([recordNo(7), recordNo(250), recordNo(500)]);
    const work = testDailyWork(() => dueRecords(500), {
      prepare: async ({ recordId }) => {
        if (bad.has(recordId))
          throw Object.assign(new Error('private words of the record'), {
            code: 'NOTE_HAS_NO_PRICE',
          });
        return { input: { recordId } };
      },
    });
    await w.list(work, scheduleId, DAY);
    const report = await w.drain(work);
    assert.deepEqual(report, {
      done: 497,
      nothing: 0,
      failed: 3,
      stopped: 0,
      stoppedBy: 'idle',
    });
    assert.equal((await w.effects()).length, 497);
    const failed = (await w.items(scheduleId)).filter(
      ({ state }) => state === 'failed',
    );
    assert.deepEqual(new Set(failed.map(({ record }) => record)), bad);
    assert.ok(
      failed.every(
        ({ reason }) =>
          reason === 'The app refused this step (NOTE_HAS_NO_PRICE).',
      ),
      'in words, without the text of the record',
    );
    assert.equal(await w.scheduleState(scheduleId), 'active');
  }));

test('a right lost between record 7 and 8 stops the rest of that company only', () =>
  withWorld(async (w) => {
    const here = await w.daily(w.west);
    const there = await w.daily(w.east);
    const work = testDailyWork(() => dueRecords(12));
    await w.list(work, here.scheduleId, DAY);
    await w.list(work, there.scheduleId, DAY);
    // West's record 7 is done; then Ann loses West.
    const act = w.act();
    const seen: string[] = [];
    await w.drain(work, async (view, request) => {
      const done = await act(view, request);
      const { rows } = await w.admin.query<{ west: boolean }>(
        'SELECT company_id=$2 AS west FROM platform.standing_robots WHERE principal_id=$1',
        [w.contextOf(view).principalId, w.west],
      );
      if (rows[0]!.west) seen.push(recordNo(seen.length + 1));
      if (rows[0]!.west && seen.length === 7)
        await w.admin.query(
          'UPDATE platform.current_policy_memberships SET revoked_at=now() WHERE principal_id=$1 AND legal_entity_id=$2',
          [w.ann.principalId, w.west],
        );
      return done;
    });
    assert.deepEqual(await w.tally(here.scheduleId), { done: 7, stopped: 5 });
    const rows = await w.items(here.scheduleId);
    assert.ok(rows.slice(0, 7).every(({ state }) => state === 'done'));
    assert.deepEqual(
      new Set(rows.slice(7).map(({ reason }) => reason)),
      new Set([
        'Stopped: the owner this work was done for no longer has access to this company.',
      ]),
    );
    assert.equal((await w.effects(w.west)).length, 7, 'finished work stays');
    assert.equal(
      await w.scheduleState(here.scheduleId),
      'suspended: standing.company',
    );
    assert.deepEqual(await w.tally(there.scheduleId), { done: 12 });
    assert.equal(
      await w.scheduleState(there.scheduleId),
      'active',
      'the other company goes on',
    );
    // The right comes back; nothing starts again by itself.
    await w.admin.query(
      'UPDATE platform.current_policy_memberships SET revoked_at=NULL WHERE principal_id=$1',
      [w.ann.principalId],
    );
    assert.equal((await w.drain(work)).done, 0);
  }));

test('a lost seat or account, and an owner’s Stop in the middle, stop what is left', () =>
  withWorld(async (w) => {
    const cases: [string, string, (authority: string) => Promise<unknown>][] = [
      [
        'suspended: standing.owner',
        'Stopped: an owner took back the permission for this work.',
        (authority) => w.authorities.end(w.bob.context, authority),
      ],
      [
        'suspended: standing.seat',
        'Stopped: the person this work was done for is no longer an owner.',
        () =>
          w.admin.query(
            'UPDATE platform.current_policy_memberships SET revoked_at=now() WHERE principal_id=$1 AND legal_entity_id IS NULL',
            [w.ann.principalId],
          ),
      ],
      [
        'suspended: standing.account',
        'Stopped: the account of the owner this work was done for is not active.',
        () =>
          w.admin.query(
            "UPDATE platform.staff_accounts SET status='inactive' WHERE principal_id=$1",
            [w.ann.principalId],
          ),
      ],
    ];
    for (const [state, words, lose] of cases) {
      const { scheduleId, authority } = await w.daily();
      const work = testDailyWork(() => dueRecords(4, state));
      await w.list(work, scheduleId, DAY);
      await w.drain(
        work,
        afterRecord(w.act(), recordNo(2), () => lose(authority)),
      );
      assert.deepEqual(
        await w.tally(scheduleId),
        { done: 2, stopped: 2 },
        `${state}: the record under way keeps its result`,
      );
      assert.equal((await w.items(scheduleId))[3]!.reason, words);
      assert.equal(await w.scheduleState(scheduleId), state);
      await w.admin.query(
        `UPDATE platform.current_policy_memberships SET revoked_at=NULL WHERE principal_id=$1`,
        [w.ann.principalId],
      );
    }
  }));

test('a pause stops what waits, and the work under way is the last of its lease', () =>
  withWorld(async (w) => {
    const { scheduleId } = await w.daily();
    const work = testDailyWork(() => dueRecords(3));
    await w.list(work, scheduleId, DAY);
    const act = w.act();
    let after = '';
    await w.drain(work, async (view, request) => {
      await w.schedules.pause(w.ann.context, w.west, scheduleId);
      await w.schedules.resume(w.ann.context, w.west, scheduleId);
      after = await outcomeOf(act(view, request));
      throw new Error(after);
    });
    assert.equal(after, 'standing.notOpen', 'a quick resume revives nothing');
    assert.equal((await w.effects()).length, 0);
    const rows = await w.items(scheduleId);
    assert.deepEqual(
      rows.slice(1).map(({ state, reason }) => [state, reason]),
      Array(2).fill(['stopped', 'Stopped: the schedule was paused.']),
    );
    assert.deepEqual(await w.tally(scheduleId), { stopped: 3 });
    assert.equal(await w.scheduleState(scheduleId), 'active');
    // Ended by its owner: the same.
    const ended = await w.daily();
    const other = testDailyWork(() => dueRecords(2, 'ended'));
    await w.list(other, ended.scheduleId, DAY);
    await w.schedules.end(w.ann.context, w.west, ended.scheduleId);
    assert.deepEqual(await w.tally(ended.scheduleId), { stopped: 2 });
  }));

test('a schedule edited while it runs finishes what was agreed; the next day needs a new yes', () =>
  withWorld(async (w) => {
    const { scheduleId } = await w.daily();
    const payloads: unknown[] = [];
    const work = testDailyWork(() => dueRecords(4), {
      prepare: async ({ recordId, payload }) => {
        payloads.push(payload);
        return { input: { recordId } };
      },
    });
    await w.list(work, scheduleId, DAY);
    await w.drain(
      work,
      afterRecord(w.act(), recordNo(2), () => w.save(w.west, scheduleId, 1)),
    );
    assert.deepEqual(await w.tally(scheduleId), { done: 4 });
    assert.deepEqual(
      payloads,
      Array(4).fill({ revision: 0 }),
      'as it was signed, to the end',
    );
    await w.list(work, scheduleId, NEXT);
    const withheld = (
      await w.schedules.occurrences(w.ann.context, w.west, scheduleId)
    )[0]!;
    assert.equal(withheld.state, 'withheld');
    assert.equal((withheld.outcome as { reason: string }).reason, 'changed');
    assert.equal(
      await w.scheduleState(scheduleId),
      'active',
      'nothing was lost, so nothing is paused',
    );
    await w.sign(w.west, scheduleId, w.ann, [TOUCH], 2);
    await w.list(work, scheduleId, '2027-05-05');
    await w.drain(work);
    assert.deepEqual(await w.tally(scheduleId), { done: 8 });
  }));

test('an item writes in its own company and does its own step, whatever else is allowed', () =>
  withWorld(async (w) => {
    const { scheduleId } = await w.daily(w.west, [TOUCH, OTHER]);
    const work = testDailyWork(() => dueRecords(2));
    await w.list(work, scheduleId, DAY);
    const seen: string[] = [];
    await w.drain(work, async (view, request) => {
      const act = (row: Parameters<typeof w.act>[0]) =>
        outcomeOf(
          w.act(row)(view, { ...request, idempotencyKey: randomUUID() }),
        );
      if (seen.length === 0) {
        seen.push(await act({ company: w.east }));
        seen.push(await act({ action: OTHER.operation! }));
        seen.push(await act({}));
      }
      return { succeeded: true, result: {} };
    });
    assert.deepEqual(seen, [
      'standing.otherCompany',
      'standing.otherStep',
      'ok',
    ]);
    assert.equal((await w.effects(w.east)).length, 0);
  }));

test('a list is taken only for a listed step, in order, with a cause, under the run’s own lease', () =>
  withWorld(async (w) => {
    const { scheduleId } = await w.daily();
    const outcome = async () => {
      const { state, outcome: said } = (
        await w.schedules.occurrences(w.ann.context, w.west, scheduleId)
      )[0]!;
      return `${state}: ${(said as { reason: string }).reason}`;
    };
    await w.list(
      testDailyWork(() => dueRecords(1), { operationId: OTHER.operation! }),
      scheduleId,
      DAY,
    );
    assert.match(await outcome(), /^failed: /u);
    const backwards = testDailyWork(() => dueRecords(2).reverse());
    await w.list(backwards, scheduleId, NEXT);
    assert.match(await outcome(), /^failed: .*dueOutOfOrder/u);
    await w.list(
      testDailyWork(() => dueRecords(1, '')),
      scheduleId,
      '2027-05-05',
    );
    assert.match(await outcome(), /^failed: .*dueWithoutCause/u);
    assert.deepEqual(await w.tally(scheduleId), {});
    // Without a yes nothing is read and nothing is listed, and it is not paused.
    const unsigned = randomUUID();
    await w.save(w.west, unsigned, 0);
    const days: string[] = [];
    await w.list(
      testDailyWork(() => dueRecords(1), { days }),
      unsigned,
      DAY,
    );
    assert.deepEqual(days, []);
    assert.equal(await w.scheduleState(unsigned), 'active');
  }));

test('a run cut off in the middle goes on after the last record it listed', () =>
  withWorld(async (w) => {
    const { scheduleId } = await w.daily();
    const asked: (string | null)[] = [];
    let cut = true;
    const base = testDailyWork(() => dueRecords(50), { page: 20 });
    const work = {
      ...base,
      due: {
        async read(question: Parameters<typeof base.due.read>[0]) {
          asked.push(question.after);
          if (cut && question.after === recordNo(40)) throw lostConnection();
          return base.due.read(question);
        },
      },
    };
    await assert.rejects(w.list(work, scheduleId, DAY), AggregateError);
    assert.deepEqual(await w.tally(scheduleId), { waiting: 40 });
    cut = false;
    asked.length = 0;
    await w.admin.query(
      "UPDATE platform.schedule_occurrences SET lease_until=clock_timestamp()-interval '1 second' WHERE schedule_id=$1",
      [scheduleId],
    );
    await w.list(work, scheduleId, NEXT);
    assert.equal(asked[0], recordNo(40));
    const [first] = (
      await w.schedules.occurrences(w.ann.context, w.west, scheduleId)
    ).filter(({ occurrenceKey }) => occurrenceKey === DAY);
    assert.deepEqual(first!.outcome, { listed: 50, already: 0 });
  }));

test('its owner can tell a missed run, one that found nothing and a paused one apart', () =>
  withWorld(async (w) => {
    const { scheduleId } = await w.daily();
    const read = async (now = new Date()) =>
      dailyRunLines(
        (await w.schedules.list(w.ann.context, w.west)).find(
          (s) => s.scheduleId === scheduleId,
        )!,
        await w.schedules.occurrences(w.ann.context, w.west, scheduleId),
        now,
      ).map(({ day, state }) => `${day} ${state}`);
    await w.list(
      testDailyWork(() => []),
      scheduleId,
      '2027-05-01',
    );
    assert.deepEqual(await read(), ['2027-05-01 foundNothing']);
    await w.list(
      testDailyWork(() => dueRecords(2)),
      scheduleId,
      '2027-05-02',
    );
    // Nobody came for two days: the worker was off. The next pass covers it once.
    await w.admin.query(
      `INSERT INTO platform.schedule_occurrences(tenant_id,environment_id,company_id,schedule_id,occurrence_key,due_at,schedule_revision,state,skip_reason,finished_at)
       SELECT tenant_id,environment_id,company_id,schedule_id,'2027-05-03',now(),1,'skipped','superseded',now() FROM platform.schedules WHERE schedule_id=$1`,
      [scheduleId],
    );
    assert.deepEqual(await read(), [
      '2027-05-03 missed',
      '2027-05-02 listed',
      '2027-05-01 foundNothing',
    ]);
    const later = new Date(Date.now() + 3 * 86_400_000);
    assert.equal(
      (await read(later))[0],
      '2027-05-03 missed',
      'a run nobody made is missed too',
    );
    await w.schedules.pause(w.ann.context, w.west, scheduleId);
    assert.equal((await read(later))[0], '2027-05-03 paused');
  }));

test('a run commits no write without its audit row, and no call that cannot name it', () =>
  withWorld(async (w) => {
    const { scheduleId } = await w.daily();
    const work = testDailyWork(() => dueRecords(1));
    await w.list(work, scheduleId, DAY);
    await w.drain(work, async (view) => {
      const context = w.contextOf(view);
      const insert = (client: pg.PoolClient) =>
        client.query(
          "INSERT INTO public.daily_test_effects VALUES (gen_random_uuid(),$1,gen_random_uuid(),'{}')",
          [w.west],
        );
      assert.equal(
        await outcomeOf(
          withTrustedRequestTransaction(w.runtime, context, insert),
        ),
        'scheduled work wrote without an audit row: public.daily_test_effects',
      );
      // An audit row that was taken back is no audit row.
      assert.match(
        await outcomeOf(
          withTrustedRequestTransaction(w.runtime, context, async (client) => {
            await client.query('SAVEPOINT s');
            await w.audit(client, context);
            await client.query('ROLLBACK TO SAVEPOINT s');
            await insert(client);
          }),
        ),
        /^scheduled work wrote without an audit row/u,
      );
      assert.equal((await w.effects()).length, 0);
      // A read that locks is no write, and a person's write is not asked.
      const lock = (client: pg.PoolClient) =>
        client.query('SELECT platform.lock_current_policy_epoch($1,$2)', [
          w.scope.tenantId,
          w.scope.environmentId,
        ]);
      assert.equal(
        await outcomeOf(
          withTrustedRequestTransaction(w.runtime, context, lock),
        ),
        'ok',
      );
      assert.equal(
        await outcomeOf(
          withTrustedRequestTransaction(w.runtime, w.ann.context, insert),
        ),
        'ok',
      );
      assert.equal(
        await outcomeOf(
          callTrustedDefiner(w.runtime, context, 'SELECT $1,$2,$3,$4,$5', []),
        ),
        'a trusted definer call carries no standing authority',
      );
      return { succeeded: true, result: {} };
    });
  }));

test('the change document repeats the run’s attribution and names no other', () =>
  withWorld(async (w) => {
    const { scheduleId } = await w.daily();
    await w.list(
      testDailyWork(() => dueRecords(1)),
      scheduleId,
      DAY,
    );
    const robot = (
      await w.admin.query<{ id: string }>(
        'SELECT principal_id AS id FROM platform.standing_robots WHERE schedule_id=$1',
        [scheduleId],
      )
    ).rows[0]!.id;
    const written = (row: Record<string, unknown>) =>
      outcomeOf(
        w.admin.query(
          `INSERT INTO platform.trust_business_change_documents
           SELECT (jsonb_populate_record(NULL::platform.trust_business_change_documents, $1::jsonb)).*`,
          [
            JSON.stringify({
              tenant_id: w.scope.tenantId,
              environment_id: w.scope.environmentId,
              execution_principal_id: robot,
              execution_principal_kind: 'AUTOMATION',
              initiating_human_id: w.ann.principalId,
              ...row,
            }),
          ],
        ),
      );
    for (const [name, row] of Object.entries({
      'as a person': { execution_principal_kind: 'HUMAN' },
      'as the one who began it': { initiating_human_id: robot },
      'as the one who approved it': { approving_human_id: robot },
      'as the one it acts for': { delegating_principal_id: robot },
      'with an approving person': { approving_human_id: w.ann.principalId },
    }))
      assert.equal(await written(row), 'standing.attribution', name);
    assert.doesNotMatch(await written({}), /standing/u);
  }));

test('a finished item never moves, and the table is out of every login’s reach', () =>
  withWorld(async (w) => {
    const { scheduleId } = await w.daily();
    const work = testDailyWork(() => dueRecords(1));
    await w.list(work, scheduleId, DAY);
    await w.drain(work);
    for (const [sql, refused] of [
      [
        "UPDATE platform.daily_items SET state='waiting', finished_at=NULL",
        'daily.itemFinal',
      ],
      ['DELETE FROM platform.daily_items', 'schedule.deleteRefused'],
    ] as const)
      assert.equal(
        await outcomeOf(
          w.admin.query(`${sql} WHERE schedule_id=$1`, [scheduleId]),
        ),
        refused,
      );
    const { rows } = await w.admin.query<{ held: string }>(
      `SELECT r.rolname||' '||p AS held FROM pg_roles r, unnest(ARRAY['SELECT','INSERT','UPDATE','DELETE','TRUNCATE','REFERENCES','TRIGGER']) p
        WHERE r.rolname LIKE 'north_star_%' AND NOT r.rolsuper AND has_table_privilege(r.oid,'platform.daily_items',p)`,
    );
    assert.deepEqual(rows, [], 'no login has any right on the table');
    // Exactly these functions, for exactly the worker login.
    const granted = await w.admin.query<{ name: string; to: string }>(
      `SELECT p.proname AS name, string_agg(r.rolname, ',' ORDER BY r.rolname) AS to
         FROM pg_proc p JOIN pg_roles r ON r.rolname LIKE 'north_star_%' AND NOT r.rolsuper AND has_function_privilege(r.oid,p.oid,'EXECUTE')
        WHERE p.pronamespace IN ('platform'::regnamespace,'north_star_internal'::regnamespace)
          AND (p.proname LIKE 'daily\\_%' OR p.proname IN ('standing_work_leased','standing_occurrence_leased','standing_step_guard','standing_receipt_guard','standing_write_recorded'))
        GROUP BY p.proname ORDER BY 1`,
    );
    assert.deepEqual(
      granted.rows,
      [
        'daily_item_authority',
        'daily_item_claim',
        'daily_item_finish',
        'daily_item_lapse',
        'daily_item_request',
        'daily_items_list',
        'daily_items_signed_in_store',
        'daily_run_lapse',
        'daily_run_rest',
      ].map((name) => ({ name, to: 'north_star_workflow_worker' })),
    );
  }));

test('another item’s lease, a stale token and an unleased item carry nothing', () =>
  withWorld(async (w) => {
    const { scheduleId } = await w.daily();
    const work = testDailyWork(() => dueRecords(2));
    await w.list(work, scheduleId, DAY);
    const port = w.port();
    const first = (await port.claim(w.scope, null))!;
    assert.equal(first.recordId, recordNo(1), 'in a fixed order');
    assert.ok(await dailyWorkIdentity(w.worker, first));
    const waiting = (await w.items(scheduleId))[1]!;
    for (const wrong of [
      { ...first, leaseToken: randomUUID() },
      { ...first, itemId: waiting.item },
    ])
      assert.equal(
        await dailyWorkIdentity(w.worker, wrong),
        null,
        'only the current token of a leased item names anybody',
      );
    assert.equal(
      await port.finish(
        { ...first, leaseToken: randomUUID() },
        { state: 'done', reason: null, result: null },
      ),
      null,
      'a stale token cannot say how an item ended',
    );
    assert.equal(await port.lapse(first, false), null, 'its authority stands');
    // The stop a pause leaves behind is taken away: its state alone refuses too.
    const move = (sql: string) => w.admin.query(sql, [scheduleId]);
    await w.admin.query(
      'ALTER TABLE platform.schedules DISABLE TRIGGER daily_items_follow_schedule',
    );
    await move(
      "UPDATE platform.schedules SET state='paused' WHERE schedule_id=$1",
    );
    assert.equal(
      await dailyWorkIdentity(w.worker, first),
      null,
      'a paused schedule carries no item',
    );
    await move(
      "UPDATE platform.schedules SET state='active' WHERE schedule_id=$1",
    );
    await w.admin.query(
      'ALTER TABLE platform.schedules ENABLE TRIGGER daily_items_follow_schedule',
    );
    // Under another yes the same lease is nobody's, even when it is named.
    const held = (await dailyWorkIdentity(w.worker, first))!;
    const newer = await w.sign(w.west, scheduleId);
    const named = await new AuthenticatedRequestEntryAdapter(async () => ({
      ...held,
      standing: { ...held.standing, authorityId: newer },
    })).enter({});
    assert.equal(
      await outcomeOf(
        withTrustedRequestTransaction(w.runtime, named, async (client) => {
          await w.audit(client, named);
        }),
      ),
      'standing.notOpen',
      'a newer yes does not carry an older item',
    );
    assert.equal(await dailyWorkIdentity(w.worker, first), null);
    assert.equal(await port.lapse(first, false), 'replaced');
    assert.deepEqual(await w.tally(scheduleId), { stopped: 2 });
    assert.equal(
      await w.scheduleState(scheduleId),
      'active',
      'the newer yes stands, so nothing is paused',
    );
  }));

test('the request key names what is done and why, and the gateway takes it', () => {
  const item = {
    companyId: randomUUID(),
    step: TOUCH.operation!,
    recordId: recordNo(1),
    because: 'x',
  };
  assert.equal(
    dailyRequestKey({ ...item, day: NEXT } as never),
    dailyRequestKey({ ...item, day: DAY } as never),
    'never the day',
  );
  const keys = new Set([
    dailyRequestKey(item),
    dailyRequestKey({ ...item, because: 'y' }),
    dailyRequestKey({ ...item, recordId: recordNo(2) }),
    dailyRequestKey({ ...item, step: OTHER.operation! }),
    dailyRequestKey({ ...item, companyId: randomUUID() }),
  ]);
  assert.equal(keys.size, 5);
  for (const key of keys)
    assert.match(
      key,
      /^[0-9a-f]{8}-[0-9a-f]{4}-8[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/u,
    );
});

test('switched on by hand, the host still refuses a store people sign in to', async () => {
  const { pool: admin, connection } = await database;
  const url = (user: string) =>
    `postgresql://${user}@${String(connection.host)}:${String(connection.port)}/${String(connection.database)}`;
  const env = {
    NORTH_STAR_DAILY_RUN: 'on',
    NORTH_STAR_DAILY_RUN_WORKER_DATABASE_URL: url('north_star_workflow_worker'),
    NORTH_STAR_DAILY_RUN_RUNTIME_DATABASE_URL: url('north_star_runtime'),
  };
  const start = (extra: Record<string, string> = {}) =>
    startDailyRun(
      dailyRunConfig({ ...env, ...extra })!,
      () => ({
        works: [],
        act: async () => ({ succeeded: true, result: {} }),
        policy: undefined as never,
        recurrence: () => null,
      }),
      () => undefined,
    ).then(async (host) => {
      await host.close();
      return 'started';
    }, String);
  const mode = (wanted: string) =>
    admin.query(
      `INSERT INTO north_star_internal.staff_store_mode(mode) VALUES ($1) ON CONFLICT (singleton) DO UPDATE SET mode=$1`,
      [wanted],
    );
  const refused = 'DailyWorkRefusal: daily.signInItem1Open';
  assert.equal(await start(), refused, 'a store that never said');
  await mode('pilot');
  assert.equal(await start(), refused);
  assert.equal(
    await start({ NORTH_STAR_DAILY_RUN_SIGN_IN_ITEM_1: 'yes' }),
    refused,
    'only the exact word',
  );
  assert.equal(
    await start({ NORTH_STAR_DAILY_RUN_SIGN_IN_ITEM_1: 'closed' }),
    'started',
  );
  await mode('demo');
  assert.equal(await start(), 'started');
});
