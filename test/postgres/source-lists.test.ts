// postgres-suite: postgres-688 (estimate 200 s)
/**
 * SMART-LIST-1 on PostgreSQL: a list whose rows an engine gives, where the
 * engine is one only this test registers and every record type is made up. The
 * page, each tab, the total, the card, the file and a second company hold the
 * amounts worked out by hand, and who may not see an amount is told nothing by
 * it.
 */
import assert from 'node:assert/strict';
Error.stackTraceLimit = 60;
import { randomUUID } from 'node:crypto';
import test from 'node:test';

import { startComposedApplication } from '../../apps/api/src/composition-root.js';
import type { Condition } from '../../packages/canonical-model/src/condition.js';
import { COMPANY, NS, type DemoActor } from '../agent/agent-world.js';
import { companyDays } from '../helpers/company-days.js';
import { MONEY_OUT, OUT, OUT_LIMIT } from '../helpers/money-out-engine.js';
import { moneyOutAsked, moneyOutRefuses } from '../helpers/money-out-reader.js';
import { assistantReads } from '../helpers/source-lists.js';
import {
  hide,
  roleReadsRelease,
  TECHNICIAN,
} from '../helpers/role-reads-fixture.js';
import { oneListAway } from '../helpers/one-list-away.js';
import { roleReadsWorldOf } from '../helpers/role-reads-world.js';
import {
  all,
  BILL,
  compare,
  HIRE,
  LEFT,
  number,
  today,
  types,
} from '../helpers/view-condition-fixture.js';

const LIST = `${NS}:surface.custom_money_out_list`;
const view = (label: string) =>
  `${NS}:list_view.custom_custom_money_out_list_${label.toLowerCase().replaceAll(' ', '_')}`;
const value = (valueId: string) =>
  ({ kind: 'engine', schemaVersion: 'v6', valueId }) as never;
const left = (more = '0', currency = 'CAD') =>
  compare(value(OUT.left), 'greaterThan', number(more, currency));
const DEAR = `${NS}:surface.custom_dear_money_list`;
const late = all(compare(value(OUT.due), 'lessThan', today()), left());
const COLUMNS = [
  OUT.name,
  OUT.kind,
  OUT.due,
  OUT.late,
  OUT.left,
  OUT.currency,
  OUT.said,
];
const saved = (surface: string, label: string, more: object) => ({
  kind: 'saveListView',
  surface,
  label,
  columns: COLUMNS,
  sort: [{ column: OUT.due, direction: 'ascending' }],
  filters: [],
  ...more,
});
const changes = [
  saved(MONEY_OUT, 'Late', {
    listLabel: 'Money out',
    conditions: late,
    totals: [OUT.left],
  }),
  saved(LIST, 'Everything', {
    columns: [OUT.name, OUT.due, OUT.late],
  }),
  // It goes by no amount, but a condition of it may not be told either.
  saved(LIST, 'Dear', {
    columns: [OUT.name, OUT.due],
    conditions: left('100'),
  }),
  // A list with this one view, and none beside it.
  saved(MONEY_OUT, 'Very dear', {
    listLabel: 'Dear money',
    columns: [OUT.name, OUT.due],
    conditions: left('100'),
  }),
  {
    kind: 'addMetricCard',
    label: 'Late money',
    surface: LIST,
    view: view('Late'),
  },
  {
    kind: 'addMetricCard',
    label: 'All that is open',
    surface: LIST,
    view: view('Everything'),
  },
];

