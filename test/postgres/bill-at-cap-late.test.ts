// postgres-suite: postgres-279 (estimate 317 s)
/**
 * BILL-AT-CAP-1, review B1, on PostgreSQL: hires handed over 0 to 22 days
 * after their agreed start and still out, billed through the record page's own
 * Generate charges. The first 28 days counted from the hand-over are billed
 * the hour their price is reached, not when the 28 days from the agreed start
 * end; then every next 28 days, and no bill in between.
 *
 * Hires and tools are a test case only (rule 17).
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import { publishedEarlier } from '../helpers/hire-invoices.js';
import {
  controls,
  databaseSize,
  DAY,
  HOUR,
  withHires,
  words,
} from '../helpers/rate-hires.js';

const PRICES = ['25', '100', '400', '1000'];
const HIRES = {
  local: 'custom_hires',
  label: 'Hires',
  tools: 'Tools',
  schedule: 'days28Reached',
  rule: 'Time rates',
  units: ['hour', 'day', 'week', 'fourWeek'],
  prices: PRICES,
} as const;
const AGREED = '2026-05-04T10:00';
const FIRST = [15 * DAY + 4 * HOUR, 100000] as const;
const SECOND = [43 * DAY + 4 * HOUR, 100000] as const;

test(
  'BILL-AT-CAP-1: a late hand-over is billed when its own 28 days reach their price',
  { timeout: 1_800_000 },
  async (t) => {
    await withHires(
      'bill-at-cap-late',
      [HIRES],
      false,
      async ({ pool, hire, review }) => {
        const priced = await hire(HIRES, AGREED, 2);
        const shown = await review(priced, PRICES);
        const done = await priced.post(
          controls(shown.html, 'confirmationGrant'),
        );
        assert.equal(done.status, 303, words(done.html));
        await publishedEarlier({ pool });

        // Hours after the hand-over, and the cents each press adds.
        for (const [late, bills] of [
          [0, [FIRST, SECOND]],
          [12, [FIRST, SECOND]],
          [13, [[14 * DAY + 4 * HOUR, 90000], [FIRST[0], 10000], SECOND]],
          [19, [[8 * DAY + 4 * HOUR, 60000], [FIRST[0], 40000], SECOND]],
          [22, [[3 * DAY + 4 * HOUR, 40000], [FIRST[0], 60000], SECOND]],
        ] as const)
          await t.test(`handed over ${String(late)} days late`, async () => {
            const on = await hire(HIRES, AGREED, 90);
            await on.out(null, 90, late * DAY);
            const cents = async () =>
              (await on.lines()).map((line) => Number(line.cents));
            const billed: number[] = [];
            for (const [moment, amount] of bills) {
              await on.elapsed(late * DAY + moment - HOUR);
              assert.match(await on.generate(), /Nothing new to charge\./u);
              assert.deepEqual(await cents(), billed, 'billed too soon');
              await on.elapsed(late * DAY + moment);
              await on.generate();
              billed.push(amount);
              assert.deepEqual(
                await cents(),
                billed,
                'a reached price waits for the agreed period to end',
              );
              assert.match(await on.generate(), /Nothing new to charge\./u);
            }
            assert.deepEqual(await cents(), billed, 'a press bills it again');
            if (late === 19) {
              assert.deepEqual(
                (await on.lines()).map((line) => line.days),
                [28, 19, 28],
              );
              assert.deepEqual((await on.reasons()).slice(0, 2), [
                'Whole 28 days, 4 May to 1 Jun: the price of all of it was reached on 31 May. 9 days, counted from the hand-over on 23 May, 10:00: weekly rate 400.00 + 2 x daily rate 100.00, cheaper than 9 x 100.00.',
                'Whole 19 days, 1 Jun to 20 Jun: the 28-day price was reached on 7 Jun. 4 weeks, counted from the hand-over on 23 May, 10:00: 4-week rate 1,000.00. 600.00 of it is billed already.',
              ]);
            }
          });
        t.diagnostic(await databaseSize(pool));
      },
      { onTestClock: true },
    );
  },
);
