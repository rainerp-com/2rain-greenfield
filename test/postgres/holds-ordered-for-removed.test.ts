// postgres-suite: postgres-267 (estimate 155 s)
/**
 * HOLDS-HOME-1 on PostgreSQL, through the Customize service an owner uses, in
 * a release without sales orders and so without a hold's link to their lines:
 * "ordered for" is not taken off while goods are held for a record, in the
 * usual words; a hold is let go on its own page; Stock by item says what is
 * there and leaves out what no order counts.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import {
  JOB,
  orderingChange,
  withoutOrderingFor,
} from '../helpers/part-for-record-designs.js';
import { withoutSales } from '../helpers/holds-world.js';
import { partForRecordService } from '../helpers/part-for-record-world.js';
import {
  LINEAGE_INSTALL_VOLUME,
  withEphemeralPostgres,
} from '../helpers/postgres.js';
import { COMPANY } from '../agent/agent-world.js';

const NS = 'northstar.app';
const said = (error: unknown) =>
  `${String((error as { code?: string }).code)}: ${String((error as Error).message)}`;

/** Stock by item as the page serves it: each item's cells by column name. */
async function stockByItem(origin: string) {
  const url = new URL(origin);
  url.searchParams.set('surface', `${NS}:surface.item_stock_list`);
  url.searchParams.set(
    `${NS}:parameter.item_stock_list_legal_entity_scope`,
    COMPANY,
  );
  const response = await fetch(url, { redirect: 'manual' });
  const html = await response.text();
  assert.equal(response.status, 200, html.slice(0, 2000));
  return new Map(
    [
      ...html.matchAll(
        /<tr data-compact-card="true" data-record-id="([^"]+)">([\s\S]*?)<\/tr>/gu,
      ),
    ].map((row) => [
      row[1]!,
      Object.fromEntries(
        [
          ...row[2]!.matchAll(
            /<td data-column-label="([^"]+)"[^>]*>([\s\S]*?)<\/td>/gu,
          ),
        ].map((cell) => [cell[1]!, cell[2]!.replace(/<[^>]+>/gu, '').trim()]),
      ),
    ]),
  );
}

test(
  'HOLDS-HOME-1: "ordered for" is taken off a design without the order-line link only when nothing is held',
  { timeout: 900_000 },
  async () => {
    const authored = withoutOrderingFor(false, withoutSales());
    await withEphemeralPostgres(
      'holds-ordered-for-removed',
      async ({ connection, pool }) => {
        const w = await partForRecordService(
          authored,
          orderingChange(authored),
          'holds-ordered-for-removed',
          connection,
          pool,
        );
        try {
          const rollback = () =>
            w.service.rollback().then(({ status }) => status, said);
          const pump = await w.item('PUMP');
          const j = await w.job('Job', [
            [pump, '2'],
            [pump, '1'],
          ]);
          const o = await w.order('Order', [
            { item: pump, quantity: '2', for: j.lines[0]! },
            { item: pump, quantity: '1', for: j.lines[1]! },
            { item: pump, quantity: '1' },
          ]);
          await w.receive(
            await w.arrival(
              'Truck',
              o.recordId,
              ['2', '1', '1'].map((quantity, k) => ({
                item: pump,
                quantity,
                origin: o.lines[k]!,
                cost: '4',
              })),
            ),
          );
          assert.deepEqual(
            [await w.heldFor(j.lines[0]!), await w.heldFor(j.lines[1]!)],
            [2, 1],
          );
          const cells = (await stockByItem(w.origin)).get(pump)!;
          // 4 came, 3 are held, and the job still has 3 to take.
          assert.deepEqual(
            [
              cells['On hand'],
              cells.Reserved,
              cells.Available,
              cells['On order'],
              cells.Committed,
              cells.Projected,
            ],
            ['4', '3', '1', '0', '3', '1'],
          );
          // The figure of the sales orders is left out with its column.
          for (const gone of ['Open demand', 'Sales orders'])
            assert.ok(
              !(gone in cells),
              `${gone} is shown without sales orders`,
            );

          const other = await w.job('Other', [[pump, '2']]);
          const slip = await w.takeSlip(other.recordId);
          assert.match(
            await w.tryTake(slip).then((r) => JSON.stringify(r), said),
            /reserv|held|available/iu,
            'another job took a part that is held',
          );

          assert.match(
            await rollback(),
            /^CUSTOMIZE_ARRIVALS_HELD: The design without “Order what its lines are short of” cannot be live yet\. 2 reservations hold what arrived for the lines of 1 record,/u,
            'the change was not refused in the usual words',
          );
          assert.equal(await w.letGo(j.lines[1]!), 1);
          assert.equal(await w.heldFor(j.lines[1]!), 0);
          // WAITING-STOCK-1: the other job waited for it, and then for the rest.
          assert.equal(await w.heldFor(other.lines[0]!), 1);
          assert.match(
            await rollback(),
            /2 reservations hold what arrived for the lines of 2 records/u,
          );
          await w.move(JOB, j.recordId, 'cancel');
          assert.equal(await w.heldFor(j.lines[0]!), 0);
          assert.equal(await w.heldFor(other.lines[0]!), 2);
          assert.match(await rollback(), /2 reservations hold .* 1 record,/u);
          assert.equal(await w.letGo(other.lines[0]!), 2);
          assert.equal(await rollback(), 'rolledBack');
        } finally {
          await w.close();
        }
      },
      LINEAGE_INSTALL_VOLUME,
    );
  },
);
