// postgres-suite: postgres-348 (estimate 193 s)
/**
 * PAUSE-RENT-1 beside FEE-28-1 and BILL-AT-CAP-1: time that is not charged, on
 * a rule that bills early once the 28-day price is reached, with percentages of
 * the time. 100/400/1,000 for a day, a week and 28 days, 12 % and 2 % on top,
 * worked out by hand in the design read.
 *
 * Hires and tools are a test case only (rule 17).
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import { publishedEarlier } from '../helpers/hire-invoices.js';
import { pauseSteps } from '../helpers/pause-steps.js';
import {
  controls,
  DAY,
  withHires,
  words,
  type HireRule,
} from '../helpers/rate-hires.js';

const TYPE = {
  local: 'custom_hires',
  label: 'Hires',
  tools: 'Tools',
  schedule: 'days28Reached',
  rule: 'Time rates',
  units: ['day', 'week', 'fourWeek'],
  prices: ['100', '400', '1000'],
  percentages: ['Waiver', 'Eco fee'],
  downTime: true,
} as const satisfies HireRule;
const START = '2026-05-04T09:00';
const at = (days: number) =>
  new Date(Date.parse('2026-05-04T15:00:00.000Z') + days * DAY).toISOString();

test(
  'PAUSE-RENT-1: down time beside percentages and the 28-day price: once, and at the day it is reached',
  { timeout: 600_000 },
  async (t) => {
    await withHires(
      'pause-rent-percentages',
      [TYPE],
      false,
      async ({ hire, review, pool, world }) => {
        type Hire = Awaited<ReturnType<typeof hire>>;
        const steps = pauseSteps({ pool, world }, TYPE);
        const priced = await hire(TYPE, START, 40);
        const done = await priced.post(
          controls(
            (await review(priced, [...TYPE.prices, '12', '2'])).html,
            'confirmationGrant',
          ),
        );
        assert.equal(done.status, 303, words(done.html));
        await publishedEarlier({ pool });
        const cents = async (on: Hire) =>
          (await on.lines())
            .map((line) => Number(line.cents))
            .sort((a, b) => a - b);

        await t.test(
          'two days down: 15 charged days are 900.00 and wait; the 16th makes it 1,000.00, 120.00 and 20.00, once',
          async () => {
            const on = await hire(TYPE, START, 40);
            await on.out(null);
            await on.elapsed(17 * DAY);
            await steps.down(on, at(4), at(6));
            assert.match(await on.generate(), /are not due yet/u);
            assert.deepEqual(await cents(on), []);
            await on.elapsed(18 * DAY);
            const shown = await on.generate();
            assert.deepEqual(await cents(on), [2000, 12000, 100000]);
            const said =
              '2 days not charged: unit down (8 May, 09:00 to 10 May, 09:00).';
            assert.ok(shown.includes(said), shown.slice(-1500));
            const reasons = await on.reasons();
            assert.equal(
              reasons.filter((r) => String(r).includes(said)).length,
              1,
              'the time line alone says it',
            );
            assert.ok(reasons.every((r) => String(r).length > 0));
            await on.elapsed(20 * DAY);
            assert.doesNotMatch(await on.generate(), /more than the time/u);
            assert.deepEqual(await cents(on), [2000, 12000, 100000]);
          },
        );

        await t.test(
          'entered after the bill: over on day 19 a credit of 228.00 is owed; going on to day 21, nothing',
          async () => {
            const on = await hire(TYPE, START, 40);
            await on.out(null);
            await on.elapsed(17 * DAY);
            await on.generate();
            assert.deepEqual(await cents(on), [2000, 12000, 100000]);
            await on.issue();
            await on.elapsed(19 * DAY);
            await steps.down(on, at(4), at(9));
            // 14 charged days, 800.00 and 14 % are 912.00, of 1,140.00.
            assert.match(
              await on.generate(),
              /Billed 228\.00 \(with its percentages\) more than the time costs so far, because some of it is not charged\. The next bills are smaller by it: do not credit it\./u,
            );
            await on.elapsed(21 * DAY);
            // 16 charged days cost 1,000.00 again.
            assert.doesNotMatch(await on.generate(), /more than the time/u);
            assert.deepEqual(await cents(on), [2000, 12000, 100000]);
            await steps.step(on, 'return', { effectiveAt: at(19) });
            assert.match(
              await on.generate(),
              /Billed 228\.00 \(with its percentages\) more than the time costs, because some of it is not charged\. No later bill can take it off, so credit it\./u,
            );
          },
        );
      },
      { onTestClock: true },
    );
  },
);
