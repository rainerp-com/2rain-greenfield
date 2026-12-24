// postgres-suite: postgres-310 (estimate 260 s)
/**
 * MAKE-STOCK-1, code review round 1: after an undo the item is as if it had
 * never been finished. It can be finished, taken, sold, undone and merged
 * again, and Inventory value shows it, also where the undo took the only one,
 * where another unit came in between, and with a serial or a lot number. A
 * cost added to finished goods later is taken out first, so it never stays
 * behind on other goods. What a record made is never a part of it.
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';
import { COMPANY } from '../agent/agent-world.js';
import { finishWorld, IDS } from '../helpers/finish-world.js';
import { inventoryValueReader } from '../helpers/inventory-value-reader.js';
import { OUTSIDE } from '../helpers/part-for-record-books.js';
import {
  entity,
  JOB,
  ns,
  relation,
} from '../helpers/part-for-record-designs.js';
import {
  LINEAGE_INSTALL_VOLUME,
  withEphemeralPostgres,
} from '../helpers/postgres.js';
import {
  seatStaffAccount,
  switchStockTracking,
} from '../helpers/stock-tracking-owner.js';

const EVEN = [{ difference: '0', first: null }];

test(
  'MAKE-STOCK-1: finished again after an undo',
  { timeout: 900_000 },
  async (t) => {
    await withEphemeralPostgres(
      'stock-finish-again',
      async ({ connection, pool }) => {
        const w = await finishWorld('stock-finish-again', connection, pool);
        try {
          const set = await w.item('SET');
          await w.shelf([[set, '40', '80']]);
          const made = async (name: string, item: string, bill?: string) => {
            const job = await w.making(name, item, '1', [[set, '1']]);
            await w.take(job.recordId);
            if (bill) await w.outsideBill(job.recordId, bill);
            return job.recordId;
          };
          const shown = async (item: string) =>
            JSON.stringify(
              await inventoryValueReader({
                runtime: w.runtime,
                pool,
                ns,
                item,
              }).shown(),
            );
          /** Moments of the item's book without goods and with a value, or
           * below zero: one of them locks the item for good. */
          const broken = async (item: string) =>
            (
              await pool.query<{ units: string; minor: string }>(
                `SELECT units::text, minor::text FROM (
                   SELECT sum(q) OVER o AS units, sum(v) OVER o AS minor FROM (
                     SELECT m.effective_at AS k1,m.recorded_at AS k2,'documentStock' AS k3,m.transaction_id AS k4,m.quantity_delta AS q,k.minor_delta AS v
                       FROM platform.inventory_movement_facts m JOIN platform.inventory_cost_components k USING (tenant_id,environment_id,company_id,movement_id) WHERE m.item_id=$1
                     UNION ALL SELECT s.effective_at,s.recorded_at,'stockCost',s.addition_id,0,s.stocked_minor FROM platform.stock_cost_shares s WHERE s.item_id=$1) x
                   WINDOW o AS (ORDER BY k1,k2,k3 COLLATE "C",k4)) y
                 WHERE units<0 OR minor<0 OR (units=0 AND minor<>0)`,
                [item],
              )
            ).rows;
          const taken = async (name: string, item: string) => {
            const larger = await w.making(name, set, '1', [[item, '1']]);
            return {
              job: larger.recordId,
              slip: await w.take(larger.recordId),
            };
          };

          await t.test('the only one, undone and finished again', async () => {
            const frame = await w.item('FRAME');
            const job = await made('Job 1', frame, '45');
            const first = await w.finished(job, frame, '1');
            await w.putIn(first);
            await w.takeOut(await w.undone(first, '1'));
            assert.deepEqual(await broken(frame), []);
            const second = await w.finished(job, frame, '1');
            await w.putIn(second);
            assert.deepEqual(await w.held(frame), ['1', '125.00']);
            assert.match(await shown(frame), /125\.00/u);
            // Taken for another job, at 125.00, and put back.
            const cost = Number((await w.ledger())[5000]);
            const { slip, job: larger } = await taken('Job 2', frame);
            assert.equal(Number((await w.ledger())[5000]), cost + 125);
            await w.putBack(slip);
            assert.match(await shown(frame), /125\.00/u);
            // Undone a second time, finished a third.
            await w.takeOut(await w.undone(second, '1'));
            assert.deepEqual(await w.held(frame), ['0', '0.00']);
            await w.putIn(await w.finished(job, frame, '1'));
            assert.match(await shown(frame), /125\.00/u);
            assert.deepEqual(await broken(frame), []);
            assert.deepEqual(await w.reconciled(), EVEN);
            // And the item can still be merged into another one, once no open
            // job names it.
            for (const open of [job, larger]) await w.move(JOB, open, 'close');
            const keep = await w.item('FRAME-NEW');
            const pair = {
              entityId: entity('item'),
              duplicateId: frame,
              keepId: keep,
            };
            const seen = await w.runtime.entry.run(w.manager, (view) =>
              w.runtime.recordMerges.preview(view, pair),
            );
            assert.ok(
              seen.kind === 'preview' && seen.confirmation,
              JSON.stringify(seen),
            );
            const answer = await w.runtime.entry.run(w.manager, (view) =>
              w.runtime.recordMerges.confirm(view, {
                ...pair,
                ...seen.confirmation!,
                requestKey: randomUUID(),
              }),
            );
            assert.equal(answer.kind, 'merged', JSON.stringify(answer));
            assert.deepEqual(await w.held(keep), ['1', '125.00']);
          });

          await t.test('another unit came in between', async () => {
            const gate = await w.item('GATE');
            const job = await made('Job 3', gate);
            const first = await w.finished(job, gate, '1');
            await w.putIn(first);
            await w.shelf([[gate, '1', '100']], true);
            await w.takeOut(await w.undone(first, '1'));
            assert.deepEqual(await w.held(gate), ['1', '100.00']);
            await taken('Job 4', gate);
            assert.deepEqual(await w.held(gate), ['0', '0.00']);
            await w.putIn(await w.finished(job, gate, '1'));
            assert.match(await shown(gate), /80\.00/u);
            assert.deepEqual(await broken(gate), []);
            assert.deepEqual(await w.reconciled(), EVEN);
          });

          await t.test('a cost added later is taken out first', async () => {
            const step = await w.item('STEP');
            const job = await made('Job 5', step, '45');
            const alone = await w.finished(job, step, '1');
            await w.putIn(alone);
            const bill = await w.outsideBill(job, '10');
            await w.addToStock(bill, '10', alone);
            assert.deepEqual(await w.held(step), ['1', '135.00']);
            const refused = /added to these goods after they were finished/u;
            const undo = () => w.undone(alone, '1').then(w.takeOut);
            await assert.rejects(undo(), refused);
            // The same with another one, bought for 100.00, on the shelf.
            await w.shelf([[step, '1', '100']], true);
            await assert.rejects(undo(), refused);
            assert.deepEqual(await w.held(step), ['2', '235.00']);
            await w.offStock(bill);
            await undo();
            assert.deepEqual(await w.held(step), ['1', '100.00']);
            assert.deepEqual(await broken(step), []);
            assert.deepEqual(await w.reconciled(), EVEN);
          });

          await t.test('what it made before is no part of it', async () => {
            const [post, rail] = [await w.item('POST'), await w.item('RAIL')];
            const job = await w.making('Job 6', post, '5', [[set, '5']]);
            await w.take(job.recordId);
            await w.putIn(await w.finished(job.recordId, post, '2'));
            await w.move(JOB, job.recordId, 'reopen');
            await w.world.create(
              `${JOB}_lines`,
              { line_number: '2', description: 'Sold', needed: '2' },
              { parent: job.recordId, product: post },
            );
            await w.move(JOB, job.recordId, 'open');
            await w.take(job.recordId);
            await w.move(JOB, job.recordId, 'reopen');
            // Corrected: the job makes another item from here on.
            const jobs = w.table(entity(JOB));
            await pool.query(
              `UPDATE ${jobs.name} SET ${jobs.link(relation(`${JOB}_makes`))}=$1 WHERE record_id=$2`,
              [rail, job.recordId],
            );
            await w.move(JOB, job.recordId, 'open');
            const id = await w.finished(job.recordId, rail, '1');
            assert.match(
              (await w.review(IDS.finish, id)).summary,
              /at CAD 80\.00\. Job 6 holds CAD 240\.00 of cost\./u,
            );
            await w.putIn(id);
            assert.deepEqual(await w.held(rail), ['1', '80.00']);
          });

          await t.test('a taxed bill is refused in words', async () => {
            const deck = await w.item('DECK');
            const job = await made('Job 7', deck);
            const bill = await w.outsideBill(job, '45');
            const id = await w.finished(job, deck, '1');
            await pool.query(
              `INSERT INTO platform.document_tax_assessments(tenant_id,environment_id,assessment_id,company_id,document_entity_id,record_id,
                 invocation_id,direction,effect,currency_code,tax_point,tax_point_source,scale,subtotal,tax_total,grand_total)
               SELECT tenant_id,environment_id,gen_random_uuid(),company_id,$2,$1,gen_random_uuid(),'input','charge','CAD',accounting_date,'documentDate',2,45,2.25,47.25
                 FROM platform.ledger_entries WHERE record_id=$1`,
              [bill, entity(OUTSIDE)],
            );
            const books = await w.ledger();
            await assert.rejects(
              w.putIn(id),
              /has sales tax\. Whether tax on such a cost belongs in the value of stock is a question for your accountant/u,
            );
            assert.deepEqual(await w.ledger(), books);
          });

          await t.test('a day before a cost it takes', async () => {
            const lamp = await w.item('LAMP');
            const job = await made('Job 8', lamp);
            const id = await w.finished(job, lamp, '1', {
              at: w.instant(3 * 86_400_000),
            });
            await assert.rejects(
              w.putIn(id),
              /A cost of this record is dated \d{4}-\d\d-\d\d\. Date the finish/u,
            );
          });

          await t.test('with a serial number, and with a lot', async () => {
            const [tenantId, environmentId] = w.scope as [string, string];
            await switchStockTracking(
              pool,
              { tenantId, environmentId },
              await seatStaffAccount(
                pool,
                { tenantId, environmentId },
                'staff-owner',
              ),
              COMPANY,
            );
            for (const [kind, sku, serial] of [
              ['unit', 'PUMP', 'SN-1'],
              ['batch', 'PAINT', 'LOT-1'],
            ] as const) {
              const item = await w.item(sku, {
                tracking: `${ns}option.item_tracking_${kind}`,
              });
              const job = await made(`Job ${sku}`, item);
              for (let n = 0; n < 2; n += 1) {
                const id = await w.finished(job, item, '1', { serial });
                await w.putIn(id);
                assert.match(await shown(item), /80\.00/u);
                await w.takeOut(await w.undone(id, '1'));
                assert.deepEqual(await w.held(item), ['0', '0.00']);
              }
              await w.putIn(await w.finished(job, item, '1', { serial }));
              assert.match(await shown(item), /80\.00/u);
              assert.deepEqual(await broken(item), []);
            }
            assert.deepEqual(await w.reconciled(), EVEN);
          });
        } finally {
          await w.runtime.close();
        }
      },
      LINEAGE_INSTALL_VOLUME,
    );
  },
);
