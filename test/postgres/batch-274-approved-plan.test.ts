// postgres-suite: postgres-594 (estimate 240 s)
/**
 * BATCH-274 beside BATCH-273: a job whose start waits for an approval, whose
 * parts are held for it (WAITING-STOCK-1, TAKEN-LINE-1), and a piece of work on
 * the shop plan that follows it (RECORD-FOLLOWS-1, PLAN-DATES-1). Declined,
 * nothing is planned and nothing held; approved, both are, in one yes; the
 * parts that are taken move no day, and a new day takes no part.
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';

import {
  workDayAfter,
  type WorkPlanPage,
} from '../../packages/canonical-model/src/index.js';
import type { RequestRuntimeView } from '../../packages/runtime/src/request-runtime-view.js';
import { SEMANTIC_QUERY_REQUEST_VERSION } from '../../packages/runtime/src/semantic-query-gateway.js';
import { COMPANY } from '../agent/agent-world.js';
import { savedSteps } from '../helpers/batch-273-steps.js';
import { START, waitingAndSaved } from '../helpers/batch-273-waiting-design.js';
import { changed, JOB, type Json } from '../helpers/part-for-record-designs.js';
import { partForRecordWorld } from '../helpers/part-for-record-world.js';
import {
  LINEAGE_INSTALL_VOLUME,
  withEphemeralPostgres,
} from '../helpers/postgres.js';
import { pressFollowed } from '../helpers/press-followed.js';
import { waitingSteps } from '../helpers/waiting-stock-steps.js';
import {
  applied,
  id,
  NS,
  shopWithPlan,
  stateOf,
  type Shop,
} from '../helpers/work-plan-shop.js';

const SHOP: Shop = {
  work: 'Task',
  resource: 'Station',
  stages: {
    quoted: 'Quote',
    agreed: 'Ordered',
    started: 'In progress',
    done: 'Finished',
    none: 'Given up',
  },
};
const jobField = (name: string) => `${NS}:field.${JOB}_${name}`;
/** The jobs of batch 273 as they are, with the hours and the day of the work. */
const jobs = changed(waitingAndSaved('approval'), {
  kind: 'changeSet',
  patches: [
    { label: 'Hours', type: 'decimal', scale: 2 },
    { label: 'Work day', type: 'date' },
  ].map((field) => ({
    kind: 'addField',
    entity: `${NS}:entity.${JOB}`,
    field,
  })),
});
const shop = shopWithPlan(jobs, SHOP);
const { surfaceId, revisionId, body } = shop.revision;
const design = applied(jobs, [
  ...shop.chain,
  ...([
    {
      kind: 'addLink',
      label: 'Station',
      entity: `${NS}:entity.${JOB}`,
      target: id('entity', 'station'),
      required: false,
    },
    {
      kind: 'addLink',
      label: 'Job',
      entity: id('entity', 'task'),
      target: `${NS}:entity.${JOB}`,
      required: false,
    },
    {
      kind: 'declareDocumentGeneration',
      schemaVersion: 'v6',
      label: 'Plan task',
      source: `${NS}:entity.${JOB}`,
      target: {
        kind: 'create',
        entity: id('entity', 'task'),
        backLink: id('relation', 'task_job'),
        header: [
          { from: jobField('name'), to: id('field', 'task_name') },
          { from: jobField('hours'), to: id('field', 'task_hours_needed') },
          { from: jobField('work_day'), to: id('field', 'task_not_before') },
          {
            from: `${NS}:relation.${JOB}_station`,
            to: id('relation', 'task_station'),
          },
        ],
        repeat: 'once',
      },
    },
    {
      kind: 'declareFollower',
      entity: `${NS}:entity.${JOB}`,
      madeBy: `${NS}:operation.${JOB}_task_generate`,
      dateFrom: jobField('work_day'),
      dateTo: id('field', 'task_not_before'),
      stages: [`${NS}:state.${JOB}_working`],
      follows: [stateOf(SHOP, 'Quote')],
    },
  ] as never[]),
]) as Json;
const MONDAY = (() => {
  const today = new Date().toISOString().slice(0, 10);
  const weekday = (new Date(today + 'T00:00:00Z').getUTCDay() + 6) % 7;
  return workDayAfter(today, 14 - weekday);
})();
const day = (n: number) => workDayAfter(MONDAY, n);

