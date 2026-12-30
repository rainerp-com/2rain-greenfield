// postgres-suite: postgres-864 (estimate 120 s)
/**
 * BOOKS-IN-1, part 1: a list of entries with their lines goes into the books in
 * one yes. The wrong ones are named with row and reason, the rest are posted, and
 * one press posts the exact opposite of each.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import {
  entriesPage,
  JOURNAL,
  withBooksIn,
  words,
} from '../helpers/books-in-world.js';
import { firstOf, NS } from '../helpers/monthly-books-world.js';
import { COMPANY } from '../agent/agent-world.js';
import { workbook, type Cell } from '../helpers/workbook.js';

const dayBefore = (day: string) =>
  new Date(Date.parse(day) - 86_400_000).toISOString().slice(0, 10);
const CAD = (html: string) =>
  Object.fromEntries(
    [...html.matchAll(/name="(currency-\d+)"/gu)].map(([, name]) => [
      name!,
      'CAD',
    ]),
  );

test('entries from a list are posted with their lines, and all of them go back', async (t) => {
  await withBooksIn('books-in-entries', [entriesPage()], async (w) => {
    const [first, second] = [firstOf(-2), firstOf(-1)];
    const day = (text: string): Cell => text;
    const file = workbook([
      {
        name: 'Journal',
        rows: [
          ['Entry number', 'Date', 'Memo', 'Account', 'Debit', 'Credit'],
          ['1', day(first), 'Rent', '6000', '350.00', '0.00'],
          ['1', day(first), 'Rent', '1010', '', '350.00'],
          ['2', day(second), 'Sales', '1010', '1,200.50', ''],
          ['2', day(second), 'Sales', '4000', '', '1,000.00'],
          ['2', day(second), 'Sales', '4000', '', '200.50'],
          ['3', day(second), 'Uneven', '6000', '10.00', ''],
          ['3', day(second), 'Uneven', '1010', '', '9.99'],
          ['4', day(second), 'No account', '6000', '5.00', ''],
          ['4', day(second), 'No account', '9999', '', '5.00'],
          ['5', day(second), 'Customers', '1100', '5.00', ''],
          ['5', day(second), 'Customers', '4000', '', '5.00'],
          ['6', day(second), 'Minus', '6000', '-5.00', ''],
          ['6', day(second), 'Minus', '1010', '', '-5.00'],
          ['7', day('2020-01-05'), 'Too early', '6000', '5.00', ''],
          ['7', day('2020-01-05'), 'Too early', '1010', '', '5.00'],
        ],
      },
    ]);
    let jobId = '';
    /** The list again, up to its review. */
    const checked = async () => {
      const read = await w.upload(JOURNAL, file, 'journal.xlsx');
      return w.settle(
        JOURNAL,
        await w.postForm(JOURNAL, {
          ...w.columnsOf(read.html),
          ...CAD(read.html),
        }),
      );
    };
    await t.test('all of it is checked, and nothing stands', async () => {
      const read = await w.upload(JOURNAL, file, 'journal.xlsx');
      const form = w.columnsOf(read.html);
      const page = await w.settle(
        JOURNAL,
        await w.postForm(JOURNAL, { ...form, ...CAD(read.html) }),
      );
      const text = words(page.html);

      assert.match(
        text,
        /7 Debit is 10\.00 CAD and credit is 9\.99 CAD: 0\.01 CAD of credit is missing/u,
      );
      assert.match(text, /Row 10: there is no account 9999/u);
      assert.match(text, /account 1100 is written by invoices/u);
      assert.match(text, /-5\.00 stands under Debit/u);
      assert.match(text, /The books start on/u);
      assert.match(text, /Debit 1,550\.50 CAD Credit 1,550\.50 CAD/u);
      assert.match(text, /nobody has them here: 9999/u);
      assert.equal(await w.entryCount(), 0);
      const done = await w.settle(
        JOURNAL,
        await w.pressJob(JOURNAL, page, 'begin'),
      );
      jobId = done.jobId;

      assert.deepEqual(await w.balances(), {
        '1010': '85050',
        '4000': '-120050',
        '6000': '35000',
      });
      assert.equal(await w.entryCount(), 2);
    });
    await t.test('the same list again brings nothing twice', async () => {
      const read = await w.upload(JOURNAL, file, 'journal.xlsx');
      const page = await w.settle(
        JOURNAL,
        await w.postForm(JOURNAL, {
          ...w.columnsOf(read.html),
          ...CAD(read.html),
        }),
      );
      assert.match(words(page.html), /In already, not added again 2 records/u);
      assert.doesNotMatch(page.html, /name="press" value="begin"/u);
    });
    await t.test('one press takes all of it back', async () => {
      const undo = await w.postForm(JOURNAL, {
        importAction: 'takeBack',
        importId: jobId,
      });

      const done = await w.settle(
        JOURNAL,
        await w.pressJob(JOURNAL, undo, 'begin'),
      );

      assert.deepEqual(await w.balances(), {
        '1010': '0',
        '4000': '0',
        '6000': '0',
      });
      assert.deepEqual(await w.balances(undefined, first), {
        '1010': '0',
        '6000': '0',
      });
      assert.equal(await w.entryCount(), 4, 'an entry was deleted');
    });
    await t.test('and the same list comes in anew', async () => {
      const read = await w.upload(JOURNAL, file, 'journal.xlsx');
      const page = await w.settle(
        JOURNAL,
        await w.postForm(JOURNAL, {
          ...w.columnsOf(read.html),
          ...CAD(read.html),
        }),
      );
      const done = await w.settle(
        JOURNAL,
        await w.pressJob(JOURNAL, page, 'begin'),
      );
      assert.match(words(done.html), /Saved: 2/u);
      assert.equal(await w.entryCount(), 6);
      assert.equal((await w.balances())['6000'], '35000');
    });
    await t.test(
      'one whose month was closed stays, and goes back on a day a person names',
      async () => {
        const start = await w.get(w.importPath(JOURNAL));
        const [importId] = [
          ...start.html.matchAll(/name="importId" value="([^"]+)"/gu),
        ].map(([, id]) => id!);
        assert.ok(importId, words(start.html));
        await w.closeThrough(dayBefore(second));
        const undo = await w.postForm(JOURNAL, {
          importAction: 'takeBack',
          importId,
        });
        const done = await w.settle(
          JOURNAL,
          await w.pressJob(JOURNAL, undo, 'begin'),
        );
        assert.match(words(done.html), /Taken back: 1\. Stay: 1\./u);
        assert.match(words(done.html), /The books are closed through/u);
        assert.equal((await w.balances())['6000'], '35000');
        const later = await w.postForm(JOURNAL, {
          importAction: 'job',
          jobId: /name="jobId" value="([^"]+)"/u.exec(done.html)![1]!,
          key: /name="key" value="([^"]+)"/u.exec(done.html)![1]!,
          press: 'undoOn',
          day: second,
        });
        assert.match(words(later.html), /back: 1 record/u);
        await w.settle(JOURNAL, await w.pressJob(JOURNAL, later, 'begin'));
        assert.equal((await w.balances())['6000'], '0');
        assert.equal(
          (await w.balances(undefined, first))['6000'],
          '35000',
          'a closed month changed',
        );
        await w.closeThrough(null);
      },
    );
    await t.test('two presses at one moment post it once', async () => {
      const page = await checked();
      const was = await w.entryCount();
      const both = await Promise.all([
        w.pressJob(JOURNAL, page, 'begin'),
        w.pressJob(JOURNAL, page, 'begin'),
      ]);
      for (const one of both) await w.settle(JOURNAL, one);
      assert.equal(await w.entryCount(), was + 2);
      assert.equal((await w.balances())['6000'], '35000');
    });
    await t.test(
      'one that somebody turned back by hand counts as gone',
      async () => {
        const [rent] = await w.asOwner<{ id: string }>(
          `SELECT x.record_id AS id FROM platform.ledger_entries x WHERE x.entry_kind = 'manual' AND x.accounting_date = $1
            AND NOT EXISTS (SELECT FROM platform.ledger_entries r WHERE r.reverses_entry_id = x.entry_id)`,
          [first],
        );
        const day = first;
        const at = await w.asOwner<{ digest: string }>(
          'SELECT digest FROM north_star_internal.ledger_turn_back_plan($1,$2,$3,$4::date)',
          [COMPANY, `${NS}:entity.${JOURNAL}`, rent!.id, day],
        );
        const done = await w.world.invoke('bookkeeping_draft_post', {
          recordId: rent!.id,
          expectedRevision: 3,
          arguments: { reversalDigest: at[0]!.digest, reverseOn: day },
        } as never);
        assert.equal(done.outcome, 'succeeded', JSON.stringify(done));
        const page = await checked();
        assert.match(words(page.html), /New 1 record with 2 lines/u);
        assert.match(words(page.html), /In already, not added again 1 record/u);
      },
    );
    await t.test(
      'a month that is closed after the check is not posted',
      async () => {
        const page = await checked();
        await w.closeThrough(dayBefore(second));
        const was = await w.entryCount();
        const done = await w.settle(
          JOURNAL,
          await w.pressJob(JOURNAL, page, 'begin'),
        );
        assert.match(words(done.html), /Not saved: 7/u);
        assert.equal(await w.entryCount(), was);
        await w.closeThrough(null);
      },
    );
  });
});
