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
  // Beside one that still runs: only "once for a record" keeps it to one.
  const clock = await desk.set(ada, WORKFLOW, { overlap: 'beside' });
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
  const { named, errand, reports, settle } = desk.errands;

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
    await settle();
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
      await settle();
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
    await settle();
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
    await settle();
  });

  await t.test(
    'a start that was dropped gives its record back: it gets its run, once',
    async () => {
      const bea = await desk.somebody('Bo', { may: [], opens: true }, {});
      await desk.give(ada, WORKFLOW, bea);
      const hers = await desk.set(bea, WORKFLOW, { overlap: 'beside' });
      const starts = async () =>
        (
          await desk.query(
            `SELECT q.disposition, r.status FROM platform.workflow_instances i
               LEFT JOIN platform.workflow_deferred_starts q USING (tenant_id,environment_id,instance_id)
               LEFT JOIN platform.workflow_runs r USING (tenant_id,environment_id,instance_id)
              WHERE (i.tenant_id,i.environment_id,i.trigger_record_id)=($1,$2,$3) ORDER BY i.schedule_day, i.planned_at`,
            [nails],
          )
        ).rows.map(({ disposition, status }) => `${disposition} ${status}`);
      await desk.stopAll();
      // So many have started in this hour that the next one waits its turn.
      const nails = await errand('Nails');
      await next(hers);
      await next(hers);
      assert.deepEqual(await starts(), ['deferred null'], 'it waits, once');
      await desk.standing(bea, false);
      await desk.query(
        "UPDATE platform.workflow_deferred_starts SET not_before=clock_timestamp() WHERE (tenant_id,environment_id,disposition)=($1,$2,'deferred')",
      );
      await desk.pool.query(
        'UPDATE north_star_internal.workflow_start_limits SET starts_per_hour=5000, workflow_per_hour=5000, runnable=5000, open_runs=5000',
      );
      await desk.claim();
      assert.deepEqual(await starts(), ['dismissed null']);
      const again = await desk.set(ada, WORKFLOW);
      assert.deepEqual(await next(again), ['Nails COMPLETED']);
      assert.deepEqual(await next(again), []);
      assert.equal((await starts()).length, 2);
    },
  );

  await t.test(
    'its person leaves: the clock stops as such, whether something was there or not',
    async () => {
      for (const name of [null, 'Tape']) {
        await settle();
        if (name) await errand(name);
        for (const leaves of ['account', 'roles']) {
          const kim = await desk.somebody('Kim', { may: [], opens: true }, {});
          await desk.give(ada, WORKFLOW, kim);
          const hers = await desk.set(kim, WORKFLOW);
          if (leaves === 'account') await desk.standing(kim, false);
          else
            await desk.query(
              'UPDATE platform.current_policy_memberships SET revoked_at=clock_timestamp() WHERE (tenant_id,environment_id,principal_id)=($1,$2,$3)',
              [kim.principalId],
            );
          const what = `${name ?? 'nothing'}, ${leaves}`;
          assert.deepEqual(await next(hers), [], what);
          assert.deepEqual(
            await desk.clock(hers),
            { state: 'suspended', suspended_reason: 'holder' },
            what,
          );
          assert.deepEqual(
            (await desk.days(hers)).map(({ state, reason }) => [state, reason]),
            [['withheld', 'holder']],
            what,
          );
        }
      }
      await settle();
    },
  );

  await t.test(
    'a long view of one company holds up neither the others nor the worker',
    async () => {
      const there = await desk.secondCompany();
      const [here, far] = [
        await desk.set(ada, WORKFLOW),
        await desk.set(ada, WORKFLOW, { company: there }),
      ];
      const stands = async (of: string) => (await desk.days(of)).at(-1)?.state;
      let ends = () => {};
      const long = new Promise<void>((resolve) => (ends = resolve));
      let asked = 0;
      const host = desk.looks(300, async (run) => {
        if (run.legal_entity_id === desk.company) {
          asked += 1;
          await long;
        }
        return { found: 0 };
      });
      await desk.due(here, '2026-08-01', 5);
      await desk.due(far, '2026-08-01');
      await host.poll();
      assert.deepEqual(
        [await stands(here), await stands(far)],
        ['claimed', 'done'],
      );
      await desk.due(far, '2026-08-02');
      await host.poll();
      assert.deepEqual([await stands(far), asked], ['done', 1]);
      ends();
      for (
        let look = 0;
        look < 100 && (await stands(here)) !== 'done';
        look += 1
      )
        await new Promise((resolve) => setTimeout(resolve, 20));
      assert.equal(await stands(here), 'done');
    },
  );
}
