// postgres-suite: postgres-925 (estimate 150 s)
/**
 * OUTSIDE-1-B2, the money: what “Try it” says the time of something comes to
 * that nobody saved is what the bills of the same thing add up to once it is
 * saved, to the cent. Random times and rates, every kind of period, a fee, a
 * percentage, a least time, several of one, a price of one customer, and a
 * charge that is stopped before the end.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import { AHEAD_PLAN } from '../helpers/credit-ahead-plan.js';
import { hireInvoices, publishedEarlier } from '../helpers/hire-invoices.js';
import { pauseSteps } from '../helpers/pause-steps.js';
import {
  after,
  controls,
  DAY,
  HOUR,
  UNITS,
  withHires,
  words,
  type HireRule,
} from '../helpers/rate-hires.js';
import {
  amountText,
  askerOf,
  billOf,
  lineFor,
  linesOf,
  pagesThatAsk,
  publishAll,
} from '../helpers/try-price-world.js';

// The same ones every time, so that a failure can be looked at again.
let seed = Number(process.env.TRY_PRICE_SEED ?? 20261230);
const upTo = (most: number) => {
  seed = (seed * 48271) % 2147483647;
  return seed % most;
};
const price = (from: number, to: number) =>
  (from + upTo((to - from) * 100) / 100).toFixed(2);
const rates = (...most: readonly number[]) =>
  most.map((one) => price(one / 3, one));

const type = (
  name: string,
  more: Pick<HireRule, 'schedule' | 'units' | 'prices'> & Partial<HireRule>,
) => ({
  local: `custom_${name}`,
  label: name[0]!.toUpperCase() + name.slice(1),
  tools: `${name[0]!.toUpperCase()}${name.slice(1)}tool`,
  rule: `Rule of ${name}`,
  ...more,
});
const HOURS = ['hour', 'day', 'week', 'month'] as const;
const ONCE = type('ambits', {
  schedule: 'end',
  units: HOURS,
  prices: rates(30, 120, 500, 1500),
  downTime: true,
  chargeStop: true,
});
const WEEKLY = type('brocks', {
  schedule: 'days7',
  units: HOURS,
  prices: rates(30, 120, 500, 1500),
});
const MONTHLY = type('cavils', {
  schedule: 'calendarMonth',
  units: ['month'],
  prices: rates(1900),
  agreed: true,
  fee: 'Set up of cavils',
});
const REACHED = type('dorsals', {
  schedule: 'days28Reached',
  units: ['day', 'week', 'fourWeek'],
  prices: rates(120, 500, 1400),
});
const SHARES = type('embers', {
  schedule: 'days28Reached',
  units: ['day', 'week', 'fourWeek'],
  prices: rates(140, 700, 2000),
  percentages: ['Care', 'Cover'],
});
const LEAST = type('fardels', {
  schedule: 'end',
  units: ['day', 'week', 'fourWeek'],
  prices: [],
  ahead: { minimumDays: 5 },
});
const TYPES = [ONCE, WEEKLY, MONTHLY, REACHED, SHARES, LEAST];
const FEE = price(10, 90);
const [A_DAY, A_WEEK, A_28] = rates(90, 400, 1200);
// The form asks for them by their names: day, fourWeek, waiver, week.
const AHEAD = [A_DAY!, A_28!, '12', A_WEEK!];

test(
  'OUTSIDE-1-B2: the answer is the bill of the same thing, to the cent',
  { timeout: 1_800_000 },
  (t) =>
    withHires(
      'try-price-bills',
      TYPES,
      false,
      async (w) => {
        const ask = askerOf(w);
        await publishAll(w, [
          ...TYPES.filter(({ prices }) => prices.length).map(
            (one) =>
              [
                one,
                one.rule,
                [...one.prices, ...(one.percentages ? ['2.5', '12'] : [])],
              ] as const,
          ),
          [MONTHLY, MONTHLY.fee!, [FEE]],
          [LEAST, AHEAD_PLAN, AHEAD],
          [UNITS, 'Unit rates', rates(9, 40, 200, 600)],
        ]);
        await hireInvoices(w);
        const starts = () => {
          const two = (n: number) => String(n).padStart(2, '0');
          return `2026-${two(1 + upTo(8))}-${two(1 + upTo(28))}T${two(5 + upTo(15))}:30`;
        };
        const same = async (
          of: HireRule | typeof UNITS,
          from: string,
          length: number,
          units?: string,
          customer?: string,
        ) => {
          const line = lineFor(from, length, units);
          const whom = customer === undefined ? {} : { customer };
          const [told] = linesOf(await ask(of, [line], whom));
          const [again] = linesOf(await ask(of, [line], whom));
          assert.equal(again, told, 'asked twice');
          const cents = await billOf(w, of, {
            starts: from,
            length,
            units,
            party: customer,
          });
          assert.ok(cents > 0, 'the bill has nothing on it');
          assert.equal(
            told!.split(' | ')[0],
            amountText(cents),
            `asked is not billed: ${of.local} ${line.join(' ')}`,
          );
          return told!;
        };
        for (const one of TYPES)
          await t.test(`any time: ${one.rule}`, async () => {
            for (let k = 0; k < 3; k += 1)
              await same(one, starts(), (1 + upTo(24 * 45)) * HOUR);
          });
        await t.test('several of one, where the rule counts them', async () => {
          for (const many of ['1', '3', '7'])
            await same(UNITS, starts(), (1 + upTo(24 * 45)) * HOUR, many);
        });
        await t.test('over both changes of the clock', async () => {
          await same(ONCE, '2026-03-06T09:00', 4 * DAY + 5 * HOUR);
          await same(MONTHLY, '2026-02-20T00:00', 40 * DAY);
          await same(ONCE, '2026-10-30T09:00', 4 * DAY);
        });
        await t.test('a least time and a fee are in it, and said', async () => {
          const short = await same(LEAST, '2026-06-01T09:00', 2 * DAY);
          assert.match(short, /A least amount or a least time counts in it\./u);
          assert.match(short, /A fee, deposit or percentage is in it\./u);
          const bare = await same(ONCE, '2026-06-01T09:00', 2 * DAY);
          assert.doesNotMatch(bare, /\|/u);
        });
        await t.test('the price of one customer', async () => {
          const customer = await w.customer('Own prices');
          const on = await w.hire(ONCE, '2026-06-01T09:00', 2, customer);
          const shown = await w.review(
            on,
            ['11', '51', '211', '611'],
            'own',
            '2024-01-01',
          );
          const done = await on.post(controls(shown.html, 'confirmationGrant'));
          assert.equal(done.status, 303, words(done.html));
          await publishedEarlier(w, '2024-01-01');
          const own = await same(
            ONCE,
            '2026-06-01T09:00',
            2 * DAY,
            undefined,
            customer,
          );
          assert.equal(own, amountText(10200));
          assert.notEqual(
            linesOf(await ask(ONCE, [lineFor('2026-06-01T09:00', 2 * DAY)]))[0],
            own,
            'the price of a customer is told to everyone',
          );
        });
        await t.test(
          'a charge stopped before the end is billed as the shorter time',
          async () => {
            const { stop } = pauseSteps(w, ONCE);
            for (let k = 0; k < 3; k += 1) {
              const from = starts();
              const length = (1 + upTo(24 * 30)) * HOUR;
              const [told] = linesOf(await ask(ONCE, [lineFor(from, length)]));
              const cents = await billOf(w, ONCE, {
                starts: from,
                length: length + (1 + upTo(9)) * DAY,
                stopped: (on) => stop(on, instantOf(after(from, length))),
              });
              assert.equal(
                told,
                amountText(cents),
                `${from} ${String(length)}`,
              );
            }
          },
        );
      },
      { installed: true, credits: true, last: pagesThatAsk([...TYPES, UNITS]) },
    ),
);
/** The instant of a minute of that company's wall clock. */
function instantOf(civil: string): string {
  const guess = Date.parse(`${civil}:00Z`);
  for (const hours of [6, 7]) {
    const at = guess + hours * HOUR;
    if (after(civil, 0) === civil && wall(at) === civil)
      return new Date(at).toISOString();
  }
  throw new Error(`No such minute: ${civil}`);
}
function wall(at: number): string {
  return new Date(at)
    .toLocaleString('sv-SE', { timeZone: 'America/Edmonton' })
    .slice(0, 16)
    .replace(' ', 'T');
}
