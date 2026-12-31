// postgres-suite: postgres-688 (estimate 90 s)
/**
 * PARTS-2, reads, on PostgreSQL: one own company has a part and another has not.
 * The record types, the engine beside them and the part are made up here, and no
 * code names them. What the company without it is told by a list, a record, a box,
 * a figure, an engine's rows, a page, the menu and the assistant, is nothing.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import { startComposedApplication } from '../../apps/api/src/composition-root.js';
import { PART_ROWS } from '../../packages/postgres-provider/src/part-read-states.js';
import {
  withoutThePart,
  withoutWords,
  type PartThings,
} from '../../packages/runtime/src/part-reads.js';
import { COMPANY as A, NS } from '../agent/agent-world.js';
import {
  BILL_LATE,
  MONEY_OUT,
  OUT,
  OUT_TYPES,
} from '../helpers/money-out-engine.js';
import '../helpers/money-out-reader.js';
import { allOf, statementsOf } from '../helpers/part-reads-world.js';
import { roleReadsRelease } from '../helpers/role-reads-fixture.js';
import { roleReadsWorldOf } from '../helpers/role-reads-world.js';
import { assistantReads } from '../helpers/source-lists.js';
import {
  BILL,
  HIRE,
  LEFT,
  RATE,
  types,
} from '../helpers/view-condition-fixture.js';

const PART = 'made.up:part.mending';
const LIST = `${NS}:surface.custom_money_out_list`;
const changes = [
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

type State = 'there' | 'ending' | 'away';
const stands = {
  things: [] as PartThings[],
  rows: [] as { company: string; part: string; state: State }[],
  mine: null as readonly string[] | null,
  seen: 0,
  fails: false,
  asked: 0,
};
const { things, states } = PART_ROWS;
Object.assign(PART_ROWS, {
  things: () => Promise.resolve(stands.things),
  states: async (client: { query: (text: string) => Promise<unknown> }) => {
    stands.asked += 1;
    if (stands.fails) throw new Error('gone');
    await client.query('SELECT 1 AS part_states');
    return {
      rows: stands.rows,
      mine: stands.mine,
      seen: String(stands.seen),
    };
  },
});
test.after(() => Object.assign(PART_ROWS, { things, states }));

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
  const set = (a: State, b: State) => {
    stands.seen += 1;
    stands.rows = [
      { company: A, part: PART, state: a },
      { company: B, part: PART, state: b },
    ];
  };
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
    assert.equal(stands.asked, 0);
    assert.match(words(before.page.body), /Saw of the other/u);

    stands.things = [
      {
        partId: PART,
        label: 'Mending',
        ...(await w.run(w.ana.actor, async (view) =>
          allOf(view, OUT_TYPES.bills, [MONEY_OUT, BILL_LATE]),
        )),
        boxes: [RATE],
      },
    ];
    // What a part consists of is read with the release, so it is opened again.
    await app.close();
    app = await open();
    Object.assign(w.world, { runtime: app.runtime });
    ({ queryGateway } = app.runtime);
    set('there', 'away');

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
      assert.equal(there!.values[RATE], '99.5');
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
      const said = async (more: object) =>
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
      // Two companies, one has it: the menu keeps it. None has it: it is gone.
      const today = { surface: `${NS}:surface.inventory_today` };
      assert.match(words((await get(today)).body), /Money out|Repair bill/u);
      set('away', 'away');
      const { body, status } = await get(today);
      assert.equal(status, 200);
      assert.doesNotMatch(body, /Money out|Repair bill|repair_bill|Mending/u);
      assert.doesNotMatch(words(body), /All that is open/u);
      set('there', 'away');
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
    });

    await t.test('only of the companies that are theirs', async () => {
      stands.mine = [B];
      await w.run(w.ana.actor, async (view) => {
        assert.equal(
          await queryGateway.previewEligibility(
            view as never,
            `${NS}:query.${BILL}_list`,
            null,
          ),
          'ineligible',
        );
      });
      stands.mine = null;
    });

    await t.test('an ending part stays while nobody can say', async () => {
      set('ending', 'there');
      assert.equal((await w.list(w.ana, BILL)).records.length, 1);
      assert.equal((await w.list(w.ana, BILL, {}, B)).records.length, 1);
      set('there', 'away');
    });

    await t.test('a read of the states that fails lets nobody in', async () => {
      stands.fails = true;
      await assert.rejects(w.list(w.ana, BILL));
      await assert.rejects(w.list(w.ana, HIRE, {}, B));
      const page = await get({ surface: LIST, [scope]: A });
      assert.ok(page.status >= 400, String(page.status));
      assert.doesNotMatch(page.body, /Mower/u);
      stands.fails = false;
    });

    await t.test('one statement, whatever there is', async () => {
      const one = await statementsOf(() => w.list(w.ana, BILL));
      assert.equal(
        one.sent.length,
        before.list.sent.length +
          one.sent.filter((text) => text.includes('part_states')).length,
        one.sent.join('\n'),
      );
      const row = stands.rows[0]!;
      stands.rows.push(
        ...Array.from({ length: 200 }, (_, n) => ({
          ...row,
          company: `d0000000-0000-4000-8000-${String(n).padStart(12, '0')}`,
        })),
      );
      const many = await statementsOf(() => w.list(w.ana, BILL));
      assert.deepEqual(many.sent, one.sent);
      set('there', 'away');
    });
  } finally {
    await app.close();
  }
});
void LEFT;
