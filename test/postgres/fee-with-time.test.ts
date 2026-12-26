// postgres-suite: postgres-729 (estimate 370 s)
/**
 * FEE-AT-28-1 on PostgreSQL: a delivery of 30.00, charged once, goes with the
 * first bill of the time it belongs to. Prices 120.00 a day, 480.00 a week and
 * 1,200.00 for 28 days: once the 28-day price is the cheapest the bill is
 * 1,230.00, one invoice, once. With other prices that moment is another one, and
 * the fee moves with it.
 *
 * Hires and tools are a test case only (rule 17).
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import { DELIVERY, feeWorld } from '../helpers/fee-with-time.js';
import { pauseSteps } from '../helpers/pause-steps.js';
import {
  databaseSize,
  DAY,
  HOUR,
  withHires,
  words,
  type HireRule,
} from '../helpers/rate-hires.js';

const HIRES = {
  local: 'custom_hires',
  label: 'Hires',
  tools: 'Tools',
  schedule: 'days28Reached',
  rule: 'Time rates',
  units: ['day', 'week', 'fourWeek'],
  prices: ['120', '480', '1200'],
  fee: DELIVERY,
  feeWithTime: true,
  exchange: true,
  downTime: true,
} as const satisfies HireRule;
/** Reached later: three weeks and a day. */
const VANS = {
  ...HIRES,
  local: 'custom_vans',
  label: 'Vans',
  tools: 'Keys',
  rule: 'Van rates',
  prices: ['100', '300', '1000'],
  fee: 'Van delivery',
} as const satisfies HireRule;
const AGREED = '2026-05-04T10:00';
const FULL = [['delivery 3000', 'time_rates 120000']];

