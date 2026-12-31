// postgres-suite: postgres-707 (estimate 150 s)
/**
 * CODE-READ-1 on PostgreSQL: a company's own query over record types that no
 * code names, in two trades, read as the person who asks. Ana sees everything;
 * Ben is a technician of company A alone.
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';

import { COMPANY_QUERY_SOURCE } from '../../packages/canonical-model/src/company-code.js';
import {
  companyQueryColumnId,
  companyQuerySourceId,
  companyQueryTitleId,
} from '../../packages/canonical-model/src/index.js';
import { runLogicBlockIsolate } from '../../packages/postgres-provider/src/logic-block-runtime.js';
import { COMPANY } from '../agent/agent-world.js';
import {
  hideWorth,
  KILN,
  option,
  QUERIES,
  REPAIR,
  REQUEST,
  SKIFF,
} from '../helpers/company-query-fixture.js';
import {
  firings,
  HEAT,
  slowness,
  woodByKiln,
} from '../helpers/company-query-engine.js';
import {
  companyQueryWorld,
  NOT_SHOWN,
  rowsOf,
  type Done,
} from '../helpers/company-query-world.js';
import { oneListAway } from '../helpers/one-list-away.js';
import type { Person } from '../helpers/time-clock-world.js';

test('a pottery: idle 25, 12 and 40 days in two shops, two refused requests', async (t) => {
  const w = await companyQueryWorld(
    'company-query',
    ...QUERIES(),
    ...[
      woodByKiln(),
      woodByKiln(true),
      woodByKiln(false, 'unit'),
      woodByKiln(false, 'title'),
    ].map((block) => ({
      kind: 'saveLogicBlock',
      block,
    })),
    hideWorth,
  );
  await w.benInOneCompany();
  // The company's own day, as the platform hands it in.
  const none = await w.ask(w.ana, 'cold-kilns');
  assert.equal(none.outcome, 'done', JSON.stringify(none));
  const { day } = (none as Done).about.company;
  const ago = (days: number) =>
    new Date(Date.parse(`${day}T00:00:00Z`) - days * 86_400_000)
      .toISOString()
      .slice(0, 10);
  const kiln = (name: string, days: number, company: string = COMPANY) =>
    w.made(
      KILN,
      { name, kind: option(`${KILN}_kind_gas`), last_fired: ago(days) },
      {},
      w.ana,
      company,
    );
  const request = (days: number, answer: string, company: string) =>
    w.made(
      REQUEST,
      {
        name: `Request ${randomUUID().slice(0, 4)}`,
        kind: option(`${REQUEST}_kind_gas`),
        day: ago(days),
        answer: option(`${REQUEST}_answer_${answer}`),
      },
      {},
      w.ana,
      company,
    );
  const tall = await kiln('Tall kiln', 25);
  await kiln('Small kiln', 12);
  await kiln('Old kiln', 40, w.companyB);
  for (const company of [COMPANY, w.companyB]) {
    await request(10, 'refused', company);
    await request(5, 'refused', company);
    await request(3, 'taken', company);
  }

  await t.test(
    'who sees both shops gets two rows, who sees one gets one, and nothing says there was another',
    async () => {
      const both = await w.queries(w.ana, (asked) =>
        asked.askAll({ plan: asked.of('cold-kilns') }, [COMPANY, w.companyB]),
      );
      assert.ok(Array.isArray(both), JSON.stringify(both));
      assert.deepEqual(
        (both as Done[]).flatMap((one) => rowsOf(one, 'kiln', 'days')),
        [
          ['Tall kiln', '25'],
          ['Old kiln', '40'],
        ],
      );
      const hers = await w.ask(w.ana, 'cold-kilns');
      const his = await w.ask(w.ben, 'cold-kilns');
      assert.deepEqual(rowsOf(his, 'kiln', 'days'), [['Tall kiln', '25']]);
      assert.ok(his.outcome === 'done' && hers.outcome === 'done');
      assert.deepEqual(
        { ...his, about: { ...his.about, asAt: '' } },
        { ...hers, about: { ...hers.about, asAt: '' } },
      );
      assert.equal(his.rows[0]!.values.kiln, tall);
      assert.equal(his.rows[0]!.values.missed, '2');
      assert.doesNotMatch(JSON.stringify(his), /Old kiln|not shown/u);
    },
  );

  await t.test(
    'company B, asked for by hand, is told as anything that is not shown',
    async () => {
      assert.deepEqual(await w.ask(w.ben, 'cold-kilns', w.companyB), NOT_SHOWN);
    },
  );

  await t.test('another answer to the question gives other rows', async () => {
    const answer = await w.ask(w.ana, 'cold-kilns', COMPANY, {
      longerThan: 0,
    });
    assert.deepEqual(rowsOf(answer, 'kiln', 'days'), [
      ['Tall kiln', '25'],
      ['Small kiln', '12'],
    ]);
  });

  await t.test(
    'no transaction is open in the database while the program runs',
    async () => {
      const seen: string[][] = [];
      const answer = await w.queries(
        w.ana,
        (asked) =>
          asked.ask({ plan: asked.of('cold-kilns'), company: COMPANY }),
        {
          execute: async (...given) => {
            const { rows } = await w.admin.query<{ held: string }>(
              `SELECT usename || ' ' || state || ': ' || left(query, 200) AS held FROM pg_stat_activity
              WHERE datname = current_database() AND backend_type = 'client backend'
                AND xact_start IS NOT NULL AND pid <> pg_backend_pid()`,
            );
            seen.push(rows.map(({ held }) => held));
            return runLogicBlockIsolate(...given);
          },
        },
      );
      assert.equal(answer.outcome, 'done');
      assert.deepEqual(seen, [[], []]);
    },
  );

  await t.test(
    'an ordinary list shows, sorts, counts and adds up its rows, and a person without the right is told nothing',
    async () => {
      const list = (
        who: Person,
        id: string,
        more: Record<string, unknown> = {},
      ) =>
        w.list(who, KILN, {
          source: companyQuerySourceId(id),
          pageSize: 25,
          ...more,
        });
      const days = companyQueryColumnId('cold-kilns', 'days');
      const shown = await list(w.ben, 'cold-kilns', {
        sort: [{ fieldId: days, direction: 'descending' }],
        totals: [days],
      });
      assert.deepEqual(
        shown.records.map(({ recordId, values }) => [
          recordId,
          values[companyQueryTitleId('cold-kilns', 'kiln')],
          values[days],
        ]),
        [[tall, 'Tall kiln', '25']],
      );
      assert.equal(shown.listCoverage!.totalCount, 1);
      assert.match(JSON.stringify(shown.listCoverage), /"value":"25"/u);
      // A field he may not see is in the query: the list itself is refused.
      assert.equal(
        await list(w.ben, 'dear-skiffs').then(
          () => 'shown',
          (error: Error) => error.name,
        ),
        'SemanticQueryPolicyDeniedError',
      );
      assert.equal((await list(w.ana, 'cold-kilns')).records.length, 1);
    },
  );

  await t.test(
    'rows and figures of an engine are read beside records, and only whole',
    async () => {
      firings.push(
        { kiln: tall, name: 'Tall kiln', wood: '1.25', heat: '900' },
        { kiln: tall, name: 'Tall kiln', wood: '0.5', heat: '900' },
      );
      const his = await w.ask(w.ben, 'wood-by-kiln');
      assert.ok(his.outcome === 'done', JSON.stringify(his));
      assert.deepEqual(
        his.rows.map(({ titles, values }) => [
          titles.kiln,
          values.wood,
          values.unit,
          values.heat,
        ]),
        [['Tall kiln', '1.75', 'cord', '900']],
      );
      // A list's own five seconds begin when its query has answered.
      slowness.ms = 5_200;
      const late = await w.list(w.ana, KILN, {
        source: companyQuerySourceId('wood-by-kiln'),
        pageSize: 25,
      });
      slowness.ms = 0;
      assert.equal(late.records.length, 1);
      // The cost rests on what is kept from him: no part of it is worked out.
      assert.deepEqual(await w.ask(w.ben, 'wood-and-cost'), NOT_SHOWN);
      assert.equal((await w.ask(w.ana, 'wood-and-cost')).outcome, 'done');
      // Nor is what stands beside a column he may read: its unit, its name.
      for (const id of ['wood-unit-kept', 'wood-title-kept']) {
        assert.deepEqual(await w.ask(w.ben, id), NOT_SHOWN, id);
        assert.equal((await w.ask(w.ana, id)).outcome, 'done', id);
      }
    },
  );

  await t.test(
    'a boat yard: a field hidden from the technician stops the whole query before it runs',
    async () => {
      const skiff = await w.made(
        SKIFF,
        { name: 'Heron', worth: '100' },
        { keeper: w.ana.worker },
      );
      for (const [at, cost] of ['60', '45.5'].entries())
        await w.made(
          REPAIR,
          { line_number: String(at + 1), what: 'Planks', cost },
          { parent: skiff },
        );
      const hers = await w.ask(w.ana, 'dear-skiffs');
      assert.deepEqual(rowsOf(hers, 'skiff', 'over'), [['Heron', '5.5']]);
      assert.match(
        String((hers as Done).rows[0]!.values.keeper),
        /^Ana Ruiz worker/u,
      );
      let runs = 0;
      const his = await w.queries(
        w.ben,
        (asked) =>
          asked.ask({ plan: asked.of('dear-skiffs'), company: COMPANY }),
        {
          execute: () => {
            runs += 1;
            return Promise.resolve({ kind: 'execution-failed' });
          },
        },
      );
      assert.deepEqual([his, runs], [NOT_SHOWN, 0]);
    },
  );

  await t.test(
    'a list over a query, without one list, each in turn: no other value',
    async () => {
      const { asked } = await oneListAway({
        admin: w.admin,
        gateway: w.world.runtime.queryGateway,
        run: (work) => w.run(w.ana.actor, (view) => work(view as never)),
        company: COMPANY,
      });
      assert.deepEqual(
        asked.filter((one) => one.startsWith(COMPANY_QUERY_SOURCE)).sort(),
        ['cold-kilns', 'dear-skiffs', 'wood-by-kiln'].map(companyQuerySourceId),
      );
    },
  );

  await t.test('an automation is not a person who asks', async () => {
    await w.admin.query(`
      ALTER TABLE platform.workflow_definitions DISABLE TRIGGER USER;
      SET session_replication_role = replica;
      INSERT INTO platform.workflow_definitions (tenant_id, environment_id, release_id, workflow_id, event_type,
        body_digest, executable, executable_digest, sdk_digest, engine_build, host_version, sdk_version,
        automation_principal_id, authored_by, grants)
      SELECT '${w.tenant}', '${w.environment}', gen_random_uuid(), 'nightly', 'test:event.never', repeat('0', 64),
        'x'::bytea, encode(sha256('x'::bytea), 'hex'), repeat('0', 64), 'x', 'x', 'x',
        '${w.ana.principal}', '${w.ana.principal}', '{"queries":[],"operations":[]}';
      SET session_replication_role = origin;
      ALTER TABLE platform.workflow_definitions ENABLE TRIGGER USER;`);
    const answer = await w.ask(w.ana, 'cold-kilns');
    assert.ok(answer.outcome === 'refused');
    assert.equal(answer.reason, 'notAPerson');
  });
});

test('a query that waits for its yes is tried with what it alone reads of the engines', async () => {
  // No design here has the kilns' firings or their heat: the draft alone does.
  const w = await companyQueryWorld(
    'company-query-trial',
    ...QUERIES(),
    hideWorth,
  );
  await w.benInOneCompany();
  const tall = await w.made(
    KILN,
    { name: 'Tall kiln', kind: option(`${KILN}_kind_gas`) },
    {},
    w.ana,
  );
  firings.splice(0, Infinity, {
    kiln: tall,
    name: 'Tall kiln',
    wood: '1.25',
    heat: '900',
  });
  const tried = (who: Person, withCost: boolean) =>
    w.queries(who, async (asked) => {
      const plan = asked.planned(woodByKiln(withCost));
      assert.ok(typeof plan === 'object', String(plan));
      const answer = await asked.ask({ plan, company: COMPANY });
      // What is live answers on the same page as before.
      const live = await asked.ask({
        plan: asked.of('cold-kilns'),
        company: COMPANY,
      });
      assert.equal(live.outcome, 'done', JSON.stringify(live));
      return answer;
    });
  const his = await tried(w.ben, false);
  assert.ok(his.outcome === 'done', JSON.stringify(his));
  assert.deepEqual(
    his.rows.map(({ titles, values }) => [
      titles.kiln,
      values.wood,
      values.heat,
    ]),
    [['Tall kiln', '1.25', '900']],
    'who tries a draft is told there are no rows',
  );
  // The rights are those of the person who tries it, as for a live one.
  assert.deepEqual(await tried(w.ben, true), NOT_SHOWN);
  assert.equal((await tried(w.ana, true)).outcome, 'done');
  // Nothing of the draft stays: the release knows it as little as before.
  await w.run(w.ana.actor, async ({ engines }) =>
    assert.ok(!engines?.figures.some(({ figureId }) => figureId === HEAT)),
  );
});
