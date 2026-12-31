// postgres-suite: postgres-761 (estimate 300 s)
/**
 * BILL-FIRST-1 on PostgreSQL, on the ready-made set-up itself: two sales orders
 * wait for goods, and the supplier's paper brings them in with one press. They
 * go to the order that waited longest. When that order is cancelled while the
 * press runs, the press waits for it before it takes the books, never behind
 * them; nothing is held for an order that ended.
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';

import { physicalNameFor } from '../../packages/compiler/src/storage.js';
import { starterNames } from '../../packages/customization/src/index.js';
import { DISTRIBUTION_STARTER } from '../../packages/domain/src/starters/index.js';
import type { StarterDefinition } from '../../packages/customization/src/index.js';
import { id } from '../helpers/bill-first-design.js';
import { ago, dayOf, withBillFirst } from '../helpers/bill-first-world.js';
import type { Json } from '../helpers/part-for-record-designs.js';
import { company } from '../helpers/starter-rounds.js';
import { twoSessions } from '../helpers/two-sessions.js';

const STARTER: StarterDefinition = DISTRIBUTION_STARTER;
const PAPER = 'custom_supplier_papers';
const SALE = 'custom_sales_orders';
const press = id('operation', `${PAPER}_action_book_it`);

function design(): Json {
  const shop = company(STARTER);
  for (const steps of [
    ['purchase-orders'],
    // What takes goods at cost waits for what brings them in at one.
    ['goods-receipts'],
    ['sales-orders', 'supplier-bills'],
    ['hold-stock', 'supplier-papers'],
    ['bill-first'],
  ]) {
    const set = shop.draft(
      steps.map((step) => ({
        step,
        ...starterNames(STARTER.steps.find((one) => one.id === step)!),
      })),
    );
    assert.ok('change' in set, JSON.stringify(set));
    shop.put(set.change);
  }
  return shop.design() as Json;
}

test('BILL-FIRST-1: goods that others wait for come in with one press', async (t) => {
  await withBillFirst('bill-first-waiting', design(), async (w) => {
    await w.books.enable(
      id('operation', 'custom_goods_receipts_action_receive_stock'),
    );
    const { inOrder, deadlocks } = twoSessions(w.pool);
    const customer = await w.supplier('CUSTOMER');
    /** An open sales order whose line waits for 10. */
    const sale = async (item: string) => {
      const order = await w.create(
        SALE,
        { name: 'Sale', currency: 'CAD' },
        { location: w.location, customer },
      );
      const line = await w.create(
        `${SALE}_lines`,
        {
          line_number: '1',
          description: 'Reeds',
          ordered: '10',
          unit_price: '20',
          amount: '200',
        },
        { parent: order, product: item },
      );
      await w.move(SALE, order, 'open');
      return { order, line };
    };
    const paper = async (item: string) => {
      const record = await w.create(
        PAPER,
        {
          name: 'Paper',
          currency: 'CAD',
          number: randomUUID().slice(0, 8),
          dated: dayOf(ago(1)),
          came_on: dayOf(ago(1)),
        },
        { location: w.location, supplier: w.supplierId },
      );
      await w.create(
        `${PAPER}_lines`,
        {
          line_number: '1',
          description: 'Reeds',
          quantity: '10',
          unit: 'EA',
          unit_price: '12',
          amount: '120',
        },
        { parent: record, product: item, place: w.location },
      );
      await w.move(PAPER, record, 'check');
      return record;
    };
    const table = physicalNameFor('table', id('entity', 'reservation'));
    const column = (name: string) =>
      physicalNameFor('column', id('field', `reservation_${name}`));
    const held = async (line: string) =>
      Number(
        (
          await w.pool.query<{ n: string }>(
            `SELECT coalesce(sum(${column('quantity')}),0)::text AS n FROM north_star_module.${table}
              WHERE ${column('held_for_line')}::text=$1 AND ${column('state')} LIKE '%active'`,
            [line],
          )
        ).rows[0]!.n,
      );

    await t.test('they go to the one that waited longest', async () => {
      const item = await w.item('WAIT');
      const [first, second] = [await sale(item), await sale(item)];
      const looked = await w.look(await paper(item), press);
      assert.ok(looked.grant, JSON.stringify(looked));
      await w.say(looked, press);
      assert.deepEqual(
        [await held(first.line), await held(second.line)],
        [10, 0],
      );
      await w.agree('goods that were waited for');
    });

    await t.test('that one is cancelled while the press runs', async () => {
      const item = await w.item('ENDS');
      const [ends, stays] = [await sale(item), await sale(item)];
      const record = await paper(item);
      const looked = await w.look(record, press);
      assert.ok(looked.grant);
      const before = await w.journal();
      const ended = await deadlocks();
      let outcome = '';
      await inOrder(
        // The cancellation has its row and stops at its evidence.
        'platform.trust_business_change_documents',
        () => w.move(SALE, ends.order, 'cancel'),
        () =>
          w.say(looked, press).catch((error: unknown) => {
            outcome = String(
              (error as { details?: { message?: string } }).details?.message ??
                error,
            );
          }),
        async () => {
          // Whoever posts meanwhile is not held up: the books are free.
          const other = await w.pool.connect();
          try {
            await other.query('BEGIN');
            await other.query(
              'SELECT FROM platform.ledger_companies WHERE company_id=$1 FOR UPDATE NOWAIT',
              [w.company],
            );
          } finally {
            await other.query('ROLLBACK');
            other.release();
          }
        },
      );
      // Who waits is another one now: nothing was done, and it is read again.
      assert.match(outcome, /linkedStep\.tryAgain/u);
      assert.deepEqual(await w.journal(), before);
      await w.say(await w.look(record, press), press);
      assert.equal(await deadlocks(), ended);
      assert.deepEqual(
        [await held(ends.line), await held(stays.line)],
        [0, 10],
        'held for an order that ended',
      );
      assert.equal((await w.journal()).length, before.length + 2);
      await w.agree('an order ended meanwhile');
    });
  });
});
