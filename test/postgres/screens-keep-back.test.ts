// postgres-suite: postgres-669 (estimate 150 s)
/**
 * SCREENS-JOIN-1: what a list keeps back is told by no drawing of it. Two record
 * types the code never names, moorings and berths; one person reads moorings and
 * not the list of berths. A chart, a grouped table, a Gantt bar and a board card
 * then name no berth; whoever has the list reads it there. All names invented.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import {
  boardTargets,
  defaultBoardChoices,
  draftBoardRevision,
} from '../../packages/customization/src/board-revision.js';
import { draftTimelineViewFromInput } from '../../packages/customization/src/index.js';
import {
  presentationMember,
  presentationTargets,
} from '../../packages/customization/src/presentation-revision.js';
import {
  draftReport,
  reportSurfaceId,
  reportTargets,
} from '../../packages/customization/src/report-revision.js';
import { physicalNameFor } from '../../packages/compiler/src/storage.js';
import type { CurrentPolicyGateway } from '../../packages/runtime/src/request-runtime-view.js';
import { SEMANTIC_QUERY_REQUEST_VERSION } from '../../packages/runtime/src/semantic-query-gateway.js';
import {
  authoredWith,
  historyRelease,
  NS,
} from '../helpers/change-history-fixture.js';
import { withHistoryWorld } from '../helpers/change-history-world.js';
import { rolePapers } from '../helpers/role-papers.js';
import { visibleText } from '../helpers/visible-text.js';

const of = (kind: string) => (local: string) => `${NS}:${kind}.${local}`;
const [entity, field, relation, surface] = [
  of('entity'),
  of('field'),
  of('relation'),
  of('surface'),
];
const MOORING = entity('custom_mooring');
const BERTH = relation('custom_mooring_berth');
const WAITS = relation('custom_mooring_waits_for');
const SECRET = 'North pier 7';
const DESIGN = [
  {
    kind: 'addRecordType',
    label: 'Berth',
    fields: [{ label: 'Name', type: 'text', required: true }],
  },
  {
    kind: 'addRecordType',
    label: 'Mooring',
    companyOwnership: 'entityOwned',
    fields: [
      { label: 'Name', type: 'text', required: true },
      { label: 'From', type: 'date' },
      { label: 'Until', type: 'date' },
      {
        label: 'Fee',
        type: 'money',
        currency: { kind: 'fixed', code: 'CAD' },
      },
    ],
  },
  {
    kind: 'addLink',
    entity: MOORING,
    label: 'Berth',
    target: entity('custom_berth'),
    required: false,
  },
  {
    kind: 'addLink',
    entity: MOORING,
    label: 'Waits for',
    target: MOORING,
    required: false,
  },
  {
    kind: 'declareLifecycle',
    entity: MOORING,
    initial: 'Asked',
    states: [{ label: 'Asked' }, { label: 'Moored' }],
    transitions: [{ from: 'Asked', to: 'Moored', label: 'Moor' }],
  },
];
const design = authoredWith(DESIGN);
const target = reportTargets(design as never).find(
  (one) => one.source.entityId === MOORING && one.grain !== 'line',
)!;
const FEE = `${NS}:measure.custom_fee`;
const CHART = draftReport(target, 'Fees by berth', {
  dimensions: [
    { kind: 'link', fieldId: field('custom_berth_name'), via: [BERTH] },
  ],
  filters: [],
  measures: [
    {
      kind: 'inline',
      measureId: FEE,
      label: 'Fee',
      operator: { kind: 'sum', fieldId: field('custom_mooring_fee') },
    },
  ],
  outputs: [
    { kind: 'table' },
    { kind: 'chart', shape: 'bars', measureId: FEE },
  ],
} as never);
const GANTT = draftTimelineViewFromInput(design, {
  kind: 'addTimelineViewRevision',
  label: 'Berth plan',
  entity: MOORING,
  relationId: BERTH,
  startFieldId: field('custom_mooring_from'),
  endFieldId: field('custom_mooring_until'),
  afterRelationId: WAITS,
});
const offer = boardTargets(design as never).find(
  (one) => one.frame.entityId === MOORING,
)!;
const v6 = { schemaVersion: 'v6' as const };
/** The first day of a mooring called Sloop is greyed out. */
const LOOK = presentationMember(presentationTargets(design as never), {
  kind: 'addPresentationRevision',
  surface: surface('custom_mooring_detail'),
  rules: [
    {
      effect: 'disable',
      target: 'field',
      part: field('custom_mooring_from'),
      when: {
        ...v6,
        kind: 'comparison',
        operator: 'equal',
        left: {
          ...v6,
          kind: 'field',
          fieldId: field('custom_mooring_name'),
          select: 'value',
        },
        right: {
          ...v6,
          kind: 'literal',
          scalar: { kind: 'text', value: 'Sloop' },
        },
      },
      reason: 'Agreed',
    },
  ],
});
const BOARD = draftBoardRevision(offer, 'Moorings', defaultBoardChoices(offer));

