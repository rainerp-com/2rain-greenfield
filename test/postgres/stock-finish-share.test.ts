// postgres-suite: postgres-302 (estimate 240 s)
/**
 * MAKE-STOCK-1: finished in turns, and a cost that comes in afterwards. Parts
 * for five at 80.00 each, by hand:
 *
 * | step                             | goes in | the job still holds |
 * | parts for five                   |         | 400.00 |
 * | 2 of 5 are finished              | 160.00  | 240.00 |
 * | 30.00 of outside work comes in   |         | 270.00 |
 * | the last 3                       | 270.00  |   0.00 |
 * | 10.00 more, after the last       |         |  10.00 |
 * | added to stock from its bill     |  10.00  |   0.00 |
 */
import assert from 'node:assert/strict';
import test from 'node:test';
import {
  LINEAGE_INSTALL_VOLUME,
  withEphemeralPostgres,
} from '../helpers/postgres.js';
import { finishWorld, IDS } from '../helpers/finish-world.js';

const EVEN = [{ difference: '0', first: null }];

test(
  'MAKE-STOCK-1: finished in turns, each at its share, and costs that come later',
  { timeout: 900_000 },
  async (t) => {
    await withEphemeralPostgres(
      'stock-finish-share',
      async ({ connection, pool }) => {
        const w = await finishWorld('stock-finish-share', connection, pool);
        try {
          const set = await w.item('SET');
          const cent = await w.item('CENT');
          const frame = await w.item('FRAME');
          const gate = await w.item('GATE');
          await w.shelf([
            [set, '12', '80'],
            [cent, '1', '100'],
          ]);
          const job = await w.making('Job 1', frame, '5', [[set, '5']]);
          await w.take(job.recordId);
          let last = '';

          await t.test('two of five take two fifths', async () => {
            const two = await w.finished(job.recordId, frame, '2');
            const read = await w.review(IDS.finish, two);
            assert.match(
              read.summary,
              /at CAD 160\.00\. Job 1 holds CAD 400\.00 of cost\. This cost counts for 5 of the 5 still to finish, and these are 2 of them; CAD 240\.00 stays on Job 1\./u,
            );
            await w.putIn(two);
            assert.deepEqual(await w.held(frame), ['2', '160.00']);
            assert.equal((await w.ledger())[5000], '240.00');
          });

          await t.test('the last three take all that is left', async () => {
            const bill = await w.outsideBill(job.recordId, '30');
            await assert.rejects(
              w.finished(job.recordId, frame, '4').then(w.putIn),
              /Only 3 are still to finish on this record/u,
            );
            last = await w.finished(job.recordId, frame, '3');
            assert.match(
              (await w.review(IDS.finish, last)).summary,
              /at CAD 270\.00\..* These are the last 3 of 5, so they take all that is left\./u,
            );
            await w.putIn(last);
            assert.deepEqual(await w.held(frame), ['5', '430.00']);
            const books = await w.ledger();
            assert.equal(books[5000], '0.00');
            assert.equal(books[6000], '0.00');
            assert.deepEqual(await w.reconciled(), EVEN);
            await assert.rejects(
              w.finished(job.recordId, frame, '1').then(w.putIn),
              /All 5 of this record are already finished/u,
            );
            // The cost is in stock: no way takes it a second time.
            await assert.rejects(w.voidBill(bill), /stockFinish\.costInStock/u);
            assert.deepEqual(await w.ledger(), books);
            await assert.rejects(
              w.addToStock(bill, '30', last),
              /stockFinish\.costInStock/u,
            );
            assert.deepEqual(await w.ledger(), books);
          });

          await t.test('a later cost goes onto what is in stock', async () => {
            const bill = await w.outsideBill(job.recordId, '10');
            assert.equal((await w.ledger())[6000], '10.00', 'it is lost');
            const plan = await w.addToStock(bill, '10', last);
            assert.equal(plan.lines[0]!.cost, '27000', 'the page shows 0.00');
            assert.equal((await w.ledger())[6000], '0.00');
            assert.deepEqual(await w.held(frame), ['5', '440.00']);
            assert.deepEqual(await w.reconciled(), EVEN);
          });

          await t.test(
            'what is made is a part of something larger',
            async () => {
              const larger = await w.making('Job 2', gate, '1', [
                [frame, '2'],
                [set, '1'],
              ]);
              await w.take(larger.recordId);
              // 2 of 5 at 440.00 on average, and one set at 80.00.
              assert.deepEqual(await w.held(frame), ['3', '264.00']);
              await w.putIn(await w.finished(larger.recordId, gate, '1'));
              assert.deepEqual(await w.held(gate), ['1', '256.00']);
              assert.equal((await w.ledger())[5000], '0.00');
              assert.deepEqual(await w.reconciled(), EVEN);
            },
          );

          await t.test('thirds of 100.00 lose no cent', async () => {
            const thirds = await w.making('Job 3', gate, '3', [[cent, '1']]);
            await w.take(thirds.recordId);
            const seen = [];
            for (let n = 0; n < 3; n += 1) {
              await w.putIn(await w.finished(thirds.recordId, gate, '1'));
              seen.push((await w.held(gate))[1]);
            }
            assert.deepEqual(seen, ['289.33', '322.67', '356.00']);
            assert.deepEqual(await w.reconciled(), EVEN);
          });

          await t.test(
            'parts taken in turns: the person says for how many',
            async () => {
              const turns = await w.making('Job 4', gate, '5', [[set, '1']]);
              const before = Number((await w.held(gate))[1]);
              await w.take(turns.recordId);
              await assert.rejects(
                w
                  .finished(turns.recordId, gate, '2', { usedFor: '1' })
                  .then(w.putIn),
                /for at least 2 and at most 5/u,
              );
              const one = await w.finished(turns.recordId, gate, '1', {
                usedFor: '1',
              });
              assert.match(
                (await w.review(IDS.finish, one)).summary,
                /at CAD 80\.00\..* You say this cost was for these 1 only, so they take all of it; 5 were still to finish\./u,
              );
              await w.putIn(one);
              assert.equal(Number((await w.held(gate))[1]), before + 80);
            },
          );

          await t.test('two accounts, thirds: 200.00 in all', async () => {
            const job = await w.making('Job 5', gate, '3', [[set, '1']]);
            await w.take(job.recordId);
            await w.outsideBill(job.recordId, '50');
            const seen: number[] = [];
            let at = Number((await w.held(gate))[1]);
            for (let n = 0; n < 3; n += 1) {
              await w.putIn(await w.finished(job.recordId, gate, '1'));
              const now = Number((await w.held(gate))[1]);
              seen.push(Math.round((now - at) * 100) / 100);
              at = now;
            }
            // 26.67+16.67, 26.67+16.67, 26.66+16.66.
            assert.deepEqual(seen, [43.34, 43.34, 43.32]);
            const books = await w.ledger();
            assert.equal(books[5000], '0.00');
            assert.equal(books[6000], '0.00');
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