test(
  'FEE-AT-28-1: a fee charged once is on the first bill of its time, whenever that is made, and once',
  { timeout: 1_800_000 },
  async (t) => {
    await withHires(
      'fee-with-time',
      [HIRES, VANS],
      false,
      async (w) => {
        const { pool, hire } = w;
        const f = await feeWorld(w, [
          [HIRES, HIRES.rule, HIRES.prices],
          [HIRES, HIRES.fee, ['30']],
          [VANS, VANS.rule, VANS.prices],
          [VANS, VANS.fee, ['45']],
        ]);
        /** Out since the agreed start, and billed as soon as it is reached. */
        const reached = async (party?: string) => {
          const on = await hire(HIRES, AGREED, 60, party);
          const back = await on.out(null);
          await on.elapsed(16 * DAY);
          assert.deepEqual(await f.press(on), FULL);
          return { on, back };
        };

        await t.test(
          'day 16 nothing, day 17 1,230.00 on one invoice, day 28 and the end nothing more',
          async () => {
            const on = await hire(HIRES, AGREED, 60);
            const back = await on.out(null);
            await on.elapsed(15 * DAY - HOUR);
            assert.deepEqual(
              await f.press(on),
              [],
              'the fee made a bill before the first one of its time',
            );
            assert.ok(
              words(await on.get()).includes(
                '“Delivery” goes with the first bill of the time it belongs to.',
              ),
            );
            await on.elapsed(16 * DAY);
            assert.match(await on.generate(), /Total CAD 1230\.00/u);
            assert.deepEqual(
              await f.bills(on),
              FULL,
              'the fee is not on the bill of the 28-day price',
            );
            await on.elapsed(28 * DAY);
            assert.deepEqual(await f.press(on), FULL, 'day 28 bills again');
            await back(28 * DAY);
            await on.elapsed(40 * DAY);
            assert.deepEqual(
              await f.press(on),
              FULL,
              'the fee is billed again at the end',
            );
          },
        );

        await t.test(
          'other prices: nothing on day 17, on day 22 1,000.00 and 45.00',
          async () => {
            const on = await hire(VANS, AGREED, 60);
            await on.out(null);
            await on.elapsed(16 * DAY);
            assert.deepEqual(await f.press(on), []);
            await on.elapsed(21 * DAY + HOUR);
            assert.deepEqual(await f.press(on), [
              ['van_delivery 4500', 'van_rates 100000'],
            ]);
          },
        );

        await t.test(
          'back on day 2: 240.00 and 30.00 on the bill of the end',
          async () => {
            const on = await hire(HIRES, AGREED, 10);
            await on.out(2 * DAY);
            await on.elapsed(2 * DAY + HOUR);
            assert.deepEqual(await f.press(on), [
              ['delivery 3000', 'time_rates 24000'],
            ]);
          },
        );

        await t.test(
          'the second period has no fee, on an invoice of its own',
          async () => {
            const { on, back } = await reached();
            await on.issue();
            await back(30 * DAY);
            await on.elapsed(31 * DAY);
            assert.deepEqual(await f.press(on), [
              ...FULL,
              ['time_rates 24000'],
            ]);
          },
        );

        await t.test('two people press at one moment: one fee', async () => {
          const on = await hire(HIRES, AGREED, 60);
          await on.out(null);
          await on.elapsed(16 * DAY);
          const both = [await on.prepare(), await on.prepare()];
          await Promise.all(both.map(({ press }) => press()));
          assert.deepEqual(await f.bills(on), FULL, 'two people bill it twice');
        });

        await t.test(
          'voided and pressed again: both once more, together, then nothing',
          async () => {
            const { on } = await reached();
            await on.issue();
            await on.voidInvoice();
            assert.deepEqual(await f.bills(on), []);
            assert.deepEqual(await f.press(on), FULL);
            await on.elapsed(28 * DAY);
            assert.deepEqual(await f.press(on), FULL);
          },
        );

        await t.test(
          'the fee credited: it is not billed again by itself, also at the end',
          async () => {
            const party = await w.customer('Credited customer');
            const { on, back } = await reached(party);
            await on.issue();
            const fee = (await f.standing(on)).find(
              (l) => l.component === 'delivery',
            )!;
            // Never dated before its invoice, which is dated today.
            const today = new Intl.DateTimeFormat('en-CA', {
              timeZone: 'America/Edmonton',
            }).format(new Date());
            const credit = await f.books.credit(party, fee, '30', today);
            await credit.issue();
            assert.deepEqual(await f.press(on), FULL);
            await back(20 * DAY);
            await on.elapsed(40 * DAY);
            assert.deepEqual(
              await f.press(on),
              FULL,
              'a credited fee is billed again',
            );
          },
        );

        await t.test(
          'the hand-over put right after the invoice: the fee stays billed once',
          async () => {
            const { on } = await reached();
            await on.issue();
            await on.correct({ start: 2 * DAY });
            await on.elapsed(19 * DAY);
            assert.deepEqual(await f.press(on), FULL);
            await on.elapsed(34 * DAY);
            await on.move('return');
            await on.elapsed(40 * DAY);
            // 32 days since the corrected hand-over: 1,200.00 and 480.00.
            assert.deepEqual(await f.press(on), [
              ...FULL,
              ['time_rates 48000'],
            ]);
          },
        );

        await t.test(
          'the hand-over put right while the bill is a draft: both go, and come back together',
          async () => {
            const { on } = await reached();
            await on.correct({ start: 4 * DAY });
            await on.elapsed(17 * DAY);
            assert.deepEqual(
              await f.press(on),
              [],
              'the fee stands alone on a draft whose time was taken off',
            );
            await on.elapsed(20 * DAY);
            assert.deepEqual(await f.press(on), FULL);
          },
        );

        await t.test(
          'three days down: the 28-day price is reached three days later, and so is the fee',
          async () => {
            const steps = pauseSteps(w, HIRES);
            const on = await hire(HIRES, AGREED, 60);
            await on.out(null);
            await on.elapsed(8 * DAY);
            const at = (days: number) =>
              new Date(
                Date.parse('2026-05-04T16:00:00.000Z') + days * DAY,
              ).toISOString();
            await steps.down(on, at(4), at(7));
            await on.elapsed(17 * DAY);
            assert.deepEqual(await f.press(on), []);
            await on.elapsed(19 * DAY);
            assert.deepEqual(await f.press(on), FULL);
          },
        );

        await t.test('the tool exchanged on day 5: one fee', async () => {
          const on = await hire(HIRES, AGREED, 60);
          const back = await on.out(null);
          await back.exchange(5 * DAY);
          await on.elapsed(16 * DAY);
          assert.deepEqual(await f.press(on), FULL);
          await on.issue();
          await back.exchange(20 * DAY);
          await on.elapsed(27 * DAY);
          assert.deepEqual(await f.press(on), FULL);
        });

        t.diagnostic(await databaseSize(pool));
      },
      { credits: true, onTestClock: true },
    );
  },
);