test(
  'a chart, a grouped table, a Gantt bar and a board card name nothing of a list the person does not have',
  { timeout: 600_000 },
  async (t) =>
    withHistoryWorld(
      async ({ f }) => {
        const make = async (
          type: string,
          input: Record<string, unknown>,
        ): Promise<string> => {
          const recordId = crypto.randomUUID();
          const done = await f.invoke(
            `${type}_create`,
            { recordId, relations: {}, ...input },
            crypto.randomUUID(),
            'manager',
          );
          assert.equal(done.outcome, 'succeeded', JSON.stringify(done));
          return recordId;
        };
        const berths: string[] = [];
        // Made in another order than their names: the plan stands by name.
        for (const name of ['West quay 9', SECRET, 'South steps 1'])
          berths.push(
            await make('custom_berth', {
              values: { [field('custom_berth_name')]: name },
            }),
          );
        const boats: string[] = [];
        for (const [at, name] of ['Sloop', 'Ketch', 'Yawl'].entries())
          boats.push(
            await make('custom_mooring', {
              legalEntityId: f.scope,
              values: {
                [field('custom_mooring_name')]: name,
                [field('custom_mooring_from')]: '2031-05-05',
                [field('custom_mooring_until')]: '2031-05-07',
                [field('custom_mooring_fee')]: '1250.5',
              },
              relations: {
                [BERTH]: berths[at],
                ...(at === 2 && { [WAITS]: boats[1] }),
              },
            }),
          );
        const papers = await rolePapers({
          pool: f.pool,
          runtime: f.app.runtime,
          world: undefined as never,
        });
        const list = surface('custom_mooring_list');
        const scope = `${NS}:parameter.custom_mooring_list_legal_entity_scope`;
        const open = async (asked: Record<string, string>) => {
          const url = new URL(f.app.baseUrl);
          for (const [name, value] of Object.entries(asked))
            url.searchParams.set(name, value);
          const answer = await fetch(url, {
            headers: { cookie: 'northstar-demo-actor=buyer' },
          });
          return { status: answer.status, html: await answer.text() };
        };
        const column = (
          (design.surfaces as Record<string, unknown>[]).find(
            (one) => one.surfaceId === list,
          )!.list as { columns: { columnId: string; label: string }[] }
        ).columns.find(({ label }) => label === 'Berth')!.columnId;
        const pages = {
          chart: () =>
            open({
              surface: reportSurfaceId(CHART.reportId),
              [scope]: f.scope,
            }),
          'grouped table': () =>
            open({ surface: list, [scope]: f.scope, group: column }),
          Gantt: () =>
            open({
              surface: GANTT.surfaceId,
              [scope]: f.scope,
              date: '2031-05-05',
            }),
          board: () => open({ surface: BOARD.surfaceId, [scope]: f.scope }),
        };

        await papers.hold(
          ['custom_mooring', 'legal_entity'],
          ['reportFigures'],
        );
        for (const [name, page] of Object.entries(pages))
          await t.test(`${name}: without the list of berths`, async () => {
            const { html } = await page();
            assert.doesNotMatch(
              html,
              /North pier 7|West quay 9|South steps 1/u,
              visibleText(html).slice(0, 600),
            );
            for (const id of berths)
              assert.ok(!html.includes(id), `${name} gives the ID of a berth`);
            // Each still answers what this person may see, or says why not.
            assert.match(
              visibleText(html),
              {
                chart: /Fee[^]*3,751\.5/u,
                'grouped table': /Berth is not shown to you/u,
                Gantt: /not (?:available|allow)/u,
                board: /Sloop[^]*Asked|Asked[^]*Sloop/u,
              }[name]!,
              visibleText(html).slice(0, 1500),
            );
          });

        await papers.hold(
          ['custom_mooring', 'custom_berth', 'legal_entity'],
          ['reportFigures'],
          // LOOK-ONLY-1: a form is shown to be saved to whoever may save it.
          { at: null, may: [`${NS}:permission.custom_mooring_update`] },
        );
        await t.test('with the list of berths they are named', async () => {
          const chart = await pages.chart();
          assert.equal(
            chart.status,
            200,
            visibleText(chart.html).slice(0, 600),
          );
          assert.match(
            chart.html,
            /data-chart-bar>.*?North pier 7.*?1,250.5/su,
            visibleText(chart.html).slice(0, 600),
          );
          assert.doesNotMatch(visibleText(chart.html), /\b1250\b/u);
          assert.match((await pages['grouped table']()).html, /North pier 7/u);
          const plan = (await pages.Gantt()).html;
          const at = ['North pier 7', 'South steps 1', 'West quay 9'].map(
            (one) => plan.search(new RegExp(`timeline-row[^]*?${one}`, 'u')),
          );
          assert.ok(!at.includes(-1), visibleText(plan).slice(0, 600));
          const order = ['North pier 7', 'South steps 1', 'West quay 9'].map(
            (one) => visibleText(plan).indexOf(one),
          );
          assert.deepEqual(
            order,
            [...order].sort((a, b) => a - b),
            'the rows stand by name, not by record ID',
          );
        });
        await t.test('a greyed-out day is never sent moved', async () => {
          const moved = async (recordId: string) =>
            (
              await open({
                surface: surface('custom_mooring_form'),
                record: recordId,
                [scope.replace('_list_', '_get_')]: f.scope,
                timeline: GANTT.surfaceId,
                move: 'both',
                by: '3',
              })
            ).html;
          const day = (html: string, local: string) =>
            new RegExp(
              `name="value:${field(`custom_mooring_${local}`)}"[^>]* value="([^"]*)"`,
              'u',
            ).exec(html)?.[1];
          const free = await moved(boats[1]!);
          assert.equal(day(free, 'from'), '2031-05-08');
          assert.equal(day(free, 'until'), '2031-05-10');
          const kept = await moved(boats[0]!);
          assert.equal(day(kept, 'from'), '2031-05-05');
          assert.equal(day(kept, 'until'), '2031-05-07');
          assert.match(
            visibleText(kept),
            /greyed out, so the dates are unchanged/u,
          );
        });
        await t.test('an archived record is said to be archived', async () => {
          assert.match(
            visibleText((await pages.Gantt()).html),
            /Waits for Ketch/u,
          );
          // Nobody can archive what another waits for; older data can hold it.
          await f.pool.query(
            `UPDATE north_star_module."${physicalNameFor('table', MOORING)}" SET archived_at = now() WHERE record_id = $1`,
            [boats[1]],
          );
          assert.match(
            visibleText((await pages.Gantt()).html),
            /Waits for Ketch, which is archived/u,
          );
        });
        const ask = async (cursor?: string) =>
          (
            await f.app.runtime.entry.run(
              { headers: { cookie: 'northstar-demo-actor=buyer' } },
              (view) =>
                f.app.runtime.queryGateway.invoke(view, {
                  schemaVersion: SEMANTIC_QUERY_REQUEST_VERSION,
                  queryId: GANTT.body.listQuery.queryId,
                  arguments: {
                    [scope]: f.scope,
                    timelinePage: {
                      company: f.scope,
                      date: '2031-05-05',
                      days: 7,
                      filters: {},
                      surfaceId: GANTT.surfaceId,
                      revisionId: GANTT.revisionId,
                      ...(cursor && { cursor }),
                    },
                  } as never,
                }),
            )
          ).timelinePage!;
        await t.test(
          'without the link a bar waits by, the bars stand and say no more',
          async () => {
            // The one policy every gateway of the application asks.
            const { currentPolicy } = f.app.runtime.queryGateway as unknown as {
              currentPolicy: {
                authorize: CurrentPolicyGateway['authorize'];
              };
            };
            const authorize = currentPolicy.authorize.bind(currentPolicy);
            currentPolicy.authorize = async (request) => {
              const answer = await authorize(request);
              return JSON.stringify(request.decisionInput).includes(WAITS)
                ? { ...answer, decision: 'DENY' }
                : answer;
            };
            try {
              const bars = (await ask()).rows.flatMap((row) => row.entries);
              assert.equal(bars.length, 2);
              assert.ok(bars.every((bar) => !('after' in bar)));
            } finally {
              currentPolicy.authorize = authorize;
            }
          },
        );
        await t.test(
          'every row once, by name, over several pages',
          async () => {
            const names = Array.from(
              { length: 24 },
              (_, n) => `Buoy ${String((n * 7) % 24).padStart(2, '0')}`,
            );
            for (const name of names)
              await make('custom_berth', {
                values: { [field('custom_berth_name')]: name },
              });
            const rows: string[] = [];
            let cursor: string | undefined;
            do {
              const page = await ask(cursor);
              assert.equal(page.restart, false);
              rows.push(...page.rows.map((row) => row.label!));
              cursor = page.cursor ?? undefined;
            } while (cursor);
            assert.equal(rows.length, 27);
            assert.deepEqual(rows, [...rows].sort());
            // The last row of a page is archived before the next is asked for:
            // the plan starts again instead of ending there.
            const first = await ask();
            await f.pool.query(
              `UPDATE north_star_module."${physicalNameFor('table', entity('custom_berth'))}" SET archived_at = now() WHERE record_id = $1`,
              [first.rows.at(-1)!.recordId],
            );
            assert.equal((await ask(first.cursor!)).restart, true);
          },
        );
      },
      historyRelease([...DESIGN, CHART, GANTT, BOARD, LOOK] as never),
    ),
);
