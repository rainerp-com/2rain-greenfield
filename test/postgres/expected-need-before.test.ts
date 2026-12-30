// postgres-suite: postgres-804 (estimate 240 s)
/**
 * DEMAND-1 on PostgreSQL: a company before the change, with it and without it
 * again. Both lists answer as they did, word for word. With it, a part that has
 * no number of its own is ordered on its own day, and what is expected but not
 * kept in stock is named.
 */
import assert from 'node:assert/strict';
import test from 'node:test';
import {
  MADE_PLAN_SOURCE,
  TO_ORDER_SOURCE,
} from '../../packages/canonical-model/src/buying-needs-source.js';
import {
  timeAfter,
  timeOf,
} from '../../packages/canonical-model/src/expected-need.js';
import { buyingPages } from '../helpers/buying-orders-pages.js';
import { enoughSteps } from '../helpers/enough-steps.js';
import { beforeExpected, EXPECTED, OUTLOOK } from '../helpers/expected.js';
import { withPlan } from '../helpers/made-plan.js';
import { madeSteps } from '../helpers/made-plan-world.js';
import { partForRecordBooks } from '../helpers/part-for-record-books.js';
import { changed, companyDay, ns } from '../helpers/part-for-record-designs.js';
import { partForRecordService } from '../helpers/part-for-record-world.js';
import {
  LINEAGE_INSTALL_VOLUME,
  withEphemeralPostgres,
} from '../helpers/postgres.js';
import { readyList } from '../helpers/source-lists.js';

test(
  'DEMAND-1: added and taken off, every answer is as it was before',
  { timeout: 1_200_000 },
  async (t) => {
    await withEphemeralPostgres(
      'expected-need-before',
      async ({ connection, pool }) => {
        const w = await partForRecordService(
          [TO_ORDER_SOURCE, MADE_PLAN_SOURCE].reduce(
            (now, source) => changed(now, readyList(source)(now)),
            beforeExpected(withPlan()),
          ),
          undefined,
          'expected-need-before',
          connection,
          pool,
        );
        try {
          await partForRecordBooks(w, pool);
          const plan = buyingPages(w, pool, 'plan');
          const order = buyingPages(w, pool);
          const m = madeSteps(w);
          const { expectedOn } = enoughSteps(w, pool, m);
          const today = companyDay(0);
          const week = (n: number) =>
            timeAfter(timeOf(today, 'week'), 'week', n - 1);
          const frame = await w.item('FRAME', { lead_time_days: '21' });
          const rod = await w.item('ROD', { lead_time_days: '7' });
          const visit = await w.item('VISIT', {
            inventory_policy: `${ns}option.item_inventory_policy_non_stocked`,
          });
          await m.partsList('Frame parts', frame, [[rod, '3']], {
            usual_one: true,
          });
          await m.stock(frame, '25');
          await m.stock(rod, '20');
          const { recordId } = await w.order('Ten frames', [
            { item: frame, quantity: '10' },
          ]);
          await expectedOn(
            recordId,
            Math.round((Date.parse(week(2)) - Date.parse(today)) / 86_400_000),
          );
          await m.sale('Fourteen', [[frame, '14']], week(2));
          // Something is missing before, so that there is something to compare:
          // more are promised than there are, one day late and one without a day.
          const board = await w.item('BOARD', { lead_time_days: '7' });
          await m.sale('Boards', [[board, '6']], week(3));
          await m.sale('Boards at once', [[board, '2']]);
          const expects = (what: string, maybe: string) =>
            w.world.create(
              OUTLOOK,
              { name: 'Kept', from: week(1), up_to: week(12), maybe },
              { what },
            );
          await expects(frame, '10');
          await expects(visit, '3');
          /** The whole of both pages, as a person reads them. */
          const answers = async () => {
            const pages = [await order.open(), await plan.open()];
            for (const page of pages) assert.equal(page.status, 200, page.text);
            return pages.map(({ text }) => text);
          };
          const before = await answers();
          assert.match(before.join('\n'), /BOARD/u);
          assert.doesNotMatch(before[0]!, /FRAME|ROD|VISIT/u);

          await t.test(
            'a part without a number of its own is ordered on its day: 37, not 7',
            async () => {
              await w.publish(EXPECTED);
              const page = await order.open();
              assert.equal(page.status, 200, page.text.slice(-600));
              assert.equal(order.row(page, 'FRAME')['To order'], '9 EA');
              assert.equal(order.row(page, 'ROD')['To order'], '37 EA');
              const planned = await plan.open();
              assert.equal(plan.row(planned, 'ROD').Missing, '37 EA');
            },
          );

          await t.test(
            'what is expected and not kept in stock is named',
            async () => {
              const page = await order.open();
              assert.match(
                page.text,
                /VISIT is expected but not kept in stock, so nothing is ordered for it here/u,
              );
              assert.equal(order.box(page, visit), false);
            },
          );

          await t.test('taken off, both answer word for word', async () => {
            assert.notDeepEqual(await answers(), before);
            await w.publish({
              kind: EXPECTED.kind,
              entity: EXPECTED.entity,
              expecting: 'no',
            });
            assert.deepEqual(await answers(), before);
          });
        } finally {
          await w.close();
        }
      },
      LINEAGE_INSTALL_VOLUME,
    );
  },
);
