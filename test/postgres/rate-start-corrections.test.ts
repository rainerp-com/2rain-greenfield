// postgres-suite: postgres-259 (estimate 170 s)
/**
 * RATE-START-1, review round 1, on PostgreSQL: once a bill of a hire is
 * issued, a corrected hand-over counts the time anew at the prices that were
 * billed, never at prices published since. A draft or a voided bill holds
 * nothing. The prices page and the confirmations say of each rule when a new
 * price reaches time that is already charged.
 *
 * Hires and tools are a test case only (rule 17).
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import {
  controls,
  databaseSize,
  DAY,
  FOUR,
  HOUR,
  withHires,
  words,
} from '../helpers/rate-hires.js';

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
    local: 'custom_month_hires',
    label: 'Month hires',
    tools: 'Machines',
    schedule: 'end',
    rule: 'Month by month',
    eachPeriod: true,
    ...FOUR,
  },
  {
    local: 'custom_week_hires',
    label: 'Week hires',
    tools: 'Lifts',
    schedule: 'end',
    rule: 'Week rate',
    units: ['week'],
    prices: ['400'],
  },
] as const;
const [STRETCH, MONTHS, ONE] = TYPES;
const AGREED = '2026-05-04T09:00';
const TEN_MINUTES = 10 * 60_000;
const KEEPS =
  'Time that began before that day keeps the prices it started with until it ends, and so does time already billed under this form of the rule. Time that begins on or after that day gets the new price.';
const EACH_MONTH =
  'Time that opened before that day keeps the earlier price until its next pricing period opens: each month.';

test(
  'RATE-START-1: a corrected hand-over keeps the prices that were billed',
  { timeout: 1_800_000 },
  async (t) => {
    await withHires('rate-start-corrections', TYPES, false, async (world) => {
      const { pool, hire, review } = world;
      type Hire = Awaited<ReturnType<typeof hire>>;
      const cents = async (on: Hire) =>
        (await on.lines()).map((line) => Number(line.cents));
      /** New prices for everyone, as the page reviews and publishes them. */
      const publish = async (
        type: (typeof TYPES)[number],
        on: Hire,
        factor: number,
        from: string,
      ) => {
        const shown = await review(
          on,
          type.prices.map((price) => String(Number(price) * factor)),
          undefined,
          from,
        );
        const said = words(shown.html);
        const [own, other] =
          type === STRETCH ? [KEEPS, EACH_MONTH] : [EACH_MONTH, KEEPS];
        assert.ok(said.includes(own), `${type.rule}: ${said.slice(-900)}`);
        assert.ok(!said.includes(other), `${type.rule}: ${said.slice(-900)}`);
        const done = await on.post(controls(shown.html, 'confirmationGrant'));
        assert.equal(done.status, 303, words(done.html));
      };
      /** Out an hour late for three weeks, billed, and issued if asked. */
      const billed = async (
        type: (typeof TYPES)[number],
        amount: number,
        issue: boolean,
      ) => {
        const on = await hire(type, AGREED, 60);
        await on.out(21 * DAY, 60, HOUR);
        await on.generate();
        assert.deepEqual(await cents(on), [amount]);
        if (issue) await on.issue();
        return on;
      };

      const holders: Hire[] = [];
      for (const type of TYPES) {
        const on = await hire(type, AGREED, 2);
        await publish(type, on, 1, '2026-01-01');
        holders.push(on);
      }
      await t.test(
        'the prices page says of each rule when a new price reaches time already charged',
        async () => {
          for (const [k, type] of TYPES.entries()) {
            const page = words(await holders[k]!.get(true));
            assert.equal(page.includes(KEEPS), type === STRETCH, type.rule);
            assert.equal(
              page.includes(EACH_MONTH),
              type !== STRETCH,
              type.rule,
            );
          }
          const own = await review(holders[0]!, STRETCH.prices, 'own');
          assert.ok(words(own.html).includes(KEEPS), words(own.html));
        },
      );

      const later = await billed(STRETCH, 100000, true);
      const earlier = await billed(STRETCH, 100000, true);
      const drafted = await billed(STRETCH, 100000, false);
      const voided = await billed(STRETCH, 100000, true);
      await voided.voidInvoice();
      const months = await billed(MONTHS, 100000, true);
      const one = await billed(ONE, 120000, true);
      // Twice the prices, published after the bills, from a day before.
      for (const [k, type] of TYPES.entries())
        await publish(type, holders[k]!, 2, '2026-05-01');

      for (const [name, on, start] of [
        ['ten minutes later', later, TEN_MINUTES],
        ['ten minutes earlier', earlier, -TEN_MINUTES],
        ['ten minutes later, month by month', months, TEN_MINUTES],
        ['ten minutes later, one price', one, TEN_MINUTES],
      ] as const)
        await t.test(
          `issued, then handed over ${name}: nothing more`,
          async () => {
            const before = await cents(on);
            await on.correct({ start });
            assert.match(
              words(await on.get()),
              /Not yet billed CAD 0\.00/u,
              'the page asks for the billed time again at the new prices',
            );
            assert.match(
              await on.generate(),
              /Nothing new to charge\./u,
              'a corrected hand-over charged the billed time again',
            );
            assert.deepEqual(await cents(on), before);
          },
        );

      await t.test(
        'more time after the correction is charged at the prices that were billed',
        async () => {
          await earlier.correct({ end: 17 * DAY });
          const shown = await earlier.generate();
          assert.ok(
            shown.includes('counted from the hand-over on 4 May, 09:50'),
          );
          assert.deepEqual(
            await cents(earlier),
            [100000, 42500],
            'the added time was not charged at the prices of the bill before it',
          );
        },
      );

      for (const [name, on] of [
        ['a draft only', drafted],
        ['a voided bill', voided],
      ] as const)
        await t.test(`${name}: the prices of the corrected day`, async () => {
          await on.correct({ start: TEN_MINUTES });
          await on.generate();
          // Both lines begin at the agreed start.
          assert.deepEqual(
            (await cents(on)).sort((a, b) => a - b),
            [100000, 200000],
            'a bill that does not count held its prices',
          );
        });

      await t.test(
        'lower prices since, and a hand-over days later: still nothing to credit',
        async () => {
          await publish(STRETCH, holders[0]!, 0.5, '2026-05-02');
          await later.correct({ start: 2 * DAY });
          assert.match(await later.generate(), /Nothing new to charge\./u);
          assert.deepEqual(await cents(later), [100000]);
        },
      );
      t.diagnostic(await databaseSize(pool));
    });
  },
);
