// postgres-suite: postgres-650 (estimate 200 s)
/**
 * SMART-LIST-1 on PostgreSQL: figures an engine declares, beside the records of
 * an ordinary list: a column, an order, a condition, a sum and the count of a
 * tab all go by the value the page shows. The engine is one only this test
 * registers. Who may not see what a figure rests on is told nothing by it.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import { startComposedApplication } from '../../apps/api/src/composition-root.js';
import type { Condition } from '../../packages/canonical-model/src/condition.js';
import { COMPANY, NS, type DemoActor } from '../agent/agent-world.js';
import { companyDays } from '../helpers/company-days.js';
import {
  BILL_LATE,
  BILL_SAID,
  BILL_TWICE,
  BILL_TWICE_IN,
} from '../helpers/money-out-engine.js';
import '../helpers/money-out-reader.js';
import { oneListAway } from '../helpers/one-list-away.js';
import { assistantReads } from '../helpers/source-lists.js';
import {
  hide,
  roleReadsRelease,
  TECHNICIAN,
} from '../helpers/role-reads-fixture.js';
import { names, roleReadsWorldOf } from '../helpers/role-reads-world.js';
import {
  all,
  BILL,
  compare,
  LEFT,
  listOf,
  number,
  types,
  viewId,
} from '../helpers/view-condition-fixture.js';

const value = (valueId: string) =>
  ({ kind: 'engine', schemaVersion: 'v6', valueId }) as never;
const late = compare(value(BILL_LATE), 'greaterThan', number('0'));
const dear = compare(value(BILL_TWICE), 'greaterThan', number('100', 'CAD'));
const NAME = `${NS}:list_column.${BILL}_list_name`;
const saved = (label: string, more: object) => ({
  kind: 'saveListView',
  surface: listOf(BILL),
  label,
  sort: [],
  filters: [],
  ...more,
});
const changes = [
  saved('Late and dear', {
    columns: [NAME, BILL_LATE, BILL_TWICE, BILL_SAID],
    sort: [{ column: BILL_LATE, direction: 'descending' }],
    conditions: all(late, dear),
    totals: [BILL_TWICE],
  }),
  saved('Late', {
    columns: [NAME, BILL_LATE],
    sort: [{ column: BILL_LATE, direction: 'ascending' }],
    conditions: late,
  }),
  {
    kind: 'addMetricCard',
    label: 'Late and dear bills',
    surface: listOf(BILL),
    view: viewId(BILL, 'Late and dear'),
  },
];

test('figures of an engine beside the records of a list', async (t) => {
  const compiledApplication = roleReadsRelease(
    ...types,
    ...changes,
    hide(BILL, LEFT),
  );
  const w = await roleReadsWorldOf('engine-figures', compiledApplication);
  const itIs = await companyDays(w.admin);
  await itIs(COMPANY, '2026-06-30');
  const app = await startComposedApplication({
    databaseUrl: w.world.databaseUrl,
    port: 0,
    tenantSlug: w.world.tenantSlug,
    compiledApplication: compiledApplication as never,
  });
  const page = async (
    label: string,
    more: Record<string, string> = {},
    actor: DemoActor = w.ana.actor,
  ) => {
    const response = await fetch(
      `${app.baseUrl}/?${new URLSearchParams({
        surface: listOf(BILL),
        [`${NS}:parameter.${BILL}_list_legal_entity_scope`]: COMPANY,
        view: viewId(BILL, label),
        ...more,
      }).toString()}`,
      { headers: { cookie: `northstar-demo-actor=${actor}` } },
    );
    return { status: response.status, body: await response.text() };
  };
  const words = (html: string) =>
    html.replace(/<[^>]+>/gu, ' ').replace(/\s+/gu, ' ');
  const cells = (html: string) =>
    [...html.matchAll(/<tr data-compact-card[^>]*>([\s\S]*?)<\/tr>/gu)].map(
      ([, row]) =>
        [
          ...row!.matchAll(
            /<td data-column-label="(?!Select)[^"]+"[^>]*>([\s\S]*?)<\/td>/gu,
          ),
        ].map(([, cell]) => cell!.replace(/<[^>]+>/gu, '').trim()),
    );
  const tab = (html: string, label: string) =>
    new RegExp(
      `data-view-id="${viewId(BILL, label)}"[^>]*><span>[^<]*</span><span class="list-view__count" data-view-count="(\\d+)"`,
      'u',
    ).exec(html)?.[1];
  try {
    const ids = new Map<string, string>();
    for (const [name, due, left] of [
      ['Pump', '2026-06-29', '80'],
      ['Saw', '2026-06-30', '50'],
      ['Lamp', '2026-05-31', '0'],
      ['Mower', '2026-05-30', '120'],
      ['Drill', null, '15'],
    ] as const)
      ids.set(name, await w.made(BILL, { name, ...(due && { due }), left }));

    await t.test('shown, sorted, compared and added up', async () => {
      const { status, body } = await page('Late and dear');
      assert.equal(status, 200, words(body).slice(0, 400));
      assert.deepEqual(cells(body), [
        ['Mower', '31', '240.00 CAD', `Bill ${ids.get('Mower')!}`],
        ['Pump', '1', '160.00 CAD', `Bill ${ids.get('Pump')!}`],
      ]);
      assert.match(words(body), /Twice what is left in all 400\.00 CAD/u);
      assert.match(
        words(body),
        /This view keeps only records where Days late is more than 0 and Twice what is left is more than CAD 100\./u,
      );
      assert.equal(tab(body, 'Late and dear'), '2');
      assert.equal(tab(body, 'Late'), '3');
      // The assistant's figure goes by the same values as the view.
      const told = await assistantReads(
        w.world.runtime,
        w.ana.actor,
        COMPANY,
        `${NS}:query.${BILL}_list`,
        { metric: `${NS}:metric.custom_late_and_dear_bills` },
      );
      assert.equal(told.isError, false, JSON.stringify(told.content));
      assert.equal((told.content as { value: unknown }).value, 2);
      const { body: other } = await page('Late');
      assert.deepEqual(cells(other), [
        ['Pump', '1'],
        ['Lamp', '30'],
        ['Mower', '31'],
      ]);
      const file = await page('Late', { export: 'csv' });
      // The company's own record types have no file yet; their lists over an
      // engine's rows have (source-lists.test.ts).
      assert.equal(file.status, 404);
    });

    await t.test(
      'on the page of one record: one known for shown records only, beside one known for all',
      async () => {
        const recordId = ids.get('Pump')!;
        const told = await w.run(w.ana.actor, (view) =>
          w.world.runtime.figuresOfRecord(view as never, {
            company: COMPANY,
            recordId,
            revision: 1,
            figureIds: [BILL_LATE, BILL_SAID],
          }),
        );
        assert.deepEqual(
          told.map(({ figure: { figureId }, state, values }) => [
            figureId,
            state ?? values[figureId],
          ]),
          [
            [BILL_LATE, '1'],
            [BILL_SAID, `Bill ${recordId}`],
          ],
        );
      },
    );

    await t.test('the page is cut after the figure is compared', async () => {
      const ask = (cursor: string | null) =>
        w.list(w.ana, BILL, {
          pageSize: 1,
          cursor,
          engine: [BILL_LATE],
          conditions: { where: late },
          sort: [{ fieldId: BILL_LATE, direction: 'descending' }],
        });
      const first = await ask(null);
      assert.deepEqual(names(first, BILL), ['Mower']);
      assert.equal(first.records[0]!.values[BILL_LATE], '31');
      assert.equal(first.listCoverage!.totalCount, 3);
      const next = await ask(first.listCoverage!.nextCursor);
      assert.deepEqual(names(next, BILL), ['Lamp']);
    });

    await t.test('without one list, each in turn, no other value', async () => {
      const { asked } = await oneListAway({
        admin: w.admin,
        gateway: w.world.runtime.queryGateway,
        run: (work) => w.run(w.ana.actor, (view) => work(view as never)),
        company: COMPANY,
      });
      assert.deepEqual(asked, [BILL_LATE, BILL_SAID, BILL_TWICE]);
    });

    await t.test('an empty figure is empty, not nought', async () => {
      const where: Condition = {
        kind: 'not',
        schemaVersion: 'v6',
        term: {
          kind: 'required',
          schemaVersion: 'v6',
          operand: value(BILL_LATE),
        },
      };
      const { records } = await w.list(w.ana, BILL, {
        engine: [BILL_LATE],
        conditions: { where },
      });
      assert.deepEqual(
        records.map((one) => one.values[BILL_LATE]),
        [null],
      );
    });

    await t.test(
      'who may not see what it rests on: four refusals, in the words of a figure that is not there',
      async () => {
        await w.roleKey(w.ben, TECHNICIAN);
        const { status, body } = await page('Late', {}, w.ben.actor);
        assert.equal(status, 200);
        assert.deepEqual(cells(body), [
          ['Pump', '1'],
          ['Lamp', '30'],
          ['Mower', '31'],
        ]);
        assert.ok(
          !body.includes(viewId(BILL, 'Late and dear')),
          'a view that goes by a hidden amount is named',
        );
        assert.doesNotMatch(body, /240\.00|160\.00/u);
        const asked = (figureId: string) => {
          const engine = [figureId];
          const conditions = {
            where: compare(
              value(figureId),
              'greaterThan',
              number('100', 'CAD'),
            ),
            currencies: [{ of: figureId, by: BILL_TWICE_IN }],
          };
          return [
            { engine, conditions },
            { engine, sort: [{ fieldId: figureId, direction: 'ascending' }] },
            { engine, totals: [figureId] },
            {
              engine,
              viewCounts: [
                {
                  viewId: viewId(BILL, 'Late and dear'),
                  filters: [],
                  conditions,
                },
              ],
            },
          ];
        };
        const refusals = async (figureId: string, named = true) => {
          const said: string[] = [];
          for (const { engine, ...more } of asked(figureId))
            said.push(
              await w
                .list(w.ben, BILL, { ...(named && { engine }), ...more })
                .then(
                  () => 'ANSWERED',
                  (error: Error & { code?: string }) =>
                    `${error.code ?? ''} ${error.message.replaceAll(figureId, '…')}`,
                ),
            );
          return said;
        };
        const hidden = await refusals(BILL_TWICE);
        assert.equal(hidden.length, 4);
        assert.ok(!hidden.includes('ANSWERED'), hidden.join('\n'));
        assert.deepEqual(
          hidden,
          await refusals('acme.moneyout:figure.of_nothing'),
        );
        // Nor by leaving out that the request goes by it.
        for (const one of await refusals(BILL_TWICE, false))
          assert.match(one, /LIST_FIELD_NOT_AUTHORIZED|not an authorized/u);
        // What is known for shown rows only is compared by nobody.
        await assert.rejects(
          w.list(w.ana, BILL, {
            engine: [BILL_SAID],
            sort: [{ fieldId: BILL_SAID, direction: 'ascending' }],
          }),
          /LIST_FIELD_NOT_AUTHORIZED|not an authorized/u,
        );
      },
    );
  } finally {
    await app.close();
  }
});
