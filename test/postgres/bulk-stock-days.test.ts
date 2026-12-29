// postgres-suite: postgres-855 (estimate 60 s)
/**
 * BULK-1: many of the stock documents that every company has, posted at once.
 * They go in the order of their own dates, whatever the order they were chosen
 * in, so that nothing leaves a place before it came there and what is missing is
 * taken off once. The amounts are this file's own arithmetic.
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';

import { COMPANY } from '../agent/agent-world.js';
import {
  countBooks,
  openStockDifferences,
} from '../helpers/count-books-world.js';
import { withStockDocuments } from '../helpers/document-stock-world.js';
import { partReturns } from '../helpers/part-return-world.js';
import { transfers } from '../helpers/transfer-books.js';

const DAYS = 20;
const ago = (days: number) =>
  new Date(Date.now() - days * 86_400_000).toISOString();
type World = Parameters<Parameters<typeof withStockDocuments>[1]>[0];

/** Twenty days of documents: the last day has the lowest id. */
const lastDayFirst = () =>
  Array.from({ length: DAYS }, () => randomUUID())
    .sort()
    .map((id, index) => ({ id, day: index + 1 }));

async function many(w: World, books: boolean) {
  const { pool, runtime, manager, ns } = w;
  const parts = await partReturns(w, books);
  const counts = await countBooks(w, parts);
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
        operationId: `${ns}operation.${type}_post`,
        queryId: `${ns}query.${type}_list`,
        list: { [`${ns}parameter.${type}_list_legal_entity_scope`]: COMPANY },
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
  return { parts, counts, post, at, booked };
}

test(
  'one piece that went to and fro on twenty days, in the books',
  { timeout: 600_000 },
  async () =>
    withStockDocuments(
      'part',
      async (w) => {
        const { parts, counts, post, at, booked } = await many(w, true);
        await openStockDifferences(w.pool, true, 'stockTransfers');
        const yard = await counts.place('YARD2');
        const item = await parts.newItem();
        await parts.receive(item, [['1', '33.33']], ago(DAYS + 10));
        const draft = transfers(w);
        const slips = lastDayFirst();
        // Out on the first day, back on the next, and so on.
        for (const { id, day } of slips) {
          const back = day % 2 === 1;
          await draft(
            [
              {
                item,
                from: back ? yard : w.location,
                to: back ? w.location : yard,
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
        assert.deepEqual(await at(item, w.location, yard), [1, 0]);
        assert.deepEqual(await counts.value(item), ['1', 'CAD 33.33', '0']);
        // The account, the stock books and the figure above are one.
        await counts.agree('after twenty transfers', 3333, 0);
        // It leaves at its whole cost, and nothing stays behind.
        await parts.take(item, '1');
        assert.deepEqual(await counts.value(item), ['0', '0.00', '0']);
        await counts.agree('after it was taken', 0, 0);
      },
      true,
      'purchases',
    ),
);

test(
  'twenty counts of one shelf, and a piece that was missing once',
  { timeout: 600_000 },
  async () =>
    withStockDocuments(
      'part',
      async (w) => {
        const { parts, counts, post } = await many(w, false);
        const counted = async (physical: string) => {
          const item = await parts.newItem();
          await parts.receive(item, [['20', '10']], ago(DAYS + 10));
          const all = lastDayFirst();
          for (const { id, day } of all)
            await counts.countedDaysAgo(
              await counts.reviewed([{ item, physical }], { id }),
              day,
            );
          return {
            item,
            all,
            ...(await post(
              'stock_count',
              all.map(({ id }) => id),
            )),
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
      },
      true,
      'purchases',
    ),
);
