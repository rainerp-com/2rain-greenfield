// postgres-suite: postgres-902 (estimate 120 s)
/**
 * BOOKS-IN-1, the way back on a later day: what a person reads before the yes is
 * what is done. Only an entry that stayed because its own month was closed goes
 * back on the day they name; one whose turn never came goes back on its own day,
 * and one that stayed for another reason is no part of it.
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';

import { repeatDayWords } from '../../packages/canonical-model/src/monthly-books.js';
import type { RequestRuntimeView } from '../../packages/runtime/src/request-runtime-view.js';
import {
  entriesPage,
  JOURNAL,
  withBooksIn,
  words,
} from '../helpers/books-in-world.js';
import { COMPANY } from '../agent/agent-world.js';
import { firstOf } from '../helpers/monthly-books-world.js';
import { workbook } from '../helpers/workbook.js';

const dayBefore = (day: string) =>
  new Date(Date.parse(day) - 86_400_000).toISOString().slice(0, 10);
const ENTRIES = 40;

test('a later day is for what a closed month held, and the page says which day', async (t) => {
  await withBooksIn('books-in-back', [entriesPage()], async (w) => {
    // The closed month, the month of all others, and the later day.
    const [shut, open, later] = [firstOf(-3), firstOf(-2), firstOf(-1)];
    const rows = Array.from({ length: ENTRIES }, (_, at) => {
      // The last ones are taken back first: 40 in the closed month, 39 is held.
      const day = at === ENTRIES - 1 ? shut : open;
      return [
        [String(at + 1), day, 'Rent', '6000', '10.00', ''],
        [String(at + 1), day, 'Rent', '1010', '', '10.00'],
      ];
    }).flat();
    const file = workbook([
      {
        name: 'Journal',
        rows: [
          ['Entry number', 'Date', 'Memo', 'Account', 'Debit', 'Credit'],
          ...rows,
        ],
      },
    ]);
    const read = await w.upload(JOURNAL, file, 'journal.xlsx');
    const cad = Object.fromEntries(
      [...read.html.matchAll(/name="(currency-\d+)"/gu)].map(([, name]) => [
        name!,
        'CAD',
      ]),
    );
    const page = await w.settle(
      JOURNAL,
      await w.postForm(JOURNAL, { ...w.columnsOf(read.html), ...cad }),
    );
    const done = await w.settle(
      JOURNAL,
      await w.pressJob(JOURNAL, page, 'begin'),
    );
    assert.match(words(done.html), /Saved: 40\. Not saved: 0\./u);
    const rent = async (through?: string) =>
      (await w.balances(COMPANY, through))['6000'];
    assert.equal(await rent(), '40000');
    // One of them says itself that it is reversed on a day to come, as its Post
    // writes it: it stays, and no closed month is why.
    await w.asOwner(
      `INSERT INTO platform.ledger_scheduled_reversals (tenant_id, environment_id, company_id, original_entry_id, currency_code, reverse_on, state)
       SELECT tenant_id, environment_id, company_id, entry_id, currency_code, $1, 'due' FROM platform.ledger_entries
        WHERE entry_kind = 'manual' AND accounting_date = $2 ORDER BY entry_number DESC LIMIT 1`,
      [firstOf(2), open],
    );
    await w.closeThrough(dayBefore(open));

    const asManager = <T>(run: (view: RequestRuntimeView) => Promise<T>) =>
      w.app.runtime.entry.run(
        { headers: { cookie: 'northstar-demo-actor=manager' } },
        run,
      );
    const bulkJobs = w.app.runtime.bulkJobs!;
    let stopped = '';
    let left = 0;
    await t.test('a job that was stopped in the middle', async () => {
      const undo = await w.postForm(JOURNAL, {
        importAction: 'takeBack',
        importId: done.jobId,
      });
      assert.match(words(undo.html), /on its own day/u);
      stopped = /name="jobId" value="([^"]+)"/u.exec(undo.html)![1]!;
      await asManager((view) =>
        bulkJobs.begin(view, COMPANY, stopped, randomUUID()),
      );
      await asManager((view) => bulkJobs.advance(view, COMPANY, stopped, 1));
      const job = await asManager((view) =>
        bulkJobs.turn(view, COMPANY, stopped, 'stop'),
      );
      // Those under way may still end.
      await new Promise((resolve) => setTimeout(resolve, 3_000));
      const now = await asManager((view) =>
        bulkJobs.look(view, COMPANY, stopped),
      );
      left = now.rest;
      assert.ok(left > 0, `nothing was left of ${String(job.total)}`);
      assert.equal(now.skipped, 2);
      assert.equal(await rent(dayBefore(open)), '1000', 'a closed month moved');
    });
    const undoOn = async (jobId: string, day: string) => {
      const at = await w.look(JOURNAL, jobId);
      assert.match(at.html, /data-import-another-day/u);
      assert.match(
        words(at.html),
        /anything else that is left is tried on its own day/u,
      );
      const asked = await w.postForm(JOURNAL, {
        importAction: 'job',
        jobId,
        key: randomUUID(),
        press: 'undoOn',
        day,
      });
      return { ...asked, text: words(asked.html) };
    };
    /** The review of a later day: one on that day, all else on their own. */
    const reads = (text: string, day: string, others: number) => {
      assert.match(
        text,
        new RegExp(
          `1 record of them stayed because the month was closed: The exact opposite of each is posted on ${repeatDayWords(day)}, because the month of its own day was closed when it was last tried\\. That month stays as it is`,
          'u',
        ),
        'the day does not stand on the page before the yes',
      );
      assert.match(
        text,
        new RegExp(
          `The other ${String(others)} records?: The exact opposite of each is posted, on its own day`,
          'u',
        ),
        'more goes on the later day than stayed because its month was closed',
      );
    };
    await t.test(
      'a day to come: it stays, with the reason, and another day can be named',
      async () => {
        // Nothing of it is pressed: the words alone say the day that was typed.
        const asked = await undoOn(stopped, firstOf(2));
        reads(asked.text, firstOf(2), left + 1);
      },
    );
    await t.test(
      'the untried ones go back on their own day, the closed one on the later',
      async () => {
        const asked = await undoOn(stopped, later);
        reads(asked.text, later, left + 1);
        const over = await w.settle(
          JOURNAL,
          await w.pressJob(JOURNAL, asked, 'begin'),
        );
        const text = words(over.html);
        assert.match(
          text,
          new RegExp(
            `Taken back: ${String(left + 1)}\\. Stay: 1\\. What stayed before because its month was closed goes back on ${repeatDayWords(later)}`,
            'u',
          ),
        );
        // It stays for a reason of its own, and no day is offered for that.
        assert.match(text, /says itself that it is reversed on/u);
        assert.doesNotMatch(over.html, /data-import-another-day/u);
        assert.equal(await rent(dayBefore(open)), '1000');
        assert.equal(
          await rent(dayBefore(later)),
          '2000',
          'an entry of an open month went back on the later day',
        );
        assert.equal(await rent(), '1000', 'the later day took too little');
      },
    );
    await t.test('what stayed can be tried again, on its own day', async () => {
      await w.closeThrough(null);
      const undo = await w.postForm(JOURNAL, {
        importAction: 'takeBack',
        importId: done.jobId,
      });
      assert.match(words(undo.html), /back: 1 record/u);
      assert.doesNotMatch(undo.html, /data-import-undo-later/u);
    });
  });
});