test('a list over an engine only this test knows', async (t) => {
  const compiledApplication = roleReadsRelease(
    ...types,
    ...changes,
    hide(BILL, LEFT),
  );
  const w = await roleReadsWorldOf('source-lists', compiledApplication);
  const itIs = await companyDays(w.admin);
  await itIs(COMPANY, '2026-06-30');
  const app = await startComposedApplication({
    databaseUrl: w.world.databaseUrl,
    port: 0,
    tenantSlug: w.world.tenantSlug,
    compiledApplication: compiledApplication as never,
  });
  const get = async (
    parameters: Record<string, string>,
    actor: DemoActor = w.ana.actor,
  ) => {
    const response = await fetch(
      `${app.baseUrl}/?${new URLSearchParams(parameters).toString()}`,
      { headers: { cookie: `northstar-demo-actor=${actor}` } },
    );
    return { status: response.status, body: await response.text() };
  };
  const page = (
    label?: string,
    more: Record<string, string> = {},
    company: string = COMPANY,
    actor?: DemoActor,
  ) =>
    get(
      {
        surface: LIST,
        [`${NS}:parameter.${BILL}_list_legal_entity_scope`]: company,
        ...(label && { view: view(label) }),
        ...more,
      },
      actor,
    );
  /** What the assistant answers a person who asks it for a figure or a view. */
  const assistant = (ask: Record<string, string>, actor = w.ana.actor) =>
    assistantReads(
      w.world.runtime,
      actor,
      COMPANY,
      `${NS}:query.${BILL}_list`,
      ask,
    );
  const lateMoney = { metric: `${NS}:metric.custom_late_money` };
  /** The rows as they are read: each cell by the words above it. */
  const rows = (html: string) =>
    [...html.matchAll(/<tr data-compact-card[^>]*>([\s\S]*?)<\/tr>/gu)].map(
      ([, row]) =>
        Object.fromEntries(
          [
            ...row!.matchAll(
              /<td data-column-label="([^"]+)"[^>]*>([\s\S]*?)<\/td>/gu,
            ),
          ].map(([, label, cell]) => [
            label,
            cell!.replace(/<[^>]+>/gu, '').trim(),
          ]),
        ),
    );
  const named = (html: string) => rows(html).map((row) => row.Name);
  const tab = (html: string, label: string) =>
    new RegExp(
      `data-view-id="${view(label)}"[^>]*><span>[^<]*</span><span class="list-view__count" data-view-count="(\\d+)"`,
      'u',
    ).exec(html)?.[1];
  const words = (html: string) =>
    html.replace(/<[^>]+>/gu, ' ').replace(/\s+/gu, ' ');
  const bill = (
    name: string,
    due: string | null,
    amount: string,
    company?: string,
  ) =>
    w.made(
      BILL,
      { name, ...(due && { due }), left: amount },
      {},
      w.ana,
      company,
    );
  try {
    const mower = await (async () => {
      await bill('Pump', '2026-06-29', '80');
      await bill('Saw', '2026-06-30', '50');
      await bill('Lamp', '2026-05-31', '0');
      return bill('Mower', '2026-05-30', '120');
    })();

    await t.test('late: two bills, 200.00, 31 days and 1 day', async () => {
      const { status, body } = await page('Late');
      assert.equal(status, 200, words(body).slice(0, 400));
      assert.deepEqual(rows(body), [
        {
          Name: 'Mower',
          'What it is': 'A bill',
          Due: 'May 30, 2026',
          'Days late': '31',
          Left: '120.00 CAD',
          Currency: 'CAD',
          'In words': 'Mower is shown',
        },
        {
          Name: 'Pump',
          'What it is': 'A bill',
          Due: 'Jun 29, 2026',
          'Days late': '1',
          Left: '80.00 CAD',
          Currency: 'CAD',
          'In words': 'Pump is shown',
        },
      ]);
      assert.match(words(body), /Left in all 200\.00 CAD/u);
      assert.match(words(body), /Worked out for 2026-06-30\./u);
      assert.match(
        words(body),
        /This view keeps only records where Due is before today and Left is more than CAD 0\./u,
      );
      assert.deepEqual(
        ['Late', 'Everything', 'Dear'].map((label) => tab(body, label)),
        ['2', '4', '1'],
      );
      // A row opens the record it stands for, on that record's own page.
      const [, link] =
        /<a class="record-link" href="([^"]+)" aria-label="Open Money out Mower"/u.exec(
          body,
        )!;
      assert.ok(link!.includes(mower), link);
      const opened = await fetch(app.baseUrl + link!.replaceAll('&amp;', '&'), {
        headers: { cookie: `northstar-demo-actor=${w.ana.actor}` },
      });
      assert.match(await opened.text(), /Mower/u);
    });

    await t.test('the card on Today and the file hold the same', async () => {
      const day = await get({ surface: `${NS}:surface.inventory_today` });
      assert.match(words(day.body), /Late money 2\b/u);
      // The assistant too: the rows of the list, never the bills beneath it.
      const told = await assistant(lateMoney);
      assert.equal(told.isError, false, JSON.stringify(told.content));
      assert.equal((told.content as { value: unknown }).value, 2);
      assert.doesNotMatch(JSON.stringify(told.content), /note/u);
      const asked = await assistant({ view: view('Late') });
      assert.equal(asked.isError, true);
      assert.match(
        JSON.stringify(asked.content),
        /cannot be listed here.*name the list to open/u,
      );
      // The bills themselves are read as ever.
      assert.equal((await assistant({ search: 'Mower' })).isError, false);
      const file = await page('Late', { export: 'csv' });
      assert.equal(
        file.body.replace(/^\uFEFF/u, ''),
        [
          'Name,What it is,Due,Days late,Left,Currency,In words',
          'Mower,A bill,2026-05-30,31,120.00,CAD,Mower is shown',
          'Pump,A bill,2026-06-29,1,80.00,CAD,Pump is shown',
          '',
        ].join('\r\n'),
      );
    });

    await t.test('search, another order and a second page', async () => {
      const everything = await page('Everything');
      assert.deepEqual(named(everything.body), [
        'Mower',
        'Lamp',
        'Pump',
        'Saw',
      ]);
      assert.deepEqual(named((await page('Everything', { q: 'aw' })).body), [
        'Saw',
      ]);
      const by = await page('Everything', { sort: OUT.name, dir: 'desc' });
      assert.deepEqual(named(by.body), ['Saw', 'Pump', 'Mower', 'Lamp']);
    });

    await t.test(
      'each company by its own day: two hours behind, the 30th is not late yet',
      async () => {
        const behind = randomUUID();
        const yard = await w.world.invoke('legal_entity_create', {
          recordId: behind,
          relations: {},
          values: {
            [`${NS}:field.legal_entity_name`]: 'Hire company two hours behind',
            [`${NS}:field.legal_entity_code`]: 'YARD',
            [`${NS}:field.legal_entity_is_default`]: false,
            [`${NS}:field.legal_entity_status`]: `${NS}:option.legal_entity_status_active`,
          },
        });
        assert.equal(yard.outcome, 'succeeded');
        await bill('Saw of the other', '2026-06-30', '50', behind);
        await itIs(COMPANY, '2026-07-01');
        await itIs(behind, '2026-06-30');
        const names = async (company: string) =>
          named((await page('Late', {}, company)).body);
        assert.deepEqual(await names(COMPANY), ['Mower', 'Pump', 'Saw']);
        assert.deepEqual(await names(behind), []);
        await itIs(behind, '2026-07-01');
        assert.deepEqual(await names(behind), ['Saw of the other']);
        await itIs(COMPANY, '2026-06-30');
      },
    );

    await t.test('amounts in two currencies are never one sum', async () => {
      await w.made(HIRE, {
        name: 'Roller',
        back: '2026-06-01',
        currency: 'USD',
        rate: '99.5',
      });
      const { body } = await page('Late');
      assert.deepEqual(named(body), ['Mower', 'Pump']);
      assert.match(words(body), /1 is in another currency and not compared\./u);
      assert.match(words(body), /Left in all 200\.00 CAD\b(?!,)/u);
      const { listCoverage } = await w.list(w.ana, BILL, {
        source: MONEY_OUT,
        totals: [OUT.left],
      });
      assert.deepEqual(
        listCoverage!.totals,
        [
          {
            fieldId: OUT.left,
            sums: [
              { in: 'CAD', value: '250' },
              { in: 'USD', value: '99.5' },
            ],
          },
        ],
        'two currencies stand in one sum',
      );
    });

    await t.test('without one list, each in turn, no other value', async () => {
      const { asked } = await oneListAway({
        admin: w.admin,
        gateway: w.world.runtime.queryGateway,
        run: (work) => w.run(w.ana.actor, (view) => work(view as never)),
        company: COMPANY,
      });
      assert.deepEqual(asked, [MONEY_OUT]);
    });

    await t.test(
      'who may not see what is left gets neither the column nor a view or a sum that goes by it',
      async () => {
        const ben = w.ben.actor;
        await w.roleKey(w.ben, TECHNICIAN);
        const { status, body } = await page(undefined, {}, COMPANY, ben);
        assert.equal(status, 200, words(body).slice(0, 300));
        assert.deepEqual(named(body), [
          'Mower',
          'Lamp',
          'Roller',
          'Pump',
          'Saw',
        ]);
        for (const label of ['Late', 'Dear'])
          assert.ok(!body.includes(view(label)), `${label} was offered`);
        assert.doesNotMatch(body, /120\.00|80\.00|Left in all|>Left</u);
        assert.match(words(body), /Left, Currency: not shown to you\./u);
        const day = await get(
          { surface: `${NS}:surface.inventory_today` },
          ben,
        );
        assert.doesNotMatch(words(day.body), /Late money \d/u);
        // Asked by hand: a condition, an order, a sum and the count of a tab
        // are refused in the words of a column that is not there at all.
        const asked = (columnId: string) => {
          const where: Condition = compare(
            value(columnId),
            'greaterThan',
            number('100', 'CAD'),
          );
          const conditions = {
            where,
            currencies: [{ of: columnId, by: OUT.currency }],
          };
          return [
            { conditions },
            { sort: [{ fieldId: columnId, direction: 'ascending' }] },
            { totals: [columnId] },
            { viewCounts: [{ viewId: view('Dear'), filters: [], conditions }] },
          ];
        };
        const refusals = async (columnId: string) => {
          const said: string[] = [];
          for (const more of asked(columnId))
            said.push(
              await w.list(w.ben, BILL, { source: MONEY_OUT, ...more }).then(
                () => 'ANSWERED',
                (error: Error) => error.message.replaceAll(columnId, '…'),
              ),
            );
          return said;
        };
        const hidden = await refusals(OUT.left);
        assert.equal(hidden.length, 4);
        assert.ok(!hidden.includes('ANSWERED'), hidden.join('\n'));
        assert.deepEqual(hidden, await refusals('acme.moneyout:column.none'));
        // The amount is not in the answer under any name either.
        const answer = await w.list(w.ben, BILL, { source: MONEY_OUT });
        // Nor the currency beside it, which would say that there is one.
        assert.doesNotMatch(
          // Without the IDs, whose digits are chance.
          JSON.stringify(answer).replaceAll(/[0-9a-f]{8}-[0-9a-f-]{27}/gu, '#'),
          /120|column\.left|column\.currency/u,
        );
      },
    );

    await t.test(
      'a list whose only view goes by a hidden amount opens without it',
      async () => {
        const open = (actor: DemoActor) =>
          get(
            {
              surface: DEAR,
              [`${NS}:parameter.${BILL}_list_legal_entity_scope`]: COMPANY,
            },
            actor,
          );
        const whole = await open(w.ana.actor);
        assert.match(whole.body, />Very dear</u);
        assert.ok(named(whole.body).includes('Mower'));
        const { status, body } = await open(w.ben.actor);
        assert.equal(status, 200, words(body).slice(0, 300));
        assert.deepEqual(
          named(body),
          ['Mower', 'Lamp', 'Roller', 'Pump', 'Saw'],
          words(body).slice(0, 600),
        );
        assert.doesNotMatch(body, /Very dear|120\.00|data-view-count/u);
      },
    );

    await t.test(
      'who may open one of its lists alone reads those rows, and that something is left out',
      async () => {
        await w.holdsOnly(w.ben, {
          key: TECHNICIAN,
          may: (id) =>
            id.includes(`custom_machine_hire`) ||
            id.includes('northstar.runtime:') ||
            id.includes('legal_entity'),
        });
        const { status, body } = await page(
          'Everything',
          {},
          COMPANY,
          w.ben.actor,
        );
        assert.equal(status, 200, words(body).slice(0, 300));
        assert.deepEqual(
          named(body),
          ['Roller'],
          'rows of a list that is not theirs',
        );
        assert.match(
          words(body),
          /Something else can be on this list too, but it is not shown/u,
        );
        assert.doesNotMatch(body, /Mower|Pump|Repair bill/u);
        assert.match(
          JSON.stringify((await assistant(lateMoney, w.ben.actor)).content),
          /goes by is not shown to this person/u,
        );
        assert.match(
          JSON.stringify(
            (
              await assistant(
                { metric: `${NS}:metric.custom_all_that_is_open` },
                w.ben.actor,
              )
            ).content,
          ),
          /"value":1,.*Not everything is shown to this person/u,
        );
        // The file says so as well, and still not what.
        const { body: file } = await page(
          'Everything',
          { export: 'csv' },
          COMPANY,
          w.ben.actor,
        );
        assert.match(
          file,
          /\r\nRoller,[^\r]*\r\nNot everything is shown to you\.\r\n$/u,
        );
        await w.holdsOnly(w.ben, {
          key: TECHNICIAN,
          may: (id) =>
            id.includes('northstar.runtime:') || id.includes('legal_entity'),
        });
        const none = await page('Everything', {}, COMPANY, w.ben.actor);
        assert.doesNotMatch(none.body, /Mower|Roller|data-list-total/u);
        const told = await assistant(lateMoney, w.ben.actor);
        assert.equal(told.isError, true);
        assert.doesNotMatch(JSON.stringify(told.content), /value/u);
        const menu = await get(
          { surface: `${NS}:surface.inventory_today` },
          w.ben.actor,
        );
        assert.ok(!menu.body.includes(LIST), 'it is in the menu');
      },
    );

    await t.test(
      'an engine that refuses its whole list says why, and it is no missing right',
      async () => {
        const denials = async () =>
          (
            await w.admin.query(
              `SELECT FROM platform.trust_action_invocations WHERE outcome = 'DENIED'`,
            )
          ).rowCount;
        const why = 'The bill “Mower & Son” has no day. Give it one first.';
        const before = await denials();
        moneyOutRefuses.now = { why };
        try {
          for (const more of [{}, { q: 'Saw' }, { q: 'nothing of the kind' }]) {
            const { body } = await page('Everything', more as never);
            assert.match(words(body), /This list cannot be worked out yet/u);
            assert.ok(words(body).includes('“Mower &amp; Son” has no day.'));
            assert.doesNotMatch(body, /Access denied|data-list-total/u);
          }
          const file = await page('Everything', { export: 'csv' });
          assert.equal(file.status, 422);
          assert.ok(words(file.body).includes('“Mower &amp; Son” has no day.'));
          const told = await assistant(lateMoney);
          assert.equal(told.isError, true);
          assert.ok(JSON.stringify(told.content).includes('has no day'));
          assert.equal(await denials(), before, 'a denial was written');
          // Of an engine without words it is a missing right, as ever.
          moneyOutRefuses.now = {};
          const { body } = await page('Everything');
          assert.match(words(body), /Access denied/u);
          const after = await denials();
          assert.ok(after! > before!, 'no denial was written');
          // Rights come first: without one, not a word of it.
          moneyOutRefuses.now = { why };
          await w.holdsOnly(w.ben, {
            key: TECHNICIAN,
            may: (id) =>
              id.includes('northstar.runtime:') || id.includes('legal_entity'),
          });
          const none = await page('Everything', {}, COMPANY, w.ben.actor);
          assert.doesNotMatch(none.body, /Mower|cannot be worked out/u);
          await assert.rejects(w.list(w.ben, BILL, { source: MONEY_OUT }), {
            name: 'SemanticQueryPolicyDeniedError',
          });
          assert.ok((await denials())! > after!, 'no denial was written');
        } finally {
          moneyOutRefuses.now = null;
        }
        assert.ok(named((await page('Everything')).body).includes('Mower'));
      },
    );

    await t.test(
      'page 2: the rows that page 1 left, the same tabs and the same sum',
      async () => {
        // 60 more bills of 1.00, late since a day of June: many share a day.
        const parts = Array.from(
          { length: 60 },
          (_, at) => `Part ${String(at + 1).padStart(2, '0')}`,
        );
        for (let at = 0; at < parts.length; at += 4)
          await Promise.all(
            parts
              .slice(at, at + 4)
              .map((name, n) =>
                bill(
                  name,
                  `2026-06-${String(((at + n) % 7) + 1).padStart(2, '0')}`,
                  '1',
                ),
              ),
          );
        const first = await page('Late');
        const second = await page('Late', { page: '2' });
        for (const [at, { status, body }] of [first, second].entries()) {
          assert.equal(status, 200, words(body).slice(0, 400));
          assert.match(
            words(body),
            new RegExp(`Page ${String(at + 1)} of 2\\b`, 'u'),
          );
          // By hand: Mower, Pump and 60; all of 65 but Lamp, Saw and Roller.
          assert.deepEqual(
            ['Late', 'Everything', 'Dear'].map((label) => tab(body, label)),
            ['62', '65', '1'],
          );
          assert.match(words(body), /Left in all 260\.00 CAD/u);
        }
        assert.equal(named(first.body).length, 50);
        assert.equal(named(second.body).length, 12);
        assert.equal(named(first.body)[0], 'Mower');
        assert.equal(named(second.body).at(-1), 'Pump');
        const onFirst = new Set(named(first.body));
        assert.deepEqual(
          named(second.body).filter((name) => onFirst.has(name)),
          [],
          'a row of page 1 stands on page 2',
        );
        assert.deepEqual(
          [...named(first.body), ...named(second.body)].sort(),
          ['Mower', 'Pump', ...parts].sort(),
        );
      },
    );

    await t.test(
      'more than its engine can look at is never shown as the whole',
      async () => {
        const { rows: stored } = await w.admin.query<{ name: string }>(
          `SELECT table_name AS name FROM information_schema.columns
            WHERE table_schema = 'north_star_module' GROUP BY table_name`,
        );
        // As many more bills as the engine's limit, each a copy of one.
        let copied = false;
        for (const { name } of stored) {
          const { rows: found } = await w.admin.query<{
            row: Record<string, unknown>;
          }>(
            `SELECT to_jsonb(r) AS row FROM north_star_module."${name}" r WHERE to_jsonb(r)::text LIKE '%' || $1 || '%' LIMIT 1`,
            [mower],
          );
          const row = found[0]?.row;
          const id = row && Object.keys(row).find((key) => row[key] === mower);
          if (!id || !Object.values(row).includes('Mower')) continue;
          const { rows: columns } = await w.admin.query<{ name: string }>(
            `SELECT attname AS name FROM pg_attribute WHERE attrelid = ('north_star_module."' || $1 || '"')::regclass
                AND attnum > 0 AND NOT attisdropped AND attgenerated = ''`,
            [name],
          );
          const names = columns.map((column) => `"${column.name}"`);
          const client = await w.admin.connect();
          try {
            await client.query("SET session_replication_role = 'replica'");
            await client.query(
              `INSERT INTO north_star_module."${name}" (${names.join(',')})
               SELECT ${names.map((one) => (one === `"${id}"` ? 'gen_random_uuid()' : `r.${one}`)).join(',')}
                 FROM north_star_module."${name}" r, generate_series(1, ${String(OUT_LIMIT)}) WHERE r."${id}" = $1`,
              [mower],
            );
          } finally {
            await client.query("SET session_replication_role = 'origin'");
            client.release();
          }
          copied = true;
        }
        assert.ok(copied);
        const { body } = await page('Everything');
        assert.match(words(body), /Too much to work out at once/u);
        assert.doesNotMatch(body, /data-list-total|>Mower</u);
        const day = await get({ surface: `${NS}:surface.inventory_today` });
        assert.match(
          words(day.body),
          /Late money Unavailable Too much to count at once/u,
        );
        // Another list of the same page is not harmed.
        const others = await get({
          surface: `${NS}:surface.${HIRE}_list`,
          [`${NS}:parameter.${HIRE}_list_legal_entity_scope`]: COMPANY,
        });
        assert.match(others.body, />Roller</u);
      },
    );
    assert.ok(moneyOutAsked.source > 0 && moneyOutAsked.shown > 0);
  } finally {
    await app.close();
  }
});
