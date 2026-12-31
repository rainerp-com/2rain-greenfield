// postgres-suite: postgres-745 (estimate 200 s)
/**
 * BULK-1: many of the stock documents that every company has, posted at once.
 * They go in the order of their own dates, whatever the order they were chosen
 * in, so that nothing leaves a place before it came there and what is missing is
 * taken off once. The goods came in on arrivals that the company made itself.
 * The amounts are this file's own arithmetic.
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';

import type { Pool } from 'pg';

import { COMPANY } from '../agent/agent-world.js';
import { togetherDesign } from '../helpers/batch-288-design.js';
import {
  countBooks,
  openStockDifferences,
} from '../helpers/count-books-world.js';
import { countOwn } from '../helpers/count-own-world.js';
import { madeCostWorld } from '../helpers/made-cost-world.js';
import { companyDay } from '../helpers/part-for-record-designs.js';
import {
  partForRecordWorld,
  type PartForRecordWorld,
} from '../helpers/part-for-record-world.js';
import {
  LINEAGE_INSTALL_VOLUME,
  withEphemeralPostgres,
} from '../helpers/postgres.js';
import { transfers } from '../helpers/transfer-books.js';

const NS = 'northstar.app:';
const DAYS = 20;
const ago = (days: number) =>
  new Date(Date.now() - days * 86_400_000).toISOString();

/** Twenty days of documents: the last day has the lowest id. */
const lastDayFirst = () =>
  Array.from({ length: DAYS }, () => randomUUID())
    .sort()
    .map((id, index) => ({ id, day: index + 1 }));

async function many(w: PartForRecordWorld, pool: Pool) {
  const { runtime, manager } = w;
  await pool.query(
    'UPDATE platform.inventory_posting_configurations SET maximum_backdate_days=60',
  );
  const jobs = runtime.bulkJobs!;
  const as = <T>(
    work: (view: Parameters<typeof jobs.look>[0]) => Promise<T>,
  ): Promise<T> => runtime.entry.run(manager, work);
  /** All of these, posted by one job; what became of them. */
  const post = async (type: string, recordIds: readonly string[]) => {
    const { job } = await as((view) =>
      jobs.prepare(view, COMPANY, {
        operationId: `${NS}operation.${type}_post`,
        queryId: `${NS}query.${type}_list`,
        list: { [`${NS}parameter.${type}_list_legal_entity_scope`]: COMPANY },
        recordIds,
        change: {},
      }),
    );
    await as((view) => jobs.begin(view, COMPANY, job.jobId, randomUUID()));
    const { state, done, skipped, failed } = await as((view) =>
      jobs.advance(view, COMPANY, job.jobId, 60_000),
    );
    const left = await as((view) => jobs.reasons(view, COMPANY, job.jobId));
    return { tally: [state, done, skipped, failed], left };
  };
  /** What stands at each of these places. */
  const at = async (item: string, ...places: string[]) => {
    const { rows } = await pool.query<{ place: string; n: number }>(
      `SELECT location_id::text AS place,sum(quantity_delta)::float8 AS n
         FROM platform.inventory_movement_facts WHERE company_id=$1 AND item_id=$2 GROUP BY 1`,
      [COMPANY, item],
    );
    return places.map((id) => rows.find(({ place }) => place === id)?.n ?? 0);
  };
  /** In which order they were booked. */
  const booked = async (ids: readonly string[]) =>
    (
      await pool.query<{ id: string }>(
        `SELECT source_record_id::text AS id FROM platform.inventory_movement_facts
          WHERE source_record_id=ANY($1::uuid[]) GROUP BY 1 ORDER BY min(recorded_at)`,
        [ids],
      )
    ).rows.map(({ id }) => id);
  let made = 0;
  /** So many of a new item, at so much each, that came in before all of it. */
  const arrived = async (quantity: string, cost: string) => {
    const item = await w.item(`DAYS-${String((made += 1))}`);
    const order = await w.order('Early', [{ item, quantity, rate: cost }]);
    await w.receive(
      await w.arrival(
        'Early truck',
        order.recordId,
        [{ item, quantity, cost, origin: order.lines[0]! }],
        {
          schemaVersion: 'northstar.date-time-value/v1',
          civil: `${companyDay(-DAYS - 10)}T12:00`,
        },
      ),
    );
    return item;
  };
  return { post, at, booked, arrived };
}

