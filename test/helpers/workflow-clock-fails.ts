/**
 * START-1: a run that is killed in the middle, one that fails at a step, one
 * that keeps failing. Nothing is done twice, the owner learns of it once, and a
 * person lets it go on or puts it away.
 */
import assert from 'node:assert/strict';
import type { TestContext } from 'node:test';

import {
  MOST_TRIES,
  PostgresWorkflowExecution,
} from '../../packages/postgres-provider/src/workflow-execution.js';
import { J, type ClockDesk } from './workflow-clock-desk.js';

type Steps = Pick<TestContext, 'test'>;
const WORKFLOW = 'three-tallies';
const THREE = ['first', 'second', 'third'];

export async function clockFailScenarios(t: Steps, desk: ClockDesk) {
  const ada = await desk.approver();
  const clock = await desk.set(ada, WORKFLOW);
  let day = 0;
  let made = (await desk.made()).length;
  const fresh = async () => {
    const all = await desk.tallies();
    const since = all.slice(made);
    made = all.length;
    return since;
  };
  const begins = async () => {
    day += 1;
    await desk.due(clock, `2026-07-${String(day).padStart(2, '0')}`);
    await desk.look();
    const run = (await desk.clockRuns(clock)).at(-1)!;
    return {
      id: run.run_id,
      now: async () => {
        const found = (await desk.clockRuns(clock)).find(
          ({ run_id }) => run_id === run.run_id,
        )!;
        return [found.status, found.reason];
      },
    };
  };
  const step = (execution = desk.execution) => execution.tick(desk.scope);
  /** What stands in the way of the tally of this name, as the database says it. */
  const blocked = async (name: string, sqlstate: string) => {
    await desk.pool.query(
      `CREATE OR REPLACE FUNCTION public.start_1_in_the_way() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN
         IF NEW.record_type = 'northstar.app:entity.custom_tally' AND NEW.changes::text LIKE '%"${name}"%'
           THEN RAISE EXCEPTION 'in the way' USING ERRCODE='${sqlstate}'; END IF; RETURN NEW; END $$`,
    );
    await desk.pool.query(
      'CREATE OR REPLACE TRIGGER start_1_in_the_way BEFORE INSERT ON platform.trust_business_change_documents FOR EACH ROW EXECUTE FUNCTION public.start_1_in_the_way()',
    );
  };
  const cleared = () =>
    desk.pool.query(
      'DROP TRIGGER start_1_in_the_way ON platform.trust_business_change_documents',
    );
  /** Passes until the run stands still, the clock of the worker moved on. */
  const passes = async (most: number) => {
    let failed = 0;
    for (let pass = 0; pass < most; pass += 1) {
      await step().catch(() => {
        failed += 1;
      });
      desk.later(20 * 60_000);
    }
    return failed;
  };

  await t.test('killed right after a write: it is not made again', async () => {
    const run = await begins();
    let writes = 0;
    const dying = new PostgresWorkflowExecution(
      desk.worker,
      desk.runtimePool,
      desk.gateway,
      () => {
        writes += 1;
        return writes === 2
          ? Promise.reject(new Error('the process is gone'))
          : Promise.resolve();
      },
    );
    let died = false;
    for (let pass = 0; pass < 12 && !died; pass += 1)
      await step(dying).catch(() => {
        died = true;
      });
    assert.equal(died, true);
    assert.deepEqual(await fresh(), ['first', 'second']);
    desk.later(60_000);
    await desk.work();
    assert.deepEqual(await run.now(), ['COMPLETED', null]);
    assert.deepEqual(await fresh(), ['third']);
  });

  await t.test(
    'step 3 of 5 keeps failing: an end to trying, told once, and it goes on from there',
    async () => {
      const run = await begins();
      await blocked('second', 'P0001');
      const failed = await passes(20);
      assert.equal(failed, MOST_TRIES, 'so often, and then no more');
      assert.deepEqual(await run.now(), ['QUARANTINED', 'kept-failing']);
      assert.deepEqual(await fresh(), ['first']);
      const told = await desk.failed(ada, run.id);
      assert.deepEqual([told?.mine, told?.mayGoOn], [true, true]);
      assert.equal(told!.steps.filter(({ finished }) => finished).length, 2);
      await cleared();
      await desk.work();
      assert.deepEqual(await run.now(), ['QUARANTINED', 'kept-failing']);
      const pressed = await desk.press(ada, 'answerFailed', run.id, {
        what: 'goOn',
      });
      assert.match(pressed.said, /goes on where it stood/u);
      // The whole workflow as a picture, and how far this run has come.
      for (const said of [
        'The clock starts it. Then 1.',
        '1. Reads Errand list. Then 2. Done.',
        '2. Does by itself: Tally create, again and again. Then 2 again, or 3. It is here.',
        '3. Looks at the time. Then it ends. Not reached.',
      ])
        assert.ok(pressed.picture.includes(said), J(pressed.picture));
      desk.later(60_000);
      await desk.work();
      assert.deepEqual(await run.now(), ['COMPLETED', null]);
      assert.deepEqual(await fresh(), ['second', 'third']);
      assert.equal(await desk.failed(ada, run.id), undefined, 'told no longer');
    },
  );

  await t.test(
    'a lost connection and its like wait, and are not counted',
    async () => {
      const run = await begins();
      for (const sqlstate of ['40001', '55P03', '57P01']) {
        await blocked('first', sqlstate);
        await passes(MOST_TRIES + 2);
        assert.deepEqual(await run.now(), ['RUNNABLE', null], sqlstate);
        assert.equal(await desk.tries(run.id), 0, sqlstate);
      }
      await cleared();
      await desk.work();
      assert.deepEqual(await run.now(), ['COMPLETED', null]);
      assert.deepEqual(await fresh(), THREE);
    },
  );

  await t.test('a failed run can be put away', async () => {
    const run = await begins();
    await blocked('first', 'P0001');
    await passes(20);
    await cleared();
    const hand = await desk.somebody('Hand', {});
    for (const asked of ['workflow_stop_run', 'workflow_try_again'])
      assert.equal(await desk.asks(hand, asked, run.id), false, asked);
    assert.match(
      (await desk.press(ada, 'answerFailed', run.id, { what: 'putAway' })).said,
      /put away/u,
    );
    assert.deepEqual(await run.now(), ['CANCELLED', 'put-away']);
    assert.equal(await desk.failed(ada, run.id), undefined);
    assert.equal(await desk.goOn(ada, run.id), false);
    assert.deepEqual(await fresh(), []);
  });
}
