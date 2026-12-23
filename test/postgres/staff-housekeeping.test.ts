// postgres-suite: postgres-163 (estimate 50 s)
import assert from 'node:assert/strict';
import test from 'node:test';
import { staffBooksForm } from '../helpers/staff-books-form.js';
import { withStaffBrowser } from '../helpers/staff-browser-fixture.js';
import { planningSession } from '../helpers/staff-planning-session.js';
import {
  CLOSE_BOOKS,
  reversingJournalInitial,
  reversingJournals,
} from '../helpers/staff-reversing-journal.js';
import { startStaffWorkerProcess } from '../helpers/staff-worker-process.js';

// SIGNIN-CARE-1: the deployed staff worker, as its own process. It does no
// housekeeping of its own accord; named, it reverses a journal on its day.
test('the staff worker reverses a journal only when its deployment names it', async (t) => {
  await withStaffBrowser(
    async (f) => {
      const { handle, actor } = await planningSession(f);
      const books = await reversingJournals(f, handle, actor.principalId);
      await books.books('2026-01-01');
      const unit = await books.unit('Unit 17');
      const draft = await books.post('2026-01-10', '2026-01-31', unit);
      const later = await books.post('2026-01-12', '2099-01-31', unit);
      const [original] = await books.stored(draft);
      assert.ok(original);
      const passes = (output: string) =>
        output.split('{"decisions":').length - 1;

      await t.test('absent: nothing runs, as before this packet', async () => {
        const worker = startStaffWorkerProcess(f);
        await worker.until(
          () => Promise.resolve(passes(worker.output()) >= 4),
          'the worker made no passes',
        );
        await worker.stop();
        assert.deepEqual(
          await books.stored(draft),
          [original],
          'a worker nobody told to do so posted to the books',
        );
        assert.doesNotMatch(worker.output(), /HOUSEKEEPING/u);
        const connected = await f.pool.query(
          "SELECT FROM platform.ledger_scheduled_reversals WHERE state <> 'due' OR attempts <> 0",
        );
        assert.equal(connected.rowCount, 0);
      });

      await t.test(
        'a wrong name stops the worker, with the names it takes',
        async () => {
          const worker = startStaffWorkerProcess(f, 1, {
            STAFF_WORKER_HOUSEKEEPING: 'reversal',
          });
          const deadline = Date.now() + 30_000;
          while (
            !worker.output().includes('STAFF_SERVICE_EXITED') &&
            Date.now() < deadline
          )
            await new Promise((resolve) => setTimeout(resolve, 200));
          await worker.stop();
          assert.match(worker.output(), /STAFF_SERVICE_EXITED/u);
          assert.equal(passes(worker.output()), 0);
        },
      );

      await t.test(
        'named: the exact mirror once, on its day, and the month closes',
        async () => {
          const named = { STAFF_WORKER_HOUSEKEEPING: 'reversals' };
          const second = await books.post('2026-01-15', '2026-01-31', unit);
          const worker = startStaffWorkerProcess(f, 1, named);
          await worker.until(
            async () => (await books.stored(second)).length > 1,
            'the due reversal was not posted',
          );
          await worker.stop();
          assert.match(
            worker.output(),
            /STAFF_HOUSEKEEPING \{"reversals":\d\}/u,
          );
          const again = startStaffWorkerProcess(f, 1, named);
          await again.until(
            () => Promise.resolve(passes(again.output()) >= 3),
            'the second worker made no passes',
          );
          await again.stop();
          assert.deepEqual(await books.stored(draft), [
            original,
            {
              kind: 'reversal',
              day: '2026-01-31',
              lines: original.lines.map((line) =>
                line.replace(/ ([DC]) /u, (_, side) =>
                  side === 'D' ? ' C ' : ' D ',
                ),
              ),
            },
          ]);
          assert.equal((await books.stored(second)).length, 2);
          assert.equal((await books.stored(later)).length, 1);
          const { confirmed } = await staffBooksForm(f, handle).run(
            f.company,
            CLOSE_BOOKS,
            { date: '2026-01-31', prior: '', acknowledged: '' },
          );
          assert.doesNotMatch(confirmed.html, /data-close-stopped/u);
          assert.equal(await books.closedThrough(), '2026-01-31');
        },
      );
    },
    { drafts: true, initial: reversingJournalInitial() },
  );
});
