// postgres-suite: postgres-568 (estimate 240 s)
/**
 * BATCH-274: work that follows another record (RECORD-FOLLOWS-1) on the shop
 * plan (PLAN-DATES-1). A job that is made or moved with its unit stands on its
 * new day at once; agreed work is planned first, quotes after it. Day 0 is a
 * Monday ahead; every job takes one day of the booth.
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';
import test from 'node:test';

import { readCompiledRelease } from '../../apps/web/scripts/compiled-release-files.js';
import {
  workDayAfter,
  type WorkPlanPage,
} from '../../packages/canonical-model/src/index.js';
import { customPermissionBindings } from '../../packages/customization/src/apply.js';
import { SEMANTIC_QUERY_REQUEST_VERSION } from '../../packages/runtime/src/semantic-query-gateway.js';
import { COMPANY } from '../agent/agent-world.js';
import { nextPlatformRelease } from '../helpers/application-before-stock-count-workflow.js';
import { pressFollowed } from '../helpers/press-followed.js';
import { headers, timeWorld } from '../helpers/time-clock-world.js';
import {
  NS,
  WORKSHOP,
  applied,
  id,
  shopWithPlan,
  stateOf,
  type Row,
} from '../helpers/work-plan-shop.js';

const base = JSON.parse(
  readFileSync('apps/web/release/app.authored.json', 'utf8'),
) as Row;
const shop = shopWithPlan(base, WORKSHOP);
const { surfaceId, revisionId, body } = shop.revision;
const MONDAY = (() => {
  const today = new Date().toISOString().slice(0, 10);
  const weekday = (new Date(today + 'T00:00:00Z').getUTCDay() + 6) % 7;
  return workDayAfter(today, 14 - weekday);
})();
const day = (n: number) => workDayAfter(MONDAY, n);
const field = (name: string) => id('field', name);
/** A unit is needed on a day; its job follows that day. */
const units = [
  {
    kind: 'addRecordType',
    label: 'Unit',
    companyOwnership: 'entityOwned',
    fields: [
      { label: 'Name', type: 'text', required: true },
      { label: 'Hours', type: 'decimal', scale: 2 },
      { label: 'Needed on', type: 'date' },
    ],
  },
  {
    kind: 'addLink',
    label: 'Station',
    entity: id('entity', 'unit'),
    target: id('entity', 'station'),
  },
  {
    kind: 'addLink',
    label: 'Unit',
    entity: id('entity', 'job'),
    target: id('entity', 'unit'),
  },
  {
    kind: 'declareDocumentGeneration',
    schemaVersion: 'v6',
    label: 'Plan job',
    source: id('entity', 'unit'),
    target: {
      kind: 'create',
      entity: id('entity', 'job'),
      backLink: id('relation', 'job_unit'),
      header: [
        { from: field('unit_name'), to: field('job_name') },
        { from: field('unit_hours'), to: field('job_hours_needed') },
        { from: field('unit_needed_on'), to: field('job_not_before') },
        {
          from: id('relation', 'unit_station'),
          to: id('relation', 'job_station'),
        },
      ],
      repeat: 'once',
    },
  },
  {
    kind: 'declareFollower',
    entity: id('entity', 'unit'),
    madeBy: id('operation', 'unit_job_generate'),
    dateFrom: field('unit_needed_on'),
    dateTo: field('job_not_before'),
    follows: [stateOf(WORKSHOP, 'Quote'), stateOf(WORKSHOP, 'Ordered')],
  },
];

test('a job that follows its unit stands on the plan on its new day', async () => {
  const authored = applied(base, [...shop.chain, ...(units as never[])]);
  authored.package = base.package;
  const w = await timeWorld(
    'batch-274-followed-plan',
    nextPlatformRelease(
      readCompiledRelease('apps/web/release/app.compiled'),
      authored,
      customPermissionBindings(authored),
    ),
  );
  const press = async (operation: string, input: Row) =>
    pressFollowed(
      w.world.runtime,
      `${NS}:operation.custom_${operation}`,
      input as never,
    );
  const booth = randomUUID();
  await press('station_create', {
    recordId: booth,
    values: {
      [field('station_name')]: 'Booth',
      [field('station_hours_a_day')]: '8',
      [field('station_status')]: `${NS}:option.custom_station_status_ready`,
    },
    relations: {},
  });
  const create = async (
    type: string,
    values: Record<string, string>,
  ): Promise<[recordId: string, read: readonly string[]]> => {
    const recordId = randomUUID();
    return [
      recordId,
      await press(`${type}_create`, {
        recordId,
        legalEntityId: COMPANY,
        values: Object.fromEntries(
          Object.entries(values).map(([k, v]) => [field(`${type}_${k}`), v]),
        ),
        relations: { [id('relation', `${type}_station`)]: booth },
      }),
    ];
  };
  /** The day of each job of the booth, by its name, counted from the Monday. */
  const plan = async (): Promise<Record<string, string>> => {
    const result = await w.world.runtime.entry.run(headers('manager'), (view) =>
      w.world.runtime.queryGateway.invoke(view, {
        schemaVersion: SEMANTIC_QUERY_REQUEST_VERSION,
        queryId: body.listQuery.queryId,
        arguments: {
          [`${NS}:parameter.custom_job_list_legal_entity_scope`]: COMPANY,
          timelinePage: {
            surfaceId,
            revisionId,
            company: COMPANY,
            date: MONDAY,
            days: 14,
            filters: {},
          },
        },
      }),
    );
    assert.equal(result.outcome, 'exact', JSON.stringify(result));
    const page: WorkPlanPage = result.timelinePage!.plan!;
    const names = new Map(
      (await w.world.list(`${NS}:query.custom_job_list`)).map((row) => [
        row.recordId,
        String(row.values[field('job_name')]),
      ]),
    );
    return Object.fromEntries(
      page.rows.flatMap((row) =>
        row.days.flatMap(({ work }, n) =>
          work.map((one) => [names.get(one.recordId)!, String(n)] as const),
        ),
      ),
    );
  };
  const [unit, read] = await create('unit', {
    name: 'Frame',
    hours: '8',
    needed_on: day(1),
  });
  assert.match(read.join(' '), /^Job for .* is planned/u);
  assert.deepEqual(await plan(), { Frame: '1' }, 'made');
  const moved = await press('unit_update', {
    recordId: unit,
    expectedRevision: (await w.world.read('custom_unit', unit)).revision,
    patch: { [field('unit_needed_on')]: day(2) },
  });
  assert.match(moved.join(' '), /^Job “Frame” moves from/u);
  assert.deepEqual(await plan(), { Frame: '2' }, 'moved');
  // Another customer's work is agreed for that day: the quote goes after it.
  const [other] = await create('job', {
    name: 'Agreed',
    hours_needed: '8',
    not_before: day(2),
  });
  const accepted = await w.world.invoke('custom_job_action_accept', {
    recordId: other,
    expectedRevision: (await w.world.read('custom_job', other)).revision,
  });
  assert.equal(accepted.outcome, 'succeeded');
  assert.deepEqual(await plan(), { Agreed: '2', Frame: '3' });
});
