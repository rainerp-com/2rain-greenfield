// postgres-suite: postgres-316 (estimate 200 s)
/**
 * PRICE-KIND-1, review round 1, on PostgreSQL: a price agreed on a record in
 * the middle of it. The time stays one stretch: what is still to be charged is
 * all of it at the new prices less what the billed time costs at them. With a
 * draft, an issued bill, a voided bill, an early bill and a swap; twice changed
 * and back. Every figure is exact and worked out by hand beside it.
 *
 * Hires and mixers are a test case only (rule 17).
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import {
  confirm as confirmed,
  enter,
  type Hire,
  MIXERS,
  named,
  percentOff,
  PUMPS,
  SMALL,
} from '../helpers/price-kind.js';
import {
  controls,
  databaseSize,
  DAY,
  HOUR,
  type HireRule,
  withHires,
  words,
} from '../helpers/rate-hires.js';

const WEEK = 7 * DAY;
const START = '2026-05-03T09:00';
/** One price a day, billed every 7 days: priced month by month. */
const SAWS = {
  local: 'custom_day_hires',
  label: 'Day hires',
  tools: 'Saws',
  kinds: 'Models',
  schedule: 'days7',
  rule: 'Saw rate',
  units: ['day'],
  prices: [],
} as const;
/** Collected before the agreed start it is charged from that start. */
const OVENS = {
  ...MIXERS,
  local: 'custom_oven_hires',
  label: 'Oven hires',
  tools: 'Ovens',
  kinds: 'Widths',
  rule: 'Oven rates',
  earlyStart: 'agreedStart',
} as const satisfies HireRule;
/** Billed as soon as 28 days cannot cost more. */
const LIFTS = {
  ...PUMPS,
  local: 'custom_lift_hires',
  label: 'Lift hires',
  tools: 'Lifts',
  kinds: 'Heights',
  schedule: 'days28Reached',
  rule: 'Lift rates',
} as const;

