/**
 * PART-FOR-JOB-1: what the page of a record with 40 lines and of an order with
 * 100 lines read of what is ordered for them, with 10,000 other open orders and
 * 100,000 other reservations, and what a write of one line looks up. In a
 * throwaway database, in no suite; about a minute, most of it the set-up:
 *
 *   node --import tsx test/performance/ordered-for-lines.ts
 *
 * The 10,000 orders are copies of one that the product made, written with
 * triggers off; each names a line of a record of its own.
 */
import assert from 'node:assert/strict';
import console from 'node:console';
import { performance } from 'node:perf_hooks';
import process from 'node:process';
import { Pool } from 'pg';

import { orderedForRead } from '../../packages/postgres-provider/src/ordered-for-read.js';
import { withReadSnapshot } from '../../packages/postgres-provider/src/request-context.js';
import type { RequestRuntimeView } from '../../packages/runtime/src/request-runtime-view.js';
import { COMPANY } from '../agent/agent-world.js';
import {
  entity,
  field,
  FOR_JOB,
  JOB,
  ORDER,
  relation,
  withOrderingFor,
} from '../helpers/part-for-record-designs.js';
import { partForRecordWorld } from '../helpers/part-for-record-world.js';
import {
  LINEAGE_INSTALL_VOLUME,
  withEphemeralPostgres,
} from '../helpers/postgres.js';
import { writableColumns } from '../helpers/unit-stock-world.js';

const RELEASED = 'northstar.app:option.reservation_state_released';
const OPEN_ORDERS = 10_000;
const RESERVATIONS = 100_000;
const RUNS = 7;

