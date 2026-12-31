/**
 * START-1: a run by the clock has the rights of today of the person whose clock
 * it is, cut to what the workflow was approved for. It reads as them and writes
 * as its robot, for them. What is lost stops it, and nothing is done twice.
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import type { TestContext } from 'node:test';

import type { TrustedRequestContext } from '../../packages/runtime/src/request-context.js';
import type { WorkflowRunPin } from '../../packages/postgres-provider/src/workflow-execution.js';
import { PostgresWorkflowGateway } from '../../packages/postgres-provider/src/workflow-gateway.js';
import {
  ERRAND,
  ERRAND_VIEW,
  J,
  ROUND,
  type ClockDesk,
} from './workflow-clock-desk.js';
import { companyOf, field, query } from './workflow-flow-world.js';

type Steps = Pick<TestContext, 'test'>;
const ROUNDS = query('round_list');
const [NAME, WORTH] = [field('round_name'), field('round_worth')];
const WORKFLOW = 'three-tallies';
const LOST = 'clock-person-no-right';

/** What the gateway answers a run by the clock of this person. No run is made:
 * no workflow may read a type of which something is kept from a role. */
export async function clockReadScenarios(t: Steps, desk: ClockDesk) {
  const { world, company } = desk;
  const [zed, yan] = [
    await desk.somebody('Zed', { key: 'runner' }),
    await desk.somebody('Yan', { key: 'desk', company }),
  ];
  const me = await desk.is(zed, 'Zed the runner');
  await world.create(
    'custom_round',
    { name: 'North', worth: '2.5' },
    { runner: me },
  );
  await world.create('custom_round', { name: 'South', worth: '9' });
  const pinned = await desk.pin(WORKFLOW);
  /** The rounds there are for this person, each with its worth. */
  const rounds = async (
    person: TrustedRequestContext,
    more: Partial<WorkflowRunPin> = {},
  ) => {
    const run: WorkflowRunPin = {
      ...pinned,
      trigger_principal_id: person.principalId,
      grants: { ...pinned.grants, queries: [ROUNDS] },
      ...more,
    };
    const input = { [companyOf('round_list')]: company };
    const found = (await desk.gateway.dispatch(
      run,
      { kind: 'query', id: ROUNDS, input },
      randomUUID(),
    )) as unknown as {
      records: { values: Record<string, string | null | undefined> }[];
    };
    return found.records
      .map(({ values }) =>
        [values[NAME], values[WORTH]].filter((one) => one).join(' '),
      )
      .sort();
  };
  const ALL = ['North 2.50', 'South 9.00'];
  /** What whoever approved it held of rounds that day, held otherwise. */
  const approved = (
    change: (
      one: WorkflowRunPin['approver_grants'][number],
    ) => WorkflowRunPin['approver_grants'],
  ) => ({
    approver_grants: pinned.approver_grants.flatMap((one) =>
      one[1] === ROUND ? change(one) : [one],
    ),
  });

  await t.test(
    'another role than the approver’s, and for one company only, is enough',
    async () => {
      const one = await desk.somebody('One', { company });
      assert.deepEqual(await rounds(one), ALL);
      assert.deepEqual(
        await rounds(
          one,
          approved(([permission, on, , role]) => [
            [permission, on, company, role],
          ]),
        ),
        ALL,
        'and so is an approver who held it for this company alone',
      );
    },
  );

  await t.test('who sees only their own records finds only those', async () => {
    // And no worth, as on any page: another role is kept from it on them all.
    assert.deepEqual(await rounds(zed), ['North']);
    const both = await desk.somebody(
      'Both',
      { key: 'runner', company },
      { company: randomUUID() },
    );
    assert.deepEqual(
      await rounds(both),
      [],
      'all of it in another company gives nothing here',
    );
  });

  await t.test(
    'what is kept from the person is kept from the run',
    async () => {
      assert.deepEqual(await rounds(yan), ['North', 'South']);
    },
  );

  await t.test(
    'and what was kept from whoever approved it, whatever the person sees',
    async () => {
      const all = await desk.somebody('All', {});
      assert.deepEqual(await rounds(all), ALL);
      // The very role that the approver's rights came from is the desk's.
      const role = pinned.approver_grants.find(([, on]) => on === ROUND)![3];
      await desk.query(
        "UPDATE platform.current_policy_roles SET role_key='staff-business:desk:' || role_id, revoked_at=clock_timestamp() WHERE (tenant_id,environment_id,role_id)=($1,$2,$3)",
        [role],
      );
      try {
        assert.deepEqual(
          await rounds(all),
          ['North', 'South'],
          'though it was taken away since',
        );
        await assert.rejects(
          rounds(
            all,
            approved(([permission, on, held_in]) => [
              [permission, on, held_in, randomUUID()],
            ]),
          ),
          { message: LOST },
          'a role that is not known is no word for anything',
        );
      } finally {
        await desk.query(
          "UPDATE platform.current_policy_roles SET role_key='flow-approver', revoked_at=NULL WHERE (tenant_id,environment_id,role_id)=($1,$2,$3)",
          [role],
        );
      }
    },
  );

  await t.test(
    'a role of somebody else that changes while a view is looked through is no lost right',
    async () => {
      const [all, ivo] = [
        await desk.somebody('Look', {}),
        await desk.somebody('Ivo', {}),
      ];
      let loads = 0;
      /** The rights are loaded for a look, and then somebody loses one. */
      class Moving extends PostgresWorkflowGateway {
        override async loadView(
          person: Parameters<PostgresWorkflowGateway['loadView']>[0],
        ) {
          const view = await super.loadView(person);
          loads += 1;
          if (loads === 3) await desk.right(ivo, ['tally', 'create'], false);
          return view;
        }
      }
      const looks = (person: TrustedRequestContext) =>
        new Moving(desk.runtimePool, []).found(
          { ...pinned, trigger_principal_id: person.principalId },
          {
            recordTypeId: ERRAND,
            viewId: ERRAND_VIEW,
            again: 'once',
          } as never,
          () => Promise.resolve(),
        );
      assert.deepEqual(await looks(all), { found: 0 });
      assert.ok(loads > 3, 'it looked anew');
      await desk.right(all, ['errand', 'read'], false);
      loads = 0;
      assert.deepEqual(await looks(all), { why: 'noRight' });
    },
  );

  await t.test('what either never had is refused, in its words', async () => {
    const none = await desk.somebody('None', { may: [['tally', 'read']] });
    await assert.rejects(rounds(none), { message: LOST });
    const elsewhere = await desk.somebody('Else', { company: randomUUID() });
    await assert.rejects(rounds(elsewhere), { message: LOST });
    const all = await desk.somebody('Any', {});
    await assert.rejects(
      rounds(
        all,
        approved(() => []),
      ),
      { message: LOST },
    );
  });
}

