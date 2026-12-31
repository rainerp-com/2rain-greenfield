// postgres-suite: postgres-863 (estimate 140 s)
/**
 * ACCRUE-1 on PostgreSQL: nothing counts twice. The paper that came before the
 * Post, the one that came after it in the same month, an entry by hand, what a
 * person says of it, and who may not read what it rests on. The refusal tells
 * them nothing.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import { NO_BILL_YET } from '../../packages/canonical-model/src/no-bill-yet-source.js';
import { NO_BILL_YET_NOT_CHECKED } from '../../packages/postgres-provider/src/no-bill-yet-post.js';
import { withoutRight } from '../helpers/books-ask-world.js';
import {
  BILLS,
  dayIn,
  noBillYetWorld,
  lastDayIn,
  sixBills,
  withNoBillYet,
} from '../helpers/no-bill-yet-world.js';
import { firstOf } from '../helpers/monthly-books-world.js';
import { LINEAGE_INSTALL_VOLUME } from '../helpers/postgres.js';
import { withResultMarks } from '../helpers/result-marks-world.js';

test(
  'what is expected never counts twice, and a refusal tells nobody what they may not read',
  { timeout: 900_000 },
  async (t) => {
    await withResultMarks(
      'no-bill-yet-twice',
      'bill',
      async (w) => {
        const x = await noBillYetWorld(w);
        const bill = sixBills(w);
        const [last, now] = [firstOf(-1).slice(0, 7), firstOf(0).slice(0, 7)];
        const states = async (company: string) =>
          (await x.told(company))
            .filter((row) => row.includes(lastDayIn(-1)))
            .map((row) => row.split(' | ').slice(3).join(' '));
        const drafted = async (
          company: string,
          state: 'missing' | 'both' = 'missing',
        ) => {
          const { rowId } = await x.rowAt(company, state);
          const form = x.press(company, rowId, 'draftNoBillYet');
          // The opposite asks nothing: a person opens it on its review, and its
          // yes sends back what stood there.
          const seen = await form.read(
            state === 'both' ? null : { account: '2300' },
          );
          assert.ok(seen.kind === 'review', JSON.stringify(seen));
          const given = state === 'both' ? seen.answers : { account: '2300' };
          const done = await form.yes(seen, given);
          assert.equal(done.kind, 'done', JSON.stringify(done));
          const again = await form.yes(seen, given);
          assert.match(
            JSON.stringify(again),
            /This was done already by this very form/u,
          );
          assert.deepEqual(
            (again as { made?: unknown }).made,
            (done as { made?: unknown }).made,
          );
          return (done as { made: readonly { recordId: string }[] }).made[0]!
            .recordId;
        };
        const say = async (
          company: string,
          state: 'missing' | 'look' | 'dismissed',
          answer: string,
          reason = '',
        ) => {
          const { rowId } = await x.rowAt(company, state);
          const form = x.press(company, rowId, 'answerNoBillYet');
          const seen = await form.read({ answer, reason });
          const done = await form.yes(seen, { answer, reason });
          // The answer was lost, and the same form is sent again.
          assert.match(
            JSON.stringify(await form.yes(seen, { answer, reason })),
            /^\{"kind":"done".*This was done already by this very form/u,
          );
          return done;
        };

        await t.test(
          'the bill came before the Post: refused, with its name and amount',
          async () => {
            const company = await w.company();
            await bill.six(company);
            const draft = await drafted(company);
            await bill.one(company, dayIn(-1), '432');
            assert.deepEqual(await states(company), [
              'Drafted, not needed any more 410.00',
            ]);
            assert.match(
              await x.post(draft, company),
              /“Paper[^”]*” of 28 .*CAD 432\.00 came in this month/u,
            );
            // Without the right to the bills the same press says nothing of one.
            await withoutRight(w)(
              'northstar.app:permission.custom_fee_note_read',
              async () => {
                const said = await x.post(draft, company);
                assert.ok(
                  said.endsWith(NO_BILL_YET_NOT_CHECKED),
                  `it was posted, or something was told: ${said}`,
                );
                assert.doesNotMatch(said, /432|Paper/u);
              },
            );
            assert.equal((await x.costIn(company, '6000'))[last], 43_200);
            await x.archive(draft);
            assert.deepEqual(await states(company), []);
          },
        );

        await t.test(
          'nothing came, and the person may not read the bills: the same words',
          async () => {
            const company = await w.company();
            await bill.six(company);
            const draft = await drafted(company);
            await withoutRight(w)(
              'northstar.app:permission.custom_fee_note_read',
              async () => {
                const said = await x.post(draft, company);
                assert.ok(
                  said.endsWith(NO_BILL_YET_NOT_CHECKED),
                  `it was posted, or something was told: ${said}`,
                );
                await assert.rejects(x.list(company));
              },
            );
            assert.equal(await x.post(draft, company), 'succeeded');
          },
        );

        await t.test(
          'the bill is posted into the same month after our entry: the opposite takes it out once',
          async () => {
            const company = await w.company();
            await bill.six(company);
            const draft = await drafted(company);
            assert.equal(await x.post(draft, company), 'succeeded');
            await bill.one(company, dayIn(-1), '432');
            assert.deepEqual(await states(company), [
              'Twice in this month 410.00',
            ]);
            const opposite = await drafted(company, 'both');
            assert.notEqual(opposite, draft);
            assert.equal(await x.post(opposite, company), 'succeeded');
            assert.deepEqual(await states(company), []);
            await x.turnBack();
            const cost = await x.costIn(company, '6000');
            assert.deepEqual([cost[last], cost[now] ?? 0], [43_200, 0]);
            const owed = await x.costIn(company, '2300');
            assert.deepEqual([owed[last], owed[now]], [0, 0]);
          },
        );

        await t.test(
          'the bill is here and not posted: nothing is drafted beside it, and a draft made before is not posted',
          async () => {
            const company = await w.company();
            await bill.six(company);
            const draft = await drafted(company);
            const waiting = await w.document('fee_note', company, dayIn(-1), [
              { amount: '432' },
            ]);
            assert.match(
              await x.post(draft, company),
              /“Paper[^”]*” of 28 .* came in this month/u,
            );
            await x.archive(draft);
            assert.deepEqual(await states(company), [
              'Here, not posted 410.00',
            ]);
            const { rowId } = await x.rowAt(company, 'here');
            const no = await x
              .press(company, rowId, 'draftNoBillYet')
              .read({ account: '2300' });
            assert.equal(no.kind, 'refused', JSON.stringify(no));
            await waiting.issue('432');
            assert.deepEqual(await states(company), []);
          },
        );

        await t.test(
          'an entry by hand is looked at first; a person says what it is',
          async () => {
            const company = await w.company();
            await bill.six(company);
            const entry = await w.journal(
              company,
              [
                ['6000', 'debit', '410'],
                ['2300', 'credit', '410'],
              ],
              {},
              { date: lastDayIn(-1) },
            );
            await entry.post();
            assert.deepEqual(await states(company), ['Look first 410.00']);
            const row = await x.rowAt(company, 'look');
            const number = /entry (\d+) of/u.exec(
              String(row.values[NO_BILL_YET.note]),
            )![1]!;
            const no = await x
              .press(company, row.rowId, 'draftNoBillYet')
              .read({ account: '2300' });
            assert.equal(no.kind, 'refused');
            await say(company, 'look', `not ${number}`);
            assert.deepEqual(await states(company), ['Not here 410.00']);
          },
        );

        await t.test(
          'a person says that it does not come, takes it back, and says it for good',
          async () => {
            const company = await w.company();
            await bill.six(company);
            const { rowId } = await x.rowAt(company, 'missing');
            const unsaid = await x
              .press(company, rowId, 'answerNoBillYet')
              .read({ answer: 'once' });
            assert.match(JSON.stringify(unsaid), /Say why, in a few words/u);
            await say(company, 'missing', 'once', 'The shop was closed');
            assert.deepEqual(await states(company), ['Not expected 410.00']);
            await say(company, 'dismissed', 'back', 'It was open after all');
            assert.deepEqual(await states(company), ['Not here 410.00']);
            await say(company, 'missing', 'good', 'The contract has ended');
            assert.deepEqual(await states(company), ['Not expected 410.00']);
            const { rows } = await w.pool.query<{ n: string }>(
              'SELECT count(*)::text AS n FROM platform.no_bill_yet_words WHERE company_id=$1',
              [company],
            );
            assert.equal(rows[0]!.n, '4');
          },
        );

        await t.test(
          'a company says what is regular, from which amount on, and for what',
          async () => {
            const company = await w.company();
            await bill.six(company);
            const { rowId } = await x.rowAt(company, 'missing');
            const numbers = {
              scope: 'all',
              months: '6',
              least: '5',
              stopAfter: '2',
              from: '500',
            };
            const done = await x
              .press(company, rowId, 'sayNoBillYet')
              .done(numbers);
            assert.equal(done.kind, 'done', JSON.stringify(done));
            assert.deepEqual(await states(company), []);
          },
        );
      },
      false,
      { volume: LINEAGE_INSTALL_VOLUME } as never,
      withNoBillYet(BILLS),
    );
  },
);