const run = withEphemeralPostgres(
  'ordered-for-lines',
  async ({ connection, pool }) => {
    const w = await partForRecordWorld(
      withOrderingFor(),
      'ordered-for-lines',
      connection,
      pool,
    );
    const reader = new Pool({
      ...connection,
      user: 'north_star_runtime',
      max: 4,
    });
    try {
      const items = await Promise.all(
        Array.from({ length: 40 }, (_, k) => w.item(`P-${String(k)}`)),
      );
      const big = await w.job(
        'Forty lines',
        items.map((item) => [item, '5'] as const),
      );
      const others: { recordId: string; lines: string[] }[] = [];
      for (let k = 0; k < 60; k += 1)
        others.push(await w.job(`Job ${String(k)}`, [[items[k % 40]!, '2']]));
      const order = await w.order('A hundred lines', [
        ...big.lines.map((line, k) => ({
          item: items[k]!,
          quantity: '3',
          for: line,
        })),
        ...others.map(({ lines }, k) => ({
          item: items[k % 40]!,
          quantity: '2',
          for: lines[0]!,
        })),
      ]);
      const one = await w.order('Copied', [{ item: items[0]!, quantity: '1' }]);
      // One new row a copy: its own identity, and its own record's line.
      const writer = new Pool({ ...connection, max: 1 });
      writer.on('error', () => undefined);
      await writer.query('SET session_replication_role = replica');
      const copy = async (
        type: string,
        id: string,
        changes: Record<string, string>,
        count = OPEN_ORDERS,
      ) => {
        const { name } = w.table(entity(type));
        const columns = (await writableColumns(pool, name)).split(',');
        await writer.query(
          `INSERT INTO ${name} (${columns.join(', ')})
           SELECT ${columns.map((c) => changes[c.replaceAll('"', '')] ?? `r.${c}`).join(', ')}
             FROM ${name} r CROSS JOIN generate_series(1, ${String(count)}) g WHERE r.record_id = $1`,
          [id],
        );
      };
      const lines = w.table(entity(`${ORDER}_lines`));
      const uuid = (seed: string) => `md5('${seed}' || g)::uuid`;
      await copy(ORDER, one.recordId, { record_id: uuid('order') });
      await copy(`${ORDER}_lines`, one.lines[0]!, {
        record_id: uuid('line'),
        [lines.link(relation(`${ORDER}_lines_parent`))]: uuid('order'),
        [lines.link(relation(FOR_JOB))]: uuid('needed'),
      });
      // One hold of 3 of the first item, and copies of it for other lines: one
      // in ten is live, at a place of its own, the others were let go.
      await w.receive(
        await w.arrival('Truck', order.recordId, [
          {
            item: items[0]!,
            quantity: '3',
            origin: order.lines[0]!,
            cost: '1',
          },
        ]),
      );
      const reservation = w.table(entity('reservation'));
      const at = (name: string) =>
        reservation.column(field(`reservation_${name}`));
      const held = await pool.query<{ id: string }>(
        `SELECT record_id::text AS id FROM ${reservation.name} WHERE ${at('held_for_line')} = $1`,
        [big.lines[0]!],
      );
      assert.equal(held.rows.length, 1);
      await copy(
        'reservation',
        held.rows[0]!.id,
        {
          record_id: uuid('hold'),
          [at('number')]: `'H-' || g`,
          [at('held_for_record')]: `${uuid('record')}::text`,
          [at('held_for_line')]: `${uuid('needed')}::text`,
          [at('location_id')]: `${uuid('place')}::text`,
          [at('state')]:
            `CASE WHEN g % 10 = 0 THEN r.${at('state')} ELSE '${RELEASED}' END`,
        },
        RESERVATIONS,
      );
      await writer.end();
      await pool.query('ANALYZE');
      const { rows } = await pool.query<{ n: number }>(
        `SELECT count(*)::int AS n FROM ${w.table(entity(ORDER)).name}`,
      );
      assert.ok(rows[0]!.n > OPEN_ORDERS);

      const orderedFor = orderedForRead(w.runtime.queryGateway, reader);
      const measure = async (
        what: string,
        read: (view: RequestRuntimeView) => Promise<unknown>,
      ) => {
        const times: number[] = [];
        for (let run = 0; run < RUNS; run += 1) {
          const started = performance.now();
          await w.runtime.entry.run(w.manager, (view) =>
            withReadSnapshot(reader, () => read(view)),
          );
          times.push(Math.round(performance.now() - started));
        }
        console.log(
          `${what}: median ${String(times.toSorted((a, b) => a - b)[3])} ms, slowest ${String(Math.max(...times))} ms`,
        );
        assert.ok(Math.max(...times) < 1000, `${what} takes over a second`);
      };
      // What a write of one line asks for its holds: the table has no index
      // over it (the record says why), so this is a scan of all of them.
      const { rows: plan } = await pool.query<{ 'QUERY PLAN': string }>(
        `EXPLAIN ANALYZE SELECT record_id FROM ${reservation.name}
          WHERE tenant_id = $1 AND environment_id = $2 AND ${at('held_for_line')} = $3
            AND ${reservation.link(relation('reservation_order_line'))} IS NULL
            AND ${at('state')} = $4 AND archived_at IS NULL`,
        [
          ...w.scope.slice(0, 2),
          big.lines[0]!,
          'northstar.app:option.reservation_state_active',
        ],
      );
      console.log(
        'The holds of one line:',
        plan
          .map((row) => row['QUERY PLAN'].trim())
          .filter((line) => /Scan|Execution/u.test(line))
          .join('; '),
      );
      const job = { entityId: entity(JOB), recordId: big.recordId };
      await measure('A record of 40 lines', async (view) => {
        const page = await orderedFor.forRecord(view, COMPANY, job);
        assert.ok(page?.status === 'ready' && page.lines.length === 40);
        assert.equal(page.lines[1]!.toOrder, '2');
        assert.equal(page.lines[0]!.held, '3');
      });
      await measure('An order of 100 lines for 61 records', async (view) => {
        const page = await orderedFor.forOrder(view, COMPANY, {
          entityId: entity(ORDER),
          recordId: order.recordId,
        });
        assert.ok(page?.status === 'ready' && page.lines.length === 100);
        assert.deepEqual(
          page.lines.map((line) => line.says.kind),
          page.lines.map((_, k) => (k === 0 ? 'done' : 'waits')),
        );
      });
      await measure('A form filled for 40 lines', async (view) => {
        const form = await orderedFor.offer(view, COMPANY, entity(ORDER), job);
        assert.equal(form?.lines.length, 40);
      });
      await measure('The question at save, 40 lines', async (view) => {
        const { extras } = await orderedFor.beyond(
          view,
          COMPANY,
          entity(ORDER),
          {},
          big.lines.map((line, k) => ({
            lineId: null,
            values: {
              [relation(FOR_JOB)]: line,
              [relation(`${ORDER}_lines_product`)]: items[k]!,
              [field(`${ORDER}_lines_requested`)]: '3',
            },
          })),
        );
        assert.equal(extras.length, 40);
      });
    } finally {
      await reader.end();
      await w.runtime.close();
    }
  },
  LINEAGE_INSTALL_VOLUME,
);
run.catch((error: unknown) => {
  console.error(error);
  process.exitCode = 1;
});
