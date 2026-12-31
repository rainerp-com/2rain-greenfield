/**
 * TIME-PRICE-1 on PostgreSQL, through the record's own page. A studio at 30.00
 * an hour, 80.00 for 4 hours and 140.00 a day: 3 hours are 80.00, 5 are
 * 110.00, 9 are 140.00, and the page says the same before the bill. Lockers at
 * 5.00 a week: the amount ends when the last key is back, or the first.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import { controls, DAY, withHires, words } from '../helpers/rate-hires.js';
import {
  AS_AGREED,
  STUDIOS,
  UNTIL_ALL,
  UNTIL_FIRST,
} from '../helpers/time-price-hires.js';

const TYPES = [STUDIOS, UNTIL_ALL, UNTIL_FIRST, AS_AGREED];
const START = '2026-05-04T09:00';

test(
  'a block of hours, and what ends an amount that repeats',
  { timeout: 1_200_000 },
  (t) =>
    withHires(
      'time-price',
      TYPES,
      false,
      async ({ hire, review, billed }) => {
        for (const type of TYPES) {
          const on = await hire(type, START, 2);
          const shown = await review(on, type.prices);
          const done = await on.post(controls(shown.html, 'confirmationGrant'));
          assert.equal(done.status, 303, words(done.html));
        }
        for (const [hours, cents, reason] of [
          [3, '8000', '3 hours: 4-hour rate 80.00, cheaper than 3 x 30.00.'],
          [
            5,
            '11000',
            '5 hours: 4-hour rate 80.00 + hourly rate 30.00, cheaper than 140.00.',
          ],
          [
            9,
            '14000',
            '9 hours: daily rate 140.00, cheaper than 2 x 80.00 + 30.00.',
          ],
        ] as const)
          await t.test(`${String(hours)} hours`, async () => {
            const on = await hire(STUDIOS, START, hours / 24);
            await on.elapsed(DAY);
            await billed(on, cents, reason);
            assert.match(await on.generate(), /Nothing new to charge\./u);
          });

        /** Two handed over at the start; back after so many days each. */
        const loan = async (
          type: (typeof TYPES)[number],
          days: number,
          back: readonly number[],
        ) => {
          const on = await hire(type, START, days);
          const returns = [];
          for (const after of back)
            returns.push({ after, back: await on.out(null, 60) });
          for (const one of returns.sort((a, b) => a.after - b.after))
            await one.back(one.after * DAY);
          return on;
        };
        const everything = async (on: Awaited<ReturnType<typeof loan>>) => {
          for (
            let k = 0;
            !/Nothing new to charge\./u.test(await on.generate());
            k++
          )
            assert.ok(k < 12, 'a press that never ends');
          return (await on.lines()).map(({ cents }) => cents);
        };

        await t.test('until the last key is back', async () => {
          // Agreed for two weeks; the last one is back on day 17.
          const on = await loan(UNTIL_ALL, 14, [5, 17]);
          await on.elapsed(40 * DAY);
          assert.deepEqual(await everything(on), ['500', '500', '500']);
          assert.match(
            String((await on.reasons()).at(-1)),
            /Ended on 21 May 2026, 09:00, when the last of 2 was back\./u,
          );
        });
        await t.test('until the first one is back', async () => {
          const on = await loan(UNTIL_FIRST, 14, [5, 17]);
          await on.elapsed(40 * DAY);
          assert.deepEqual(await everything(on), ['500']);
          assert.match(
            String((await on.reasons())[0]),
            /Ended on 9 May 2026, 09:00, when the first of 2 was back\./u,
          );
        });
        await t.test('without the choice: the agreed end', async () => {
          const on = await loan(AS_AGREED, 14, [5, 17]);
          await on.elapsed(40 * DAY);
          assert.deepEqual(await everything(on), ['500', '500']);
          assert.doesNotMatch((await on.reasons()).join(' '), /Ended/u);
        });
        await t.test('nothing handed over: the agreed end', async () => {
          const on = await hire(UNTIL_ALL, START, 14);
          await on.elapsed(40 * DAY);
          assert.deepEqual(await everything(on), ['500', '500']);
        });
        await t.test('still out: it goes on, week by week', async () => {
          const on = await hire(UNTIL_ALL, START, 7);
          const back = await on.out(null, 60);
          await on.elapsed(22 * DAY);
          assert.deepEqual(await everything(on), ['500', '500', '500']);
          await back(23 * DAY);
          await on.elapsed(40 * DAY);
          assert.deepEqual(await everything(on), ['500', '500', '500', '500']);
        });
        await t.test('a return put right after the draft', async () => {
          const on = await loan(UNTIL_ALL, 14, [13]);
          await on.elapsed(40 * DAY);
          assert.deepEqual(await everything(on), ['500', '500']);
          const issue = await on.issuing();
          await on.correct({ end: 4 * DAY });
          await assert.rejects(issue(), /openItem\.|changed/u);
          await on.elapsed(40 * DAY);
          await everything(on);
          await on.issue();
        });
      },
      { onTestClock: true },
    ),
);