test(
  'BATCH-274: approval, parts and the plan of one job',
  { timeout: 900_000 },
  async () =>
    withEphemeralPostgres(
      'batch-274-approved-plan',
      async ({ connection, pool }) => {
        const w = await partForRecordWorld(
          design,
          'batch-274-approved-plan',
          connection,
          pool,
        );
        const as = <T>(work: (view: RequestRuntimeView) => Promise<T>) =>
          w.runtime.entry.run(w.manager, work);
        try {
          const { bring, take } = waitingSteps(w);
          const { add, held } = savedSteps(w);
          const answer = async (
            recordId: string,
            decision: 'APPROVED' | 'DECLINED',
          ) => {
            const { revision } = await w.world.read(JOB, recordId);
            const approval = await as((view) =>
              w.runtime.recordApprovals.submit(
                view,
                START,
                { recordId, expectedRevision: revision },
                COMPANY,
              ),
            );
            await as((view) =>
              w.runtime.recordApprovals.decide(
                view,
                approval,
                decision,
                'Said',
              ),
            );
          };
          const start = async (recordId: string) =>
            pressFollowed(w.runtime, START, {
              recordId,
              expectedRevision: (await w.world.read(JOB, recordId)).revision,
            });
          /** The day of each task on the plan, counted from the Monday. */
          const plan = async (): Promise<readonly number[]> => {
            const result = await as((view) =>
              w.runtime.queryGateway.invoke(view, {
                schemaVersion: SEMANTIC_QUERY_REQUEST_VERSION,
                queryId: body.listQuery.queryId,
                arguments: {
                  [`${NS}:parameter.custom_task_list_legal_entity_scope`]:
                    COMPANY,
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
            return page.rows.flatMap((row) =>
              row.days.flatMap(({ work }, n) => work.map(() => n)),
            );
          };
          const station = randomUUID();
          // Every company shares the stations.
          w.succeeded(
            await w.world.invoke('custom_station_create', {
              recordId: station,
              values: {
                [id('field', 'station_name')]: 'Bench',
                [id('field', 'station_hours_a_day')]: '8',
                [id('field', 'station_status')]:
                  `${NS}:option.custom_station_status_ready`,
              },
              relations: {},
            }),
          );
          const [strap, bolt] = [await w.item('STRAP'), await w.item('BOLT')];
          await bring(strap, '2');
          await bring(bolt, '3');
          const { recordId } = await w.world.create(
            JOB,
            { name: 'Fence', sets: '1', hours: '8', work_day: day(1) },
            { customer: w.customer, location: w.main, station },
          );
          const lines = [
            await add(recordId, 1, [strap, '2']),
            await add(recordId, 2, [bolt, '3']),
          ];
          await w.move(JOB, recordId, 'open');
          assert.deepEqual(await held(...lines), [2, 3]);

          await answer(recordId, 'DECLINED');
          assert.deepEqual([await held(...lines), await plan()], [[0, 0], []]);
          await assert.rejects(start(recordId));
          assert.deepEqual(
            [await held(...lines), await plan()],
            [[0, 0], []],
            'a refused start planned the work',
          );

          await answer(recordId, 'APPROVED');
          const read = await start(recordId);
          assert.match(read.join(' '), /^Task for .* is planned/u);
          assert.deepEqual(await held(...lines), [2, 3]);
          assert.deepEqual(await plan(), [1]);
          // The parts are taken: no day moves.
          await take(recordId);
          assert.deepEqual(await plan(), [1]);
        } finally {
          await w.runtime.close();
        }
      },
      LINEAGE_INSTALL_VOLUME,
    ),
);