test(
  'PRICE-KIND-1: a price agreed in the middle of a record charges what was said, to the cent',
  { timeout: 1_800_000 },
  async (t) => {
    await withHires(
      'price-kind-agreed',
      [MIXERS, SAWS, LIFTS, OVENS],
      false,
      async (world) => {
        const { hire, pool } = world;
        const kinds = {
          mixer: await named(world, 'sizes', 'Small'),
          medium: await named(world, 'sizes', 'Medium'),
          oven: await named(world, 'widths', 'Wide'),
          saw: await named(world, 'models', 'Small'),
          lift: await named(world, 'heights', 'Low'),
          high: await named(world, 'heights', 'High'),
        };
        const booked = async (
          type: typeof MIXERS | typeof SAWS | typeof LIFTS,
          kind: string,
          days = 70,
        ) => {
          const on = await hire(type as typeof MIXERS, START, days);
          on.next.kind = kind;
          on.next.booking = await on.book();
          return on;
        };
        let made = 0;
        /** A review confirmed. A price is published when it is confirmed, on
         * the server's own clock; the hires run on the test's, so it is put
         * there, each a little later than the one before it. */
        const confirm: typeof confirmed = async (on, shown) => {
          const said = await confirmed(on, shown);
          made += 1;
          const client = await pool.connect();
          try {
            await client.query('BEGIN');
            await client.query('SET LOCAL session_replication_role=replica');
            await client.query(
              `UPDATE platform.billing_rate_tables t
                  SET published_at=c.instant-interval '1 hour'+$1*interval '1 second'
                 FROM public.booking_test_clock c WHERE t.published_at>c.instant`,
              [made],
            );
            await client.query('COMMIT');
          } finally {
            client.release();
          }
          return said;
        };
        const publish = async (...entered: Parameters<typeof enter>) =>
          confirm(entered[0], await enter(...entered));
        /** The amounts that stand: a voided line, or one a draft made anew took
         * off, is no charge any more. */
        const cents = async (on: Hire) => {
          const { rows } = await pool.query<{ line: string }>(
            'SELECT line_id::text AS line FROM platform.open_item_supplied_lines WHERE released_at IS NULL',
          );
          const stands = new Set(rows.map((row) => row.line));
          return (await on.lines())
            .filter(({ line }) => stands.has(line))
            .map((line) => line.cents);
        };
        /** One more week goes by and is billed. */
        const billed = async (on: Hire, weeks: number) => {
          await on.elapsed(weeks * WEEK + HOUR);
          return on.generate();
        };
        const back = async (on: Hire, which = 0) => {
          const page = await on.get(true);
          const versions = [
            ...page.matchAll(/name="priceEnd" value="([^"]+)"/gu),
          ].map((found) => found[1]!);
          return confirm(
            on,
            await on.post({
              ...controls(page, 'name="priceEnd"'),
              priceEnd: versions[which]!,
            }),
          );
        };
        {
          const mixer = await booked(MIXERS, kinds.mixer);
          await publish(mixer, 'group', SMALL);
          await publish(await booked(MIXERS, kinds.medium), 'group', SMALL);
          await publish(await booked(SAWS, kinds.saw), 'group', ['90.00']);
          await publish(await booked(LIFTS, kinds.lift), 'group', SMALL);
          await publish(await booked(LIFTS, kinds.high), 'group', [
            '',
            '600.00',
            '1500.00',
          ]);
        }

        await t.test(
          'ten per cent off after the first bill: 789.00 in all, never 1,086.00, and it is said before the yes',
          async () => {
            const on = await booked(MIXERS, kinds.mixer);
            const home = await on.out(null);
            await billed(on, 1);
            await on.issue();
            await home(4 * WEEK);
            await on.elapsed(4 * WEEK + HOUR);
            const said = await confirm(on, await percentOff(on, '10'));
            assert.match(
              said,
              /It counts from 2026-05-10, the first time of this record not billed yet: from then on it is charged CAD 81\.00 per day/u,
            );
            assert.match(said, /not counted anew from that day/u);
            assert.doesNotMatch(said, /Time that began before that day/u);
            assert.match(
              said,
              /comes to CAD 789\.00 for the time until now: CAD 330\.00 is on issued invoices, and the next bill for that time is CAD 459\.00\. Without this it is CAD 840\.00\./u,
            );
            for (let press = 0; press < 3; press += 1) await on.generate();
            assert.deepEqual(
              await cents(on),
              ['33000', '29700', '16200'],
              '330 + 756 - 297 = 789.00',
            );
            const [, second, third] = await on.reasons();
            assert.match(
              String(second),
              /2 x weekly rate 297\.00 \(297\.00 of it for the time before 10 May, which was charged 330\.00: 627\.00 in all\)/u,
            );
            assert.match(String(third), /: 789\.00 in all\)/u);
          },
        );

        await t.test(
          'agreed while a draft lies there: the draft cannot go out, and the next one is made at the last price',
          async () => {
            const on = await booked(MIXERS, kinds.mixer);
            const home = await on.out(null);
            await billed(on, 1);
            await on.issue();
            await publish(on, 'record', ['', '250.00', '']);
            await billed(on, 2);
            assert.deepEqual(await cents(on), ['33000', '25000']);
            assert.match(
              await publish(on, 'record', ['', '200.00', '']),
              /A draft invoice of this record was made at the prices before\. It cannot be issued then/u,
            );
            await assert.rejects(
              on.issue(),
              /openItem\.lineSourceChanged/u,
              'a draft at an earlier price was issued',
            );
            await on.generate();
            assert.equal(
              (await cents(on)).at(-1),
              '20000',
              'the draft kept the price before the last one agreed',
            );
            await on.issue();
            // Back to the first price from day 15: 530 + 840 - 660.
            await back(on);
            await billed(on, 3);
            assert.equal((await cents(on)).at(-1), '18000');
            await on.issue();
            // A higher one from day 22: 3 x 400 = 1,200 and 1,000 for 28 days,
            // so the last week adds nothing, and it is said.
            assert.match(
              await publish(on, 'record', ['', '400.00', '1000.00']),
              /So nothing more is charged for it|the next bill for that time is CAD 0\.00/u,
            );
            await home(4 * WEEK);
            await on.elapsed(4 * WEEK + HOUR);
            assert.match(words(await on.get()), /Charge so far CAD 710\.00/u);
          },
        );

        await t.test(
          'somebody presses Generate between the review and the yes: the review is shown again',
          async () => {
            const on = await booked(MIXERS, kinds.mixer);
            await on.out(null);
            await on.elapsed(WEEK + HOUR);
            const review = await enter(on, 'record', ['', '200.00', '']);
            await on.generate();
            const again = await on.post(
              controls(review.html, 'confirmationGrant'),
            );
            assert.equal(again.status, 200, 'published without a new look');
            assert.match(
              words(again.html),
              /The charges of this record changed while you looked/u,
            );
            await confirm(on, again);
            await assert.rejects(
              on.issue(),
              /openItem\.lineSourceChanged/u,
              'a draft at the price before was issued',
            );
            await on.generate();
            assert.equal((await cents(on)).at(-1), '20000');
            await on.issue();
          },
        );

        await t.test(
          'after a void the newest agreement counts for the days it names, and each is taken back by itself',
          async () => {
            const on = await booked(MIXERS, kinds.mixer);
            await on.out(null);
            await billed(on, 1);
            await on.issue();
            await confirm(on, await percentOff(on, '10'));
            await on.voidInvoice();
            assert.match(
              words(await on.get(true)),
              /Agreed now: CAD 81\.00 per day, .* from 2026-05-10/u,
            );
            await confirm(on, await percentOff(on, '20'));
            // 264, 264 and 672 - 528.
            for (const weeks of [1, 2, 3]) await billed(on, weeks);
            assert.deepEqual(
              await cents(on),
              ['26400', '26400', '14400'],
              'an older agreement beat the newest one',
            );

            const other = await booked(MIXERS, kinds.mixer);
            await other.out(null);
            await billed(other, 1);
            await other.issue();
            await confirm(other, await percentOff(other, '10'));
            await other.voidInvoice();
            assert.match(
              await back(other),
              /It counts from 2026-05-10: from then on it is charged CAD 90\.00 per day/u,
            );
            for (const weeks of [1, 2, 3]) await billed(other, weeks);
            assert.deepEqual(
              await cents(other),
              ['33000', '33000', '18000'],
              'a price taken back was still charged',
            );
          },
        );

        await t.test(
          'priced month by month: 90.00 a day, 50.00 agreed from day 8, and week 2 is 350.00',
          async () => {
            const on = await booked(SAWS, kinds.saw);
            await on.out(null);
            // Published after the hand-over: for others, and the page says so.
            await on.elapsed(2 * DAY);
            await publish(on, 'group', ['100.00']);
            assert.match(
              words(await on.get(true)),
              /For a period that starts on 2026-05-03, this record is charged CAD 90\.00 per day/u,
              'the page shows a price this record is not charged',
            );
            await billed(on, 1);
            await on.issue();
            const said = await publish(on, 'record', ['50.00']);
            assert.match(
              said,
              /It counts from 2026-05-10, .*: from then on it is charged CAD 50\.00 per day/u,
            );
            assert.doesNotMatch(said, /until its next pricing period/u);
            await billed(on, 2);
            assert.deepEqual(
              await cents(on),
              ['63000', '35000'],
              'the promised day was not true',
            );
            await on.issue();
            // A percentage is off what this month opened at, never the 50.00.
            assert.match(
              await confirm(on, await percentOff(on, '10')),
              /10% off, which is CAD 81\.00 per day/u,
            );
            await billed(on, 3);
            assert.equal((await cents(on)).at(-1), '56700');
          },
        );

        await t.test(
          'four weeks billed early, then a swap for a dearer kind: ten per cent off counts after the 28 days',
          async () => {
            const on = await booked(LIFTS, kinds.lift);
            const home = await on.out(null);
            await on.elapsed(16 * DAY);
            await on.generate();
            assert.deepEqual(await cents(on), ['84000']);
            await on.issue();
            on.next.kind = kinds.high;
            await home.exchange(17 * DAY);
            assert.match(
              await confirm(on, await percentOff(on, '10')),
              /Publish 10% off, which is CAD 81\.00 per day.* It counts from 2026-05-31/u,
            );
            await home(5 * WEEK);
            await on.elapsed(5 * WEEK + HOUR);
            await on.generate();
            // 840 + (756 + 297) - 756.
            assert.deepEqual(await cents(on), ['84000', '29700']);
          },
        );

        await t.test(
          'the page and the bill of one record say the same price after a rise; a later agreement that stands is named after a void',
          async () => {
            const on = await booked(MIXERS, kinds.medium);
            await on.out(null);
            await on.elapsed(2 * DAY);
            await publish(on, 'group', ['90.00', '350.00', '840.00'], {
              priceFrom: '2026-05-05',
            });
            const page = words(await on.get(true));
            assert.match(
              page,
              /this record is charged CAD 90\.00 per day, CAD 330\.00 per week/u,
            );
            assert.doesNotMatch(
              page,
              /this record is charged [^(]*350\.00/u,
              'the page says a price this record is never billed',
            );
            assert.match(
              page,
              /on or after 2026-05-05, a record like this one is charged CAD 90\.00 per day, CAD 350\.00 per week/u,
            );
            await billed(on, 1);
            assert.deepEqual(await cents(on), ['33000']);
            await on.issue();
            await billed(on, 2);
            await on.issue();
            await confirm(on, await percentOff(on, '10'));
            await on.voidInvoice();
            assert.match(
              words(await on.get(true)),
              /billed through 2026-05-10, .* keeps it too, until another agreed price counts\. From 2026-05-17 on, this record is charged CAD 81\.00 per day/u,
            );
          },
        );

        await t.test(
          'collected the day before the agreed start, dearer from that start: the page, the bill and ten per cent off are of the start',
          async () => {
            const early = async () => {
              const on = await hire(OVENS, '2026-01-01T09:00', 70);
              on.next.kind = kinds.oven;
              on.next.booking = await on.book(70, -17 * HOUR);
              return on;
            };
            const one = await early();
            const two = await early();
            for (const [week, from] of [
              ['330.00', '2025-11-01'],
              ['350.00', '2026-01-01'],
            ] as const)
              await publish(one, 'group', ['90.00', week, '840.00'], {
                priceFrom: from,
              });
            for (const on of [one, two]) await on.out(null, 70, -17 * HOUR);
            await one.elapsed(DAY);
            assert.match(
              words(await one.get(true)),
              /this record is charged CAD 90\.00 per day, CAD 350\.00 per week/u,
              'the page asks about the hand-over, the bill about the start',
            );
            assert.match(
              await confirm(two, await percentOff(two, '10')),
              /10% off, which is CAD 81\.00 per day, CAD 315\.00 per week/u,
            );
            for (const on of [one, two]) await billed(on, 1);
            assert.deepEqual(await cents(one), ['35000']);
            assert.deepEqual(await cents(two), ['31500']);
          },
        );

        t.diagnostic(await databaseSize(pool));
      },
      { onTestClock: true },
    );
  },
);
