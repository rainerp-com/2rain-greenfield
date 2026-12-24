// postgres-suite: postgres-152 (estimate 419 s)
/**
 * PRICE-KIND-1 beside PAUSE-RENT-1 and FEE-28-1 on PostgreSQL: a price agreed
 * on a record in the middle of it, with time that is not charged and with a
 * percentage of the time. 90, 330 and 840 for a day, a week and 28 days; ten
 * per cent off is 81, 297 and 756. Every figure is worked out by hand.
 *
 * Hires and drills are a test case only (rule 17).
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import { AHEAD_PLAN } from '../helpers/credit-ahead-plan.js';
import { publishedEarlier } from '../helpers/hire-invoices.js';
import { pauseSteps } from '../helpers/pause-steps.js';
import {
  confirm,
  enter,
  type Hire,
  MIXERS,
  named,
  percentOff,
  publish,
  PUMPS,
  SMALL,
} from '../helpers/price-kind.js';
import {
  databaseSize,
  DAY,
  HOUR,
  type HireRule,
  withHires,
  words,
} from '../helpers/rate-hires.js';

const START = '2026-05-04T09:00';
const at = (days: number) =>
  new Date(Date.parse('2026-05-04T15:00:00.000Z') + days * DAY).toISOString();
const DRILLS = {
  ...MIXERS,
  downTime: true,
  chargeStop: true,
} as const satisfies HireRule;
const LIFTS = {
  ...PUMPS,
  local: 'custom_lift_hires',
  label: 'Lift hires',
  tools: 'Lifts',
  kinds: 'Heights',
  schedule: 'days28Reached',
  rule: 'Lift rates',
  percentages: ['Waiver'],
} as const satisfies HireRule;
/** 28 days billed ahead; what is not used after an early return comes back. */
const RIGS = {
  ...PUMPS,
  local: 'custom_rig_hires',
  label: 'Rig hires',
  tools: 'Rigs',
  kinds: 'Makes',
  rule: AHEAD_PLAN,
  ahead: {},
} as const satisfies HireRule;

