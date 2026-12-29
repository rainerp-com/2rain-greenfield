/**
 * START-1: the lists that Customize offers for clocks and for what failed, read
 * as their pages read them, and what a person is told: once, only of what is
 * theirs, and never silent because another view of theirs is too long.
 */
import assert from 'node:assert/strict';
import type { TestContext } from 'node:test';

import { CLOCK_COLUMN } from '../../packages/canonical-model/src/clock-source.js';
import { NOBODY } from '../../packages/canonical-model/src/run-ends.js';
import { NOTICE } from '../../packages/canonical-model/src/notice-source.js';
import { WORKFLOW_COLUMN } from '../../packages/canonical-model/src/workflow-sources.js';
import type { TrustedRequestContext } from '../../packages/runtime/src/request-context.js';
import { readSourceView } from './source-lists.js';
import { J, type ClockDesk } from './workflow-clock-desk.js';

type Steps = Pick<TestContext, 'test'>;
const WORKFLOW = 'not-reported';
const listed = (local: string) => `northstar.app:surface.custom_${local}_list`;
const FAILED = 'A workflow you look after has failed.';
const MISSED = 'A clock of yours did not start all it should.';

export async function clockTellScenarios(t: Steps, desk: ClockDesk) {
  const ada = await desk.approver();
  const bea = await desk.somebody('Bea', { may: [], opens: true }, {});
  const read = async (
    person: TrustedRequestContext,
    list: string,
    view: string,
    company: string = desk.company,
  ) =>
    readSourceView(
      desk.queryGateway,
      await desk.gateway.loadView(person),
      listed(list),
      view,
      company,
    );
  /** What somebody is told, in its words, each as often as it is told. */
  const told = async (person: TrustedRequestContext) =>
    (await read(person, 'notices', 'For you')).rows
      .map(({ text }) => text[NOTICE.words])
      .sort();
  // What the tests before this one left open is no part of it.
  // And its starts are no part of the limit of an hour (0067) here.
  await desk.pool.query(
    'UPDATE north_star_internal.workflow_start_limits SET starts_per_hour=5000, workflow_per_hour=5000, runnable=5000, open_runs=5000',
  );
  await desk.stopAll();
  await desk.give(ada, WORKFLOW, bea);
  const clock = await desk.set(bea, WORKFLOW);
  let day = 0;
  const next = async () => {
    day += 1;
    await desk.due(clock, `2026-09-${String(day).padStart(2, '0')}`);
    await desk.look();
  };

  // What waited is stopped as well, so the last time did not go well: this does.
  await next();

  await t.test('the clocks as their page shows them', async () => {
    const all = await read(ada, 'clocks', 'All');
    const text = all.rows.find(({ rowId }) => rowId === WORKFLOW)?.text;
    assert.ok(text, J(all.rows));
    assert.equal(text[CLOCK_COLUMN.workflow], WORKFLOW);
    assert.match(text[CLOCK_COLUMN.when]!, /07:00/u);
    assert.equal(text[CLOCK_COLUMN.clockOf], 'Bea');
    const hand = await desk.somebody('Hand', {});
    assert.deepEqual((await read(hand, 'clocks', 'All')).rows, []);
    assert.deepEqual(await told(hand), []);
  });

  await t.test(
    'what did not start is told to whose clock it is, and no longer once it did',
    async () => {
      assert.deepEqual(await told(bea), []);
      await desk.right(bea, ['errand', 'read'], false);
      await next();
      assert.deepEqual(await told(bea), [MISSED]);
      assert.deepEqual(await told(bea), [MISSED], 'the same one');
      assert.deepEqual(await told(ada), [], 'and to nobody else');
      await desk.right(bea, ['errand', 'read'], true);
      await next();
      await desk.stopAll();
      assert.deepEqual(await told(bea), []);
    },
  );

  await t.test('a failed run is told once to whose it is', async () => {
    await desk.errands.errand('Glue');
    await next();
    await desk.fail();
    assert.deepEqual(await told(bea), [FAILED]);
    assert.deepEqual(await told(bea), [FAILED]);
    assert.deepEqual(await told(ada), []);
    // Also when they may not read what it is about: that may be why it failed.
    await desk.right(bea, ['errand', 'read'], false);
    assert.deepEqual(await told(bea), [FAILED]);
    const [kept] = (await read(bea, 'runs_that_failed', 'All')).rows;
    assert.match(kept!.text[WORKFLOW_COLUMN.title]!, /not shown to you/u);
    await desk.right(bea, ['errand', 'read'], true);
    const { rows } = await read(ada, 'runs_that_failed', 'All');
    assert.equal(rows.length, 1);
    assert.match(rows[0]!.text[WORKFLOW_COLUMN.what]!, /tried ten times/u);
    assert.equal(rows[0]!.text[WORKFLOW_COLUMN.owner], 'Bea');
    const press = await desk.press(bea, 'answerFailed', rows[0]!.rowId, {
      what: 'goOn',
    });
    assert.match(press.said, /goes on where it stood/u);
    await desk.work();
    assert.deepEqual(await told(bea), []);
  });

  await t.test(
    'when who was named and who approved it are both gone, it is everybody’s who may stop a run there',
    async () => {
      const cleo = await desk.somebody('Cleo', { may: [], opens: true }, {});
      await desk.approves(cleo);
      const there = await desk.secondCompany();
      const far = await desk.somebody('Far', { company: there });
      await desk.approves(far);
      await desk.errands.settle();
      await desk.errands.errand('Rope');
      await next();
      await desk.fail();
      assert.deepEqual(await told(cleo), [], 'while it is somebody’s');
      await desk.standing(bea, false);
      await desk.standing(ada, false);
      assert.deepEqual(await told(cleo), [FAILED]);
      assert.deepEqual(await told(cleo), [FAILED], 'the same one');
      const [row] = (await read(cleo, 'runs_that_failed', 'All')).rows;
      assert.equal(row!.text[WORKFLOW_COLUMN.owner], NOBODY);
      assert.equal((await desk.list(cleo)).get(WORKFLOW)!.owner, NOBODY);
      assert.equal(
        (await read(far, 'notices', 'For you', there)).rows.length,
        0,
      );
      await desk.standing(bea, true);
      await desk.standing(ada, true);
      assert.deepEqual(await told(cleo), []);
      await desk.putAway(ada, row!.rowId);
      assert.deepEqual(await told(bea), []);
    },
  );

  await t.test(
    'more than can be listed: that is said, and the others are still told',
    async () => {
      await desk.errands.settle();
      await desk.right(bea, ['errand', 'read'], true);
      for (let from = 0; from < 520; from += 20)
        await Promise.all(
          Array.from({ length: 20 }, (_, at) =>
            desk.world.create('custom_errand', {
              name: `M${String(from + at)}`,
            }),
          ),
        );
      await next();
      for (let more = 1; more > 0;) more = await desk.fail();
      await desk.right(bea, ['errand', 'read'], false);
      await next();
      const { rows: failed } = await desk.query(
        "SELECT count(*)::int AS n FROM platform.workflow_runs WHERE (tenant_id,environment_id,status)=($1,$2,'QUARANTINED')",
      );
      assert.ok(failed[0]!.n > 500, J(failed));
      const { rows, unread } = await read(bea, 'notices', 'For you');
      assert.deepEqual(
        rows.map(({ text }) => text[NOTICE.words]),
        [MISSED],
      );
      assert.equal(unread.length, 1, J(unread));
    },
  );
}
