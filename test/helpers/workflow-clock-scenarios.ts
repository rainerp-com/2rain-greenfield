/** START-1: what can happen to a clock of a company and to what it starts. */
import assert from 'node:assert/strict';
import type { TestContext } from 'node:test';

import {
  EVERY_DAY,
  threeTallies,
  type ClockDesk,
} from './workflow-clock-desk.js';

type Steps = Pick<TestContext, 'test'>;
const seen = (runs: Awaited<ReturnType<ClockDesk['clockRuns']>>) =>
  runs.map(({ day, status, late }) => [day, status, late]);
const THREE = ['first', 'second', 'third'];

export async function clockScenarios(t: Steps, desk: ClockDesk) {
  const ada = await desk.approver();
  let clock = await desk.set(ada, 'three-tallies');
  let made = (await desk.tallies()).length;
  /** What was made since the last look, by name. */
  const fresh = async () => {
    const all = await desk.tallies();
    const since = all.slice(made);
    made = all.length;
    return since;
  };

  await t.test('two workers look at once: one run', async () => {
    await desk.due(clock, '2026-03-02');
    await Promise.all([desk.look(), desk.look(), desk.look()]);
    await desk.look();
    await desk.work();
    assert.deepEqual(seen(await desk.clockRuns(clock)), [
      ['2026-03-02', 'COMPLETED', false],
    ]);
    assert.deepEqual(await fresh(), THREE);
  });

  await t.test(
    'lease lost while the start commits: whoever takes it up starts nothing again',
    async () => {
      await desk.due(clock, '2026-03-03');
      await desk.look();
      // It died before it could say so: the lease ran out, another one looks.
      await desk.pool.query(
        `ALTER TABLE platform.schedule_occurrences DISABLE TRIGGER schedule_occurrences_final`,
      );
      await desk.pool.query(
        `UPDATE platform.schedule_occurrences SET state='claimed', finished_at=NULL, outcome=NULL, lease_token=gen_random_uuid(),
             lease_until=clock_timestamp()-interval '1 second' WHERE schedule_id=$1 AND occurrence_key='2026-03-03'`,
        [clock],
      );
      await desk.pool.query(
        `ALTER TABLE platform.schedule_occurrences ENABLE TRIGGER schedule_occurrences_final`,
      );
      const late = desk.startsAnyway(ada, clock, '2026-03-03', 'three-tallies');
      await Promise.all([desk.look(), desk.look(), late, late]);
      await desk.work();
      assert.deepEqual(seen(await desk.clockRuns(clock)).slice(1), [
        ['2026-03-03', 'COMPLETED', false],
      ]);
      assert.deepEqual(
        (await desk.days(clock)).map(({ state }) => state),
        ['done', 'done'],
      );
      assert.deepEqual(await fresh(), THREE);
      // One that comes when the day is over and done starts nothing at all.
      assert.deepEqual(
        await desk.startsAnyway(ada, clock, '2026-03-02', 'three-tallies'),
        { state: 'done', outcome: { started: 0 } },
      );
    },
  );

  await t.test('a clock run is no goods receipt', async () => {
    const { rows } = await desk.query(
      `SELECT DISTINCT north_star_internal.workflow_started_type(i) AS began, i.trigger_record_id AS record, i.receipt_id AS receipt
         FROM platform.workflow_instances i WHERE (i.tenant_id,i.environment_id,i.schedule_id)=($1,$2,$3)`,
      [clock],
    );
    assert.deepEqual(rows, [{ began: null, record: null, receipt: null }]);
  });

  await t.test(
    'the server was down: once, the last time only, and marked late',
    async () => {
      await desk.due(clock, '2026-03-04', 3 * 24 * 60);
      await desk.look();
      await desk.look();
      await desk.work();
      const runs = seen(await desk.clockRuns(clock)).slice(2);
      assert.equal(runs.length, 1, JSON.stringify(runs));
      assert.equal(runs[0]![2], true, 'it says that it is late');
      const days = (await desk.days(clock)).slice(2);
      assert.equal(days.at(-1)!.state, 'done');
      assert.ok(
        days.slice(0, -1).every(({ reason }) => reason === 'superseded'),
        JSON.stringify(days),
      );
      await fresh();
    },
  );

  await t.test(
    'late and rule saved together: too late is left out where the company chose that',
    async () => {
      // Half a day from now: within an hour after its own time the clock would
      // rightly start today's too.
      const [hour] = (await desk.time()).split(':');
      const at = `${String((Number(hour) + 12) % 24).padStart(2, '0')}:00`;
      const other = await desk.set(ada, 'three-tallies', {
        leavesOut: true,
        rule: { ...EVERY_DAY, at },
      });
      assert.equal((await desk.clock(clock)).state, 'ended', 'one clock');
      await desk.due(other, '2026-03-05', 90);
      await desk.look();
      await desk.work();
      assert.deepEqual(await desk.clockRuns(other), []);
      assert.deepEqual(await desk.days(other), [
        { day: '2026-03-05', state: 'skipped', reason: 'stale' },
      ]);
    },
  );

  for (const [overlap, second] of [
    ['skip', 'left out'],
    ['wait', 'waits its turn'],
    ['beside', 'runs beside it'],
  ] as const)
    await t.test(`the last one still runs: ${second}`, async () => {
      const other = await desk.set(ada, 'three-tallies', { overlap });
      await desk.due(other, '2026-03-02');
      await desk.look();
      await desk.due(other, '2026-03-03');
      await desk.look();
      const open = await desk.clockRuns(other);
      const days = await desk.days(other);
      assert.equal(open.length, overlap === 'beside' ? 2 : 1);
      assert.equal(days[1]!.reason, overlap === 'skip' ? 'stillRuns' : null);
      await desk.work();
      if (overlap === 'wait') {
        await desk.pool.query(
          `UPDATE platform.workflow_deferred_starts SET not_before=clock_timestamp() WHERE disposition='deferred'`,
        );
        await desk.work();
      }
      assert.deepEqual(
        (await desk.clockRuns(other)).map(({ status }) => status),
        overlap === 'skip' ? ['COMPLETED'] : ['COMPLETED', 'COMPLETED'],
      );
      await fresh();
    });

  await t.test('a paused clock starts nothing, and goes on after', async () => {
    clock = await desk.set(ada, 'three-tallies');
    await desk.schedules.pause(ada, desk.company, clock);
    await desk.look();
    assert.equal((await desk.clock(clock)).state, 'paused');
    await desk.schedules.resume(ada, desk.company, clock);
    await desk.due(clock, '2026-03-20');
    await desk.look();
    await desk.work();
    assert.deepEqual(await fresh(), THREE);
  });

  await t.test('clock changed after it ran today', async () => {
    const today = await desk.today();
    const runs = async () =>
      (await desk.tallies()).length - made === 3 && (await fresh());
    clock = await desk.set(ada, 'three-tallies');
    await desk.due(clock, today);
    await desk.look();
    await desk.work();
    assert.deepEqual(await runs(), THREE);
    // What the review says of the next time is what comes: here today again.
    const review = await desk.press(ada, 'setClock', 'three-tallies', {
      days: 'every',
      at: '23:59',
      late: 'start',
      overlap: 'skip',
    });
    const row = (await desk.list(ada)).get('three-tallies')!;
    assert.match(review.parts, /23:59/u);
    assert.ok(Date.parse(row.next!) > Date.now());
    assert.ok(Date.parse(row.next!) - Date.now() < 86_400_000);
    clock = await desk.shown(ada, 'three-tallies');
    await desk.due(clock, today);
    await desk.look();
    await desk.work();
    assert.deepEqual(await runs(), THREE);
  });

  await t.test('time zone changed: the row says it', async () => {
    const when = async () => (await desk.list(ada)).get('three-tallies')!.when!;
    clock = await desk.set(ada, 'three-tallies');
    assert.doesNotMatch(await when(), /set it again/iu);
    // As it stands after the zone of the company moved by two hours.
    await desk.query(
      "UPDATE platform.schedules SET next_due_at=next_due_at + interval '2 hours' WHERE (tenant_id,environment_id,schedule_id)=($1,$2,$3)",
      [clock],
    );
    assert.match(await when(), /comes at 09:00.*Set it again/u);
  });

  await t.test('its person leaves: the clock stops and says so', async () => {
    await desk.pool.query(
      "UPDATE platform.staff_accounts SET status='inactive' WHERE tenant_id=$1 AND principal_id=$2",
      [desk.tenantId, ada.principalId],
    );
    try {
      await desk.due(clock, '2026-03-22');
      await desk.look();
      await desk.look();
      await desk.work();
      assert.deepEqual(await desk.clock(clock), {
        state: 'suspended',
        suspended_reason: 'holder',
      });
      assert.deepEqual((await desk.days(clock)).at(-1), {
        day: '2026-03-22',
        state: 'withheld',
        reason: 'holder',
      });
      assert.deepEqual(await fresh(), []);
    } finally {
      await desk.pool.query(
        "UPDATE platform.staff_accounts SET status='active' WHERE tenant_id=$1 AND principal_id=$2",
        [desk.tenantId, ada.principalId],
      );
    }
  });
}

