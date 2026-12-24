// postgres-suite: postgres-325 (estimate 240 s)
/**
 * MAKE-STOCK-1: which costs count. Parts taken for the job and supplier bills
 * that name it; never a finished unit sold on the same job, never a journal.
 * What comes in or goes back after the last finish is refused nowhere and
 * named on the job's page.
 */
import assert from 'node:assert/strict';
import test from 'node:test';
import {
  LINEAGE_INSTALL_VOLUME,
  withEphemeralPostgres,
} from '../helpers/postgres.js';
import { finishWorld, IDS } from '../helpers/finish-world.js';
import { JOB, type Json } from '../helpers/part-for-record-designs.js';

const EVEN = [{ difference: '0', first: null }];

test(
  'MAKE-STOCK-1: only parts and supplier bills are the cost of what is made',
  { timeout: 900_000 },
  async (t) => {
    await withEphemeralPostgres(
      'stock-finish-sources',
      async ({ connection, pool }) => {
        const w = await finishWorld('stock-finish-sources', connection, pool);
        try {
          const set = await w.item('SET');
          const spare = await w.item('SPARE');
          const frame = await w.item('FRAME');
          const page = async (job: string) =>
            (await w.world.read(JOB, job)).finishedGoods as unknown as Json;
          const truck = await w.shelf([
            [set, '20', '80'],
            [spare, '2', '10'],
          ]);

          await t.test('a finished unit sold on its own job', async () => {
            const job = await w.making('Job 1', frame, '5', [[set, '5']]);
            await w.take(job.recordId);
            await w.putIn(await w.finished(job.recordId, frame, '2'));
            // The two finished frames go out for the customer, on the same job.
            await w.move(JOB, job.recordId, 'reopen');
            await w.world.create(
              `${JOB}_lines`,
              { line_number: '2', description: 'Sold', needed: '2' },
              { parent: job.recordId, product: frame },
            );
            await w.move(JOB, job.recordId, 'open');
            await w.take(job.recordId);
            assert.deepEqual(await w.held(frame), ['0', '0.00']);
            assert.equal((await w.ledger())[5000], '400.00');
            assert.deepEqual(await page(job.recordId), {
              status: 'available',
              planned: '5',
              finished: '2',
              held: [{ currency: 'CAD', scale: 2, amount: '24000' }],
              other: (await page(job.recordId)).other,
            });
            await w.putIn(await w.finished(job.recordId, frame, '3'));
            assert.deepEqual(await w.held(frame), ['3', '240.00']);
            // The two that were sold keep their cost of sales.
            assert.equal((await w.ledger())[5000], '160.00');
            assert.deepEqual(await w.reconciled(), EVEN);
          });

          await t.test(
            'a journal that names the job is not counted',
            async () => {
              const job = await w.making('Job 2', frame, '1', [[set, '1']]);
              await w.take(job.recordId);
              const number = await w.journalOn(job.recordId, 6000);
              const id = await w.finished(job.recordId, frame, '1');
              assert.match(
                (await w.review(IDS.finish, id)).summary,
                new RegExp(
                  `at CAD 80\\.00\\..* Not counted: CAD 60\\.00 \\(entry ${String(number)}\\)\\. It is no part taken for these goods and no supplier bill, or it is goods this record itself made, sold or used on it\\. It stays where it is booked\\.`,
                  'u',
                ),
              );
              await w.putIn(id);
              assert.equal((await w.ledger())[6000], '60.00');
              assert.deepEqual((await page(job.recordId)).held, []);
            },
          );

          await t.test(
            'freight on the parts, after the last finish',
            async () => {
              const job = await w.making('Job 3', frame, '1', [[spare, '2']]);
              const slip = await w.take(job.recordId);
              await w.putIn(await w.finished(job.recordId, frame, '1'));
              const books = await w.ledger();
              const freight = await w.outsideBill(null, '6');
              // All of it is on the two spares, which this job took.
              const plan = await w.addToStock(freight, '6', truck, 1);
              assert.equal(plan.stocked, '0');
              assert.deepEqual((await page(job.recordId)).held, [
                { currency: 'CAD', scale: 2, amount: '600' },
              ]);
              assert.equal(
                Number((await w.ledger())[5000]),
                Number(books[5000]) + 6,
              );
              // Parts put back after the last finish are taken, and named.
              await w.putBack(slip);
              assert.deepEqual((await page(job.recordId)).held, [
                { currency: 'CAD', scale: 2, amount: '-1400' },
              ]);
              assert.deepEqual(await w.reconciled(), EVEN);
            },
          );

          await t.test('the first of two finishes is undone', async () => {
            const job = await w.making('Job 4', frame, '2', [[set, '2']]);
            await w.take(job.recordId);
            const before = Number((await w.held(frame))[1]);
            const first = await w.finished(job.recordId, frame, '1');
            await w.putIn(first);
            await w.putIn(await w.finished(job.recordId, frame, '1'));
            await w.takeOut(await w.undone(first, '1'));
            assert.equal(Number((await w.held(frame))[1]), before + 80);
            assert.deepEqual(
              [
                (await page(job.recordId)).finished,
                (await page(job.recordId)).held,
              ],
              ['1', [{ currency: 'CAD', scale: 2, amount: '8000' }]],
            );
            await w.putIn(await w.finished(job.recordId, frame, '1'));
            assert.equal(Number((await w.held(frame))[1]), before + 160);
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