test(
  'one piece that went to and fro on twenty days, in the books',
  { timeout: 600_000 },
  async (t) =>
    withEphemeralPostgres(
      'bulk-stock-days-books',
      async ({ connection, pool }) => {
        const w = await madeCostWorld(
          'bulk-stock-days-books',
          connection,
          pool,
          togetherDesign(),
        );
        t.after(() => w.runtime.close());
        const { post, at, booked, arrived } = await many(w, pool);
        const { c: counts } = await countOwn(w, pool);
        await openStockDifferences(pool, true, 'stockTransfers');
        const yard = await counts.place('YARD2');
        const before = await counts.balances();
        /** What the account changed by; the stock books and it are one. */
        const moved = async () => {
          await w.nothingApart();
          const now = await counts.balances();
          return [
            now.stock - before.stock,
            now.differences - before.differences,
          ];
        };
        const item = await arrived('1', '33.33');
        assert.deepEqual(await moved(), [3333, 0]);
        const draft = transfers({ world: w.world, ns: NS });
        const slips = lastDayFirst();
        // Out on the first day, back on the next, and so on.
        for (const { id, day } of slips) {
          const back = day % 2 === 1;
          await draft(
            [
              {
                item,
                from: back ? yard : w.main,
                to: back ? w.main : yard,
              },
            ],
            ago(day),
            id,
          );
        }
        const ids = slips.map(({ id }) => id);
        const { tally, left } = await post('inventory_transaction', ids);
        assert.deepEqual(tally, ['done', DAYS, 0, 0], JSON.stringify(left));
        assert.deepEqual(await booked(ids), [...ids].reverse());
        assert.deepEqual(await at(item, w.main, yard), [1, 0]);
        assert.deepEqual(await counts.value(item), ['1', 'CAD 33.33', '0']);
        // The account, the stock books and the figure above are one.
        assert.deepEqual(await moved(), [3333, 0]);
        // It leaves at its whole cost, and nothing stays behind.
        await w.take((await w.job('Takes it', [[item, '1']])).recordId);
        assert.deepEqual(await counts.value(item), ['0', '0.00', '0']);
        assert.deepEqual(await moved(), [0, 0]);
      },
      LINEAGE_INSTALL_VOLUME,
    ),
);

test(
  'twenty counts of one shelf, and a piece that was missing once',
  { timeout: 600_000 },
  async (t) =>
    withEphemeralPostgres(
      'bulk-stock-days',
      async ({ connection, pool }) => {
        const w = await partForRecordWorld(
          togetherDesign(),
          'bulk-stock-days',
          connection,
          pool,
        );
        t.after(() => w.runtime.close());
        const { post, arrived } = await many(w, pool);
        // This company does not keep its stock in the books.
        const counts = await countBooks(
          { ...w, pool, ns: NS, location: w.main } as never,
          {} as never,
        );
        const drafts = async (item: string, physical: string, days = DAYS) => {
          const all = lastDayFirst().slice(0, days);
          for (const { id, day } of all)
            await counts.countedDaysAgo(
              await counts.reviewed([{ item, physical }], { id }),
              day,
            );
          return all.map(({ id }) => id);
        };
        const counted = async (physical: string) => {
          const item = await arrived('20', '10');
          return {
            item,
            ...(await post('stock_count', await drafts(item, physical))),
          };
        };
        const right = await counted('20');
        assert.deepEqual(
          right.tally,
          ['done', DAYS, 0, 0],
          JSON.stringify(right.left),
        );
        assert.deepEqual(await counts.value(right.item), [
          '20',
          'CAD 200.00',
          '0',
        ]);

        // The first count takes the missing piece off. The later ones were read
        // before that and would take it off again, so each is to be read anew.
        const one = await counted('19');
        assert.deepEqual(await counts.value(one.item), [
          '19',
          'CAD 190.00',
          '0',
        ]);
        assert.deepEqual(one.tally, ['done', 1, 0, DAYS - 1]);
        for (const { why } of one.left)
          assert.match(why!, /review the count again/u);

        // Two jobs have no order between them. The later count goes first, and
        // the earlier one is told of it instead of taking the piece off twice.
        const item = await arrived('20', '10');
        const [tuesday, monday] = (await drafts(item, '19', 2)) as [
          string,
          string,
        ];
        assert.deepEqual((await post('stock_count', [tuesday])).tally, [
          'done',
          1,
          0,
          0,
        ]);
        const late = await post('stock_count', [monday]);
        assert.deepEqual(late.tally, ['done', 0, 0, 1]);
        assert.match(
          late.left[0]!.why!,
          /^This was counted again later, and that count is posted: line 1, .*Posting this one too would book the same difference twice/u,
        );
        assert.deepEqual(await counts.value(item), ['19', 'CAD 190.00', '0']);
      },
      LINEAGE_INSTALL_VOLUME,
    ),
);
