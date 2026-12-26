// postgres-suite: postgres-595 (estimate 300 s)
/**
 * PRICE-DAYS-1 (the owner, 25 December 2026) on PostgreSQL: price rules as the
 * owner's form drafts them, with a price per month alone, through the record
 * page's own Generate charges and the invoice's own Issue and Void. A whole
 * calendar month costs its price, a part of one its started days, and every
 * rhythm of billing adds up to the same. The clock is the test's.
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

const rent = <S extends string>(
  local: string,
  label: string,
  tools: string,
  schedule: S,
) => ({
  local: `custom_${local}`,
  label,
  tools,
  schedule,
  exchange: true as const,
  rule: `${label} rent`,
  units: ['month'] as const,
  prices: ['930'] as const,
});
const END = rent('hires', 'Hires', 'Tools', 'end' as const);
const MONTHLY = rent('lets', 'Lets', 'Rooms', 'calendarMonth' as const);
const EVERY28 = rent('stays', 'Stays', 'Beds', 'days28' as const);
const TYPES = [END, MONTHLY, EVERY28];
const JUNE = 'June 11 to 30: 20 of 30 days of 930.00 = 620.00';
const JULY = 'July 1 to 31: 31 of 31 days of 930.00 = 930.00';

test(
  'PRICE-DAYS-1: a price per month goes by the days of the calendar month',
  { timeout: 1_800_000 },
  async (t) => {
    await withHires(
      'price-days',
      TYPES,
      false,
      async ({ pool, hire, review }: Hires) => {
        type Hire = Awaited<ReturnType<typeof hire>>;
        for (const type of TYPES) {
          const on = await hire(type, '2026-05-04T10:00', 2);
          const shown = await review(on, type.prices, undefined, '2024-01-01');
          const done = await on.post(controls(shown.html, 'confirmationGrant'));
          assert.equal(done.status, 303, words(done.html));
        }
        await publishedEarlier({ pool }, '2024-01-01');
        const cents = async (on: Hire) =>
          (await on.lines()).map((line) => Number(line.cents));
        const all = (bills: readonly number[]) =>
          bills.reduce((sum, bill) => sum + bill, 0);
        /** Every bill of a hire that is back, each issued before the next. */
        const billed = async (on: Hire, length: number) => {
          await on.elapsed(length + 40 * DAY);
          for (let press = 0; press < 6; press += 1) {
            const before = (await cents(on)).length;
            const said = await on.generate();
            if (/Nothing new to charge\./u.test(said)) return cents(on);
            assert.ok((await cents(on)).length > before, said);
            await on.issue();
          }
          throw new Error('every press bills something');
        };

        await t.test(
          'out 11 June, back 1 August: 1,550.00 at the end, by month and every 28 days',
          async () => {
            for (const [type, bills] of [
              [END, [155000]],
              [MONTHLY, [62000, 93000]],
              [EVERY28, null],
            ] as const) {
              const on = await hire(type, '2026-06-11T00:00', 90);
              await on.out(51 * DAY);
              const made = await billed(on, 51 * DAY);
              if (bills) assert.deepEqual(made, bills, type.label);
              else assert.equal(made.length, 2);
              assert.equal(all(made), 155000, type.label);
              if (type === END)
                assert.deepEqual(await on.reasons(), [`${JUNE}; ${JULY}.`]);
              if (type === MONTHLY)
                assert.deepEqual(await on.reasons(), [`${JUNE}.`, `${JULY}.`]);
            }
          },
        );

        await t.test(
          'the record, the review and the line say the days, before anything is billed',
          async () => {
            const on = await hire(MONTHLY, '2026-06-11T00:00', 60);
            await on.out(null);
            await on.elapsed(20 * DAY + HOUR);
            const page = words(await on.get());
            assert.ok(page.includes(`${JUNE}.`), page.slice(-2500));
            const { shown } = await on.prepare();
            assert.ok(shown.includes(`${JUNE}.`), shown.slice(-900));
          },
        );

        await t.test(
          'within one month, a whole February in two years, and over New Year',
          async () => {
            for (const [from, length, bills] of [
              ['2026-07-05T00:00', 10 * DAY, [30000]],
              // Out at nine and back at five on 14 July: ten started days.
              ['2026-07-05T09:00', 9 * DAY + 8 * HOUR, [30000]],
              ['2026-02-01T00:00', 28 * DAY, [93000]],
              ['2024-02-01T00:00', 29 * DAY, [93000]],
              ['2025-12-17T00:00', 25 * DAY, [45000, 30000]],
            ] as const) {
              const on = await hire(MONTHLY, from, 90);
              await on.out(length);
              assert.deepEqual(await billed(on, length), bills, from);
              const once = await hire(END, from, 90);
              await once.out(length);
              assert.deepEqual(await billed(once, length), [all(bills)], from);
            }
          },
        );

        await t.test(
          'handed over late at another time of day, and exchanged: no day counts twice',
          async () => {
            const on = await hire(MONTHLY, '2026-06-08T09:00', 90);
            const out = await on.out(null, 90, 3 * DAY + 5 * HOUR);
            await out.exchange(25 * DAY + HOUR);
            await out(51 * DAY);
            assert.equal(all(await billed(on, 60 * DAY)), 155000);
          },
        );

        await t.test(
          'a stop corrected from 14 to 12 July: two days less, once',
          async () => {
            // Not billed for July yet: the draft is made again.
            const on = await hire(MONTHLY, '2026-06-11T00:00', 60);
            await on.out(33 * DAY);
            await on.elapsed(40 * DAY);
            await on.generate();
            await on.issue();
            await on.generate();
            assert.deepEqual(await cents(on), [62000, 39000]);
            await on.correct({ end: -2 * DAY });
            await on.elapsed(40 * DAY);
            await on.generate();
            const again = await cents(on);
            assert.equal(again[0], 62000);
            assert.equal(again.at(-1), 33000, JSON.stringify(again));
            // Issued already: the bill stays, and what is too much is said.
            const issued = await hire(END, '2026-06-11T00:00', 60);
            await issued.out(33 * DAY);
            await issued.elapsed(40 * DAY);
            await issued.generate();
            await issued.issue();
            assert.deepEqual(await cents(issued), [101000]);
            await issued.correct({ end: -2 * DAY });
            await issued.elapsed(40 * DAY);
            const page = words(await issued.get());
            assert.match(page, /60\.00/u, page.slice(-2500));
            assert.deepEqual(await cents(issued), [101000]);
            await issued.voidInvoice();
            await issued.generate();
            assert.equal((await cents(issued)).at(-1), 95000);
          },
        );
        t.diagnostic(await databaseSize(pool));
      },
      { onTestClock: true },
    );
  },
);
