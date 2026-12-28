// postgres-suite: postgres-816 (estimate 400 s)
/**
 * FIND-AND-NOTICE-1: a person is told what the company's own views say, on record
 * types nobody named: in a stage, given to them, past a day. It tells only what
 * this person may read at the moment they look, and never what is true for
 * somebody else.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import { startComposedApplication } from '../../apps/api/src/composition-root.js';
import {
  NOTICE,
  NOTICE_SOURCE,
} from '../../packages/canonical-model/src/notice-source.js';
import { ROWS_COLUMN } from '../../packages/canonical-model/src/source-report.js';
import { COMPANY, NS, type DemoActor } from '../agent/agent-world.js';
import {
  engineSourceReader,
  type EngineSourceReader,
} from '../../packages/postgres-provider/src/engine-source-reads.js';
import { oneListAway } from '../helpers/one-list-away.js';
import {
  entity,
  field,
  JOB,
  hide,
  MACHINE,
  PRICE,
  relation,
  roleReadsRelease,
  TECHNICIAN,
  VISIT,
} from '../helpers/role-reads-fixture.js';
import { roleReadsWorldOf } from '../helpers/role-reads-world.js';
import { assistantReads, readyList } from '../helpers/source-lists.js';
import {
  reportRows,
  sourceReportPatch,
  sourceReportUrl,
} from '../helpers/source-report-designs.js';

const SCOPE = `${NS}:parameter.`;
const READY = 'A job of yours is done. Have a look.';
const LATE = 'This machine is past its check.';
const LATE_HIDDEN = 'A costly machine of yours.';
const DEAR = 'A dear job of yours.';
const TODAY = { kind: 'today', schemaVersion: 'v6', of: 'day', add: 0 };
const mine = (type: string, link: string) => ({
  field: relation(`${type}_${link}`),
  viewer: 'linkedRecord',
});
const view = (type: string, label: string, more: object) => ({
  kind: 'saveListView',
  surface: `${NS}:surface.${type}_list`,
  label,
  columns: [`${NS}:list_column.${type}_list_name`],
  sort: [],
  ...more,
});

const plain = (html: string) =>
  html
    .replaceAll(/<[^>]+>/gu, ' ')
    .replaceAll(/\s+/gu, ' ')
    .trim();

test('a person is told', { timeout: 900_000 }, async (t) => {
  let report: Record<string, unknown> = {};
  const compiledApplication = roleReadsRelease(
    {
      kind: 'changeSet',
      patches: [
        {
          kind: 'addLink',
          entity: entity(MACHINE),
          label: 'Keeper',
          target: entity('party'),
          required: false,
        },
        {
          kind: 'addField',
          entity: entity(MACHINE),
          field: { label: 'Check by', type: 'date' },
        },
      ],
    },
    view(JOB, 'Done, tell the technician', {
      filters: [
        mine(JOB, 'technician'),
        { field: `${NS}:derived_state_field.machine.${JOB}`, value: 'Done' },
      ],
      tells: READY,
    }),
    view(MACHINE, 'Past its check', {
      filters: [mine(MACHINE, 'keeper')],
      conditions: {
        kind: 'comparison',
        schemaVersion: 'v6',
        operator: 'lessThan',
        left: {
          kind: 'field',
          schemaVersion: 'v6',
          fieldId: field(`${MACHINE}_check_by`),
          select: 'value',
        },
        right: TODAY,
      },
      tells: LATE,
    }),
    view(MACHINE, 'Costly', {
      filters: [mine(MACHINE, 'keeper')],
      conditions: {
        kind: 'required',
        schemaVersion: 'v6',
        operand: {
          kind: 'field',
          schemaVersion: 'v6',
          fieldId: PRICE,
          select: 'value',
        },
      },
      tells: LATE_HIDDEN,
    }),
    hide(MACHINE, PRICE),
    view(JOB, 'Dear', {
      filters: [mine(JOB, 'technician')],
      conditions: {
        kind: 'comparison',
        schemaVersion: 'v6',
        operator: 'greaterThan',
        left: {
          kind: 'field',
          schemaVersion: 'v6',
          fieldId: field(`${JOB}_value`),
          select: 'value',
        },
        right: {
          kind: 'literal',
          schemaVersion: 'v6',
          scalar: {
            kind: 'decimal',
            value: '1000',
            precision: 38,
            scale: 2,
            currency: null,
            unit: null,
          },
        },
      },
      tells: DEAR,
    }),
    readyList(NOTICE_SOURCE) as never,
    {
      kind: 'addMetricCard',
      label: 'Told',
      surface: `${NS}:surface.custom_notices_list`,
    },
    (authored: Record<string, unknown>) => {
      report = sourceReportPatch(
        authored,
        `${NS}:surface.${JOB}_list`,
        { reads: NOTICE_SOURCE },
        {
          label: 'Told by kind',
          'by0.column': NOTICE.type,
          'figure0.column': ROWS_COLUMN,
          'figure0.label': 'How many',
        },
      );
      return report;
    },
  );
  const w = await roleReadsWorldOf('notice-person', compiledApplication);
  const app = await startComposedApplication({
    databaseUrl: w.world.databaseUrl,
    port: 0,
    tenantSlug: w.world.tenantSlug,
    compiledApplication: compiledApplication as never,
  });
  const get = async (
    surface: string,
    company: string,
    actor: DemoActor,
    more: Record<string, string> = {},
  ) => {
    const parameters = new URLSearchParams({
      surface: `${NS}:surface.${surface}`,
      [`${SCOPE}${surface === 'custom_notices_list' ? JOB : surface.replace(/_list$/u, '')}_list_legal_entity_scope`]:
        company,
      ...more,
    });
    const response = await fetch(`${app.baseUrl}/?${parameters.toString()}`, {
      headers: { cookie: `northstar-demo-actor=${actor}` },
      redirect: 'manual',
    });
    return { status: response.status, body: await response.text() };
  };
  /** What one person is told, and what every page says of it. */
  const told = async (
    actor: DemoActor,
    company: string = COMPANY,
    more?: Record<string, string>,
  ) => {
    const { status, body } = await get(
      'custom_notices_list',
      company,
      actor,
      more,
    );
    assert.equal(status, 200, plain(body).slice(0, 600));
    const rows = [
      ...body.matchAll(/<tr data-compact-card[^>]*>([\s\S]*?)<\/tr>/gu),
    ].map(([, row]) =>
      [
        ...row!.matchAll(
          /<td data-column-label="[^"]+"[^>]*>([\s\S]*?)<\/td>/gu,
        ),
      ].map(([, cell]) => plain(cell!)),
    );
    return {
      rows: rows.map(([name, words]) => [name, words]),
      since: rows.map(([, , , changed]) => changed),
      body,
    };
  };
  const counted = async (
    actor: DemoActor,
    company: string = COMPANY,
    page = `${VISIT}_list`,
  ) => {
    const { body } = await get(page, company, actor);
    return /data-shell-calls="([\d+]*)"/u.exec(body)?.[1];
  };
  try {
    await w.roleKey(w.ben, TECHNICIAN);
    const ben = w.ben.actor;
    const ana = w.ana.actor;
    let press = '';
    const job = await w.made(
      JOB,
      { name: 'Reline the kiln', value: '10' },
      { technician: w.ben.worker },
    );
    // One view goes by a price that is kept from Ben: whatever he is told, his
    // number says that it may not be all. Ana's is whole.
    await t.test('not before it comes to the stage', async () => {
      assert.deepEqual((await told(ben)).rows, []);
      assert.equal(await counted(ben), '0+');
    });
    await t.test('told in the stage, counted on another page', async () => {
      await w.act(w.ana, JOB, 'action_finish', job);
      const { rows, body } = await told(ben);
      assert.deepEqual(rows, [['Reline the kiln', READY]]);
      assert.match(body, new RegExp(`record=${job}`, 'u'));
      assert.equal(await counted(ben), '1+');
      assert.deepEqual((await told(ana)).rows, [], 'and nobody else');
      assert.equal(await counted(ana), '0');
    });
    await t.test('gone when it goes back, there when it comes', async () => {
      await w.act(w.ana, JOB, 'action_reopen', job);
      assert.deepEqual((await told(ben)).rows, []);
      await w.act(w.ana, JOB, 'action_finish', job);
      assert.equal((await told(ben)).rows.length, 1);
    });
    await t.test('a day that passed, and one that has not', async () => {
      press = await w.made(
        MACHINE,
        { name: 'Old press', check_by: '2020-01-01' },
        { keeper: w.ben.worker },
      );
      await w.made(
        MACHINE,
        { name: 'New press', check_by: '2090-01-01' },
        { keeper: w.ben.worker },
      );
      await w.made(MACHINE, { name: 'Nobody’s', check_by: '2020-01-01' });
      const { rows } = await told(ben);
      assert.deepEqual(rows.sort(), [
        ['Old press', LATE],
        ['Reline the kiln', READY],
      ]);
    });
    await t.test(
      'last changed: when something the view goes by did',
      async () => {
        const changed = async () => {
          const { body } = await get('custom_notices_list', COMPANY, ben, {
            export: 'csv',
          });
          const row = body
            .split('\r\n')
            .find((line) => line.startsWith('Old press,'));
          assert.ok(row, body.slice(0, 400));
          return Date.parse(row.split(',').at(-1)!);
        };
        const { rows, since } = await told(ben);
        assert.ok(
          since.every((at) => at),
          JSON.stringify(rows),
        );
        const first = await changed();
        assert.ok(Math.abs(Date.now() - first) < 600_000);
        const write = async (patch: Record<string, unknown>) => {
          const read = await w.get(w.ana, MACHINE, press);
          const done = await w.invokeAs(w.ana, `${MACHINE}_update`, {
            recordId: press,
            expectedRevision: read!.revision,
            patch,
          });
          assert.equal(done.outcome, 'succeeded', JSON.stringify(done));
        };
        // A value the view does not go by says nothing new.
        await write({ [field(`${MACHINE}_remark`)]: 'Oiled' });
        assert.equal(await changed(), first);
        await write({ [field(`${MACHINE}_check_by`)]: '2020-02-02' });
        assert.ok((await changed()) > first);
        // The newest stands first.
        assert.equal((await told(ben)).rows[0]![0], 'Old press');
      },
    );
    await t.test('another company is told there alone', async () => {
      const there = await w.made(
        JOB,
        { name: 'Far away', value: '1' },
        { technician: w.ben.worker },
        w.ana,
        w.companyB,
      );
      const read = await w.get(w.ana, JOB, there, w.companyB);
      await w.invokeAs(w.ana, `${JOB}_action_finish`, {
        recordId: there,
        expectedRevision: read!.revision,
      });
      assert.deepEqual((await told(ben, w.companyB)).rows, [
        ['Far away', READY],
      ]);
      assert.equal(await counted(ben, w.companyB), '1+');
      const here = await told(ben);
      assert.equal(here.rows.length, 2);
      assert.doesNotMatch(here.body, /Far away/u);
    });
    await t.test('an archived record is told no more', async () => {
      const old = await w.made(
        JOB,
        { name: 'Put away', value: '1' },
        { technician: w.ben.worker },
      );
      await w.act(w.ana, JOB, 'action_finish', old);
      assert.match((await told(ben)).body, /Put away/u);
      await w.act(w.ana, JOB, 'archive', old);
      assert.doesNotMatch((await told(ben)).body, /Put away/u);
    });
    await t.test(
      'the right ends between the notice and reading it',
      async () => {
        await w.made(
          JOB,
          { name: 'Gilding', value: '5000' },
          { technician: w.ben.worker },
        );
        assert.equal(await counted(ben), '3+');
        await w.holdsOnly(w.ben, {
          key: TECHNICIAN,
          may: (id) => !id.includes(`permission.${JOB}`),
        });
        const { rows, body } = await told(ben);
        assert.deepEqual(rows, [['Old press', LATE]]);
        assert.doesNotMatch(body, /Gilding|Reline/u);
        assert.match(
          body,
          /data-list-partly/u,
          'only that something is left out',
        );
        assert.equal(await counted(ben), '1+', 'and so does the number');
        await w.holdsOnly(w.ben, { key: TECHNICIAN, may: () => true });
        assert.equal(await counted(ben), '3+');
      },
    );
    await t.test(
      'by a field that is hidden from a role: not told',
      async () => {
        await w.made(
          MACHINE,
          { name: 'Gold lathe', purchase_price: '9' },
          { keeper: w.ben.worker },
        );
        const { rows, body } = await told(ben);
        assert.ok(!rows.some(([, words]) => words === LATE_HIDDEN));
        assert.doesNotMatch(body, new RegExp(LATE_HIDDEN, 'u'));
        assert.match(body, /data-list-partly/u);
      },
    );
    await t.test('a slip also where a type has no search key', async () => {
      const found = async (search: string) =>
        (
          await w.list(w.ana, MACHINE, { matchMode: 'nearly', search })
        ).records.map((one) => one.values[field(`${MACHINE}_name`)]);
      assert.deepEqual(await found('old prses'), ['Old press']);
      assert.deepEqual(await found('odl prses'), [], 'two slips');
      assert.deepEqual(await found('old prsse x'), []);
    });
    await t.test(
      'without one list, each in turn, no other notice',
      async () => {
        const mine = [
          [
            JOB,
            await w.made(
              JOB,
              { name: 'Regild', value: '2000' },
              { technician: w.ana.worker },
            ),
          ],
          [
            MACHINE,
            await w.made(
              MACHINE,
              { name: 'Gilt press', check_by: '2020-01-01' },
              { keeper: w.ana.worker },
            ),
          ],
        ] as const;
        const { asked } = await oneListAway({
          admin: w.admin,
          gateway: w.world.runtime.queryGateway,
          run: (work) => w.run(ana, (view) => work(view as never)),
          company: COMPANY,
        });
        assert.deepEqual(asked, ['northstar.notices:source.mine']);
        for (const [type, id] of mine) await w.act(w.ana, type, 'archive', id);
      },
    );
    await t.test('500 notices: all counted, a page shown', async () => {
      for (let at = 0; at < 500; at += 10)
        await Promise.all(
          Array.from({ length: 10 }, (_, n) =>
            w.made(
              JOB,
              { name: `Dear ${String(at + n)}`, value: '2000' },
              { technician: w.ana.worker },
            ),
          ),
        );
      const from = performance.now();
      const { rows } = await told(ana);
      const took = Math.round(performance.now() - from);
      assert.equal(rows.length, 50);
      assert.ok(rows.every(([, words]) => words === DEAR));
      const page = performance.now();
      assert.equal(await counted(ana), '500');
      t.diagnostic(
        `500 notices: the list ${String(took)} ms, another page with the count ${String(Math.round(performance.now() - page))} ms`,
      );
    });
    await t.test(
      'a card, the assistant and a report say the same',
      async () => {
        const asks = async (actor: DemoActor) =>
          (
            await assistantReads(
              w.world.runtime,
              actor,
              COMPANY,
              `${NS}:query.${JOB}_list`,
              { metric: `${NS}:metric.custom_told` },
            )
          ).content as { value: unknown; note?: string };
        const all = await asks(ana);
        assert.equal(Number(all.value), 500, JSON.stringify(all));
        const his = await asks(ben);
        assert.equal(Number(his.value), 3, JSON.stringify(his));
        assert.match(his.note ?? '', /Not everything is shown/u);
        const read = async (actor: DemoActor) => {
          const response = await fetch(
            sourceReportUrl(
              app.baseUrl,
              report,
              `${NS}:surface.${JOB}_list`,
              COMPANY,
            ),
            { headers: { cookie: `northstar-demo-actor=${actor}` } },
          );
          return await response.text();
        };
        const hers = await read(ana);
        assert.ok(
          reportRows(hers).some(
            ([kind, many]) => kind === 'Jobs' && many === '500',
          ),
          plain(hers).slice(0, 800),
        );
        assert.doesNotMatch(plain(hers), /Not everything is shown to you/u);
        const theirs = await read(ben);
        assert.match(plain(theirs), /Not everything is shown to you/u);
        assert.ok(!reportRows(theirs).some((row) => row.includes('500')));
      },
    );
    await t.test('a page waits for no number', async () => {
      const page = async () => {
        const from = performance.now();
        const { status, body } = await get('item_stock_list', COMPANY, ana);
        assert.equal(status, 200);
        return {
          took: performance.now() - from,
          number: /data-shell-calls="([\d+]*)"/u.exec(body)?.[1],
        };
      };
      await page();
      const free = await page();
      assert.equal(free.number, '500');
      const { rows } = await w.admin.query<{ name: string; type: string }>(
        `SELECT DISTINCT 'north_star_module.' || quote_ident(e->>'physicalTableName') AS name, e->>'entityId' AS type
           FROM platform.document_storage($1,$2) s, jsonb_array_elements(s->'entities') e
          WHERE e->>'entityId' = ANY($3)`,
        [w.tenant, w.environment, [entity(JOB), entity(MACHINE)]],
      );
      const held = await w.admin.connect();
      const lock = async (tables: readonly { readonly name: string }[]) =>
        held.query(
          `BEGIN; LOCK TABLE ${tables.map(({ name }) => name).join(', ')} IN ACCESS EXCLUSIVE MODE`,
        );
      try {
        // One type is slow: what the others say is there, and that it is less.
        await lock(rows.filter(({ type }) => type === entity(JOB)));
        const some = await page();
        assert.equal(some.number, '0+');
        assert.ok(some.took < free.took + 2_500, String(some.took));
        await held.query('ROLLBACK');
        await lock(rows);
        const none = await page();
        assert.equal(none.number, '', 'the way to the list, and no number');
        assert.ok(none.took < free.took + 2_500, String(none.took));
        t.diagnostic(
          `a page: ${String(Math.round(free.took))} ms, with every type held ${String(Math.round(none.took))} ms`,
        );
      } finally {
        await held.query('ROLLBACK');
        held.release();
      }
      assert.equal((await page()).number, '500');
    });
  } finally {
    await app.close();
    await w.close();
  }
});