/** A new version goes live: what waits goes on in it, and so does the clock. */
export async function clockMoveScenarios(t: Steps, desk: ClockDesk) {
  const ada = await desk.approver();
  await t.test(
    'a start that waits its turn is carried over to the new version, and the next one starts that too',
    async () => {
      const clock = await desk.set(ada, 'three-tallies', { overlap: 'wait' });
      const made = (await desk.tallies()).length;
      await desk.due(clock, '2026-08-01');
      await desk.look();
      await desk.due(clock, '2026-08-02');
      await desk.look();
      assert.match(
        (await desk.list(ada)).get('three-tallies')!.last!,
        /1 still wait/u,
      );
      const changed = threeTallies();
      await desk.automate({
        ...changed,
        body: changed.body.replace('sdk.now();', ''),
        fixtures: changed.fixtures.map((one) => ({
          ...(one as { event: unknown; effects: unknown[] }),
          effects: (one as { effects: unknown[] }).effects.slice(0, -1),
        })),
      });
      await desk.work();
      await desk.query(
        "UPDATE platform.workflow_deferred_starts SET not_before=clock_timestamp() WHERE (tenant_id,environment_id,disposition)=($1,$2,'deferred')",
      );
      await desk.work();
      await desk.due(clock, '2026-08-03');
      await desk.look();
      await desk.work();
      const { rows } = await desk.query(
        `SELECT i.schedule_day::text AS day, r.status, r.reason, (SELECT count(*)::int FROM platform.workflow_journal j
             WHERE (j.tenant_id,j.environment_id,j.run_id,j.kind)=(r.tenant_id,r.environment_id,r.run_id,'REQUEST')) AS steps
           FROM platform.workflow_instances i JOIN platform.workflow_runs r USING (tenant_id,environment_id,instance_id)
          WHERE (i.tenant_id,i.environment_id,i.schedule_id)=($1,$2,$3) ORDER BY i.schedule_day`,
        [clock],
      );
      assert.deepEqual(rows, [
        {
          day: '2026-08-01',
          status: 'SUSPENDED',
          reason: 'stale-release-pin',
          steps: 0,
        },
        { day: '2026-08-02', status: 'COMPLETED', reason: null, steps: 4 },
        { day: '2026-08-03', status: 'COMPLETED', reason: null, steps: 4 },
      ]);
      assert.equal((await desk.tallies()).length - made, 6);
    },
  );
}
