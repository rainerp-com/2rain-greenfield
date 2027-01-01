// postgres-suite: postgres-553 (estimate 70 s)
/**
 * CARD-1 on real pages: a company says of an account that it owes and has lines, whose
 * it is, and puts papers on its lines. A holder sees their own days alone; a paper and
 * its line count once. The types, the card and the tab at a quarry are the test's own.
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';

import { BANK_PAPERS } from '../../packages/canonical-model/src/standing-open-sources.js';
import { COMPANY } from '../agent/agent-world.js';
import {
  BILL,
  HELD,
  KEPT_BY,
  RECONCILE,
  SLIP,
  withCards,
} from '../helpers/card-lines-world.js';
import { booksAuthored, firstOf, NS } from '../helpers/monthly-books-world.js';

/** A day of last month. */
const day = (of: number) =>
  `${firstOf(-1).slice(0, 8)}${String(of).padStart(2, '0')}`;

const JOURNALS = `${NS}:permission.bookkeeping_draft_read`;

test(
  'whose an account is, and the papers of its lines',
  { timeout: 600_000 },
  async (t) => {
    await withCards('card-pages', async (w) => {
      const idOf = (code: string) => w.accounts.get(`${COMPANY} ${code}`)!;
      const ben = await w.person('Ben Okafor', 'buyer');
      const ida = await w.person('Ida Holm');
      const mine = await w.held('Card 2', ben);
      const rest = await w.held('Tab at the quarry', null);
      await w.account('2150', 'other_current_liability', 'Fuel card');
      await w.account('2160', 'loan', 'Tab at the quarry');
      await w.g.holds('buyer', COMPANY, [RECONCILE]);
      for (const code of ['2150', '2160']) await w.takesLines(rest, code);
      const came = await w.bringIn(
        rest,
        '2150',
        [
          `${day(2)},Diesel,80.00,`,
          `${day(9)},Rope,96.40,`,
          `${day(12)},Paint,96.40,`,
          `${day(20)},Refund,,10.00`,
        ],
        { opening: '0', closing: '262.80' },
      );
      assert.match(came.done?.text ?? '', /4 lines came in/u, came.review.text);
      const tab = await w.bringIn(rest, '2160', [`${day(9)},Gravel,55.00,`], {
        opening: 'none',
      });
      assert.match(tab.done?.text ?? '', /1 lines came in/u, tab.review.text);

      await t.test(
        'who holds an account sees the lines of their days, and nothing else',
        async () => {
          await assert.rejects(w.said('buyer'), 'nothing is said of them yet');
          const { review, done } = await w.agreed(
            w.press(HELD, 'sayHolder', mine),
            { account: idOf('2150'), link: KEPT_BY, from: day(5) },
          );
          assert.match(review.text, /Ben Okafor/u);
          assert.match(review.text, /Lines of those days so far\s*3/u);
          assert.match(done.text, /It is said/u);
          // Whoever may not read the people of the business reads no name.
          const theirs = await w.papers('buyer');
          assert.deepEqual(
            theirs.map(({ text }) => text[BANK_PAPERS.mine]),
            ['Yes', 'Yes', 'Yes'],
          );
          assert.deepEqual(await w.said('buyer'), [
            'Paint | -96.40 CAD | - | Missing',
            'Refund | 10.00 CAD | - | Needs none',
            'Rope | -96.40 CAD | - | Missing',
          ]);
          await w.g.holds('buyer', null, [RECONCILE]);
          assert.match((await w.said('buyer'))[0]!, /Ben Okafor/u);
          await w.g.holds('buyer', COMPANY, [RECONCILE]);
          assert.deepEqual(await w.said(), [
            'Diesel | -80.00 CAD | - | Missing',
            'Gravel | -55.00 CAD | - | Missing',
            'Paint | -96.40 CAD | Ben Okafor | Missing',
            'Refund | 10.00 CAD | Ben Okafor | Needs none',
            'Rope | -96.40 CAD | Ben Okafor | Missing',
          ]);
          // Who reads no journal either is told their own, and no more.
          await w.g.holds('buyer', COMPANY, [RECONCILE, JOURNALS]);
          assert.equal((await w.said('buyer')).length, 3);
          await w.g.holds('buyer', COMPANY, [RECONCILE]);
          const again = await w.press(HELD, 'sayHolder', rest).review({
            account: idOf('2150'),
            link: KEPT_BY,
            from: day(8),
          });
          assert.match(again.text, /This record names nobody/u);
          const other = await w.f.company('SHED', 'Tool Shed');
          assert.deepEqual(await w.said('manager', other), []);
        },
      );

      await t.test(
        'a record that names somebody else later shows nobody a line until it is said again',
        async () => {
          await w.names(mine, ida);
          await assert.rejects(w.said('buyer'));
          assert.match(
            (await w.said())[4]!,
            /The record names somebody else now\. Say again who holds it/u,
          );
          // Ben gives it to themselves: they may edit the record, and see nothing.
          await w.names(mine, ben);
          assert.equal((await w.said('buyer')).length, 3);
          const from = await w.press(HELD, 'sayHolder', mine).review({
            account: idOf('2150'),
            link: KEPT_BY,
            from: day(5),
          });
          assert.match(from.text, /holds this account from that very day/u);
        },
      );

      const near = await w.slip('Rope and hooks', day(8), '96.4');
      const far = await w.slip('Crumpled', null, '80');
      await t.test(
        'a paper finds its line by amount and day; two yeses are one, and a file makes it there',
        async () => {
          const tie = w.press(SLIP, 'tieToLine', near);
          const asked = await tie.open();
          assert.match(asked.text, /Rope/u);
          const line = await w.lineOf('Rope');
          const review = await tie.review({ line });
          assert.match(
            review.text,
            /Nothing is booked, and nothing is matched/u,
          );
          const key = randomUUID();
          const both = await Promise.all([
            tie.yes(review, key),
            tie.yes(review, key),
          ]);
          assert.ok(
            both.every(({ text }) => /The record is on its line/u.test(text)),
            both.map(({ text }) => text.slice(0, 600)).join('\n'),
          );
          assert.ok(
            (await w.said()).includes(
              'Rope | -96.40 CAD | Ben Okafor | Asked for, no file yet',
            ),
            (await w.said()).join('\n'),
          );
          await w.photo(SLIP, near);
          assert.ok(
            (await w.said()).includes('Rope | -96.40 CAD | Ben Okafor | There'),
            (await w.said()).join('\n'),
          );
          assert.equal(await w.entries(), 0);
        },
      );

      await t.test(
        'a holder puts their own paper on their own line, and is told of no other',
        async () => {
          const tie = (actor: string) =>
            w.press(SLIP, 'tieToLine', far, { actor });
          const theirs = await tie('buyer').open();
          assert.doesNotMatch(theirs.text, /Diesel|Gravel/u);
          assert.match(theirs.text, /Paint/u);
          const hidden = await tie('buyer').review({
            line: await w.lineOf('Diesel'),
          });
          assert.doesNotMatch(hidden.html, /data-step-review/u);
          await w.agreed(tie('buyer'), { line: await w.lineOf('Paint') });
          const off = w.press(SLIP, 'takeOffLine', far, { actor: 'buyer' });
          const { done } = await w.agreed(off, {
            line: await w.lineOf('Paint'),
          });
          assert.match(done.text, /off its line/u);
          // The one line with this amount is chosen beforehand for who sees it.
          const all = await tie('manager').open();
          assert.match(all.text, /One line has this amount/u);
        },
      );

      await t.test(
        'a purchase is a cost once: a paper that is in the books goes on no line booked by something else',
        async () => {
          const book = () =>
            w.f.write(COMPANY, day(9), [
              ['6000', 'D', 9640],
              ['2150', 'C', 9640],
            ]);
          await book();
          assert.match(
            await w.match(await w.lineOf('Rope'), ['-96.40']),
            /The line is matched/u,
          );
          const shop = await w.supplier('Chandler');
          const bill = await w.bill(shop, 'Rope', '96.4', day(9));
          const tie = w.press(BILL, 'tieToLine', bill);
          const twice = await tie.review({ line: await w.lineOf('Rope') });
          assert.match(
            twice.text,
            /This line is booked already as entry 1\. This record is in the books too, as entry 2\. Take one of them back first/u,
          );
          const { review } = await w.agreed(tie, {
            line: await w.lineOf('Paint'),
          });
          assert.match(review.text, /in the books as entry 2/u);
          // The other way round: the paper is there, and the line is booked.
          await book();
          assert.match(
            await w.match(await w.lineOf('Paint'), ['-96.40']),
            /booked already|count twice|in the books too/u,
          );
        },
      );

      await t.test(
        'a card that is handed back is held by nobody from that day; the older days stay, and it is taken back',
        async () => {
          const whose = async (words: string) =>
            (await w.said())
              .find((one) => one.startsWith(words))!
              .split(' | ')[2];
          const say = w.press(HELD, 'sayHolder', mine);
          const { review, done } = await w.agreed(say, {
            account: idOf('2150'),
            link: 'nobody',
            from: day(12),
          });
          assert.match(review.text, /Held by\s*Nobody/u);
          assert.match(review.text, /Lines of those days so far\s*2/u);
          assert.match(done.text, /It is said/u);
          assert.deepEqual(
            (await w.said('buyer')).map((one) => one.split(' ')[0]),
            ['Rope'],
          );
          assert.deepEqual(
            [await whose('Rope'), await whose('Paint')],
            ['Ben Okafor', '-'],
          );
          const back = w.press(HELD, 'unsayHolder', mine);
          const open = await back.open();
          assert.match(open.text, /held by nobody from/u);
          const [, nobody] =
            /<option value="([^"]+)"[^>]*>[^<]*held by nobody/u.exec(
              open.html,
            ) ??
            /value="([^"]+)"[^>]*>[^<]*held by nobody/u.exec(open.html) ??
            [];
          assert.ok(nobody, open.html.slice(0, 2000));
          const read = await w.agreed(back, { held: nobody });
          assert.match(read.review.text, /go back to who held the account/u);
          assert.equal((await w.said('buyer')).length, 3);
          assert.equal(await whose('Paint'), 'Ben Okafor');
        },
      );
    });
  },
);

test('a company that adds none of it is offered it, and sees nothing', () => {
  assert.doesNotMatch(
    JSON.stringify(booksAuthored([])),
    /sayHolder|tieToLine|northstar\.bank:source\.papers/u,
  );
});
