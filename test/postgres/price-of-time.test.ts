// postgres-suite: postgres-788 (estimate 150 s)
/**
 * OUTSIDE-1 on PostgreSQL: what the agreed time of a saved record comes to is
 * what the ordinary bills of that time add up to, to the cent. Each case is
 * asked before anything is booked and again once it is, then really handed
 * over, returned, billed until nothing is due, and issued.
 *
 * Hires, rooms and beds are a test case only (rule 17).
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import { hireInvoices, publishedEarlier } from '../helpers/hire-invoices.js';
import {
  askedPrice,
  partsOf,
  told,
  totalOf,
} from '../helpers/price-of-time-reads.js';
import {
  controls,
  DAY,
  FOUR,
  HOUR,
  withHires,
  words,
  type Hires,
} from '../helpers/rate-hires.js';

const MONTH = { units: ['month'], prices: ['930'] } as const;
const TYPES = [
  {
    local: 'custom_hires',
    label: 'Hires',
    tools: 'Tools',
    schedule: 'end',
    rule: 'Time rates',
    ...FOUR,
  },
  {
    local: 'custom_long_hires',
    label: 'Long hires',
    tools: 'Machines',
    schedule: 'days7',
    rule: 'Weekly billing',
    ...FOUR,
  },
  {
    local: 'custom_lets',
    label: 'Lets',
    tools: 'Rooms',
    schedule: 'calendarMonth',
    rule: 'Room rent',
    ...MONTH,
  },
  {
    local: 'custom_stays',
    label: 'Stays',
    tools: 'Beds',
    schedule: 'days28Reached',
    rule: 'Bed rent',
    units: ['day', 'week', 'fourWeek'],
    prices: ['100', '400', '900'],
  },
] as const;
const [ONCE, WEEKLY, MONTHLY, CAPPED] = TYPES;

test(
  'OUTSIDE-1: the price of the time is what its bills add up to',
  { timeout: 1_800_000 },
  async (t) => {
    await withHires(
      'price-of-time',
      TYPES,
      false,
      async (w: Hires) => {
        const { app, pool, world, hire, review } = w;
        type Hire = Awaited<ReturnType<typeof hire>>;
        type Type = (typeof TYPES)[number];
        const ask = async (type: Type, { recordId }: Hire) =>
          told(
            await askedPrice(app.runtime, type.local, {
              recordId,
              revision: (await world.read(type.local, recordId)).revision,
            }),
          );
        await t.test('no price is published: no amount, and why', async () => {
          const price = await ask(
            ONCE,
            await hire(ONCE, '2026-04-01T09:00', 2),
          );
          assert.equal(totalOf(price), null);
          assert.match(partsOf(price)[0]!, /^itself: .*price/iu);
          assert.doesNotMatch(JSON.stringify(price), /0\.00/u);
        });
        for (const type of TYPES) {
          const on = await hire(type, '2026-05-04T10:00', 2);
          const shown = await review(on, type.prices, undefined, '2024-01-01');
          const done = await on.post(controls(shown.html, 'confirmationGrant'));
          assert.equal(done.status, 303, words(done.html));
        }
        await publishedEarlier({ pool }, '2024-01-01');
        await hireInvoices({ app, pool, world });

        const billed = async (on: Hire) =>
          (
            await pool.query<{ cents: string }>(
              `SELECT l.cents::text AS cents FROM platform.billing_charge_lines l
               JOIN platform.billing_charge_sets s USING (tenant_id,environment_id,charge_set_id)
               JOIN platform.open_item_supplied_lines i USING (tenant_id,environment_id,line_id)
              WHERE s.service_record=$1 AND i.released_at IS NULL ORDER BY l.period_start`,
              [on.recordId],
            )
          ).rows.map((line) => Number(line.cents));
        /** Asked twice, then billed by the ordinary path; the two agree. */
        const same = async (type: Type, starts: string, length: number) => {
          const on = await hire(type, starts, length / DAY);
          const before = await ask(type, on);
          const total = totalOf(before);
          assert.ok(total, JSON.stringify(before));
          assert.match(
            before.said[0]!,
            /^Before tax, at the prices known on /u,
          );
          assert.match(before.parts[0]!.said.join(), /this is for one/u);
          on.next.booking = await on.book(length / DAY);
          const booked = await ask(type, on);
          assert.equal(totalOf(booked), total);
          assert.deepEqual(booked.parts[0]!.said, []);
          await on.out(length);
          const out = await ask(type, on);
          assert.equal(totalOf(out), null);
          assert.match(partsOf(out)[0]!, /It was handed over/u);
          await on.elapsed(length + 40 * DAY);
          for (let press = 0; ; press += 1) {
            assert.ok(press < 12, 'every press bills something');
            if (/Nothing new to charge\./u.test(await on.generate())) break;
            await on.issue();
          }
          const bills = await billed(on);
          assert.equal(
            total,
            `CAD ${(bills.reduce((sum, one) => sum + one, 0) / 100).toFixed(2)}`,
            `asked is not billed: ${starts}`,
          );
          return [total, bills.length] as const;
        };
        for (const [name, type, starts, length, total, bills] of [
          [
            'three weeks, billed at the end: the month price',
            ONCE,
            '2026-04-01T09:00',
            21 * DAY,
            '1000.00',
            1,
          ],
          [
            'three weeks, billed every 7 days: the same',
            WEEKLY,
            '2026-04-01T09:00',
            21 * DAY,
            '1000.00',
            3,
          ],
          [
            '38 days from 4 May: a month and a week',
            ONCE,
            '2026-05-04T09:00',
            38 * DAY,
            '1400.00',
            1,
          ],
          [
            '8 days and 12 hours: a week and two days',
            ONCE,
            '2026-04-01T09:00',
            8 * DAY + 12 * HOUR,
            '600.00',
            1,
          ],
          [
            'June from the 11th and all of July, at 930.00 a month',
            MONTHLY,
            '2026-06-11T00:00',
            51 * DAY,
            '1550.00',
            2,
          ],
          [
            '38 days, billed as soon as the 28-day price is reached',
            CAPPED,
            '2026-05-04T09:00',
            38 * DAY,
            '1600.00',
            null,
          ],
          [
            'over the change to summer time',
            MONTHLY,
            '2026-03-05T09:00',
            10 * DAY,
            '330.00',
            1,
          ],
          [
            'over the change to winter time',
            ONCE,
            '2026-10-30T09:00',
            4 * DAY,
            '400.00',
            1,
          ],
        ] as const)
          await t.test(name, async () => {
            const [asked, made] = await same(type, starts, length);
            assert.equal(asked, `CAD ${total}`);
            if (bills !== null) assert.equal(made, bills);
          });

        await t.test('any dates and any rule', async () => {
          // Always the same ones, so that a failure can be looked at again.
          let seed = 20261228;
          const upTo = (most: number) => {
            seed = (seed * 48271) % 2147483647;
            return seed % most;
          };
          for (const type of [...TYPES, ONCE, MONTHLY]) {
            const month = String(1 + upTo(8)).padStart(2, '0');
            const day = String(1 + upTo(28)).padStart(2, '0');
            const hour = String(5 + upTo(15)).padStart(2, '0');
            const starts = `2026-${month}-${day}T${hour}:30`;
            await same(type, starts, (1 + upTo(24 * 45)) * HOUR);
          }
        });
      },
      { installed: true },
    );
  },
);
