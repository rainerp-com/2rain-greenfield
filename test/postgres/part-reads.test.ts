// postgres-suite: postgres-708 (estimate 104 s)
/**
 * PARTS-2, reads, on PostgreSQL: one own company has a part and another has not.
 * The record types, the engine beside them and the part are made up here, and no
 * code names them. What the company without it is told by a list, a record, a box,
 * a figure, an engine's rows, a page, the menu and the assistant, is nothing.
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';

import { startComposedApplication } from '../../apps/api/src/composition-root.js';
import {
  withoutThePart,
  withoutWords,
  type PartThings,
} from '../../packages/runtime/src/part-reads.js';
import { OperationsAgentSession } from '../../packages/operations-agent/src/session.js';
import { COMPANY as A, NS } from '../agent/agent-world.js';
import {
  BILL_LATE,
  MONEY_OUT,
  OUT,
  OUT_TYPES,
} from '../helpers/money-out-engine.js';
import '../helpers/money-out-reader.js';
import { allOf, statementsOf } from '../helpers/part-reads-world.js';
import { JOB, roleReadsRelease, TASK } from '../helpers/role-reads-fixture.js';
import { roleReadsWorldOf } from '../helpers/role-reads-world.js';
import { assistantReads } from '../helpers/source-lists.js';
import { BILL, HIRE, RATE, types } from '../helpers/view-condition-fixture.js';

const PART = 'made.up:part.mending';
const STEPS = 'made.up:part.steps';
const DEPOT = 'custom_depot';
const OWED = `${NS}:field.${DEPOT}_bills_here`;
const LIST = `${NS}:surface.custom_money_out_list`;
const changes = [
  {
    kind: 'addLink',
    entity: OUT_TYPES.bills,
    label: 'Depot',
    target: `${NS}:entity.${DEPOT}`,
    required: false,
  },
  {
    kind: 'addDerivedValue',
    schemaVersion: 'v6',
    entity: `${NS}:entity.${DEPOT}`,
    value: {
      kind: 'total',
      label: 'Bills here',
      relationId: `${NS}:relation.${BILL}_depot`,
      operator: 'count',
    },
  },
  {
    kind: 'saveListView',
    surface: `${NS}:surface.${HIRE}_list`,
    label: 'All of them',
    columns: ['name', 'back', 'rate'].map(
      (one) => `${NS}:list_column.${HIRE}_list_${one}`,
    ),
    sort: [],
    filters: [],
  },
  {
    kind: 'saveListView',
    surface: `${NS}:surface.${BILL}_list`,
    label: 'By days late',
    columns: [`${NS}:list_column.${BILL}_list_name`, BILL_LATE],
    sort: [],
    filters: [],
  },
  {
    kind: 'saveListView',
    surface: MONEY_OUT,
    label: 'Everything',
    listLabel: 'Money out',
    columns: [OUT.name, OUT.due, OUT.left],
    sort: [{ column: OUT.due, direction: 'ascending' }],
    filters: [],
  },
  {
    kind: 'addMetricCard',
    label: 'All that is open',
    surface: LIST,
    view: `${NS}:list_view.custom_custom_money_out_list_everything`,
  },
];

const words = (html: string) =>
  html
    .replace(/<(style|script)[\s\S]*?<\/\1>/gu, ' ')
    .replace(/<[^>]+>/gu, ' ')
    .replace(/\s+/gu, ' ');

test('a part of one own company', { timeout: 600_000 }, async (t) => {
  const compiledApplication = roleReadsRelease(...types, ...changes);
  const w = await roleReadsWorldOf('part-reads', compiledApplication);
  const B = w.companyB;
  let { queryGateway } = w.world.runtime;
  const open = () =>
    startComposedApplication({
      databaseUrl: w.world.databaseUrl,
      port: 0,
      tenantSlug: w.world.tenantSlug,
      compiledApplication: compiledApplication as never,
    });
  let app = await open();
  const get = async (parameters: Record<string, string>) => {
    const response = await fetch(
      `${app.baseUrl}/?${new URLSearchParams(parameters).toString()}`,
      { headers: { cookie: `northstar-demo-actor=${w.ana.actor}` } },
    );
    return { status: response.status, body: await response.text() };
  };
  const scope = `${NS}:parameter.${BILL}_list_legal_entity_scope`;
  /** As the doors of 0512 write it, whose tests are their own. `chosen`: it waits
   * for its first act, and is away. */
  const stands = (
    company: string,
    state: 'begun' | 'chosen' | 'ending',
    part = PART,
  ) =>
    w.admin.query(
      `INSERT INTO platform.part_rows(tenant_id,environment_id,company_id,part,state,from_day,door,principal_id,changed_at)
       VALUES($1,$2,$3,$4,$5,current_date,'owner',$6,clock_timestamp())`,
      [w.tenant, w.environment, company, part, state, w.ana.principal],
    );
  const gone = (work: Promise<unknown>) =>
    assert.rejects(work, { code: 'NO_SUCH_REGISTERED_QUERY' });
  try {
    const mower = await w.made(BILL, {
      name: 'Mower',
      due: '2026-01-02',
      left: '120',
    });
    const other = await w.made(
      BILL,
      { name: 'Saw of the other', due: '2026-01-03', left: '50' },
      {},
      w.ana,
      B,
    );
    const hire = (name: string, company: string) =>
      w.made(
        HIRE,
        { name, back: '2026-06-01', currency: 'CAD', rate: '99.5' },
        {},
        w.ana,
        company,
      );
    const roller = await hire('Roller', A);
    const digger = await hire('Digger', B);

    // Nobody has a part of one company: nothing is asked, by anybody.
    const before = {
      list: await statementsOf(() => w.list(w.ana, BILL)),
      page: await get({ surface: LIST, [scope]: B }),
    };
    assert.ok(!before.list.some((text) => text.includes('part_')));
    assert.match(words(before.page.body), /Saw of the other/u);

    const { reads, pages } = await w.run(w.ana.actor, async (view) =>
      allOf(view, OUT_TYPES.bills, [MONEY_OUT, BILL_LATE]),
    );
    const steps = await w.run(w.ana.actor, async (view) =>
      allOf(view, `${NS}:entity.${TASK}`),
    );
    const consists = (
      part: string,
      label: string,
      of: Pick<PartThings, 'reads' | 'pages'>,
      boxes: readonly (
        string | { readonly fieldId: string; readonly and: string }
      )[],
    ) =>
      w.admin.query(
        `INSERT INTO platform.part_things(tenant_id,environment_id,part,width,label,acts,finishes,reads,pages,stops,boxes,release_id)
         SELECT tenant_id,environment_id,$3,'company',$4,'{}','{}',$5,$6,'{}',$7,release_id
           FROM platform.active_release_pointers WHERE (tenant_id,environment_id)=($1,$2)`,
        [
          w.tenant,
          w.environment,
          part,
          label,
          of.reads,
          of.pages,
          JSON.stringify(
            boxes.map((fieldId) =>
              typeof fieldId === 'string' ? { fieldId } : fieldId,
            ),
          ),
        ],
      );
    await consists(PART, 'Mending', { reads, pages }, [RATE]);
    await consists(STEPS, 'Steps', steps, []);
    // What a part consists of is read with the release, so it is opened again.
    await app.close();
    app = await open();
    Object.assign(w.world, { runtime: app.runtime });
    ({ queryGateway } = app.runtime);
    await stands(A, 'begun');
    await stands(A, 'begun', STEPS);

    await t.test('a list and a record', async () => {
      assert.equal((await w.list(w.ana, BILL)).records.length, 1);
      assert.ok(await w.get(w.ana, BILL, mower));
      await gone(w.list(w.ana, BILL, {}, B));
      await gone(w.list(w.ana, BILL, { search: 'Saw' }, B));
      await gone(w.get(w.ana, BILL, other, B));
      // Told as a list that never was: no missing right, and none written down.
      const { rows } = await w.admin
        .query(
          "SELECT 1 FROM platform.policy_denials WHERE query_id LIKE '%repair_bill%'",
        )
        .catch(() => ({ rows: [] }));
      assert.equal(rows.length, 0);
    });

    await t.test('a box on a type both have', async () => {
      const there = await w.get(w.ana, HIRE, roller);
      assert.equal(there!.values[RATE], '99.50');
      const away = await w.get(w.ana, HIRE, digger, B);
      assert.ok(away && !(RATE in away.values));
      assert.ok(
        !away.withheldFieldIds?.includes(RATE),
        'it says that there is a box',
      );
      const listed = await w.list(w.ana, HIRE, {}, B);
      assert.equal(listed.records.length, 1);
      assert.ok(!JSON.stringify(listed.records).includes(RATE));
      const by = { sort: [{ fieldId: RATE, direction: 'ascending' }] };
      assert.equal((await w.list(w.ana, HIRE, by)).records.length, 1);
      const none = {
        sort: [{ fieldId: `${NS}:field.none`, direction: 'ascending' }],
      };
      const said = async (more: Record<string, unknown>) =>
        w.list(w.ana, HIRE, more, B).then(
          () => 'ANSWERED',
          (error: Error) => error.message.replaceAll(/\S+:field\.\S+/gu, '…'),
        );
      assert.notEqual(await said(by), 'ANSWERED');
      assert.equal(await said(by), await said(none));
    });

    await t.test("an engine's rows and figures", async () => {
      const rows = (company: string) =>
        w.list(w.ana, HIRE, { source: MONEY_OUT }, company);
      assert.equal((await rows(A)).records.length, 2);
      await gone(rows(B));
      const figure = { engine: [BILL_LATE] };
      assert.equal((await w.list(w.ana, BILL, figure)).records.length, 1);
      await w.run(w.ana.actor, async (view) => {
        const seen = view as never;
        for (const [company, there] of [
          [A, true],
          [B, false],
        ] as const) {
          assert.equal(
            await queryGateway.previewSourceOpens(seen, MONEY_OUT, company),
            there,
          );
          assert.equal(
            (await queryGateway.previewFigures(seen, [BILL_LATE], company))
              .size,
            there ? 0 : 1,
          );
          assert.equal(
            await queryGateway.previewEligibility(
              seen,
              `${NS}:query.${BILL}_list`,
              company,
            ),
            there ? 'eligible' : 'ineligible',
          );
        }
        assert.deepEqual(withoutThePart(view, 'reads', MONEY_OUT, [A, B]), {
          part: 'Mending',
          companies: [B],
        });
        assert.equal(withoutThePart(view, 'reads', MONEY_OUT, [B]), null);
      });
      assert.equal(
        withoutWords(['Harbour Kites'], 'Mending'),
        'Harbour Kites does not have Mending.',
      );
    });

    await t.test('an address that was sent, the menu, the cards', async () => {
      const there = await get({ surface: LIST, [scope]: A });
      assert.equal(there.status, 200, words(there.body).slice(0, 300));
      assert.match(words(there.body), /Mower/u);
      const unknown = await get({
        surface: `${NS}:surface.never_was`,
        [scope]: B,
      });
      for (const surface of [LIST, `${NS}:surface.${BILL}_list`]) {
        const sent = await get({ surface, [scope]: B });
        assert.equal(sent.status, 404);
        assert.equal(sent.status, unknown.status);
        assert.doesNotMatch(
          words(sent.body).replace(/Skip to[\s\S]*?Search/u, ''),
          /Saw of the other|Mending/u,
        );
      }
      const file = { surface: LIST, export: 'csv' };
      assert.match((await get({ ...file, [scope]: A })).body, /Mower/u);
      const none = await get({ ...file, [scope]: B });
      assert.equal(none.status, 404);
      assert.doesNotMatch(none.body, /Saw of the other/u);
      // Two companies, one has it: the menu keeps it. None has it: it is gone.
      const today = { surface: `${NS}:surface.inventory_today` };
      assert.match(words((await get(today)).body), /Money out|Repair bill/u);
      await stands(A, 'ending');
      await stands(A, 'chosen');
      const { body, status } = await get(today);
      assert.equal(status, 200);
      assert.doesNotMatch(body, /Money out|Repair bill|repair_bill|Mending/u);
      assert.doesNotMatch(words(body), /All that is open/u);
      await stands(A, 'begun');
    });

    await t.test('the assistant is told of what is there', async () => {
      const ask = (company: string) =>
        assistantReads(
          w.world.runtime,
          w.ana.actor,
          company,
          `${NS}:query.${BILL}_list`,
          { search: 'aw' },
        );
      const told = await ask(B);
      assert.equal(told.isError, true);
      assert.doesNotMatch(
        JSON.stringify(told.content),
        /Saw of the other|Mending/u,
      );
      assert.equal((await ask(A)).isError, false);
      // What there is to ask for, and the boxes of what both have.
      const words = (company: string) => {
        const session = new OperationsAgentSession({
          immediateEdits: [],
          runtime: w.world.runtime,
          personHeaders: { cookie: `northstar-demo-actor=${w.ana.actor}` },
          companyId: company,
          approve: () => Promise.resolve(false),
        });
        return Promise.all([
          session.businessMap(),
          session.call('erp_discover', {
            mode: 'search',
            search: 'repair bill',
          }),
          session.call('erp_discover', { mode: 'search', search: 'money' }),
          session.call('erp_discover', {
            mode: 'contracts',
            canonicalIds: [`${NS}:operation.${HIRE}_create`],
          }),
        ]).then((all) => JSON.stringify(all));
      };
      const here = await words(A);
      for (const word of ['repair_bill_list', 'moneyout', 'hire_rate'])
        assert.ok(here.includes(word), word);
      const there = await words(B);
      assert.match(there, /hire_name/u);
      for (const word of ['repair_bill_list', 'moneyout', 'hire_rate'])
        assert.ok(!there.includes(word), word);
    });

    await t.test('a total over what is not there', async () => {
      const depot = (company: string) =>
        w.made(DEPOT, { name: 'Yard' }, {}, w.ana, company);
      const [here, there] = [await depot(A), await depot(B)];
      await w.made(BILL, { name: 'Pump', left: '80' }, { depot: here });
      assert.equal((await w.get(w.ana, DEPOT, here))!.values[OWED], '1');
      const other = await w.get(w.ana, DEPOT, there, B);
      assert.ok(other);
      assert.ok(!JSON.stringify(other).includes('bills_here'));
      const page = (company: string, record: string) =>
        get({
          surface: `${NS}:surface.${DEPOT}_detail`,
          record,
          [`${NS}:parameter.${DEPOT}_get_legal_entity_scope`]: company,
        });
      assert.equal((await page(A, here)).status, 200);
      const { status, body } = await page(B, there);
      assert.equal(status, 200, words(body).slice(0, 300));
      assert.match(words(body), /Yard/u);
      assert.doesNotMatch(words(body), /Bills here/u);
    });

    await t.test('the pages of a type both have', async () => {
      const on = (kind: string, company: string, more = {}) =>
        get({
          surface: `${NS}:surface.${HIRE}_${kind}`,
          [`${NS}:parameter.${HIRE}_${kind === 'list' ? 'list' : 'get'}_legal_entity_scope`]:
            company,
          ...more,
        });
      for (const [kind, more] of [
        ['list', {}],
        ['form', {}],
      ] as const) {
        const [there, away] = [
          await on(kind, A, more),
          await on(kind, B, more),
        ];
        assert.equal(there.status, 200, words(there.body).slice(0, 300));
        assert.equal(away.status, 200, words(away.body).slice(0, 300));
        assert.match(words(there.body), /\bRate\b/u, kind);
        assert.doesNotMatch(words(away.body), /\bRate\b/u, kind);
        assert.doesNotMatch(words(away.body), /not shown to you/u);
      }
    });

    await t.test('a section of a page over what is not there', async () => {
      const page = async (company: string) => {
        const job = await w.made(
          JOB,
          { name: 'Paint', value: '5' },
          {},
          w.ana,
          company,
        );
        const { status, body } = await get({
          surface: `${NS}:surface.${JOB}_detail`,
          record: job,
          [`${NS}:parameter.${JOB}_get_legal_entity_scope`]: company,
        });
        assert.equal(status, 200, words(body).slice(0, 300));
        // The panel of the assistant has a tab of that name on every page.
        const page = words(body).split('Assistant (as you)')[0]!;
        assert.match(page, /Paint/u);
        return page;
      };
      assert.match(await page(A), /\bTasks\b/u);
      const away = await page(B);
      assert.doesNotMatch(away, /\bTasks\b|\bHours\b|Hours done|Steps/u);
    });

    await t.test('what was changed on a record', async () => {
      const changed = async (record: string, company: string) =>
        words(
          (
            await get({
              surface: `${NS}:surface.${HIRE}_detail`,
              record,
              changes: 'all',
              [`${NS}:parameter.${HIRE}_get_legal_entity_scope`]: company,
            })
          ).body,
        );
      const away = await changed(digger, B);
      assert.match(away, /Digger/u);
      assert.doesNotMatch(away, /\bRate\b|99\.50|not shown to you/u);
      assert.match(await changed(roller, A), /\bRate\b/u);
    });

    await t.test('one customer never answers for another', async () => {
      const [tenant, environment] = [randomUUID(), randomUUID()];
      await w.admin.query(
        "INSERT INTO platform.tenants(id,slug) VALUES($1,'another')",
        [tenant],
      );
      await w.admin.query(
        "INSERT INTO platform.environments(tenant_id,id,slug) VALUES($1,$2,'another')",
        [tenant, environment],
      );
      await w.admin.query(
        `INSERT INTO platform.part_rows(tenant_id,environment_id,company_id,part,state,from_day,door,principal_id,changed_at)
         VALUES($1,$2,$3,$4,'begun',current_date,'goLive',$5,clock_timestamp())`,
        [tenant, environment, B, PART, randomUUID()],
      );
      await gone(w.list(w.ana, BILL, {}, B));
    });

    await t.test('only of the companies that are theirs', async () => {
      await w.holdsOnly(w.ben, { key: 'yard', may: () => true, in: B });
      const eligible = (who: typeof w.ana) =>
        w.run(who.actor, (view) =>
          queryGateway.previewEligibility(
            view as never,
            `${NS}:query.${BILL}_list`,
            null,
          ),
        );
      assert.equal(await eligible(w.ana), 'eligible');
      assert.equal(await eligible(w.ben), 'ineligible');
      await w.run(w.ben.actor, async (view) => {
        // A page over both tells of no company that is not theirs.
        assert.deepEqual(withoutThePart(view, 'reads', MONEY_OUT, [A, B]), {
          part: 'Mending',
          companies: [B],
        });
      });
    });

    await t.test('an ending part stays while nobody can say', async () => {
      await stands(A, 'ending');
      assert.equal((await w.list(w.ana, BILL)).records.length, 2);
      await stands(B, 'begun');
      assert.equal((await w.list(w.ana, BILL, {}, B)).records.length, 1);
      await stands(B, 'ending');
      await stands(B, 'chosen');
      await stands(A, 'begun');
      await gone(w.list(w.ana, BILL, {}, B));
    });

    await t.test('one question, whatever there is', async () => {
      const asked = async (company: string) => {
        // What the workers ask by the clock meanwhile is no question of the list: a
        // list that is asked three times alike says which are its own.
        const turns = [];
        for (let turn = 0; turn < 3; turn += 1)
          turns.push(
            await statementsOf(() => w.list(w.ana, HIRE, {}, company)),
          );
        const sent = turns.sort((a, b) => a.length - b.length)[0]!;
        assert.equal(sent.filter((text) => /part_/u.test(text)).length, 1);
        // Two questions of a page run side by side: in no order of theirs.
        return [...sent].sort();
      };
      await asked(A);
      const one = await asked(A);
      await w.admin.query(
        `INSERT INTO platform.part_rows(tenant_id,environment_id,company_id,part,state,from_day,door,principal_id,changed_at)
         SELECT $1,$2,gen_random_uuid(),$3,'begun',current_date,'owner',$4,clock_timestamp() FROM generate_series(1,200)`,
        [w.tenant, w.environment, PART, w.ana.principal],
      );
      assert.deepEqual(await asked(A), one);
    });

    await t.test('a read of the states that fails lets nobody in', async () => {
      const may = (what: string) => w.admin.query(`${what} north_star_runtime`);
      await may('REVOKE EXECUTE ON FUNCTION platform.part_reads(text[]) FROM');
      await assert.rejects(w.list(w.ana, BILL), /permission denied/u);
      await assert.rejects(w.list(w.ana, HIRE, {}, B), /permission denied/u);
      const page = await get({ surface: LIST, [scope]: A });
      assert.ok(page.status >= 400, String(page.status));
      assert.doesNotMatch(page.body, /Mower/u);
      await may('GRANT EXECUTE ON FUNCTION platform.part_reads(text[]) TO');
      assert.equal((await w.list(w.ana, BILL)).records.length, 2);
    });

    await t.test(
      'two parts needed by one field must meet in one company',
      async () => {
        const more = 'made.up:part.more';
        await consists(PART, 'Mending', { reads, pages }, [
          { fieldId: RATE, and: more },
        ]);
        await consists(more, 'More', { reads: [], pages: [] }, [
          { fieldId: RATE, and: PART },
        ]);
        await stands(B, 'begun', more);
        await app.close();
        app = await open();
        Object.assign(w.world, { runtime: app.runtime });
        const first = await w.get(w.ana, HIRE, roller);
        const second = await w.get(w.ana, HIRE, digger, B);
        assert.ok(
          first && !(RATE in first.values),
          'the first company has only one part',
        );
        assert.ok(
          second && !(RATE in second.values),
          'the second company has only one part',
        );
        await stands(A, 'begun', more);
        assert.equal((await w.get(w.ana, HIRE, roller))!.values[RATE], '99.50');
      },
    );
  } finally {
    await app.close();
  }
});