test(
  'PRICE-KIND-1: a price agreed in mid-hire beside time that is not charged and a percentage, to the cent',
  { timeout: 1_800_000 },
  async (t) => {
    await withHires(
      'price-kind-paused',
      [DRILLS, LIFTS, RIGS],
      false,
      async (world) => {
        const { hire, pool } = world;
        const steps = pauseSteps(world, DRILLS);
        const small = await named(world, 'sizes', 'Small');
        const low = await named(world, 'heights', 'Low');
        const heavy = await named(world, 'makes', 'Heavy');
        const booked = async (
          type: typeof DRILLS | typeof LIFTS | typeof RIGS,
        ) => {
          const on = await hire(type as typeof MIXERS, START, 70);
          on.next.kind = type === DRILLS ? small : type === LIFTS ? low : heavy;
          on.next.booking = await on.book();
          return on;
        };
        const standing = async (on: Hire) => {
          const { rows } = await pool.query<{ line: string }>(
            'SELECT line_id::text AS line FROM platform.open_item_supplied_lines WHERE released_at IS NULL',
          );
          const stands = new Set(rows.map((row) => row.line));
          return (await on.lines())
            .filter(({ line }) => stands.has(line))
            .map((line) => line.cents);
        };
        const firstWeek = async () => {
          const on = await booked(DRILLS);
          await on.out(null);
          await on.elapsed(7 * DAY + HOUR);
          await on.generate();
          assert.deepEqual(await standing(on), ['33000']);
          await on.issue();
          return on;
        };
        await publish(await booked(DRILLS), 'group', SMALL);
        await publish(await booked(LIFTS), 'group', [...SMALL, '12']);
        // Its own form lists its amounts by name: day, 4 weeks, waiver, week.
        await publish(await booked(RIGS), 'group', [
          '100',
          '1000',
          '12',
          '400',
        ]);
        await publishedEarlier({ pool });
        /** Prices are published at the server's clock; the hires run on the
         * test's, before it. */
        const agreed = async (said: Promise<string>) => {
          const shown = await said;
          const client = await pool.connect();
          try {
            await client.query('BEGIN');
            await client.query('SET LOCAL session_replication_role=replica');
            await client.query(
              `UPDATE platform.billing_rate_tables t SET published_at=c.instant-interval '1 minute'
                 FROM public.booking_test_clock c WHERE t.published_at>c.instant`,
            );
            await client.query('COMMIT');
          } finally {
            client.release();
          }
          return shown;
        };

        await t.test(
          'five days of the billed week were down, entered later: the yes names the bill Generate makes',
          async () => {
            const on = await firstWeek();
            await on.elapsed(8 * DAY);
            await steps.down(on, at(1), at(6));
            await on.elapsed(14 * DAY);
            await steps.step(on, 'return', { effectiveAt: at(14) });
            await on.elapsed(14 * DAY + HOUR);
            // Two days, 180.00, then nine at the new prices less those two:
            // 459 - 162. Billed is 330.00.
            const said = await agreed(confirm(on, await percentOff(on, '10')));
            assert.match(
              said,
              /comes to CAD 477\.00 for the time until now: CAD 330\.00 is on issued invoices, and the next bill for that time is CAD 147\.00\./u,
              'the review names another bill than Generate makes',
            );
            assert.match(await on.generate(), /5 days not charged: unit down/u);
            assert.deepEqual(await standing(on), ['33000', '14700']);
          },
        );

        await t.test(
          'down across the day the price changes: 330.00, 162.00 and 297.00 are 789.00',
          async () => {
            const on = await firstWeek();
            await agreed(confirm(on, await percentOff(on, '10')));
            await on.elapsed(11 * DAY);
            await steps.down(on, at(5), at(10));
            await on.elapsed(28 * DAY);
            await steps.step(on, 'return', { effectiveAt: at(28) });
            await on.elapsed(28 * DAY + HOUR);
            await on.generate();
            await on.generate();
            await on.generate();
            assert.deepEqual(await standing(on), ['33000', '16200', '29700']);
          },
        );

        await t.test(
          'a percentage beside it: 12 % of the 28 days billed early, 5 % of what came after',
          async () => {
            const on = await booked(LIFTS);
            const home = await on.out(null);
            await on.elapsed(16 * DAY);
            await on.generate();
            assert.deepEqual((await standing(on)).sort(), ['10080', '84000']);
            await on.issue();
            await agreed(
              confirm(on, await enter(on, 'record', [...SMALL, '5'])),
            );
            await home(35 * DAY);
            await on.elapsed(35 * DAY + HOUR);
            const shown = await on.generate();
            // A week, 330.00, and 5 % of it.
            assert.deepEqual(
              (await standing(on)).sort(),
              ['10080', '1650', '33000', '84000'],
              'the percentage did not follow its new rate',
            );
            assert.match(
              words(shown),
              /Waiver: 12 % of 840\.00 \+ 5 % of 330\.00 for the time charged since the start; 100\.80 of this percentage is billed already\. Price agreed for this record\./u,
            );
          },
        );

        await t.test(
          '12 % and ten per cent off after the first 28 days: the second ones, billed early, are 756.00 and 90.72',
          async () => {
            const on = await booked(LIFTS);
            await on.out(null);
            await on.elapsed(16 * DAY);
            await on.generate();
            await on.issue();
            await agreed(confirm(on, await percentOff(on, '10')));
            await on.elapsed(43 * DAY);
            assert.match(await on.generate(), /are not due yet/u);
            await on.elapsed(44 * DAY);
            await on.generate();
            assert.deepEqual((await standing(on)).sort(), [
              '10080',
              '75600',
              '84000',
              '9072',
            ]);
          },
        );

        await t.test(
          'billed ahead, a price agreed, then back early: what is not used is named to the cent',
          async () => {
            const on = await booked(RIGS);
            await on.out(null);
            await on.elapsed(HOUR);
            await on.generate();
            assert.deepEqual((await standing(on)).sort(), ['100000', '12000']);
            await on.issue();
            await on.elapsed(10 * DAY);
            await agreed(confirm(on, await percentOff(on, '10')));
            await on.elapsed(30 * DAY);
            await on.generate();
            // The next 28 days: 1,800 less 900, and 12 %.
            assert.deepEqual((await standing(on)).sort(), [
              '100000',
              '10800',
              '12000',
              '90000',
            ]);
            await on.issue();
            await pauseSteps(world, RIGS).step(on, 'return', {
              effectiveAt: at(30),
            });
            await on.elapsed(30 * DAY + HOUR);
            // Two days at 90.00 are 180.00 of the 900.00: 720.00 and 12 %.
            assert.match(
              await on.generate(),
              /Billed 806\.40 ahead for time that is not used/u,
            );
          },
        );

        await t.test(
          'down time, down time taken off and a stopped charge leave the prices of the hand-over',
          async () => {
            const on = await booked(DRILLS);
            await on.out(null);
            await on.elapsed(DAY);
            const other = await booked(DRILLS);
            await on.elapsed(DAY);
            await agreed(
              publish(other, 'group', ['95.00', '400.00', '900.00']),
            );
            await on.elapsed(4 * DAY);
            await steps.down(on, at(2), at(3));
            await steps.undo(on);
            await steps.stop(on, at(3));
            assert.match(
              words(await on.get(true)),
              /this record is charged CAD 90\.00 per day, CAD 330\.00 per week/u,
            );
            await on.elapsed(7 * DAY + HOUR);
            await on.generate();
            assert.deepEqual(
              await standing(on),
              ['27000'],
              'the price found at the hand-over moved',
            );
          },
        );

        t.diagnostic(await databaseSize(pool));
      },
      { onTestClock: true, credits: true },
    );
  },
);
