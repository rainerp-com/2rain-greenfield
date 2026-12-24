// postgres-suite: postgres-322 (estimate 200 s)
/**
 * BATCH-268 on PostgreSQL: the daily run of REPEAT-BILL-1 over hires whose
 * prices go by the booked one's kind and are agreed anew on a record
 * (PRICE-KIND-1), whose time is not all charged (PAUSE-RENT-1), and that are
 * billed ahead with unused time given back (CREDIT-AHEAD-1). 90, 330 and 840
 * for a day, a week and 28 days. Every figure is worked out by hand.
 *
 * Hires, mixers and rigs are a test case only (rule 17).
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import { AHEAD_PLAN } from '../helpers/credit-ahead-plan.js';
import { publishedEarlier } from '../helpers/hire-invoices.js';
import { pauseSteps } from '../helpers/pause-steps.js';
import { preparing } from '../helpers/prepared-bills.js';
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
const DRILLS = { ...MIXERS, downTime: true } as const satisfies HireRule;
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
  'BATCH-268: the daily run beside a price agreed on the record, time not charged and time billed ahead',
  { timeout: 1_800_000 },
  async (t) => {
    await withHires(
      'batch-268-prepared-price',
      [DRILLS, RIGS],
      false,
      async (world) => {
        const { app, hire, pool } = world;
        const steps = pauseSteps(world, DRILLS);
        const small = await named(world, 'sizes', 'Small');
        const heavy = await named(world, 'makes', 'Heavy');
        const booked = async (type: typeof DRILLS | typeof RIGS) => {
          const on = await hire(type as typeof MIXERS, START, 70);
          on.next.kind = type === DRILLS ? small : heavy;
          on.next.booking = await on.book();
          return on;
        };
        await publish(await booked(DRILLS), 'group', SMALL);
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
          await said;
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
        };
        const p = await preparing({ app, pool });
        const cents = async (on: Hire) =>
          (await p.standing(on.recordId)).map((line) => line.cents);
        try {
          const ann = await p.owner();
          const drills = (await p.setUp(ann, DRILLS.local)).scheduleId;
          const rigs = (await p.setUp(ann, RIGS.local)).scheduleId;
          const run = async (on: Hire, scheduleId = drills) => {
            await p.run(scheduleId);
            return (await p.itemsOf(scheduleId, on.recordId)).at(-1);
          };

          /** A week the run prepared, then only the price of 28 days another. */
          const agreedSince = async (before: (on: Hire) => Promise<void>) => {
            const on = await booked(DRILLS);
            await on.out(null);
            await on.elapsed(7 * DAY + HOUR);
            await run(on);
            assert.deepEqual(await cents(on), ['33000']);
            await before(on);
            await agreed(
              confirm(
                on,
                await enter(on, 'record', ['90.00', '330.00', '800.00']),
              ),
            );
            return on;
          };
          await t.test(
            'a draft the run prepared is not issued once another price is agreed on its record',
            async () => {
              let old: () => Promise<void> = () => Promise.resolve();
              await agreedSince(async (on) => {
                old = await on.issuing();
                // Agreeing also moves the record on, which refuses the draft by
                // itself; the line keeps the price's own fence all the same.
                const [line] = await p.standing(on.recordId);
                const { rows } = await pool.query<{ fences: unknown }>(
                  'SELECT use_fences AS fences FROM platform.open_item_supplied_lines WHERE line_id=$1',
                  [line!.line],
                );
                assert.match(
                  JSON.stringify(rows[0]?.fences),
                  /northstar\.billing:agreed-price/u,
                  'a prepared draft keeps no price it was worked out at',
                );
              });
              await assert.rejects(
                old,
                /openItem\.lineSourceChanged/u,
                'a prepared draft at an earlier price is issued',
              );
            },
          );

          await t.test(
            'the next run makes that draft again, though its amount is the same',
            async () => {
              const on = await agreedSince(() => Promise.resolve());
              const [was] = await p.standing(on.recordId);
              const item = await run(on);
              const [line, ...more] = await p.standing(on.recordId);
              assert.deepEqual([line?.cents, more.length], ['33000', 0]);
              assert.notEqual(
                line?.line,
                was!.line,
                `the run left the draft of the earlier price: ${JSON.stringify(item)}`,
              );
              await on.issue();
            },
          );

          await t.test(
            'ten per cent off agreed after the first invoice: the run goes on by itself, 330.00, 297.00, 162.00 and nothing',
            async () => {
              const on = await booked(DRILLS);
              await on.out(null);
              await on.elapsed(7 * DAY + HOUR);
              await run(on);
              await on.issue();
              await agreed(confirm(on, await percentOff(on, '10')));
              for (const week of [2, 3, 4]) {
                await on.elapsed(7 * week * DAY + HOUR);
                const item = await run(on);
                assert.ok(
                  item && !['refused', 'failed'].includes(item.state),
                  `a price agreed on the record stops the run: ${JSON.stringify(item)}`,
                );
              }
              assert.deepEqual(await cents(on), ['33000', '29700', '16200']);
              assert.match((await on.reasons()).join(' '), /Agreed price\./u);
            },
          );

          await t.test(
            'time that is not charged: the run leaves it off the next bill and the line says why',
            async () => {
              const on = await booked(DRILLS);
              await on.out(null);
              await on.elapsed(DAY * 3);
              await steps.down(on, at(1), at(3));
              await on.elapsed(7 * DAY + HOUR);
              await run(on);
              // Five days are a week's price still.
              assert.deepEqual(await cents(on), ['33000']);
              assert.match(
                (await on.reasons()).join(' '),
                /2 days not charged: unit down/u,
              );
            },
          );

          await t.test(
            'billed ahead and back early: the run drafts the 28 days, then bills nothing for what is not used and is not refused',
            async () => {
              const on = await booked(RIGS);
              await on.out(null);
              await on.elapsed(HOUR);
              await run(on, rigs);
              assert.deepEqual((await cents(on)).sort(), ['100000', '12000']);
              await on.issue();
              await on.elapsed(10 * DAY);
              await pauseSteps(world, RIGS).step(on, 'return');
              await on.elapsed(29 * DAY);
              const item = await run(on, rigs);
              assert.deepEqual((await cents(on)).sort(), ['100000', '12000']);
              assert.notEqual(item?.state, 'refused', JSON.stringify(item));
              // 7 days at 400.00 and 3 at 100.00 are used; 12 % beside it.
              assert.match(
                words(await on.get()),
                /336\.00 ahead for time that is not used/u,
              );
            },
          );
        } finally {
          await p.close();
        }
        t.diagnostic(await databaseSize(pool));
      },
      {
        onTestClock: true,
        credits: true,
        prepared: [DRILLS.local, RIGS.local],
      },
    );
  },
);
