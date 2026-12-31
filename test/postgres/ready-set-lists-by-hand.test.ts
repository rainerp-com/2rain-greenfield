// postgres-suite: postgres-930 (estimate 150 s)
/**
 * BOOKS-START-1, slice 3: somebody set the first day of the books by hand, so
 * the set leaves that step out and brings in the rest. An invoice of the
 * company's own then holds the 5,000.00 of the set as if the set had set that
 * day itself: before the yes to take it back, and again before the first thing
 * goes.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import { dayByHand, ownInvoice } from '../helpers/ready-set-lists-own.js';
import { cutJobs, withLists } from '../helpers/ready-set-lists-world.js';
import type { SetPage } from '../helpers/ready-set-world.js';

const DAY = '2026-01-15';
const typed = {
  day: DAY,
  money: 'CAD',
  ...Object.fromEntries(
    [
      ['1010', 'Bank', 'cash', '5000.00'],
      ['1050', 'Not banked yet', 'undeposited_funds', ''],
      ['1100', 'Customers', 'receivable', ''],
      ['3900', 'Opening balance equity', 'opening_balance', ''],
      ['4000', 'Sales', 'revenue', ''],
    ].flatMap((row, at) =>
      ['code', 'name', 'kind', 'holds'].map((id, column) => [
        `accounts.${String(at)}.${id}`,
        row[column]!,
      ]),
    ),
  ),
};
const OPENED = { '1010': 500000, '3900': -500000 };
const WITH_OWN = { ...OPENED, '1100': 9999, '4000': -9999 };

test(
  'an own invoice holds what a set brought in under a day set by hand',
  { timeout: 600_000 },
  async (t) =>
    withLists('ready-set-lists-by-hand', async (w) => {
      const aspen = await w.party('C-01', 'Aspen');
      const at = w.set();
      /** The first day is there already, so a person unticks that step. */
      const without = async (held: SetPage) => {
        const { 'do:start:setBooksStart': day, ...rest } = held.form('yes');
        assert.equal(day, 'yes', held.text.slice(0, 1500));
        const review = await at.press({ ...rest, setThen: 'review' });
        assert.equal(review.status, 200, review.text.slice(0, 2500));
        return review;
      };
      await dayByHand(w, DAY);

      await t.test('the set leaves the first day out', async () => {
        const held = await at.save(await at.open(), typed, 'review');
        assert.equal(held.status, 422, held.text.slice(0, 1500));
        const done = await w.toEnd(at, await at.yes(await without(held)));
        assert.match(done.text, /All of it is done/u, done.text.slice(0, 1500));
        assert.deepEqual(await w.net(), OPENED);
      });

      await t.test(
        'the invoice between the yes and the first step',
        async () => {
          const asked = await at.press((await at.open()).form('reviewBack'));
          assert.equal(asked.status, 200, asked.text.slice(0, 2500));
          const heal = await cutJobs(w.pool);
          await at.yesBack(asked);
          await heal();
          await ownInvoice(w, aspen);
          assert.deepEqual(await w.net(), WITH_OWN);
          const stops = await w.toEnd(
            at,
            await at.press((await at.open()).form('goOn')),
          );
          assert.match(
            stops.text,
            /Not all of this can go, so nothing went\. “[^”]*”: In the books stands what does not go with this: journal entry \d+ of 2026-01-20\./u,
            stops.text.slice(0, 2500),
          );
          assert.deepEqual(await w.net(), WITH_OWN);
          assert.equal(await w.firstDay(), DAY);
          // Nothing went, so putting it back does nothing and all stands.
          const back = await without(
            await at.press((await at.open()).form('review')),
          );
          const done = await w.toEnd(at, await at.yes(back));
          assert.match(
            done.text,
            /All of it is done/u,
            done.text.slice(0, 1500),
          );
          assert.deepEqual(await w.net(), WITH_OWN);
        },
      );

      await t.test('the invoice is told before the yes', async () => {
        const asked = await at.press((await at.open()).form('reviewBack'));
        assert.equal(asked.status, 422, asked.text.slice(0, 2500));
        assert.match(asked.text, /journal entry \d+ of 2026-01-20/u);
        assert.match(asked.text, /booked something of its own/u);
        assert.doesNotMatch(asked.text, /Yes, take it back/u);
        assert.deepEqual(await w.net(), WITH_OWN);
        assert.equal(await w.firstDay(), DAY);
      });
    }),
);