/** Whole runs: of somebody whose rights change under them. */
export async function clockRightScenarios(t: Steps, desk: ClockDesk) {
  const ada = await desk.approver();
  await desk.world.create('custom_errand', { name: 'Fetch', worth: '2.5' });
  // The robot holds no role at all in any of these.
  await desk.query(
    `UPDATE platform.current_policy_memberships SET revoked_at=clock_timestamp()
      WHERE (tenant_id,environment_id)=($1,$2) AND principal_id IN (SELECT automation_principal_id FROM platform.workflow_definitions)`,
  );
  let day = 1;
  let made = (await desk.made()).length;
  const fresh = async () => {
    const all = await desk.made();
    const since = all.slice(made);
    made = all.length;
    return since;
  };
  /** Their clock, whose workflow is given to them, and its time has come. */
  const begins = async (person: TrustedRequestContext) => {
    await desk.give(ada, WORKFLOW, person);
    const clock = await desk.set(person, WORKFLOW);
    day += 1;
    await desk.due(clock, `2026-04-${String(day).padStart(2, '0')}`);
    await desk.look();
    const [run] = await desk.clockRuns(clock);
    assert.ok(run, J(await desk.days(clock)));
    return {
      runId: run.run_id,
      now: async () => {
        const [found] = await desk.clockRuns(clock);
        return [found!.status, found!.reason];
      },
    };
  };
  const step = () => desk.execution.tick(desk.scope);
  const opens = { may: [], opens: true } as const;

  await t.test(
    'its person’s rights do the work, for them; the robot has none',
    async () => {
      const bea = await desk.somebody('Bea', opens, { company: desk.company });
      const run = await begins(bea);
      await desk.work();
      assert.deepEqual(await run.now(), ['COMPLETED', null]);
      assert.deepEqual(
        await fresh(),
        ['first', 'second', 'third'].map((name) => ({
          name,
          found: 'Fetch 2.50',
          by: `AUTOMATION for ${bea.principalId}`,
        })),
      );
    },
  );

  await t.test(
    'a right that is lost stops it; given back, it goes on when a person says so, and does nothing twice',
    async () => {
      const cas = await desk.somebody('Cas', opens, {});
      const run = await begins(cas);
      const before: string[] = [];
      while (!before.length) {
        await step();
        before.push(...(await fresh()).map(({ name }) => name));
      }
      assert.deepEqual(before, ['first']);
      await desk.right(cas, ['tally', 'create'], false);
      await desk.work();
      assert.deepEqual(await run.now(), ['SUSPENDED', LOST]);
      assert.deepEqual(await fresh(), []);
      await desk.right(cas, ['tally', 'create'], true);
      await desk.work();
      assert.deepEqual(await run.now(), ['SUSPENDED', LOST], 'not by itself');
      const told = await desk.failed(cas, run.runId);
      assert.deepEqual(
        [told?.mine, told?.mayGoOn, told?.gone],
        [true, true, null],
      );
      assert.equal(await desk.goOn(cas, run.runId), true);
      assert.equal(await desk.goOn(cas, run.runId), false, 'once');
      await desk.work();
      assert.deepEqual(await run.now(), ['COMPLETED', null]);
      assert.deepEqual(
        [...before, ...(await fresh()).map(({ name }) => name)],
        ['first', 'second', 'third'],
      );
    },
  );

  await t.test(
    'an account that is being changed is not waited for: it is tried again, and not counted',
    async () => {
      const dan = await desk.somebody('Dan', opens, {});
      const run = await begins(dan);
      const other = await desk.pool.connect();
      try {
        await other.query('BEGIN');
        await other.query(
          'SELECT 1 FROM platform.staff_accounts WHERE principal_id=$1 FOR UPDATE',
          [dan.principalId],
        );
        for (let pass = 0; pass < 12; pass += 1) await step();
        assert.deepEqual(await run.now(), ['RUNNABLE', null]);
        assert.deepEqual(await fresh(), []);
        assert.equal(await desk.tries(run.runId), 0);
        // It ends the account: what it waits for is not held by a step.
        await other.query(
          'SELECT 1 FROM platform.current_policy_epochs WHERE tenant_id=$1 FOR UPDATE',
          [desk.tenantId],
        );
        await other.query('COMMIT');
      } finally {
        await other.query('ROLLBACK');
        other.release();
      }
      await desk.work();
      assert.deepEqual(await run.now(), ['COMPLETED', null]);
      assert.equal((await fresh()).length, 3);
    },
  );

  await t.test(
    'a role of somebody else changes between the question and the write: it is asked again, and goes on',
    async () => {
      const fay = await desk.somebody('Fay', opens, {});
      const ivo = await desk.somebody('Ivo', {});
      const run = await begins(fay);
      // Past its reading: from here on, what it asks for is to write.
      const before: string[] = [];
      while (!before.length) {
        await step();
        before.push(...(await fresh()).map(({ name }) => name));
      }
      const other = await desk.pool.connect();
      let met = false;
      try {
        await other.query('BEGIN');
        await other.query(
          'SELECT 1 FROM platform.current_policy_epochs WHERE tenant_id=$1 FOR UPDATE',
          [desk.tenantId],
        );
        const { rows } = await other.query<{ pid: number }>(
          'SELECT pg_backend_pid() AS pid',
        );
        /** The question was answered, and the write waits for the rights, which
         * are all that is held here. */
        const stands = async () =>
          (
            await desk.pool.query(
              'SELECT 1 FROM pg_stat_activity WHERE $1=ANY(pg_blocking_pids(pid))',
              [rows[0]!.pid],
            )
          ).rows.length > 0;
        // Not every pass writes: the first that does is the one that is met.
        for (let pass = 0; pass < 5 && !met; pass += 1) {
          let over = false;
          const going = step().finally(() => {
            over = true;
          });
          while (!over && !met) {
            met = await stands();
            if (!met) await new Promise((resolve) => setTimeout(resolve, 20));
          }
          if (met) {
            // Somebody it has nothing to do with loses a right.
            await other.query(
              `UPDATE platform.current_policy_permission_grants g SET revoked_at=clock_timestamp() FROM platform.current_policy_memberships m
                WHERE (m.tenant_id,m.environment_id,m.role_id)=(g.tenant_id,g.environment_id,g.role_id) AND m.principal_id=$1 AND g.permission_id LIKE '%tally_create'`,
              [ivo.principalId],
            );
            await other.query('COMMIT');
          }
          await going;
        }
      } finally {
        await other.query('ROLLBACK');
        other.release();
      }
      assert.ok(met, 'the role changed between the question and the write');
      assert.deepEqual(await fresh(), [], 'that write was not made');
      assert.deepEqual(await run.now(), ['RUNNABLE', null]);
      assert.equal(await desk.tries(run.runId), 0);
      await desk.work();
      assert.deepEqual(await run.now(), ['COMPLETED', null]);
      assert.deepEqual(
        [...before, ...(await fresh()).map(({ name }) => name)],
        ['first', 'second', 'third'],
      );
    },
  );

  await t.test(
    'whose clock it is and whose workflow it is are two: both are told, and either lets it go on or puts it away',
    async () => {
      const gil = await desk.somebody('Gil', opens, {});
      const hal = await desk.somebody('Hal', opens, {});
      const ivy = await desk.somebody('Ivy', opens, {});
      const stops = async () => {
        await desk.right(gil, ['tally', 'create'], false);
        await desk.work();
        await desk.right(gil, ['tally', 'create'], true);
      };
      const run = await begins(gil);
      await desk.give(ada, WORKFLOW, hal);
      await stops();
      for (const one of [gil, hal]) {
        const told = await desk.failed(one, run.runId);
        assert.deepEqual(
          [told?.mine, told?.mayGoOn, told?.ownerName],
          [true, true, 'Gil and Hal'],
        );
      }
      assert.equal(await desk.failed(ivy, run.runId), undefined);
      for (const asked of ['workflow_try_again', 'workflow_stop_run'])
        assert.equal(await desk.asks(ivy, asked, run.runId), false, asked);
      assert.equal(await desk.goOn(hal, run.runId), true);
      await stops();
      assert.equal(await desk.goOn(gil, run.runId), true);
      await stops();
      assert.equal(await desk.putAway(hal, run.runId), true);
      assert.deepEqual(await run.now(), ['CANCELLED', 'put-away']);
      await fresh();
    },
  );

  await t.test(
    'who has left: it stops, goes on for nobody, and somebody else sets the clock',
    async () => {
      const eve = await desk.somebody('Eve', opens, {});
      const run = await begins(eve);
      await step();
      await desk.standing(eve, false);
      await desk.work();
      assert.deepEqual(await run.now(), ['SUSPENDED', LOST]);
      const told = await desk.failed(ada, run.runId);
      assert.deepEqual([told?.mayGoOn, told?.gone], [false, 'Eve']);
      assert.equal(await desk.goOn(ada, run.runId), false);
      const next = await desk.set(ada, WORKFLOW);
      await desk.due(next, '2026-05-01');
      await desk.look();
      await desk.work();
      assert.equal((await desk.clockRuns(next))[0]!.status, 'COMPLETED');
      await fresh();
      await desk.standing(eve, true);
      assert.equal(await desk.goOn(ada, run.runId), true, 'back again');
      await desk.work();
      assert.equal((await fresh()).length, 3);
    },
  );
}
