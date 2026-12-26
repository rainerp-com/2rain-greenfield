// postgres-suite: postgres-356 (estimate 327 s)
/**
 * FORM-GAPS-1 on PostgreSQL: price rules as the owner's form drafts them,
 * billed by calendar month through the record page's own Generate charges,
 * for the time between hand-over and return. The clock is the test's.
 *
 * Hires and rooms are a test case only (rule 17).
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
  type Hires,
} from '../helpers/rate-hires.js';

const CARD = {
  local: 'custom_hires',
  label: 'Hires',
  tools: 'Tools',
  schedule: 'calendarMonth',
  rule: 'Time rates',
  units: ['day', 'week', 'fourWeek'],
  prices: ['90', '330', '840'],
} as const;
const RENT = {
  local: 'custom_lets',
  label: 'Lets',
  tools: 'Rooms',
  schedule: 'calendarMonth',
  rule: 'Rent',
  units: ['month'],
  prices: ['1000'],
} as const;

test(
  'FORM-GAPS-1: a rule billed by calendar month bills each month once, and together the whole time',
  { timeout: 1_800_000 },
  async (t) => {
    await withHires(
      'calendar-month-bills',
      [CARD, RENT],
      false,
      async ({ pool, hire, review }: Hires) => {
        for (const type of [CARD, RENT]) {
          const on = await hire(type, '2026-05-04T10:00', 2);
          const shown = await review(on, type.prices, undefined, '2024-01-01');
          const done = await on.post(controls(shown.html, 'confirmationGrant'));
          assert.equal(done.status, 303, words(done.html));
        }
        await publishedEarlier({ pool }, '2024-01-01');
        /** Out from a wall-clock time for so long; every bill in cents. */
        const billed = async (
          type: typeof CARD | typeof RENT,
          from: string,
          length: number,
        ) => {
          const on = await hire(type, from, 90);
          await on.out(length);
          await on.elapsed(length + 40 * DAY);
          let presses = 0;
          while (!/Nothing new to charge\./u.test(await on.generate()))
            assert.ok(++presses < 6, 'every press bills something');
          const lines = (await on.lines()).map(({ cents }) => Number(cents));
          await on.generate();
          assert.deepEqual(
            (await on.lines()).map(({ cents }) => Number(cents)),
            lines,
            'a second press bills the same month again',
          );
          return lines;
        };

        await t.test('out 20 June, back 12 July: 660.00 and 180.00', async () =>
          assert.deepEqual(
            await billed(CARD, '2026-06-20T09:00', 22 * DAY),
            [66000, 18000],
            'June and July are not billed as their own months',
          ),
        );

        await t.test(
          '31 January and one month, in a plain and in a leap year',
          async () => {
            // PRICE-DAYS-1: one day of January, and February by its days.
            assert.deepEqual(
              await billed(RENT, '2026-01-31T09:00', 28 * DAY),
              [3226, 96428],
            );
            assert.deepEqual(
              await billed(RENT, '2026-01-31T09:00', 28 * DAY + HOUR),
              [3226, 100000],
            );
            assert.deepEqual(
              await billed(RENT, '2024-01-31T09:00', 29 * DAY),
              [3226, 96552],
            );
            assert.deepEqual(
              await billed(CARD, '2024-01-31T09:00', 29 * DAY),
              [9000, 84000],
            );
          },
        );

        await t.test('a whole February, and a stop in the middle', async () => {
          assert.deepEqual(
            await billed(CARD, '2026-02-01T00:00', 28 * DAY),
            [84000],
          );
          assert.deepEqual(
            await billed(CARD, '2024-02-01T00:00', 29 * DAY),
            [93000],
          );
          // Until 16 March, across the clock change of 8 March.
          assert.deepEqual(
            await billed(RENT, '2026-01-01T00:00', 74 * DAY - HOUR),
            [100000, 100000, 48387],
          );
        });

        await t.test(
          'still out: nothing before the month ends, then that month alone',
          async () => {
            const on = await hire(CARD, '2026-06-20T09:00', 60);
            await on.out(null);
            await on.elapsed(10 * DAY);
            assert.match(await on.generate(), /Nothing new to charge\./u);
            assert.deepEqual(
              await on.lines(),
              [],
              'billed before the month ended',
            );
            await on.elapsed(12 * DAY);
            await on.generate();
            assert.deepEqual(
              (await on.lines()).map(({ cents }) => cents),
              ['66000'],
            );
          },
        );
        t.diagnostic(await databaseSize(pool));
      },
      { onTestClock: true },
    );
  },
);
