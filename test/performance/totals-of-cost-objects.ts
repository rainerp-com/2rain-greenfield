/**
 * BATCH-260, TOTALS-SHOWN-1: what one page of a list costs that shows a total
 * of 25 records which also collect cost. Each row is one read of the record,
 * and that read answers its stock facts, its profit and loss and its labour
 * cost too, which a list does not show. In a throwaway database, in no suite;
 * about two minutes, most of it the set-up:
 *
 *   node --import tsx test/performance/totals-of-cost-objects.ts
 */
import assert from 'node:assert/strict';
import console from 'node:console';
import { performance } from 'node:perf_hooks';
import process from 'node:process';

import {
  registeredSemanticQueryFromPinnedView,
  SEMANTIC_QUERY_REQUEST_VERSION,
  totalsRead,
} from '../../packages/runtime/src/semantic-query-gateway.js';
import { COMPANY } from '../agent/agent-world.js';
import {
  OUTSIDE,
  partForRecordBooks,
  withBills,
} from '../helpers/part-for-record-books.js';
import {
  changed,
  entity,
  field,
  JOB,
  ns,
  ORDER,
  relation,
  withOrderingFor,
  type Json,
} from '../helpers/part-for-record-designs.js';
import { partForRecordWorld } from '../helpers/part-for-record-world.js';
import {
  LINEAGE_INSTALL_VOLUME,
  withEphemeralPostgres,
} from '../helpers/postgres.js';

const ROWS = 25;
const RUNS = 7;
/** The total of one number of a type's lines, on its page and in its list. */
const withTotal = (base: Json, type: string, number: string) =>
  changed(base, {
    kind: 'addDerivedValue',
    schemaVersion: 'v6',
    entity: entity(type),
    value: {
      kind: 'total',
      label: 'In all',
      relationId: relation(`${type}_lines_parent`),
      operator: 'sum',
      aggregandFieldId: field(`${type}_lines_${number}`),
      showOn: ['page', 'list'],
    },
  });

const run = withEphemeralPostgres(
  'totals-of-cost-objects',
  async ({ connection, pool }) => {
    const w = await partForRecordWorld(
      withTotal(
        withTotal(withBills(withOrderingFor()), JOB, 'needed'),
        ORDER,
        'requested',
      ),
      'totals-of-cost-objects',
      connection,
      pool,
    );
    try {
      const { issue } = await partForRecordBooks(w, pool);
      const item = await w.item('PART');
      const jobs: string[] = [];
      const orders: string[] = [];
      for (let k = 0; k < ROWS; k += 1) {
        const job = await w.job(`Job ${String(k)}`, [
          [item, '2'],
          [item, '3'],
        ]);
        jobs.push(job.recordId);
        await issue(OUTSIDE, { item: 'Work' }, { job: job.recordId }, '10');
        const order = await w.order(`Order ${String(k)}`, [
          { item, quantity: '2' },
          { item, quantity: '3' },
        ]);
        orders.push(order.recordId);
      }
      const page = (type: string, ids: readonly string[]) =>
        w.runtime.entry.run(w.manager, async (view) => {
          const queryId = `${ns}query.${type}_get`;
          const get = registeredSemanticQueryFromPinnedView(view, queryId);
          assert.ok(get?.queryType === 'get');
          const scope = get.legalEntityScope!;
          const total = get.rollups![0]!.fieldId;
          const started = performance.now();
          for (const recordId of ids) {
            const read = await w.runtime.queryGateway.invoke(
              view,
              {
                schemaVersion: SEMANTIC_QUERY_REQUEST_VERSION,
                queryId,
                arguments: {
                  recordId,
                  [scope.operand.parameterId]:
                    scope.cardinality === 'exactlyOne' ? COMPANY : [COMPANY],
                },
              },
              { onlyTotals: totalsRead(get, [total]) },
            );
            assert.equal(Number(read.records[0]!.values[total]), 5);
          }
          return performance.now() - started;
        });
      for (const [name, type, ids] of [
        ['collect cost', JOB, jobs],
        ['collect none', ORDER, orders],
      ] as const) {
        const times: number[] = [];
        for (let k = 0; k < RUNS; k += 1) times.push(await page(type, ids));
        times.sort((a, b) => a - b);
        console.log(
          `${String(ROWS)} rows that ${name}: median ${times[RUNS >> 1]!.toFixed(0)} ms, slowest ${times.at(-1)!.toFixed(0)} ms`,
        );
      }
    } finally {
      await w.runtime.close();
    }
  },
  LINEAGE_INSTALL_VOLUME,
);
run.catch((error: unknown) => {
  console.error(error);
  process.exitCode = 1;
});