test(
  'a list of notices that opens on some of them: its number, and its page',
  { timeout: 600_000 },
  async (t) => {
    const LIST = `${NS}:surface.custom_notices_list`;
    const compiledApplication = roleReadsRelease(
      {
        kind: 'addLink',
        entity: entity(VISIT),
        label: 'Guest',
        target: entity('party'),
        required: false,
      },
      view(JOB, 'Yours', {
        filters: [mine(JOB, 'technician')],
        tells: READY,
      }),
      view(VISIT, 'You are met', {
        filters: [mine(VISIT, 'guest')],
        tells: DEAR,
      }),
      readyList(NOTICE_SOURCE) as never,
      {
        kind: 'saveListView',
        surface: LIST,
        view: `${NS}:list_view.custom_custom_notices_list_for_you`,
        label: 'For you',
        columns: [NOTICE.title, NOTICE.words],
        sort: [],
        filters: [],
        conditions: {
          kind: 'comparison',
          schemaVersion: 'v6',
          operator: 'equal',
          left: { kind: 'engine', schemaVersion: 'v6', valueId: NOTICE.type },
          right: {
            kind: 'literal',
            schemaVersion: 'v6',
            scalar: { kind: 'text', value: entity(VISIT) },
          },
        },
      },
    );
    const w = await roleReadsWorldOf('notice-narrowed', compiledApplication);
    const app = await startComposedApplication({
      databaseUrl: w.world.databaseUrl,
      port: 0,
      tenantSlug: w.world.tenantSlug,
      compiledApplication: compiledApplication as never,
    });
    const get = async (surface: string, scope: string) => {
      const response = await fetch(
        `${app.baseUrl}/?${new URLSearchParams({
          surface: `${NS}:surface.${surface}`,
          [`${SCOPE}${scope}_list_legal_entity_scope`]: COMPANY,
        }).toString()}`,
        { headers: { cookie: `northstar-demo-actor=${w.ana.actor}` } },
      );
      const body = await response.text();
      return {
        status: response.status,
        body,
        number: /data-shell-calls="([\d+]*)"/u.exec(body)?.[1],
      };
    };
    try {
      await w.made(
        JOB,
        { name: 'Reline the kiln', value: '1' },
        { technician: w.ana.worker },
      );
      await w.made(VISIT, { name: 'Harbour visit' }, { guest: w.ana.worker });
      const { body: start } = await get(`${MACHINE}_list`, MACHINE);
      const href = /data-shell-calls="[^"]*"[^>]* href="([^"]+)"/u.exec(
        start,
      )?.[1];
      assert.ok(href, plain(start).slice(0, 300));
      const scope = [
        ...new URL(href.replaceAll('&amp;', '&'), app.baseUrl).searchParams,
      ]
        .find(([, value]) => value === COMPANY)?.[0]
        .slice(SCOPE.length)
        .replace(/_list_legal_entity_scope$/u, '');
      assert.ok(scope, 'every page leads to the list, in the company');
      await t.test('the number is of what the list opens on', async () => {
        assert.equal((await get(`${MACHINE}_list`, MACHINE)).number, '1');
        const { body } = await get('custom_notices_list', scope);
        assert.match(body, /Harbour visit/u);
        assert.doesNotMatch(body, /Reline the kiln/u);
      });
      await t.test(
        'a number that had too little time takes nothing from the list',
        async () => {
          const reader = engineSourceReader('northstar.notices') as {
            prepare: NonNullable<EngineSourceReader['prepare']>;
          };
          const { prepare } = reader;
          let short = 0;
          try {
            // Whoever has a second gives up: just before it ends, and so late
            // that the page already waits for the same answer.
            for (const after of [700, 1_600]) {
              reader.prepare = async (at) => {
                if (at.remaining() > 1_500) return prepare(at)!;
                short += 1;
                await new Promise((over) => setTimeout(over, after));
                return { kind: 'tooMany' };
              };
              const { status, body } = await get('custom_notices_list', scope);
              assert.equal(status, 200);
              assert.match(body, /Harbour visit/u, `after ${String(after)} ms`);
            }
            assert.equal(short, 2, 'the number was asked first');
          } finally {
            reader.prepare = prepare;
          }
        },
      );
    } finally {
      await app.close();
      await w.close();
    }
  },
);
