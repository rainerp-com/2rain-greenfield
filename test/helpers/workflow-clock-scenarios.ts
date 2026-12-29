/** START-1: what can happen to a clock of a company and to what it starts. */
import assert from 'node:assert/strict';
import type { TestContext } from 'node:test';

import { threeTallies, type ClockDesk } from './workflow-clock-desk.js';

type Steps = Pick<TestContext, 'test'>;
const seen = (runs: Awaited<ReturnType<ClockDesk['clockRuns']>>) =>
  runs.map(({ day, status, late }) => [day, status, late]);
const THREE = ['first', 'second', 'third'];

export async function clockScenarios(t: Steps, desk: ClockDesk) {
  const ada = await desk.approver();
  const clock = await desk.set(ada, 'three-tallies');
  let made = 0;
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
    'a worker that dies after the start starts nothing again',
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
      await Promise.all([desk.look(), desk.look()]);
      await desk.work();
      assert.deepEqual(seen(await desk.clockRuns(clock)).slice(1), [
        ['2026-03-03', 'COMPLETED', false],
      ]);
      assert.deepEqual(
        (await desk.days(clock)).map(({ state }) => state),
        ['done', 'done'],
      );
      assert.deepEqual(await fresh(), THREE);
    },
  );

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
    'too late is left out where the company chose that',
    async () => {
      const other = await desk.set(ada, 'three-tallies');
      await desk.schedules.setCatchUp(ada, desk.company, other, {
        catchUp: 'latestOnly',
        staleAfterMinutes: 60,
      });
      await desk.due(other, '2026-03-05', 90);
      await desk.look();
      await desk.work();
      assert.deepEqual(await desk.clockRuns(other), []);
      assert.deepEqual(await desk.days(other), [
        { day: '2026-03-05', state: 'skipped', reason: 'stale' },
      ]);
      await desk.schedules.end(ada, desk.company, other);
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
      await desk.schedules.end(ada, desk.company, other);
      await fresh();
    });

  await t.test('a paused clock starts nothing, and goes on after', async () => {
    await desk.schedules.pause(ada, desk.company, clock);
    await desk.look();
    assert.equal((await desk.clock(clock)).state, 'paused');
    await desk.schedules.resume(ada, desk.company, clock);
    await desk.due(clock, '2026-03-20');
    await desk.look();
    await desk.work();
    assert.deepEqual(await fresh(), THREE);
  });

  await t.test(
    'the program changed: the next time starts the one that is live',
    async () => {
      await desk.automate({
        ...threeTallies(),
        body: threeTallies().body.replace('sdk.now();\n      [', '['),
        fixtures: threeTallies().fixtures.map((one) => ({
          ...(one as { event: unknown; effects: unknown[] }),
          effects: (one as { effects: unknown[] }).effects.slice(1),
        })),
      });
      await desk.due(clock, '2026-03-21');
      await desk.look();
      await desk.work();
      const { rows } = await desk.pool.query<{ steps: number }>(
        `SELECT count(*)::int AS steps FROM platform.workflow_journal j JOIN platform.workflow_runs r USING (tenant_id,environment_id,run_id)
           JOIN platform.workflow_instances i USING (tenant_id,environment_id,instance_id)
          WHERE i.schedule_id=$1 AND i.schedule_day='2026-03-21' AND j.kind='REQUEST'`,
        [clock],
      );
      assert.equal(rows[0]!.steps, 4);
      assert.deepEqual(await fresh(), THREE);
    },
  );

  await t.test('its person leaves: the clock stops and says so', async () => {
    await desk.pool.query(
      "UPDATE platform.staff_accounts SET status='disabled' WHERE tenant_id=$1 AND principal_id=$2",
      [desk.tenantId, ada.principalId],
    );
    await desk.due(clock, '2026-03-22');
    await desk.look();
    await desk.look();
    await desk.work();
    assert.deepEqual(await desk.clock(clock), {
      state: 'suspended',
      suspended_reason: 'holder',
    });
    assert.equal((await desk.days(clock)).at(-1)!.reason, 'holder');
    assert.deepEqual(await fresh(), []);
    await desk.pool.query(
      "UPDATE platform.staff_accounts SET status='active' WHERE tenant_id=$1 AND principal_id=$2",
      [desk.tenantId, ada.principalId],
    );
  });
}
