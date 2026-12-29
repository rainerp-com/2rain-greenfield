/**
 * START-1, "it did not happen": a clock looks with a saved view and starts one
 * run for each record it finds, as whose clock it is; once for each record.
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import type { TestContext } from 'node:test';

import type { ClockDesk } from './workflow-clock-desk.js';
import { field } from './workflow-flow-world.js';

type Steps = Pick<TestContext, 'test'>;
const WORKFLOW = 'not-reported';

export async function clockEachScenarios(t: Steps, desk: ClockDesk) {
  const ada = await desk.approver();
  const clock = await desk.set(ada, WORKFLOW);
  let day = 0;
  /** The next day comes; what started for which errand. */
  const next = async (of = clock) => {
    day += 1;
    const on = `2026-06-${String(day).padStart(2, '0')}`;
    await desk.due(of, on);
    await desk.look();
    await desk.work();
    return (await desk.clockRuns(of))
      .filter((run) => run.day === on)
      .map(({ record, status }) => `${named.get(record!) ?? '?'} ${status}`)
      .sort();
  };
  const named = new Map<string, string>();
  const revisions = new Map<string, number>();
  const errand = async (name: string, report?: string) => {
    const { recordId } = await desk.world.create('custom_errand', {
      name,
      ...(report && { report }),
    });
    named.set(recordId, name);
    revisions.set(recordId, 1);
    return recordId;
  };
  const reports = async (recordId: string, report: string | null) => {
    const revision = revisions.get(recordId)!;
    const done = await desk.world.invoke('custom_errand_update', {
      recordId,
      expectedRevision: revision,
      patch: { [field('errand_report')]: report },
    });
    assert.equal(done.outcome, 'succeeded', JSON.stringify(done));
    revisions.set(recordId, revision + 1);
  };

  await t.test('one run for each errand nobody reported on', async () => {
    assert.deepEqual(await next(), [], 'nothing there: nothing started');
    assert.match(
      (await desk.list(ada)).get(WORKFLOW)!.last!,
      /nothing was there/u,
    );
    const [post] = [await errand('Post'), await errand('Keys')];
    await errand('Bread', 'Done at noon');
    assert.deepEqual(await next(), ['Keys COMPLETED', 'Post COMPLETED']);
    assert.match((await desk.list(ada)).get(WORKFLOW)!.last!, /: 2 started\./u);
    const about = await desk.query(
      `SELECT count(*)::int AS n FROM platform.trust_business_change_documents c, jsonb_array_elements(c.changes) x
        WHERE c.tenant_id=$1 AND c.environment_id=$2 AND c.execution_principal_kind='AUTOMATION' AND x->'newState'->>'value'=$3 AND x->>'fieldId' LIKE '%tally_about'`,
      [post],
    );
    assert.equal(about.rows[0]!.n, 1, 'and it is about that errand');
  });

  await t.test(
    'once for each record: not the next day, and not when it comes back',
    async () => {
      assert.deepEqual(await next(), []);
      const milk = await errand('Milk');
      assert.deepEqual(await next(), ['Milk COMPLETED']);
      await reports(milk, 'There was none');
      assert.deepEqual(await next(), []);
      await reports(milk, null);
      assert.deepEqual(await next(), []);
    },
  );

  await t.test('“Start now” and the clock take turns', async () => {
    await errand('Eggs');
    const press = randomUUID();
    const view = await desk.gateway.loadView(ada);
    assert.equal(
      await desk.clocks.startNow(view, desk.company, {
        key: press,
        workflowId: WORKFLOW,
      }),
      'done',
    );
    await desk.pressed(press);
    day += 1;
    await desk.due(clock, `2026-06-${String(day).padStart(2, '0')}`);
    await Promise.all([desk.look(), desk.look()]);
    await desk.look();
    await desk.work();
    const all = [
      ...(await desk.clockRuns(press)),
      ...(await desk.clockRuns(clock)),
    ].filter(({ record }) => named.get(record!) === 'Eggs');
    assert.deepEqual(
      all.map(({ status }) => status),
      ['COMPLETED'],
    );
  });

  await t.test(
    'each stays in its company: those of another are not looked for',
    async () => {
      const there = await desk.secondCompany();
      await desk.world.invoke('custom_errand_create', {
        recordId: randomUUID(),
        legalEntityId: there,
        values: { [field('errand_name')]: 'Far away' },
      });
      assert.deepEqual(await next(), []);
    },
  );

  await t.test(
    'who may not see all of what it goes by: said, and nothing is started',
    async () => {
      const bea = await desk.somebody(
        'Bea',
        { may: [], opens: true },
        { may: [['tally', 'create']] },
      );
      await desk.give(ada, WORKFLOW, bea);
      const hers = await desk.set(bea, WORKFLOW);
      await errand('Soap');
      assert.deepEqual(await next(hers), []);
      const row = (await desk.list(bea)).get(WORKFLOW)!;
      assert.match(row.last!, /may not see all of the list/u);
      assert.match(row.went!, /missed/u);
      assert.equal((await desk.clock(hers)).state, 'active');
      // Somebody who may takes it over, and it is made up for.
      const again = await desk.set(ada, WORKFLOW);
      assert.deepEqual(await next(again), ['Soap COMPLETED']);
    },
  );

  await t.test('more than one page: each once, none left', async () => {
    const mine = await desk.set(ada, WORKFLOW);
    for (let from = 0; from < 130; from += 10)
      await Promise.all(
        Array.from({ length: 10 }, (_, at) => errand(`N${String(from + at)}`)),
      );
    day += 1;
    const on = `2026-06-${String(day).padStart(2, '0')}`;
    await desk.due(mine, on);
    await desk.look();
    const { rows } = await desk.query(
      `SELECT count(*)::int AS starts, count(DISTINCT trigger_record_id)::int AS records FROM platform.workflow_instances
        WHERE (tenant_id,environment_id,schedule_id,schedule_day)=($1,$2,$3,$4::date)`,
      [mine, on],
    );
    assert.deepEqual(rows[0], { starts: 130, records: 130 });
    const { last } = (await desk.list(ada)).get(WORKFLOW)!;
    // More than may be open at once wait for their turn, and that is said.
    const told = /: (\d+) started, (\d+) still wait for their turn/u.exec(
      last!,
    );
    assert.equal(Number(told?.[1]) + Number(told?.[2]), 130, last!);
  });
}
