// postgres-suite: postgres-507 (estimate 220 s)
/**
 * BATCH-271, joined tests on PostgreSQL: lines that wait for stock
 * (WAITING-STOCK-1) in a company whose supplier also delivers straight to the
 * customer (DROP-SHIP-1) and whose stock came from an old system (MOVE-IN-1).
 *
 * Goods that go straight to the customer never lie free: they serve no line,
 * and their undo takes nothing from one. Goods the customer brings back, and
 * opening stock, are free: the oldest line gets them first.
 *
 * A pick list (SHOP-STOCK-1) counts what is held for a job as that job's alone,
 * and what gave way after it was printed is not there to take.
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';
import { setTimeout as sleep } from 'node:timers/promises';

import { Pool } from 'pg';

import { pickListRead } from '../../packages/postgres-provider/src/pick-list-read.js';
import { COMPANY } from '../agent/agent-world.js';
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
import {
  entity,
  JOB,
  ns,
  withWaits,
} from '../helpers/part-for-record-designs.js';
import { partForRecordWorld } from '../helpers/part-for-record-world.js';
import {
  LINEAGE_INSTALL_VOLUME,
  withEphemeralPostgres,
} from '../helpers/postgres.js';
import { twoSessions } from '../helpers/two-sessions.js';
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
            'a pick list with a held part: 4 for the first job, 2 and 3 short for the second',
            async () => {
              const item = await w.item('WINCH');
              const first = await w.job('Hoist 1', [[item, '4']]);
              const second = await w.job('Hoist 2', [[item, '5']]);
              const order = await w.order('Winches', [{ item, quantity: '6' }]);
              const arrival = await w.arrival('Winches', order.recordId, [
                { item, quantity: '6', origin: order.lines[0]!, cost: '3' },
              ]);
              await w.receive(arrival);
              assert.deepEqual(await held(first, second), [4, 2]);
              // As the page reads it: without the rights of the test's login.
              const reader = new Pool({
                ...pool.options,
                user: 'north_star_runtime',
                max: 4,
              });
              const list = () =>
                w.runtime.entry.run(w.manager, async (view) => {
                  const read = pickListRead(reader, w.runtime.queryGateway);
                  const type = (await read.types(view, COMPANY)).find(
                    ({ entityId }) => entityId === entity(JOB),
                  )!;
                  const { rows } = await read.list(view, COMPANY, {
                    type,
                    dayField: null,
                    day: null,
                    recordIds: [first.recordId, second.recordId],
                  });
                  return rows.map(({ record, take, here, short }) => [
                    record.name,
                    take,
                    here,
                    short,
                  ]);
                });
              try {
                assert.deepEqual(
                  await list(),
                  [
                    ['Hoist 1', '4', '4', '0'],
                    ['Hoist 2', '5', '2', '3'],
                  ],
                  'a pick list gives one job what is held for another',
                );
                // Printed; then 3 go back to the supplier: the youngest gives
                // way first, and the first job for the one that is missing.
                const slip = await w.takeSlip(first.recordId);
                const back = await w.sendBack(arrival, order.lines, ['3']);
                await d.confirm(SEND_BACK, await d.review(SEND_BACK, back));
                assert.deepEqual(await held(first, second), [3, 0]);
                assert.deepEqual(await list(), [
                  ['Hoist 1', '4', '3', '1'],
                  ['Hoist 2', '5', '0', '5'],
                ]);
                assert.notEqual(
                  await w.tryTake(slip).then(
                    (done) => done.outcome,
                    (error: Error) => error.message,
                  ),
                  'succeeded',
                  'goods that gave way were taken by an old list',
                );
                assert.equal(await d.onHand(item), 3);
              } finally {
                await reader.end();
              }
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

              // Opening stock and a cancel lock crosswise, as an arrival and a
              // cancel do in waiting-stock-races: the count goes again.
              const [ring, rod] = [await w.item('RING'), await w.item('ROD')];
              const both = async (id: string, name: string) => {
                await w.world.create(
                  JOB,
                  { name },
                  { customer: w.customer, location: w.main },
                  id,
                );
                const lines: string[] = [];
                for (const product of [ring, rod])
                  lines.push(
                    (
                      await w.world.create(
                        `${JOB}_lines`,
                        {
                          line_number: String(lines.length + 1),
                          description: 'Part',
                          needed: '2',
                        },
                        { parent: id, product },
                      )
                    ).recordId,
                  );
                await w.move(JOB, id, 'open');
                return { recordId: id, lines };
              };
              const k = await both('f' + randomUUID().slice(1), 'Has rings');
              await bring(ring, '2');
              const l = await both('0' + randomUUID().slice(1), 'Waits');
              const four = await c.counting([{ item: rod, physical: '4' }]);
              const rods = await c.review(four);
              const s = twoSessions(pool);
              const before = await s.deadlocks();
              await s.inOrder(
                w.table(entity('reservation')).name,
                () => w.move(JOB, k.recordId, 'cancel'),
                () => c.post(rods, { [four.lines[0]!]: '2.00' }),
              );
              for (let i = 0; i < 100 && (await s.deadlocks()) === before; i++)
                await sleep(50);
              assert.equal(await s.deadlocks(), before + 1, 'they never met');
              assert.deepEqual(
                await Promise.all([...k.lines, ...l.lines].map(w.heldFor)),
                [0, 0, 2, 2],
                'opening stock or a cancel was lost in a deadlock',
              );
            },
          );
        } finally {
          await w.runtime.close();
        }
      },
      LINEAGE_INSTALL_VOLUME,
    ),
);
