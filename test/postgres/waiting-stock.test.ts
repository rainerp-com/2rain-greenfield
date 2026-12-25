/**
 * WAITING-STOCK-1 on PostgreSQL: stock that becomes free goes to the line that
 * waits longest for it, in the transaction that frees it. Every figure was
 * worked out by hand from one rule: the oldest line gets what it still needs,
 * then the next, until nothing of what came free is left.
 */
import assert from 'node:assert/strict';
import test from 'node:test';
import {
  LINEAGE_INSTALL_VOLUME,
  withEphemeralPostgres,
} from '../helpers/postgres.js';
import {
  JOB,
  ORDER,
  withGoodsBack,
  withOrderingFor,
} from '../helpers/part-for-record-designs.js';
import { partForRecordWorld } from '../helpers/part-for-record-world.js';
import {
  waitingSteps,
  withItemChange,
} from '../helpers/waiting-stock-steps.js';

test(
  'WAITING-STOCK-1: free stock goes to the line that waits longest',
  { timeout: 900_000 },
  async (t) => {
    await withEphemeralPostgres(
      'waiting-stock',
      async ({ connection, pool }) => {
        const w = await partForRecordWorld(
          withGoodsBack(withOrderingFor()),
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
            // Nobody else waits, so the last 2 lie free until more comes.
            await bring(seal, '1');
            assert.deepEqual(await held(k, l), [1, 4]);
          });

          await t.test('REPAIR S32: 3 come for nobody, 2 and 1', async () => {
            const belt = await w.item('BELT');
            const a = await w.job('Older', [[belt, '2']]);
            const b = await w.job('Later', [[belt, '2']]);
            await bring(belt, '3');
            assert.deepEqual(await held(a, b), [2, 1]);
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
            assert.deepEqual(await held(a, b, c, d), [3, 0, 0, 0]);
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
            assert.deepEqual(await held(old, taker, next), [1, 3, 0]);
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
        } finally {
          await w.runtime.close();
        }
      },
      LINEAGE_INSTALL_VOLUME,
    );
  },
);
