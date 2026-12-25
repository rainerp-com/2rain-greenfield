// postgres-suite: postgres-500 (estimate 220 s)
/**
 * BATCH-271, joined tests on PostgreSQL: lines that wait for stock
 * (WAITING-STOCK-1) in a company whose supplier also delivers straight to the
 * customer (DROP-SHIP-1) and whose stock came from an old system (MOVE-IN-1).
 *
 * Goods that go straight to the customer never lie free: they serve no line,
 * and their undo takes nothing from one. Goods the customer brings back, and
 * opening stock, are free: the oldest line gets them first.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import {
  countBooks,
  openStockDifferences,
} from '../helpers/count-books-world.js';
import { withDirect } from '../helpers/direct-delivery-designs.js';
import {
  directBooks,
  directSteps,
  RECEIVE,
  SEND_BACK,
  stockDifference,
} from '../helpers/direct-delivery-world.js';
import { withBills } from '../helpers/part-for-record-books.js';
import { ns, withWaits } from '../helpers/part-for-record-designs.js';
import { partForRecordWorld } from '../helpers/part-for-record-world.js';
import {
  LINEAGE_INSTALL_VOLUME,
  withEphemeralPostgres,
} from '../helpers/postgres.js';
import { waitingSteps } from '../helpers/waiting-stock-steps.js';

test(
  'who waits for stock, beside a delivery to the customer and opening stock',
  { timeout: 900_000 },
  async (t) =>
    withEphemeralPostgres(
      'batch-271-waiting',
      async ({ connection, pool }) => {
        const w = await partForRecordWorld(
          withWaits(withBills(withDirect())),
          'batch-271-waiting',
          connection,
          pool,
        );
        try {
          await directBooks(w, pool);
          const d = directSteps(w, pool);
          const { bring, held, putBack } = waitingSteps(w);
          const agrees = async () =>
            assert.ok(
              (await stockDifference(w, pool)).every(
                ({ difference }) => difference === '0',
              ),
              'goods, costs and books differ',
            );

          /** Two jobs wait, one holds 1 of its 2; then the site gets 1. */
          const waiting = async (sku: string) => {
            const item = await w.item(sku);
            const elder = await w.job(`Elder ${sku}`, [[item, '2']], true);
            const younger = await w.job(`Younger ${sku}`, [[item, '1']], true);
            await bring(item, '1');
            assert.deepEqual(await held(elder, younger), [1, 0]);
            const site = await d.job(`On site ${sku}`, [[item, '1', true]]);
            const order = await w.order(`For the site ${sku}`, [
              { item, quantity: '1', for: site.lines[0]!, rate: '80' },
            ]);
            const arrival = await w.arrival(`Delivery ${sku}`, order.recordId, [
              { item, quantity: '1', origin: order.lines[0]!, cost: '80' },
            ]);
            const done = await d.confirm(
              RECEIVE,
              await d.review(RECEIVE, arrival),
            );
            assert.equal(done.outcome, 'succeeded', JSON.stringify(done));
            assert.equal(await d.cost(site.recordId), '80.00');
            const now = () => held(elder, younger, site);
            assert.deepEqual(
              await now(),
              [1, 0, 0],
              'goods on their way to a customer were held for a waiting line',
            );
            return { item, site, order, arrival, now };
          };

          await t.test(
            'two jobs wait; a delivery to the customer and its undo leave them as they are',
            async () => {
              const { item, order, arrival, now } = await waiting('CRATE');
              const back = await w.sendBack(arrival, order.lines, ['1']);
              const undone = await d.confirm(
                SEND_BACK,
                await d.review(SEND_BACK, back),
              );
              assert.equal(undone.outcome, 'succeeded', JSON.stringify(undone));
              assert.deepEqual(
                await now(),
                [1, 0, 0],
                'the undo of a delivery changed what waiting lines hold',
              );
              assert.equal(await d.onHand(item), 1);
              await agrees();
            },
          );

          await t.test(
            'what the customer brings back lies on the shelf, and the oldest line gets it',
            async () => {
              const { site, now } = await waiting('CRADLE');
              const [slip] = await d.slips(site.recordId);
              await putBack(slip!.id);
              assert.deepEqual(
                await now(),
                [2, 0, 0],
                'what a customer brought back served nobody',
              );
              await agrees();
            },
          );

          await t.test(
            'opening stock: 6 come, 4 and 2 wait for them, and its undo takes them back',
            async () => {
              await openStockDifferences(pool);
              await openStockDifferences(pool, true, 'openingStock');
              await pool.query(
                `INSERT INTO platform.ledger_accounts(tenant_id,environment_id,company_id,account_id,account_code,kind_role_id,active,label)
                 VALUES ($1,$2,$3,gen_random_uuid(),'3900','northstar.ledger:role.opening_balance',true,'Opening')`,
                w.scope,
              );
              const c = await countBooks(
                {
                  world: w.world,
                  runtime: w.runtime,
                  manager: w.manager,
                  ns,
                  location: w.main,
                  pool,
                } as unknown as Parameters<typeof countBooks>[0],
                {} as Parameters<typeof countBooks>[1],
              );
              const item = await w.item('ANVIL');
              const elder = await w.job('Forge', [[item, '4']], true);
              const younger = await w.job('Farrier', [[item, '4']], true);
              const count = await c.counting([{ item, physical: '6' }]);
              const step = await c.review(count);
              const shown = await c.post(step, { [count.lines[0]!]: '2.00' });
              assert.match(
                shown.summary,
                /CAD 12\.00 comes into Inventory .* Lines that wait for these goods get them at once, the oldest line first: Forge, line 1: 4 EA; Farrier, line 1: 2 EA\.$/u,
              );
              assert.deepEqual(
                await held(elder, younger),
                [4, 2],
                'opening stock did not go to the lines that wait',
              );
              await agrees();
              // Its undo takes the goods away: the youngest line gives way
              // first, and here all of it goes.
              const back = await c.post(
                await c.reversal(step.recordId, w.main),
              );
              assert.match(
                back.summary,
                /gives way, the youngest line first: Farrier, line 1: 2 of the 2 EA held; Forge, line 1: 4 of the 4 EA held\./u,
              );
              assert.deepEqual(await held(elder, younger), [0, 0]);
              assert.equal(await d.onHand(item), 0);
              await agrees();
            },
          );
        } finally {
          await w.runtime.close();
        }
      },
      LINEAGE_INSTALL_VOLUME,
    ),
);
