// postgres-suite: postgres-327 (estimate 200 s)
/**
 * MAKE-STOCK-1: the design is rolled back while finished goods stand in stock.
 * The design before it has no Finish and no undo. What was finished stays in
 * stock at its cost, the cost that went into it is still guarded by the
 * ledger, and with the change made again the same finish is undone to the cent.
 */
import assert from 'node:assert/strict';
import test from 'node:test';
import {
  LINEAGE_INSTALL_VOLUME,
  withEphemeralPostgres,
} from '../helpers/postgres.js';
import {
  finishBase,
  finishChange,
  finishSteps,
  FINISHED,
  IDS,
} from '../helpers/finish-world.js';
import { partForRecordService } from '../helpers/part-for-record-world.js';

const EVEN = [{ difference: '0', first: null }];

test(
  'MAKE-STOCK-1: an older design keeps what was finished, and guards its cost',
  { timeout: 900_000 },
  async () => {
    await withEphemeralPostgres(
      'stock-finish-rollback',
      async ({ connection, pool }) => {
        const base = finishBase();
        const change = finishChange(base);
        const w = await finishSteps(
          await partForRecordService(
            base,
            change,
            'stock-finish-rollback',
            connection,
            pool,
          ),
          pool,
        );
        try {
          const set = await w.item('SET');
          const frame = await w.item('FRAME');
          await w.shelf([[set, '5', '80']]);
          const job = await w.making('Job 1', frame, '1', [[set, '1']]);
          await w.take(job.recordId);
          const bill = await w.outsideBill(job.recordId, '45');
          const finish = await w.finished(job.recordId, frame, '1');
          await w.putIn(finish);
          assert.deepEqual(await w.held(frame), ['1', '125.00']);
          const before = await w.ledger();

          assert.equal((await w.service.rollback()).status, 'rolledBack');
          assert.deepEqual(await w.held(frame), ['1', '125.00']);
          assert.deepEqual(await w.ledger(), before);
          assert.deepEqual(await w.reconciled(), EVEN);
          await assert.rejects(
            w.voidBill(bill),
            /stockFinish\.costInStock/u,
            'the cost in stock was given back under the older design',
          );
          // Without the design there is no such document: refused, not guessed.
          await assert.rejects(w.review(IDS.finish, finish));
          await assert.rejects(w.review(IDS.undoFinish, finish));

          await w.publish(change);
          assert.equal((await w.world.read(FINISHED, finish)).recordId, finish);
          await w.takeOut(await w.undone(finish, '1'));
          assert.deepEqual(await w.held(frame), ['0', '0.00']);
          const after = await w.ledger();
          assert.deepEqual([after[5000], after[6000]], ['80.00', '45.00']);
          await w.voidBill(bill);
          assert.equal((await w.ledger())[6000] ?? '0.00', '0.00');
          assert.deepEqual(await w.reconciled(), EVEN);
        } finally {
          await w.close();
        }
      },
      LINEAGE_INSTALL_VOLUME,
    );
  },
);
