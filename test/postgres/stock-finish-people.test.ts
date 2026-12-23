// postgres-suite: postgres-304 (estimate 240 s)
/**
 * MAKE-STOCK-1: who may finish, what waits, and goods that went elsewhere:
 * both rights, in this company; parts whose journal waits; a closed month; a
 * serial number; goods moved to another place; a bill at the same moment.
 */
import assert from 'node:assert/strict';
import test from 'node:test';
import {
  LINEAGE_INSTALL_VOLUME,
  withEphemeralPostgres,
} from '../helpers/postgres.js';
import { randomUUID } from 'node:crypto';
import { finishWorld, IDS } from '../helpers/finish-world.js';
import { rolesOf } from '../helpers/item-cost-people.js';
import { ns } from '../helpers/part-for-record-designs.js';
import {
  seatStaffAccount,
  switchStockTracking,
} from '../helpers/stock-tracking-owner.js';

const EVEN = [{ difference: '0', first: null }];
const ADD = 'custom_outside_bill_stock_cost_add';
const RECEIVE = 'custom_finished_goods_action_receive_stock';

test(
  'MAKE-STOCK-1: who may finish, what waits, and goods that went elsewhere',
  { timeout: 900_000 },
  async (t) => {
    await withEphemeralPostgres(
      'stock-finish-people',
      async ({ connection, pool }) => {
        const w = await finishWorld('stock-finish-people', connection, pool);
        try {
          const set = await w.item('SET');
          const frame = await w.item('FRAME');
          const gate = await w.item('GATE');
          await w.shelf([[set, '20', '10']]);
          const [tenantId, environmentId] = w.scope as [string, string];
          const ready = async (name: string, item: string, count = '1') => {
            const job = await w.making(name, item, count, [[set, count]]);
            await w.take(job.recordId);
            return job.recordId;
          };

          await t.test('goods moved elsewhere are not undone', async () => {
            const job = await ready('Job 1', frame);
            const finish = await w.finished(job, frame, '1');
            await w.putIn(finish);
            // Another one of them, on the same shelf.
            await w.putIn(
              await w.finished(await ready('Job 2', frame), frame, '1'),
            );
            const out = await w.place('OUT');
            const move = async (from: string, to: string) => {
              const at = new Date().toISOString();
              const id = randomUUID();
              await w.world.create(
                'inventory_transaction',
                {
                  actor_id: 'fixture',
                  effective_at: at,
                  recorded_at: at,
                  reason_code: 'MOVE',
                  reason_narrative: 'Moved',
                  source_id: id,
                  source_type: 'inventoryTransaction',
                  state: `${ns}option.inventory_transaction_state_draft`,
                  type: `${ns}option.inventory_transaction_type_transfer`,
                },
                {},
                id,
              );
              await w.world.create(
                'inventory_transaction_line',
                {
                  item_id: frame,
                  from_location_id: from,
                  to_location_id: to,
                  line_number: '1',
                  quantity: '1',
                  unit_id: 'EA',
                },
                { transaction: id },
              );
              await w.posted(`${ns}operation.inventory_transaction_post`, id);
            };
            await move(w.main, out);
            const books = await w.ledger();
            await assert.rejects(
              w.undone(finish, '1').then(w.takeOut),
              /were moved to another place after these were finished/u,
            );
            assert.deepEqual(await w.ledger(), books);
            await move(out, w.main);
            await w.takeOut(await w.undone(finish, '1'));
            assert.deepEqual(await w.held(frame), ['1', '10.00']);
            assert.deepEqual(await w.reconciled(), EVEN);
          });

          await t.test('a finish keeps its serial number', async () => {
            await switchStockTracking(
              pool,
              { tenantId, environmentId },
              await seatStaffAccount(
                pool,
                { tenantId, environmentId },
                'staff-owner',
              ),
              w.scope as [string, string, string],
            );
            const pump = await w.item('PUMP', {
              tracking: `${ns}option.item_tracking_unit`,
            });
            const job = await ready('Job 3', pump);
            await assert.rejects(
              w.finished(job, pump, '1').then(w.putIn),
              /INVENTORY_TRACKING_NUMBER_REQUIRED/u,
            );
            const id = await w.finished(job, pump, '1', { serial: 'SN-7' });
            const read = await w.review(IDS.finish, id);
            assert.deepEqual(
              [read.columns, read.rows[0]!.slice(2)],
              [
                [
                  'Item',
                  'Location',
                  'Lot or serial',
                  'Quantity',
                  'Base unit',
                  'Cost object',
                  'Value',
                ],
                ['SN-7', '1', 'EA', 'Job 3', 'CAD 10.00'],
              ],
            );
            await w.putIn(id);
            assert.deepEqual(await w.held(pump), ['1', '10.00']);
          });

          await t.test('a bill at the same moment', async () => {
            const job = await ready('Job 4', gate, '2');
            const id = await w.finished(job, gate, '1');
            const before = await w.ledger();
            const done = await Promise.allSettled([
              w.putIn(id),
              w.outsideBill(job, '6'),
            ]);
            const words = done.flatMap((d) =>
              d.status === 'rejected' ? [String(d.reason)] : [],
            );
            for (const word of words)
              assert.match(word, /changed|lock|try again/iu);
            const gateValue = Number((await w.held(gate))[1]);
            const books = await w.ledger();
            // Every cent of 20.00 and, when it got in, 6.00 is somewhere once.
            assert.equal(
              Math.round(
                (gateValue +
                  Number(books[5000]) +
                  Number(books[6000]) -
                  Number(before[5000]) -
                  Number(before[6000]) +
                  (Number(books[2000]) - Number(before[2000]))) *
                  100,
              ),
              0,
            );
            assert.deepEqual(await w.reconciled(), EVEN);
          });

          await t.test(
            'parts whose journal waits, and a closed month',
            async () => {
              const active = (on: boolean) =>
                pool.query(
                  "UPDATE platform.ledger_accounts SET active=$1 WHERE account_code='5000'",
                  [on],
                );
              await active(false);
              const job = await ready('Job 5', gate);
              await active(true);
              await assert.rejects(
                w.finished(job, gate, '1').then(w.putIn),
                /their cost is not in the books yet/u,
              );
              const open = await ready('Job 6', gate);
              const id = await w.finished(open, gate, '1');
              await pool.query(
                'UPDATE platform.ledger_companies SET closed_through=current_date+1 WHERE company_id=$1',
                [w.scope[2]],
              );
              await assert.rejects(
                w.putIn(id),
                /the books are closed through/u,
              );
              await pool.query(
                'UPDATE platform.ledger_companies SET closed_through=NULL WHERE company_id=$1',
                [w.scope[2]],
              );
            },
          );

          await t.test('both rights are asked, in this company', async () => {
            const job = await ready('Job 7', gate, '2');
            const id = await w.finished(job, gate, '1');
            const principal = await w.runtime.entry.run(w.manager, (view) =>
              Promise.resolve(view.principalId),
            );
            const roles = await rolesOf(
              pool,
              { tenantId, environmentId },
              principal,
            );
            const books = await w.ledger();
            const company = w.scope[2]!;
            await roles({ company, without: [ADD] });
            await assert.rejects(w.putIn(id), /This needs two rights/u);
            await roles({ company, without: [RECEIVE] });
            await assert.rejects(w.putIn(id), /denied/u);
            // The second right in another company is no right here.
            await roles(
              { company, without: [ADD] },
              { company: randomUUID(), only: [ADD] },
            );
            await assert.rejects(w.putIn(id), /This needs two rights/u);
            assert.deepEqual(await w.ledger(), books);
            await roles({ company });
            await w.putIn(id);
            // And the same two to take it out again.
            const undo = await w.undone(id, '1');
            await roles({ company, without: [ADD] });
            await assert.rejects(w.takeOut(undo), /This needs two rights/u);
          });
        } finally {
          await w.runtime.close();
        }
      },
      LINEAGE_INSTALL_VOLUME,
    );
  },
);
