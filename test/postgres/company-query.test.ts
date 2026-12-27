// postgres-suite: postgres-626 (estimate 150 s)
/**
 * CODE-READ-1 on PostgreSQL: a company's own query over record types that no
 * code names, in two trades, read as the person who asks. Ana sees everything;
 * Ben is a technician of company A alone.
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';

import {
  companyQueryColumnId,
  companyQuerySourceId,
  companyQueryTitleId,
  type CompanyAnswer,
} from '../../packages/canonical-model/src/index.js';
import { runLogicBlockIsolate } from '../../packages/postgres-provider/src/logic-block-runtime.js';
import { COMPANY } from '../agent/agent-world.js';
import {
  coldKilns,
  hideAnswers,
  hideWorth,
  KILN,
  option,
  ownSkiffs,
  QUERIES,
  REPAIR,
  REQUEST,
  seesKeepers,
  SKIFF,
  tradesRelease,
} from '../helpers/company-query-fixture.js';
import { firings, woodByKiln } from '../helpers/company-query-engine.js';
import { roleReadsWorldOf } from '../helpers/role-reads-world.js';
import type { Person } from '../helpers/time-clock-world.js';

type Done = Extract<CompanyAnswer, { outcome: 'done' }>;
const NOT_SHOWN = {
  outcome: 'refused',
  reason: 'notShown',
  words: 'This rests on something that is not shown to you.',
};

async function world(name: string, ...changes: readonly unknown[]) {
  const w = await roleReadsWorldOf(name, tradesRelease(...changes));
  /** Ben holds his role in company A from now on, and nothing in company B. */
  const benInOneCompany = () =>
    w.admin.query(
      `UPDATE platform.current_policy_memberships SET legal_entity_id = $4
        WHERE (tenant_id, environment_id, principal_id) = ($1, $2, $3) AND revoked_at IS NULL`,
      [w.tenant, w.environment, w.ben.principal, COMPANY],
    );
  const queries = <T>(
    who: Person,
    work: (
      asked: Awaited<ReturnType<typeof w.world.runtime.companyQueries>>,
    ) => Promise<T>,
    options: Parameters<typeof w.world.runtime.companyQueries>[1] = {},
  ) =>
    w.run(who.actor, async (view) =>
      work(await w.world.runtime.companyQueries(view as never, options)),
    );
  const ask = (
    who: Person,
    id: string,
    company: string = COMPANY,
    answers = {},
  ): Promise<CompanyAnswer> =>
    queries(who, (asked) =>
      asked.ask({ plan: asked.of(id), company, answers }),
    );
  return { ...w, benInOneCompany, queries, ask };
}
const rowsOf = (answer: CompanyAnswer, record: string, value: string) => {
  assert.equal(answer.outcome, 'done', JSON.stringify(answer));
  return (answer as Done).rows.map(({ titles, values }) => [
    titles[record],
    values[value],
  ]);
};

test('a pottery: idle 25, 12 and 40 days in two shops, two refused requests', async (t) => {
  const w = await world(
    'company-query',
    ...QUERIES(),
    ...[woodByKiln(), woodByKiln(true)].map((block) => ({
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
              WHERE datname = current_database() AND xact_start IS NOT NULL AND pid <> pg_backend_pid()`,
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
      assert.equal((await list(w.ana, 'dear-skiffs')).records.length, 0);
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
      // The cost rests on what is kept from him: no part of it is worked out.
      assert.deepEqual(await w.ask(w.ben, 'wood-and-cost'), NOT_SHOWN);
      assert.equal((await w.ask(w.ana, 'wood-and-cost')).outcome, 'done');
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

test('who is kept to their own records gets no answer worked out from a part, unless the design says so', async () => {
  const w = await world(
    'company-query-own',
    ...QUERIES(),
    {
      kind: 'saveLogicBlock',
      block: { ...coldKilns(1), logicBlockId: 'one-kiln' },
    },
    seesKeepers,
    ownSkiffs,
    hideAnswers,
  );
  const skiff = async (name: string, keeper: string, cost: string) => {
    const id = await w.made(SKIFF, { name, worth: '100' }, { keeper });
    await w.made(
      REPAIR,
      { line_number: '1', what: 'Mast', cost },
      { parent: id },
    );
  };
  await skiff('Heron', w.ana.worker, '180');
  await skiff('Tern', w.ben.worker, '120');
  assert.deepEqual(
    rowsOf(await w.ask(w.ana, 'dear-skiffs'), 'skiff', 'over').sort(),
    [
      ['Heron', '80'],
      ['Tern', '20'],
    ],
  );
  assert.deepEqual(await w.ask(w.ben, 'dear-skiffs'), NOT_SHOWN);
  const own = await w.ask(w.ben, 'my-dear-skiffs');
  assert.deepEqual(rowsOf(own, 'skiff', 'over'), [['Tern', '20']]);
  assert.ok(own.outcome === 'done');
  assert.equal(own.about.onlyOwn, true);
  // A hidden field that only narrows a read is no column, and tells as much.
  assert.deepEqual(
    await w.ask(w.ben, 'cold-kilns').catch((error: Error) => error.message),
    NOT_SHOWN,
    'a hidden field told by what it narrows',
  );
  // A link whose other end he may not read any more stops the same query: it
  // is never handed on as "nobody".
  await w.benInOneCompany();
  assert.deepEqual(await w.ask(w.ben, 'my-dear-skiffs'), NOT_SHOWN);
  const whole = await w.ask(w.ana, 'my-dear-skiffs');
  assert.ok(whole.outcome === 'done');
  assert.deepEqual([whole.rows.length, whole.about.onlyOwn], [2, false]);

  // A read that may hold one record, and two are there.
  for (const name of ['One', 'Two'])
    await w.made(KILN, { name, kind: option(`${KILN}_kind_gas`) });
  const many = await w.ask(w.ana, 'one-kiln');
  assert.ok(many.outcome === 'refused');
  assert.equal(many.reason, 'tooManyRows');
});
