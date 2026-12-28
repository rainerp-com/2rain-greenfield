// postgres-suite: postgres-800 (estimate 110 s)
/**
 * BOOKS-GAPS-1, point 1 on PostgreSQL: a posted journal turned back by a button
 * its company put on the journal's page. Rent of 350.00 posted twice: one of
 * the two goes, and 350.00 of rent is left. Once, on a day in an open month,
 * by two people at one moment, and never by who may not post a journal.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import { COMPANY } from '../agent/agent-world.js';
import { bookButton, booksGaps, cellsOf } from '../helpers/books-gaps-world.js';
import { ledgerFileWorld } from '../helpers/ledger-file-world.js';
import {
  firstOf,
  NS,
  today,
  withMonthlyBooks,
} from '../helpers/monthly-books-world.js';

const JOURNAL = 'bookkeeping_draft';
const RENT = [
  ['6000', 'D', '350'],
  ['1010', 'C', '350'],
] as const;
const dayBefore = (day: string) =>
  new Date(Date.parse(day) - 86_400_000).toISOString().slice(0, 10);

test(
  'a posted journal is turned back on a day a person names, once',
  { timeout: 600_000 },
  async (t) => {
    const { button, actionId } = bookButton(
      [],
      JOURNAL,
      'turnBack',
      'Take this journal back',
      'Yes, post the opposite',
    );
    await withMonthlyBooks('books-gaps-journals', [button], async (w) => {
      const g = booksGaps(w);
      const [month, last, now] = [firstOf(-2), firstOf(-1), today()];
      const draft = await w.journal(last, 'Not posted', RENT);
      const twice = await g.posted(month, 'Rent', RENT);
      const kept = await g.posted(month, 'Rent again', RENT);
      const at = (id: string, more = {}) => g.at(JOURNAL, id, actionId, more);
      const page = async (id: string, actor = 'manager') =>
        (await w.visit(w.recordUrl(JOURNAL, id), undefined, actor)).text;

      await t.test(
        'the opposite is read before the yes, and posted',
        async () => {
          assert.match(await page(twice), /Take this journal back/u);
          assert.doesNotMatch(
            await page(draft),
            /Take this journal back/u,
            'a draft has nothing to turn back',
          );
          const form = await at(twice).open();
          assert.match(form.text, /Journal entry 1 is dated/u);
          const review = await at(twice).review({ day: last });
          assert.equal(review.status, 200, review.text.slice(0, 600));
          assert.deepEqual(
            cellsOf(review.html).slice(-2),
            [
              ['6000 Rent', '', '350.00'],
              ['1010 Bank', '350.00', ''],
            ],
            'the opposite is not on the review',
          );
          assert.match(review.text, /It posts to the books\./u);
          assert.equal((await g.entries()).length, 2, 'the review posted');
          const done = await at(twice).yes(review);
          assert.match(
            done.text,
            new RegExp(
              `Journal entry 1 was turned back on ${last} by journal entry 3`,
              'u',
            ),
          );
          assert.deepEqual(await g.entries(), [
            `1 ${month} manual 6000D35000 1010C35000`,
            `2 ${month} manual 6000D35000 1010C35000`,
            `3 ${last} reversal takes back 1 6000C35000 1010D35000`,
          ]);
          assert.deepEqual(await w.books(), {
            '1010': '-35000',
            '6000': '35000',
          });
          // Its page names the other entry, and offers nothing more.
          const after = await page(twice);
          assert.match(after, /was reversed on [\d-]+ by journal entry 3/u);
          assert.doesNotMatch(after, /Take this journal back/u);
          // The same form again says what it did; a new look says it happens once.
          await at(twice).yes(review);
          const again = await at(twice).review({ day: now });
          assert.match(again.text, /That happens once\./u);
          assert.equal((await g.entries()).length, 3);
        },
      );

      await t.test('only on a day in an open month, up to today', async () => {
        await w.closeThrough(dayBefore(last));
        const closed = await at(kept).review({ day: month });
        assert.equal(closed.status, 422);
        assert.match(closed.text, /The books are closed through/u);
        const early = await at(kept).review({ day: dayBefore(month) });
        assert.equal(early.status, 422);
        const later = await at(kept).review({ day: firstOf(1) });
        assert.match(later.text, /Name that day or an earlier one/u);
        // The month is closed between the review and the yes.
        const review = await at(kept).review({ day: last });
        assert.equal(review.status, 200, review.text.slice(0, 400));
        await w.closeThrough(dayBefore(firstOf(0)));
        const late = await at(kept).yes(review);
        assert.notEqual(late.status, 200);
        assert.equal(
          (await g.entries()).length,
          3,
          'a journal was turned back in a closed month',
        );
        await w.closeThrough(null);
        const before = await at(kept).review({ day: dayBefore(month) });
        assert.match(before.text, /cannot be turned back before that day/u);
      });

      await t.test('two people at one moment turn it back once', async () => {
        const [one, two] = [
          await at(kept).review({ day: last }),
          await at(kept).review({ day: now }),
        ];
        const both = await Promise.all([at(kept).yes(one), at(kept).yes(two)]);
        assert.equal(
          both.filter(
            ({ text }) =>
              /was turned back on/u.test(text) &&
              !/That happens once/u.test(text),
          ).length,
          1,
          both.map(({ text }) => text.slice(0, 300)).join('\n'),
        );
        assert.equal((await g.entries()).length, 4, 'it was turned back twice');
        assert.deepEqual(await w.books(), { '1010': '0', '6000': '0' });
      });

      await t.test('a journal that names its own day keeps to it', async () => {
        const named = await g.posted(last, 'Accrual', RENT);
        // As its Post writes it for a journal with "Reverse on" (0154).
        await w.asOwner(
          `INSERT INTO platform.ledger_scheduled_reversals (tenant_id, environment_id, company_id, original_entry_id, currency_code, reverse_on, state)
           SELECT tenant_id, environment_id, company_id, entry_id, currency_code, $2, 'due' FROM platform.ledger_entries WHERE record_id = $1`,
          [named, firstOf(2)],
        );
        const review = await at(named).review({ day: now });
        assert.equal(review.status, 422);
        assert.match(
          review.text,
          new RegExp(`says itself that it is reversed on ${firstOf(2)}`, 'u'),
        );
        assert.equal((await g.entries()).length, 5);
      });

      await t.test('who may not post, and another company', async () => {
        const own = await g.posted(last, 'Cleaning', RENT);
        const f = await ledgerFileWorld(w);
        const other = await f.company('SHED', 'Tool Shed');
        const theirs = await g.posted(last, 'Their rent', RENT, other);
        // Over the end of a year: December is closed, January takes it back.
        const december = await g.posted('2025-12-20', 'Winter', RENT, other);
        await w.closeThrough('2025-12-31', other);
        const winter = at(december, { company: other });
        const shut = await winter.review({ day: '2025-12-31' });
        assert.match(shut.text, /The books are closed through 2025-12-31/u);
        const january = await winter.yes(
          await winter.review({ day: '2026-01-05' }),
        );
        assert.match(january.text, /was turned back on 2026-01-05/u);
        const POST = 'northstar.ledger:permission.journal_post';
        await g.holds('buyer', COMPANY);
        const buyer = (id: string, company: string = COMPANY) =>
          at(id, { actor: 'buyer', company });
        const read = await buyer(own).review({ day: last });
        assert.equal(read.status, 200, read.text.slice(0, 400));
        const foreign = await buyer(theirs, other).review({ day: last });
        assert.notEqual(foreign.status, 200);
        assert.doesNotMatch(foreign.text, /350\.00/u, 'their entry was shown');
        // Asked for in one's own company, by the ID of theirs.
        const crossed = await buyer(theirs).review({ day: last });
        assert.notEqual(crossed.status, 200);
        assert.doesNotMatch(crossed.text, /350\.00/u);

        const was = (await g.entries()).length;
        await g.holds('buyer', COMPANY, [POST]);
        assert.doesNotMatch(
          await page(own, 'buyer'),
          /Take this journal back/u,
        );
        const late = await buyer(own).yes(read);
        assert.notEqual(late.status, 200);
        assert.equal(
          (await g.entries()).length,
          was,
          'a journal was turned back without the right to post one',
        );
        // The ledger's own last word, with nothing before it.
        await g.holds('buyer', COMPANY);
        assert.equal((await buyer(own).yes(read)).status, 200);
        assert.equal((await g.entries()).length, was + 1);
        assert.deepEqual(await g.entries(other), [
          `1 ${last} manual 6000D35000 1010C35000`,
          '2 2025-12-20 manual 6000D35000 1010C35000',
          '3 2026-01-05 reversal takes back 2 6000C35000 1010D35000',
        ]);
      });
    });
  },
);
