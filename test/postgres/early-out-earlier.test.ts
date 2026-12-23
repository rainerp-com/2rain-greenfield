// postgres-suite: postgres-267 (estimate 170 s)
/**
 * EARLY-OUT-1, review round 2, on PostgreSQL, through the page's own Generate
 * charges, reviewed while the unit is out. A start moved to an earlier day: a
 * month nobody was billed for costs the price that applies when it opens, and
 * billed days keep a price that applies only from a day after the new start. And
 * a rule that also bills once its 28-day price is reached goes on billing
 * after its early hand-over is corrected.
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

const DAILY = { units: ['day'], prices: ['100'] } as const;
const TYPES = [
  {
    ...DAILY,
    local: 'custom_hires',
    label: 'Hires',
    tools: 'Tools',
    rule: 'Each week',
    schedule: 'days7',
    earlyStart: 'agreedStart',
  },
  {
    ...DAILY,
    local: 'custom_late_hires',
    label: 'Late hires',
    tools: 'Machines',
    rule: 'Priced from May',
    schedule: 'days28',
    earlyStart: 'agreedStart',
  },
  {
    local: 'custom_cap_hires',
    label: 'Cap hires',
    tools: 'Pumps',
    rule: 'As soon as reached',
    schedule: 'days28Reached',
    units: ['hour', 'day', 'week', 'fourWeek'],
    prices: ['25', '100', '400', '1000'],
    earlyStart: 'handOver',
  },
] as const;
const [WEEKLY, FROM_MAY, REACHED] = TYPES;
const START = '2026-05-04T09:00';
const EARLIER = '2026-04-24T09:00';

test(
  'EARLY-OUT-1: a start moved to an earlier day, and an early hand-over corrected under a rule that bills at the 28-day price',
  { timeout: 1_800_000 },
  async (t) => {
    await withHires(
      'early-out-earlier',
      TYPES,
      false,
      async ({ pool, hire, review }) => {
        type Hire = Awaited<ReturnType<typeof hire>>;
        const billed = async (on: Hire) =>
          (await on.lines()).reduce((sum, line) => sum + Number(line.cents), 0);
        const publish = async (
          type: (typeof TYPES)[number],
          prices: readonly string[],
          from: string,
        ) => {
          const on = await hire(type, START, 2);
          const shown = await review(on, prices, undefined, from);
          const done = await on.post(controls(shown.html, 'confirmationGrant'));
          assert.equal(done.status, 303, words(done.html));
          await publishedEarlier({ pool });
        };
        await publish(WEEKLY, ['100'], '2026-01-01');
        await publish(FROM_MAY, ['150'], '2026-05-01');
        await publish(REACHED, REACHED.prices, '2026-01-01');
        /** Every bill due so many days after the first start, each issued. */
        const billAt = async (on: Hire, day: number) => {
          for (let k = 0; k < 12; k++) {
            await on.elapsed(day * DAY);
            if (/Nothing new to charge\./u.test(await on.generate())) return;
            await on.issue();
          }
          assert.fail('the bills do not come to an end');
        };
        const out = async (type: (typeof TYPES)[number], late = 0) => {
          const on = await hire(type, START, 250);
          await on.out(null, 250, late);
          return on;
        };

        await t.test(
          'billed each week, the start moved ten days earlier, half the price from 10 June: the month nobody was billed for costs the new price',
          async () => {
            const on = await out(WEEKLY);
            await billAt(on, 35.1);
            assert.equal(await billed(on), 350000);
            await on.startAt(EARLIER);
            await publish(WEEKLY, ['50'], '2026-06-10');
            // 28 June, then 25 July: to 24 June at 100.00, then at 50.00.
            await billAt(on, 55);
            await billAt(on, 82);
            assert.equal(
              await billed(on),
              51 * 10000 + 30 * 5000,
              'a month that was never billed costs the old price',
            );
          },
        );

        const may = await out(FROM_MAY);
        await billAt(may, 29);
        assert.equal(await billed(may), 28 * 15000);
        await t.test(
          'a price that applies from 1 May, the start moved to 24 April: the billed days keep it and billing goes on',
          async () => {
            await may.startAt(EARLIER);
            await may.elapsed(60 * DAY);
            assert.match(words(await may.get()), /Not yet billed CAD /u);
            await billAt(may, 60);
            // Charged from 4 May; 56 days from 24 April end on 19 June.
            assert.equal(await billed(may), 46 * 15000);
          },
        );
        await t.test(
          'the start moved to a month before any price, when the unit went out: refused by name, and putting it back works',
          async () => {
            const on = await out(FROM_MAY, -34 * DAY);
            await billAt(on, 29);
            assert.equal(await billed(on), 28 * 15000);
            await on.startAt('2026-03-31T09:00');
            await on.elapsed(60 * DAY);
            assert.match(
              await on.refused(),
              /Its start was moved to 31 Mar, and its first price applies from 1 May, so there is no price for the time before\. Put the start back, or publish a price that applies from 31 Mar, then generate charges again\./u,
            );
            await on.startAt(START);
            await billAt(on, 60);
            assert.equal(await billed(on), 56 * 15000);
          },
        );

        await t.test(
          'out an hour early, billed at the 28-day price, corrected to twelve hours late: billing goes on to day 200, 7,000.00',
          async () => {
            const on = await out(REACHED, -HOUR);
            await billAt(on, 29);
            assert.equal(await billed(on), 100000);
            await on.correct({ start: 13 * HOUR });
            for (const day of [58, 100, 200]) await billAt(on, day);
            assert.equal(
              await billed(on),
              700000,
              'after the correction nothing is billed any more',
            );
          },
        );
        t.diagnostic(await databaseSize(pool));
      },
      { onTestClock: true },
    );
  },
);
