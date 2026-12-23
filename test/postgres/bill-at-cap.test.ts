// postgres-suite: postgres-228 (estimate 260 s)
/**
 * BILL-AT-CAP-1 on PostgreSQL: a price rule as the owner's form drafts it,
 * with hour, day, week and 4-week prices, billed at least every 28 days and
 * as soon as the 28-day price is reached, through the record page's own
 * Generate charges. Bookings and charge reviews read one clock of the test,
 * so a hire is billed while it is still out.
 *
 * Hires and tools are a test case only (rule 17).
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import { hireInvoices, publishedEarlier } from '../helpers/hire-invoices.js';
import {
  controls,
  databaseSize,
  DAY,
  HOUR,
  UNITS,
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
  exchanges: true,
} as const;
const AGREED = '2026-05-04T10:00';
const REACHED = 15 * DAY + 4 * HOUR;
const WHY =
  'Whole 28 days, 4 May to 1 Jun: the 28-day price was reached on 19 May. 4 weeks, counted from the hand-over on 4 May, 10:00: 4-week rate 1,000.00, cheaper than 4 x 400.00.';

test(
  'BILL-AT-CAP-1: the whole 28 days are billed once, from the moment their price is reached',
  { timeout: 1_800_000 },
  async (t) => {
    await withHires(
      'bill-at-cap',
      [HIRES],
      false,
      async ({ app, pool, world, hire, review }) => {
        for (const type of [HIRES, UNITS]) {
          const on = await hire(type, AGREED, 2);
          const shown = await review(on, PRICES);
          const done = await on.post(controls(shown.html, 'confirmationGrant'));
          assert.equal(done.status, 303, words(done.html));
        }
        await publishedEarlier({ pool });
        /** The lines that stand: a draft made anew takes its old one off. */
        const standing = async (on: Awaited<ReturnType<typeof hire>>) => {
          const { rows } = await pool.query<{ line: string }>(
            'SELECT line_id::text AS line FROM platform.open_item_supplied_lines WHERE released_at IS NULL',
          );
          const live = new Set(rows.map((row) => row.line));
          return (await on.lines()).filter(({ line }) => live.has(line));
        };
        const cents = async (on: Awaited<ReturnType<typeof hire>>) =>
          (await standing(on)).map((l) => [l.cents, l.days]);
        /** Pressed until nothing is due: one press drafts one period. */
        const bill = async (on: Awaited<ReturnType<typeof hire>>) => {
          let presses = 0;
          while (!/Nothing new to charge\./u.test(await on.generate()))
            assert.ok(++presses < 5, 'every press bills something');
          const after = await cents(on);
          await on.generate();
          assert.deepEqual(await cents(on), after, 'a second press bills more');
          return after;
        };
        /** One hire out since the agreed start, billed at day 15, 4 hours. */
        const billedEarly = async () => {
          const on = await hire(HIRES, AGREED, 60);
          const back = await on.out(null);
          await on.elapsed(REACHED);
          assert.deepEqual(await bill(on), [['100000', 28]]);
          return { on, back };
        };

        await t.test(
          '15 days and 3 hours: nothing, and the page says from when; 15 days and 4 hours: 1,000.00',
          async () => {
            const on = await hire(HIRES, AGREED, 60);
            await on.out(null);
            await on.elapsed(15 * DAY + 3 * HOUR);
            const waits =
              'The whole 28 days, 4 May to 1 Jun, are not due yet: more time can still cost more. If it goes on, their price is reached on 19 May, 13:00 and they can be billed from then; at the latest on 1 Jun, 10:00.';
            assert.ok(words(await on.get()).includes(waits));
            const early = await on.generate();
            assert.match(early, /Nothing new to charge\./u);
            assert.ok(early.includes(waits), early.slice(-900));
            assert.deepEqual(
              await cents(on),
              [],
              'the early bill is made too soon',
            );
            await on.elapsed(REACHED);
            const page = words(await on.get());
            assert.ok(page.includes(WHY), page.slice(-2500));
            assert.ok((await on.generate()).includes(WHY));
            assert.deepEqual(await cents(on), [['100000', 28]]);
            assert.deepEqual(await on.reasons(), [WHY]);
            // The end of the period itself brings nothing more.
            await on.elapsed(28 * DAY + HOUR);
            assert.deepEqual(
              await bill(on),
              [['100000', 28]],
              'the period is billed again at its end',
            );
          },
        );

        await t.test('back on day 20: nothing more, nothing back', async () => {
          const { on, back } = await billedEarly();
          await back(20 * DAY);
          await on.elapsed(40 * DAY);
          const lines = await bill(on);
          assert.deepEqual(
            lines.map(([amount]) => amount),
            ['100000'],
          );
        });

        await t.test(
          'back on day 30: two days of the next period',
          async () => {
            const { on, back } = await billedEarly();
            await back(30 * DAY);
            await on.elapsed(40 * DAY);
            assert.deepEqual(await bill(on), [
              ['100000', 28],
              ['20000', 2],
            ]);
          },
        );

        await t.test(
          'exchanged twice before the price is reached and once after: the same single bill',
          async () => {
            const on = await hire(HIRES, AGREED, 60);
            const back = await on.out(null);
            await back.exchange(3 * DAY + 5 * HOUR);
            await back.exchange(10 * DAY);
            // An hour short of it, nothing: the exchanges started no new time.
            await on.elapsed(15 * DAY + 3 * HOUR);
            assert.match(await on.generate(), /Nothing new to charge\./u);
            await on.elapsed(REACHED);
            assert.ok(words(await on.get()).includes(WHY));
            assert.deepEqual(
              await bill(on),
              [['100000', 28]],
              'an exchange cut the stretch that reaches the price',
            );
            await back.exchange(20 * DAY);
            await back(30 * DAY);
            await on.elapsed(40 * DAY);
            assert.deepEqual(await bill(on), [
              ['100000', 28],
              ['20000', 2],
            ]);
          },
        );

        await t.test(
          'two units for an agreed time, billed early, then extended',
          async () => {
            const on = await hire(UNITS, AGREED, 21);
            await on.elapsed(REACHED);
            // Three weeks agreed: their price is the 28-day price already.
            assert.deepEqual(await bill(on), [['200000', 21]]);
            await on.extend(30);
            await on.elapsed(18 * DAY);
            const extended = await bill(on);
            assert.equal(
              extended.reduce((sum, [amount]) => sum + Number(amount), 0),
              200000,
            );
            await on.elapsed(31 * DAY);
            assert.equal(
              (await bill(on)).reduce((sum, [a]) => sum + Number(a), 0),
              240000,
            );
          },
        );

        await t.test('two people press at once: one bill', async () => {
          const on = await hire(HIRES, AGREED, 60);
          await on.out(null);
          await on.elapsed(REACHED);
          const both = [await on.prepare(), await on.prepare()];
          const said = await Promise.all(both.map(({ press }) => press()));
          assert.ok(said.some((page) => /Generate charges: done/u.test(page)));
          assert.deepEqual(
            await cents(on),
            [['100000', 28]],
            'two people pressing at once bill the period twice',
          );
        });

        await t.test(
          'issued on day 15 of the 28, voided, billed once more',
          async () => {
            const { on } = await billedEarly();
            const books = await hireInvoices({ app, pool, world });
            const [line] = await on.lines();
            const { invoice } = line!;
            // Dated 12 days before the period ends: nothing in it is unearned.
            await books.issue(line!, '2026-05-19', '1000');
            assert.match(await on.generate(), /Nothing new to charge\./u);
            await books.voidInvoice(invoice);
            assert.deepEqual(await bill(on), [['100000', 28]]);
            const invoices = (await on.lines()).map((l) => l.invoice);
            assert.equal(new Set(invoices).size, 2);
          },
        );
        t.diagnostic(await databaseSize(pool));
      },
      {
        onTestClock: true,
        unitRates: {
          schedule: 'days28Reached',
          unit: 'hour',
          also: ['day', 'week', 'fourWeek'],
        },
      },
    );
  },
);
