// postgres-suite: postgres-898 (estimate 200 s)
/**
 * BILL-FIRST-1 on PostgreSQL: a company says itself how many days back stock may
 * be dated, for all of its record types and for one. The posting kernel asks it
 * of the release the press is pinned to. A closed month stays the wall.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import { physicalNameFor } from '../../packages/compiler/src/storage.js';
import { lateStockSentence } from '../../packages/runtime/src/refusal-sentences.js';
import {
  billFirstDesign,
  D,
  id,
  looseArrivals,
  R,
} from '../helpers/bill-first-design.js';
import {
  ago,
  dayOf,
  instantOf,
  withBillFirst,
} from '../helpers/bill-first-world.js';
import { changed } from '../helpers/part-for-record-designs.js';

const back = (entity: string, days: string) => ({
  kind: 'declareFarDates',
  entity,
  of: 'stockBack',
  days,
});

test('BILL-FIRST-1: how many days back stock may be dated', async (t) => {
  const design = [
    back(id('entity', 'legal_entity'), '30'),
    back(id('entity', D.arrival), '3'),
  ].reduce(changed, looseArrivals(billFirstDesign()));
  await withBillFirst('bill-first-days-back', design, async (w) => {
    const loose = id('operation', `${D.arrival}_action_receive_stock`);
    await w.books.enable(w.operation.receive);
    await w.books.enable(loose);
    /** The arrival of an order, or one without, ready and dated that far back. */
    const ready = async (days: number, without = false) => {
      const item = await w.item(`${without ? 'L' : 'A'}${String(days)}`);
      const paper = await w.paper(item);
      const at = { received_at: instantOf(ago(days)) };
      if (without) {
        const arrival = await w.create(
          D.arrival,
          { name: 'Loose', currency: 'CAD', ...at },
          { location: w.location, paper, supplier: w.supplierId },
        );
        await w.create(
          `${D.arrival}_lines`,
          {
            line_number: '1',
            description: 'Reeds',
            received: '10',
            unit: 'EA',
            unit_cost: '12',
            amount: '120',
          },
          { parent: arrival, product: item, stock_location: w.location },
        );
        await w.move(D.arrival, arrival, 'mark_ready');
        return arrival;
      }
      const order = await w.make(R.paper, paper, R.order);
      await w.move(R.order, order, 'open');
      const arrival = await w.make(R.order, order, R.arrival);
      await w.edit(R.arrival, arrival, at);
      await w.move(R.arrival, arrival, 'mark_ready');
      return arrival;
    };
    const refused = async (arrival: string, op: string, words: RegExp) => {
      const before = await w.journal();
      await assert.rejects(w.confirm(arrival, op), (error) => {
        assert.match(lateStockSentence(error) ?? String(error), words);
        return true;
      });
      assert.deepEqual(await w.journal(), before, 'something was posted');
    };

    await t.test(
      'the limit of the company, for a type without one',
      async () => {
        await w.confirm(await ready(30), w.operation.receive);
        assert.deepEqual(
          (await w.journal()).at(-1),
          `${dayOf(ago(30))}: inventory_asset 12000, accrued_liability -12000`,
        );
        await refused(
          await ready(31),
          w.operation.receive,
          new RegExp(
            `at most 30 days late, and this is for ${dayOf(ago(31))}\\. The last day possible today is ${dayOf(ago(30))}\\.`,
            'u',
          ),
        );
      },
    );

    await t.test('the limit of one type counts before it', async () => {
      await w.confirm(await ready(3, true), loose);
      await refused(await ready(4, true), loose, /at most 3 days late/u);
    });

    await t.test('a closed month stays closed inside the limit', async () => {
      const arrival = await ready(20);
      const { rowCount } = await w.pool.query(
        `UPDATE north_star_module.${physicalNameFor('table', id('entity', 'inventory_period_lock'))}
            SET ${physicalNameFor('column', id('field', 'inventory_period_lock_closed_through'))}=$1 WHERE legal_entity_id=$2`,
        [ago(15), w.company],
      );
      assert.equal(rowCount, 1);
      await refused(arrival, w.operation.receive, /PERIOD_CLOSED|closed/iu);
      await w.confirm(await ready(14), w.operation.receive);
    });
    await w.agree('at the end');
  });
});
