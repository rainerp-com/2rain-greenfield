// postgres-suite: postgres-903 (estimate 100 s)
/**
 * BOOKS-IN-1: the same block on a kind of paper a company made this morning,
 * which no line of the program names: lines from a list, each paper issued with
 * them, and voided when the list is taken back. Who may not post brings nothing
 * in, and a second company sees nothing.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import { COMPANY } from '../agent/agent-world.js';
import { asDrafted } from '../helpers/as-drafted.js';
import { booksGaps } from '../helpers/books-gaps-world.js';
import {
  entriesPage,
  JOURNAL,
  withBooksIn,
  words,
} from '../helpers/books-in-world.js';
import { ledgerFileWorld } from '../helpers/ledger-file-world.js';
import {
  BILL_TYPE,
  booksAuthored,
  firstOf,
  NS,
  supplierTypes,
} from '../helpers/monthly-books-world.js';
import { workbook } from '../helpers/workbook.js';

const BILL = 'custom_office_bill';
const f = (name: string) => `${NS}:field.${BILL}_${name}`;
const billPage = () =>
  asDrafted(booksAuthored([supplierTypes()]), {
    kind: 'declareFileImport',
    entity: BILL_TYPE,
    take: true,
    step: `${NS}:operation.${BILL}_action_issue`,
    same: [f('name')],
    ifSame: 'refuse',
    lineType: `${BILL_TYPE}_lines`,
  });
const said = (html: string) =>
  Object.fromEntries(
    [...html.matchAll(/name="(currency-\d+)"/gu)].map(([, name]) => [
      name!,
      'CAD',
    ]),
  );

test('papers of a type a company made come in with their lines and are issued', async (t) => {
  await withBooksIn(
    'books-in-papers',
    [supplierTypes(), billPage(), entriesPage([supplierTypes(), billPage()])],
    async (w) => {
      const day = firstOf(-1);
      await w.supplier('Quill & Sons');
      const file = workbook([
        {
          name: 'Bills',
          rows: [
            ['Name', 'Supplier', 'Document date', 'Currency', 'Lines: Amount'],
            ['Paper', 'Quill & Sons', day, 'CAD', '120.00'],
            ['Paper', 'Quill & Sons', day, 'CAD', '30.50'],
            ['Ink', 'Quill & Sons', day, 'CAD', '49.50'],
            ['Nibs', 'Nobody', day, 'CAD', '10.00'],
          ],
        },
      ]);
      const checked = async () => {
        const read = await w.upload(BILL, file, 'bills.xlsx');
        return w.settle(
          BILL,
          await w.postForm(BILL, {
            ...w.columnsOf(read.html),
            ...said(read.html),
          }),
        );
      };
      let jobId = '';
      await t.test('each is issued with its lines, once', async () => {
        const page = await checked();
        const text = words(page.html);
        assert.match(text, /New 2 records with 3 lines/u);
        assert.match(text, /Nobody/u);
        assert.equal(await w.entryCount(), 0);
        const done = await w.settle(
          BILL,
          await w.pressJob(BILL, page, 'begin'),
        );
        jobId = done.jobId;
        assert.match(words(done.html), /Saved: 2/u);
        assert.equal((await w.balances())['2000'], '-20000');
        assert.match(
          words((await checked()).html),
          /In already, not added again 2 records/u,
        );
      });
      await t.test('taken back they are void, not archived', async () => {
        const undo = await w.postForm(BILL, {
          importAction: 'takeBack',
          importId: jobId,
        });
        assert.doesNotMatch(words(undo.html), /archived/u);
        const done = await w.settle(
          BILL,
          await w.pressJob(BILL, undo, 'begin'),
        );
        assert.match(words(done.html), /Taken back: 2\. Stay: 0\./u);
        assert.equal((await w.balances())['2000'], '0');
        assert.equal(await w.entryCount(), 4);
        const again = await w.settle(
          BILL,
          await w.pressJob(BILL, await checked(), 'begin'),
        );
        assert.match(words(again.html), /Saved: 2/u);
        assert.equal((await w.balances())['2000'], '-20000');
      });
      await t.test(
        'what it would post changed since it was read: nothing is posted',
        async () => {
          const other = workbook([
            {
              name: 'Bills',
              rows: [
                [
                  'Name',
                  'Supplier',
                  'Document date',
                  'Currency',
                  'Lines: Amount',
                ],
                ['Desks', 'Quill & Sons', day, 'CAD', '75.00'],
              ],
            },
          ]);
          const read = await w.upload(BILL, other, 'desks.xlsx');
          const page = await w.settle(
            BILL,
            await w.postForm(BILL, {
              ...w.columnsOf(read.html),
              ...said(read.html),
            }),
          );
          assert.match(words(page.html), /New 1 record with 1 line/u);
          await w.asOwner(
            "SELECT north_star_internal.ledger_put_account($1,$2,'2000','northstar.ledger:role.payable','Owed to others',true)",
            [COMPANY, w.accounts.get(`${COMPANY} 2000`)],
          );
          const was = await w.entryCount();
          const done = await w.settle(
            BILL,
            await w.pressJob(BILL, page, 'begin'),
          );
          assert.equal(await w.entryCount(), was, 'another entry was posted');
          assert.match(words(done.html), /came out differently/u);
        },
      );
      await t.test(
        'without the right to post nothing comes in, and another company has its own',
        async () => {
          const g = booksGaps(w);
          const other = await (
            await ledgerFileWorld(w)
          ).company('SHED', 'Tool Shed');
          const entries = workbook([
            {
              name: 'Journal',
              rows: [
                ['Entry number', 'Date', 'Memo', 'Account', 'Debit', 'Credit'],
                ['1', day, 'Rent', '6000', '20.00', ''],
                ['1', day, 'Rent', '1010', '', '20.00'],
              ],
            },
          ]);
          const POST = 'northstar.ledger:permission.journal_post';
          await g.holds('buyer', COMPANY);
          const bring = async (
            actor: 'buyer' | 'manager',
            company?: string,
          ) => {
            const how = { actor, ...(company && { company }) };
            const read = await w.upload(JOURNAL, entries, 'one.xlsx', how);
            if (read.status !== 200) return read;
            return w.settle(
              JOURNAL,
              await w.postForm(
                JOURNAL,
                { ...w.columnsOf(read.html), ...said(read.html) },
                how,
              ),
              how,
            );
          };
          const page = await bring('buyer');
          assert.match(words(page.html), /New 1 record/u);
          const was = await w.entryCount();
          // The right goes between the check and the yes.
          await g.holds('buyer', COMPANY, [POST]);
          const late = await w
            .pressJob(JOURNAL, page, 'begin', { actor: 'buyer' })
            .then((one) => w.settle(JOURNAL, one, { actor: 'buyer' }));
          assert.doesNotMatch(words(late.html), /Saved: 1/u);
          assert.equal(await w.entryCount(), was, 'posted without the right');
          // The same list is another entry in another company.
          const theirs = await bring('manager', other);
          await w.settle(
            JOURNAL,
            await w.pressJob(JOURNAL, theirs, 'begin', { company: other }),
            { company: other },
          );
          assert.equal(await w.entryCount(other), 1);
          assert.equal(await w.entryCount(), was);
          const own = await w.get(w.importPath(JOURNAL));
          assert.doesNotMatch(own.html, /one\.xlsx.*importId/u);
        },
      );
    },
  );
});
