// postgres-suite: postgres-354 (estimate 200 s)
/**
 * MAKE-STOCK-1: a supplier gives a part of an outside job back. Before the
 * finish it lowers what the goods cost. Once the cost is in stock no credit
 * takes it from the job a second time, in part or whole; after the finish is
 * undone it is accepted, and the next finish is cheaper by it. The customer's
 * invoice for the job is no cost.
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
  finishWorld,
  IDS,
} from '../helpers/finish-world.js';
import {
  JOB_INVOICE,
  OUTSIDE_CREDIT,
  withCreditAndInvoice,
} from '../helpers/part-for-record-books.js';
import { changed } from '../helpers/part-for-record-designs.js';

const EVEN = [{ difference: '0', first: null }];

test(
  'MAKE-STOCK-1: a supplier gives a part of the cost back',
  { timeout: 900_000 },
  async () => {
    await withEphemeralPostgres(
      'stock-finish-credit',
      async ({ connection, pool }) => {
        const base = withCreditAndInvoice(finishBase());
        const w = await finishWorld(
          'stock-finish-credit',
          connection,
          pool,
          changed(base, finishChange(base)),
        );
        try {
          const set = await w.item('SET');
          const frame = await w.item('FRAME');
          await w.shelf([[set, '5', '80']]);
          const job = await w.making('Job 1', frame, '1', [[set, '1']]);
          await w.take(job.recordId);
          await w.outsideBill(job.recordId, '45');
          const credit = (amount: string) =>
            w.drafted(
              OUTSIDE_CREDIT,
              { item: 'Back' },
              { job: job.recordId },
              amount,
            );
          const issue = `northstar.app:operation.${OUTSIDE_CREDIT}_action_issue`;
          await w.posted(issue, await credit('5'));
          await w.issue(
            JOB_INVOICE,
            { item: 'Frame' },
            { job: job.recordId },
            '300',
          );
          const finish = await w.finished(job.recordId, frame, '1');
          await w.putIn(finish);
          assert.deepEqual(await w.held(frame), ['1', '120.00']);
          const books = await w.ledger();
          assert.deepEqual([books[5000], books[6000]], ['0.00', '0.00']);

          const late = await credit('10');
          await assert.rejects(
            w.posted(issue, late),
            /already in stock|costInStock/u,
          );
          assert.deepEqual(
            await w.ledger(),
            books,
            'a credit was counted twice',
          );

          await w.takeOut(await w.undone(finish, '1'));
          await w.posted(issue, late);
          const again = await w.finished(job.recordId, frame, '1');
          assert.match(
            (await w.review(IDS.finish, again)).summary,
            /at CAD 110\.00\./u,
          );
          await w.putIn(again);
          assert.deepEqual(await w.held(frame), ['1', '110.00']);
          assert.deepEqual(await w.reconciled(), EVEN);
        } finally {
          await w.runtime.close();
        }
      },
      LINEAGE_INSTALL_VOLUME,
    );
  },
);
