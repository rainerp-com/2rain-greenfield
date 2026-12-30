// postgres-suite: postgres-903 (estimate 90 s)
/**
 * BOOKS-IN-1: two exports pasted one under the other, and both hold the same
 * entry. Nobody but the person can say whether its rows are one entry or were
 * written twice, so they are asked, and without an answer it stays out.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import {
  entriesPage,
  JOURNAL,
  withBooksIn,
  words,
} from '../helpers/books-in-world.js';
import { firstOf } from '../helpers/monthly-books-world.js';
import { workbook } from '../helpers/workbook.js';

test('an entry that stands twice in one file is asked about', async (t) => {
  await withBooksIn('books-in-twice', [entriesPage()], async (w) => {
    const day = firstOf(-1);
    const both = (n: string, memo: string, amount: string) => [
      [n, day, memo, '6000', amount, ''],
      [n, day, memo, '1010', '', amount],
    ];
    const file = workbook([
      {
        name: 'Journal',
        rows: [
          ['Entry number', 'Date', 'Memo', 'Account', 'Debit', 'Credit'],
          ...both('17', 'Rent', '350.00'),
          // Its rows stand apart and belong together: 100.00 and 40.00.
          ['18', day, 'Split', '6000', '100.00', ''],
          ...both('19', 'Alone', '7.00'),
          ['18', day, 'Split', '6100', '40.00', ''],
          ['18', day, 'Split', '1010', '', '140.00'],
          // Two equal lines in one entry can be right.
          ['20', day, 'Halves', '6000', '50.00', ''],
          ['20', day, 'Halves', '6000', '50.00', ''],
          ['20', day, 'Halves', '1010', '', '100.00'],
          ...both('17', 'Rent', '350.00'),
        ],
      },
    ]);
    const cad = (html: string) =>
      Object.fromEntries(
        [...html.matchAll(/name="(currency-\d+)"/gu)].map(([, name]) => [
          name!,
          'CAD',
        ]),
      );
    const asked = async () => {
      const read = await w.upload(JOURNAL, file, 'both.xlsx');
      return w.settle(
        JOURNAL,
        await w.postForm(JOURNAL, {
          ...w.columnsOf(read.html),
          ...cad(read.html),
        }),
      );
    };
    const answered = async (more: Record<string, string>) => {
      const page = await asked();
      return w.settle(
        JOURNAL,
        await w.postForm(JOURNAL, {
          ...w.columnsOf(page.html),
          ...cad(page.html),
          ...more,
        }),
      );
    };
    await t.test(
      'it is named with its rows before anything is checked',
      async () => {
        const page = await asked();
        const text = words(page.html);
        assert.match(page.html, /data-import-apart/u, 'nobody was asked');
        assert.match(text, /3 records may be there twice/u);
        assert.match(text, /17, \S+ 2, 3, 12, 13 Some rows are the same/u);
        assert.match(text, /18, \S+ 4, 7, 8 The rows stand apart/u);
        assert.match(text, /20, \S+ 9, 10, 11 Some rows are the same/u);
        assert.equal(await w.entryCount(), 0);
      },
    );
    await t.test('without an answer they stay out, and are named', async () => {
      const page = await answered({});
      const text = words(page.html);
      assert.match(text, /New 1 record with 2 lines/u);
      assert.match(
        text,
        /Rows 2, 3, 12, 13 have the same Entry number and Date and some of them are the same\. Nobody said whether they are one record or it was written twice, so it stays out/u,
      );
      assert.match(
        text,
        /Rows 4, 7, 8 have the same .+? do not stand together/u,
      );
    });
    await t.test('rows that count as one record are said', async () => {
      const page = await answered({ 'joined-2': 'one' });
      const text = words(page.html);
      assert.match(
        text,
        /Rows 2, 3, 12 and 13 count as one record\./u,
        'the page does not say which rows were joined',
      );
      // Entry 17 is 700.00 so, and Alone 7.00.
      assert.match(text, /Debit 707\.00 CAD Credit 707\.00 CAD/u);
    });
    await t.test(
      'an answer is for the records that were asked about',
      async () => {
        const page = await asked();
        const said = { ...w.columnsOf(page.html), ...cad(page.html) };
        const [first, account] = ['column-1', 'column-4'].map(
          (at) => said[at]!,
        );
        // The account names the entry now, so other rows belong together.
        const now = await w.settle(
          JOURNAL,
          await w.postForm(JOURNAL, {
            ...said,
            joined: 'one',
            'column-1': account!,
            'column-4': first!,
            // It differs within an account, and would be a fault of its own.
            'column-3': 'ignore',
          }),
        );
        assert.match(
          now.html,
          /data-import-apart/u,
          'an answer about other records was taken for these',
        );
        assert.match(words(now.html), /1010, \S+ 3, 6, 8, 11, 13/u);
      },
    );
    await t.test(
      'one answer for all, and another for two of them',
      async () => {
        const page = await answered({
          joined: 'twice',
          'joined-4': 'one',
          'joined-9': 'one',
        });
        const text = words(page.html);
        assert.match(text, /New 4 records with 10 lines/u);
        assert.match(text, /Debit 597\.00 CAD Credit 597\.00 CAD/u);
        assert.match(
          text,
          /row 12, the same as row 2; row 13, the same as row 3/u,
        );
        const done = await w.settle(
          JOURNAL,
          await w.pressJob(JOURNAL, page, 'begin'),
        );
        assert.match(words(done.html), /Saved: 4\./u);
        assert.deepEqual(
          await w.balances(),
          { '1010': '-59700', '6000': '55700', '6100': '4000' },
          'the entry that stands twice was posted with double the amount',
        );
        assert.equal(await w.entryCount(), 4);
      },
    );
    await t.test(
      'the same file again brings nothing, whatever is said',
      async () => {
        const page = await answered({
          joined: 'twice',
          'joined-4': 'one',
          'joined-9': 'one',
        });
        assert.match(
          words(page.html),
          /In already, not added again 4 records/u,
        );
        // Another word about the same rows makes no second entry of it either.
        const other = words((await answered({ joined: 'one' })).html);
        assert.match(other, /New 0 records/u);
        assert.match(other, /This was made already, from other values/u);
        assert.equal(await w.entryCount(), 4);
      },
    );
  });
});
