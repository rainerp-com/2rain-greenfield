// postgres-suite: postgres-859 (estimate 45 s)
/**
 * BOOKS-PARTS-1 on PostgreSQL: the acts of the books as ordinary buttons, on a
 * record type no line of the program knows. An account is put and a bank
 * statement started from there, in the company the person says, once for each
 * form, and what the books refuse is told in words.
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';

import { COMPANY } from '../agent/agent-world.js';
import {
  bookButton,
  booksGaps,
  LOG,
  logType,
} from '../helpers/books-gaps-world.js';
import { ledgerFileWorld } from '../helpers/ledger-file-world.js';
import { firstOf, withMonthlyBooks } from '../helpers/monthly-books-world.js';

test(
  'acts of the books stand on the page of a made-up record type',
  { timeout: 600_000 },
  async (t) => {
    const put = bookButton([logType], LOG, 'putAccount', 'New account');
    const start = bookButton(
      [logType, put.button],
      LOG,
      'startReconciliation',
      'Read a statement',
    );
    await withMonthlyBooks(
      'books-parts',
      [logType, put.button, start.button],
      async (w) => {
        const g = booksGaps(w);
        const f = await ledgerFileWorld(w);
        const record = await g.log('Quiet water');
        const day = firstOf(-1);
        const accounts = async (code: string) =>
          (
            await w.asOwner(
              'SELECT count(*)::int AS n FROM platform.ledger_accounts WHERE account_code=$1 AND company_id=$2',
              [code, COMPANY],
            )
          )[0] as { n: number };

        await t.test('an account, once for one form', async () => {
          const at = (more = {}) => g.at(LOG, record, put.actionId, more);
          const form = await at().open();
          assert.equal(form.status, 200, form.text.slice(0, 600));
          assert.match(form.text, /Company/u);
          const asked = {
            company: COMPANY,
            code: '6190',
            kind: 'expense',
            label: 'Moorings',
            active: 'yes',
            expectedLabel: '',
            expectedActive: '',
          };
          const review = await at().review(asked);
          assert.equal(review.status, 200, review.text.slice(0, 800));
          assert.match(review.text, /Moorings/u);
          assert.equal((await accounts('6190')).n, 0, 'the review wrote');
          const key = randomUUID();
          const done = await at().yes(review, key);
          assert.match(done.text, /Done/u, done.text.slice(0, 600));
          const again = await at().yes(review, key);
          assert.match(again.text, /done already/u);
          assert.equal((await accounts('6190')).n, 1);
          // A number that is in use is never a second account: the review says
          // which one it changes, before the yes.
          const twice = await at().review({ ...asked, label: 'Piers' });
          assert.match(twice.text, /“6190 Moorings” is there already/u);
          // Another kind than it has is refused in words.
          const other = await at().yes(
            await at().review({ ...asked, kind: 'revenue' }),
          );
          assert.notEqual(other.status, 200);
          assert.doesNotMatch(other.text, /ledger\.[a-zA-Z]/u);
          assert.equal((await accounts('6190')).n, 1);
        });

        await t.test('a button gives nobody a right', async () => {
          const PUT = 'northstar.app:permission.bookkeeping_account_put';
          const BANK = 'northstar.app:permission.bookkeeping_bank_reconcile';
          const page = () =>
            w.visit(w.recordUrl(LOG, record), undefined, 'buyer');
          const asked = {
            company: COMPANY,
            code: '6191',
            kind: 'expense',
            label: 'Ropes',
            active: 'yes',
          };
          // Who may not open the company's own record has no act on it.
          await g.holds('buyer', COMPANY);
          const scoped = (await page()).text;
          assert.match(scoped, /Quiet water/u);
          assert.doesNotMatch(scoped, /New account/u);
          await g.holds('buyer', null);
          assert.match((await page()).text, /New account.*Read a statement/su);
          const held = await g
            .at(LOG, record, put.actionId, { actor: 'buyer' })
            .review(asked);
          assert.equal(held.status, 200, held.text.slice(0, 500));
          await g.holds('buyer', null, [PUT, BANK]);
          const without = (await page()).text;
          assert.match(without, /Quiet water/u);
          assert.doesNotMatch(without, /New account|Read a statement/u);
          const at = g.at(LOG, record, put.actionId, { actor: 'buyer' });
          for (const refused of [
            await at.open(),
            await at.review(asked),
            await at.yes(held),
          ])
            assert.match(refused.text, /do not have the right/u);
          assert.equal((await accounts('6191')).n, 0);
        });

        await t.test('a bank statement is started from there', async () => {
          await f.write(COMPANY, day, [
            ['1010', 'D', 100_000],
            ['3000', 'C', 100_000],
          ]);
          const at = () => g.at(LOG, record, start.actionId, {});
          const asked = {
            company: COMPANY,
            bankAccountId: '1010',
            currency: 'CAD',
            periodStart: day,
            periodEnd: day,
            openingBalance: '0',
            closingBalance: '1000.00',
            statementCsv: `Date,Amount,Description\n${day},1000.00,First money\n`,
          };
          const review = await at().review(asked);
          assert.equal(review.status, 200, review.text.slice(0, 800));
          const done = await at().yes(review);
          assert.match(done.text, /Done/u, done.text.slice(0, 600));
          const open = await w.asOwner(
            'SELECT count(*)::int AS n FROM platform.bank_reconciliations WHERE company_id=$1',
            [COMPANY],
          );
          assert.equal((open[0] as { n: number }).n, 1);
        });
      },
    );
  },
);
