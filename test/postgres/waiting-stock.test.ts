// postgres-suite: postgres-583 (estimate 200 s)
/**
 * WAITING-STOCK-1 on PostgreSQL: stock that becomes free goes to the line that
 * waits longest for it, in the transaction that frees it. Every figure was
 * worked out by hand from one rule: the oldest line gets what it still needs,
 * then the next, until nothing of what came free is left.
 */
import '../helpers/use-orders-design.js';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';
import {
  LINEAGE_INSTALL_VOLUME,
  withEphemeralPostgres,
} from '../helpers/postgres.js';
import {
  field,
  JOB,
  ORDER,
  withGoodsBack,
  withOrderingFor,
  withWaits,
} from '../helpers/part-for-record-designs.js';
import { partForRecordWorld } from '../helpers/part-for-record-world.js';
import { waitingSteps } from '../helpers/waiting-stock-steps.js';

test(
  'WAITING-STOCK-1: free stock goes to the line that waits longest',
  { timeout: 900_000 },
  async (t) => {
    await withEphemeralPostgres(
      'waiting-stock',
      async ({ connection, pool }) => {
        const w = await partForRecordWorld(
          withWaits(withGoodsBack(withOrderingFor())),
          'waiting-stock',
          connection,
          pool,
        );
        const s = waitingSteps(w);
        const { bring, held } = s;
        try {
          await t.test('MAKE 24: 6 come for nobody, 4 and 2', async () => {
            const seal = await w.item('SEAL');
            const k = await w.job('K', [[seal, '4']], true);
            const l = await w.job('L', [[seal, '4']], true);
            await bring(seal, '6');
            assert.deepEqual(
              await held(k, l),
              [4, 2],
              'free stock did not go to the lines that wait, oldest first',
            );
            // A person lets K's go: L gets the 2 it lacks, K nothing back.
            assert.equal(await w.letGo(k.lines[0]!), 1);
            assert.deepEqual(
              await held(k, l),
              [0, 4],
              'what was let go did not go to the next line, or came back at once',
            );
            // L's go as well: they do not go back to K, they lie free now.
            assert.equal(await w.letGo(l.lines[0]!), 2);
            assert.deepEqual(
              await held(k, l),
              [0, 0],
              'two lines pass on to each other what a person wants free',
            );
            // The next arrival serves the oldest again, with what it brings.
            await bring(seal, '1');
            assert.deepEqual(
              await held(k, l),
              [1, 0],
              'a line got other than what came just now',
            );
          });

          await t.test('REPAIR S32: 3 come for nobody, 2 and 1', async () => {
            const belt = await w.item('BELT');
            const a = await w.job('Older', [[belt, '2']]);
            const b = await w.job('Later', [[belt, '2']]);
            await bring(belt, '3');
            assert.deepEqual(
              await held(a, b),
              [2, 1],
              '3 of 4 did not go 2 to the older and 1 to the later',
            );
            // Older takes its own; what is held for Later stays Later's.
            await s.take(a.recordId);
            assert.deepEqual(await held(a, b), [0, 1]);
          });

          await t.test('eight wait, four come', async () => {
            const clip = await w.item('CLIP');
            const jobs = [];
            for (let k = 0; k < 8; k += 1)
              jobs.push(await w.job(`Queue ${String(k)}`, [[clip, '1']]));
            await bring(clip, '4');
            assert.deepEqual(
              await held(...jobs),
              [1, 1, 1, 1, 0, 0, 0, 0],
              'the line that waits longest is not first',
            );
          });

          await t.test('cancelled, lowered and removed', async () => {
            const cap = await w.item('CAP');
            const [a, b, c, d] = [
              await w.job('Cancels', [[cap, '3']]),
              await w.job('Lowers', [[cap, '5']], true),
              await w.job('Removes', [[cap, '4']], true),
              await w.job('Last', [[cap, '9']]),
            ];
            await bring(cap, '3');
            assert.deepEqual(
              await held(a, b, c, d),
              [3, 0, 0, 0],
              'of four that wait the first did not get the 3',
            );
            await w.move(JOB, a.recordId, 'cancel');
            assert.deepEqual(
              await held(a, b, c, d),
              [0, 3, 0, 0],
              'what a cancelled record let go did not go to the next line',
            );
            await w.setNeeded(b.lines[0]!, '1');
            assert.deepEqual(
              await held(a, b, c, d),
              [0, 1, 2, 0],
              'what a lowered line gave up did not go to the next line',
            );
            await s.remove(c.lines[0]!);
            assert.deepEqual(
              await held(a, b, c, d),
              [0, 1, 0, 2],
              'what a removed line gave up did not go to the next line',
            );
          });

          await t.test('put back: the oldest first', async () => {
            const hose = await w.item('HOSE');
            const old = await w.job('Asks for more later', [[hose, '1']], true);
            const taker = await w.job('Takes', [[hose, '3']]);
            const next = await w.job('Next', [[hose, '5']]);
            await bring(hose, '4');
            assert.deepEqual(
              await held(old, taker, next),
              [1, 3, 0],
              'of three that wait the first two did not get the 4',
            );
            const slip = await s.take(taker.recordId);
            await w.setNeeded(old.lines[0]!, '2');
            assert.deepEqual(await held(old, taker, next), [1, 0, 0]);
            // 3 come back: the oldest lacks 1, the taker needs its 3 again.
            await s.putBack(slip);
            assert.deepEqual(
              await held(old, taker, next),
              [2, 2, 0],
              'what was put back did not go to the lines that wait',
            );
          });

          await t.test('what is bought for a line is its own', async () => {
            const pump = await w.item('PUMP');
            // 3 lie free since before anybody waited: they are not swept up.
            await bring(pump, '3');
            const old = await w.job('Oldest', [[pump, '4']]);
            const bought = await w.job('Bought for', [[pump, '3']]);
            const o = await w.order('For one', [
              { item: pump, quantity: '5', for: bought.lines[0]! },
            ]);
            await w.receive(
              await w.arrival('Truck for one', o.recordId, [
                { item: pump, quantity: '5', origin: o.lines[0]!, cost: '3' },
              ]),
            );
            assert.deepEqual(
              await held(old, bought),
              [2, 3],
              'an older line took what was bought for another',
            );
          });

          await t.test('a line whose goods are on order waits', async () => {
            const hub = await w.item('HUB');
            const ordered = await w.job('Ordered for', [[hub, '4']]);
            const other = await w.job('Nothing ordered', [[hub, '4']]);
            const o = await w.order('Its own', [
              { item: hub, quantity: '3', for: ordered.lines[0]! },
            ]);
            await bring(hub, '3');
            assert.deepEqual(
              await held(ordered, other),
              [1, 2],
              'a line got free stock for what is on order for it',
            );
            await w.receive(
              await w.arrival('Its truck', o.recordId, [
                { item: hub, quantity: '3', origin: o.lines[0]!, cost: '3' },
              ]),
            );
            assert.deepEqual(await held(ordered, other), [4, 2]);
          });

          await t.test('sent back: what was free stock stays', async () => {
            const nut = await w.item('NUT');
            const j = await w.job('Both ways', [[nut, '2']]);
            // Its order is a draft yet, so free stock serves the line.
            const o = await w.order(
              'Late',
              [{ item: nut, quantity: '2', for: j.lines[0]! }],
              true,
            );
            await bring(nut, '2');
            assert.deepEqual(await held(j), [2]);
            await w.move(ORDER, o.recordId, 'open');
            const truck = await w.arrival('Late truck', o.recordId, [
              { item: nut, quantity: '2', origin: o.lines[0]!, cost: '3' },
            ]);
            await w.receive(truck);
            await w.confirmSent(await w.sendBack(truck, o.lines, ['1']));
            assert.deepEqual(
              await held(j),
              [2],
              'goods that went back took the hold of other goods with them',
            );
          });

          await t.test('a sales order lets its reservation go', async () => {
            const fan = await w.item('FAN', { price_cad: '5' });
            await bring(fan, '3');
            const option = (name: string) => `northstar.app:option.${name}`;
            w.succeeded(
              await w.world.invoke('party_role_create', {
                recordId: randomUUID(),
                relations: {
                  'northstar.app:relation.party_role_party': w.customer,
                },
                values: {
                  [field('party_role_kind')]: option('customer'),
                  [field('party_role_status')]: option('active'),
                },
              }),
            );
            const order = await w.world.create(
              'sales_order',
              {
                customer_party_id: w.customer,
                order_date: new Date().toISOString(),
                currency: 'CAD',
                payment_terms: option('sales_order_payment_terms_net_30'),
                freight_amount: '0',
                other_fee_amount: '0',
                ship_to_name: 'Dock',
                ship_to_street: '100 Sample Way',
                ship_to_city: 'Calgary',
                ship_to_region: 'AB',
                ship_to_postal_code: 'T2P 0A1',
                ship_to_country: 'Canada',
              },
              {},
            );
            const line = await w.world.create(
              'sales_order_line',
              {
                line_number: '1',
                item_id: fan,
                unit_id: 'EA',
                ordered_quantity: '3',
                unit_price: '5',
                list_price: '5',
              },
              { order: order.recordId },
            );
            const press = async (type: string, id: string, verb: string) =>
              w.succeeded(
                await w.world.invoke(`${type}_${verb}`, {
                  recordId: id,
                  expectedRevision: (await w.world.read(type, id)).revision,
                }),
              );
            await press('sales_order', order.recordId, 'release');
            const { recordId } = await w.world.create(
              'reservation',
              {
                number: 'Sale 1',
                state: option('reservation_state_draft'),
                item_id: fan,
                location_id: w.main,
                quantity: '3',
                unit_id: 'EA',
                reason: 'Wanted',
              },
              { order_line: line.recordId },
            );
            await press('reservation', recordId, 'reserve');
            const j = await w.job('Waits for a fan', [[fan, '2']]);
            // What the sale has reserved is not free: 1 comes, 1 is held.
            await bring(fan, '1');
            assert.deepEqual(
              await held(j),
              [1],
              'a line got what is reserved for a sales order',
            );
            await press('reservation', recordId, 'release');
            assert.deepEqual(
              await held(j),
              [2],
              'what a sales order let go did not go to the line that waits',
            );
          });
        } finally {
          await w.runtime.close();
        }
      },
      LINEAGE_INSTALL_VOLUME,
    );
  },
);
