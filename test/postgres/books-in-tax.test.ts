// postgres-suite: postgres-230 (estimate 60 s)
/**
 * BOOKS-IN-1: a list of entries for journals whose lines have a place for the
 * sales tax they are about. What names its tax is posted under it, and what does
 * not is told by its row, before the yes. Taxes and amounts are invented.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import { COMPANY } from '../agent/agent-world.js';
import {
  entriesPage,
  JOURNAL,
  withBooksIn,
  words,
} from '../helpers/books-in-world.js';
import { DRAFT, firstOf, NS } from '../helpers/monthly-books-world.js';
import { supplierTaxes, TAX_A } from '../helpers/supplier-tax-world.js';
import { workbook } from '../helpers/workbook.js';

const place = [{ kind: 'declareJournalTax', entity: DRAFT }];
const [TAX, USE] = ['tax', 'tax_use'].map(
  (name) => `${NS}:field.custom_bookkeeping_draft_line_${name}`,
);

test('a list whose rows name the sales tax they are about', async () => {
  await withBooksIn(
    'books-in-tax',
    [...place, entriesPage(place, {}, [TAX!, USE!])],
    async (w) => {
      const taxes = await supplierTaxes(w.pool, [
        w.tenantId,
        w.environmentId,
        COMPANY,
      ]);
      await taxes.account('2300', [TAX_A], 'tax_payable');
      const day = firstOf(-1);
      const pay = (n: string, tax: string, use: string, amount = '12.00') => [
        [n, day, 'To the tax office', '2300', amount, '', tax, use],
        [n, day, 'To the tax office', '1010', '', amount, '', ''],
      ];
      const read = await w.upload(
        JOURNAL,
        workbook([
          {
            name: 'Journal',
            rows: [
              [
                'Entry number',
                'Date',
                'Memo',
                'Account',
                'Debit',
                'Credit',
                'Tax',
                'Tax is',
              ],
              ...pay('1', 'Tax A', 'Payment'),
              ...pay('2', '', ''),
              ...pay('3', 'Tax Z', 'Payment'),
              // A tax on an account that is none.
              ['4', day, 'Rent', '6000', '5.00', '', 'Tax A', 'Payment'],
              ['4', day, 'Rent', '1010', '', '5.00', '', ''],
              ['5', day, 'Rent', '6000', '7.00', '', '', ''],
              ['5', day, 'Rent', '1010', '', '7.00', '', ''],
            ],
          },
        ]),
        'tax.xlsx',
      );
      const page = await w.settle(
        JOURNAL,
        await w.postForm(JOURNAL, {
          ...w.columnsOf(read.html),
          ...Object.fromEntries(
            [...read.html.matchAll(/name="(currency-\d+)"/gu)].map(
              ([, name]) => [name!, 'CAD'],
            ),
          ),
        }),
      );
      const text = words(page.html);
      assert.match(text, /New 2 records with 4 lines/u);
      assert.match(
        text,
        /Row 4: account 2300 is the account of a sales tax\. Say on this line which tax/u,
      );
      assert.match(
        text,
        /Row 6: account 2300 is not the account of the tax this line names/u,
      );
      assert.match(
        text,
        /Row 8: the line names a sales tax, and account 6000 is no tax account/u,
      );
      const done = await w.settle(
        JOURNAL,
        await w.pressJob(JOURNAL, page, 'begin'),
      );
      assert.match(words(done.html), /Saved: 2\./u);
      assert.deepEqual(await w.balances(), {
        '1010': '-1900',
        '2300': '1200',
        '6000': '700',
      });
      // Under the tax it names, as one that is typed.
      assert.deepEqual(
        await w.asOwner(
          "SELECT l.qualifier, l.side, l.amount::text AS amount FROM platform.ledger_lines l WHERE l.qualifier <> '' AND l.qualifier IS NOT NULL AND l.amount = 1200",
        ),
        [{ qualifier: TAX_A, side: 'D', amount: '1200' }],
      );
    },
  );
});
