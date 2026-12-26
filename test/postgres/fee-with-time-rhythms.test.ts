// postgres-suite: postgres-730 (estimate 310 s)
/**
 * FEE-AT-28-1 on PostgreSQL: the same fee beside a room let by the month, beside
 * time billed 28 days ahead, prepared by the daily run after months nobody ran
 * it, and where the time costs nothing.
 *
 * Hires, tools and rooms are a test case only (rule 17).
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import { AHEAD_PLAN, AHEAD_RATES } from '../helpers/credit-ahead-plan.js';
import { DELIVERY, feeWorld } from '../helpers/fee-with-time.js';
import { preparing } from '../helpers/prepared-bills.js';
import {
  databaseSize,
  DAY,
  HOUR,
  withHires,
  type HireRule,
} from '../helpers/rate-hires.js';

/** Let by the month for the agreed time: storage, a lease. */
const ROOMS = {
  local: 'custom_rooms_let',
  label: 'Rooms let',
  tools: 'Rooms',
  schedule: 'calendarMonth',
  rule: 'Room rent',
  units: ['month'],
  prices: ['250'],
  agreed: true,
  fee: 'Set up',
  feeWithTime: true,
} as const satisfies HireRule;
const AHEAD = {
  local: 'custom_hires',
  label: 'Hires',
  tools: 'Tools',
  schedule: 'days28',
  rule: AHEAD_PLAN,
  units: ['day', 'week', 'fourWeek'],
  prices: [],
  ahead: {},
  fee: DELIVERY,
  feeWithTime: true,
} as const satisfies HireRule;
const FREE = {
  ...ROOMS,
  local: 'custom_loans',
  label: 'Loans',
  tools: 'Saws',
  rule: 'Loan rent',
  fee: 'Loan set up',
} as const satisfies HireRule;
/** Days from 1 January 2026 to a day, at ten in the morning. */
const since = (day: string) =>
  Date.parse(day) - Date.parse('2026-01-01') + 10 * HOUR;

test(
  'FEE-AT-28-1: with the first month, with time billed ahead, prepared by itself, and alone at the end when no rent is owed',
  { timeout: 1_800_000 },
  async (t) => {
    await withHires(
      'fee-with-time-rhythms',
      [ROOMS, AHEAD, FREE],
      false,
      async (w) => {
        const { app, pool, hire } = w;
        const f = await feeWorld(w, [
          [ROOMS, ROOMS.rule, ROOMS.prices],
          [ROOMS, ROOMS.fee, ['80']],
          [
            AHEAD,
            AHEAD_PLAN,
            // The form asks for them by their names.
            Object.keys(AHEAD_RATES)
              .sort()
              .map((slot) => AHEAD_RATES[slot as keyof typeof AHEAD_RATES]),
          ],
          [AHEAD, AHEAD.fee, ['30']],
          [FREE, FREE.rule, ['0']],
          [FREE, FREE.fee, ['25']],
        ]);
        const room = () => hire(ROOMS, '2026-01-01T00:00', 181 - 1 / 24);

        await t.test(
          'a room by the month: 250.00 and 80.00 on 1 February, then 250.00 a month',
          async () => {
            const on = await room();
            await on.elapsed(since('2026-01-20'));
            assert.deepEqual(await f.press(on), []);
            await on.elapsed(since('2026-02-01'));
            assert.deepEqual(await f.press(on), [
              ['room_rent 25000', 'set_up 8000'],
            ]);
            await on.issue();
            await on.elapsed(since('2026-03-01'));
            assert.deepEqual(await f.press(on), [
              ['room_rent 25000', 'set_up 8000'],
              ['room_rent 25000'],
            ]);
          },
        );

        await t.test(
          'billed ahead: 1,000.00, 120.00 and 30.00 at the hand-over, the next 28 days without it',
          async () => {
            const on = await hire(AHEAD, '2026-05-04T10:00', 90);
            await on.out(null);
            await on.elapsed(HOUR);
            const first = [['delivery 3000', 'time 100000', 'waiver 12000']];
            assert.deepEqual(await f.press(on), first);
            await on.issue();
            await on.elapsed(28 * DAY + HOUR);
            assert.deepEqual(await f.press(on), [
              ...first,
              ['time 100000', 'waiver 12000'],
            ]);
          },
        );

        await t.test(
          'nobody ran it for three months: three drafts, the fee on the first alone, never again',
          async () => {
            const p = await preparing({ app, pool });
            try {
              const ann = await p.owner();
              const { scheduleId } = await p.setUp(ann, ROOMS.local);
              const on = await room();
              await on.elapsed(since('2026-01-31'));
              await p.run(scheduleId);
              assert.deepEqual(await f.bills(on), []);
              await on.elapsed(since('2026-04-01'));
              await p.run(scheduleId);
              await p.run(scheduleId);
              const three = [
                ['room_rent 25000', 'set_up 8000'],
                ['room_rent 25000'],
                ['room_rent 25000'],
              ];
              assert.deepEqual(await f.bills(on), three);
              const lines = await f.standing(on);
              const fee = lines.find((l) => l.component === 'set_up')!;
              const month = lines.find((l) => l.invoice === fee.invoice)!;
              assert.equal(
                month.from,
                '2026-01-01',
                'the fee is on another month',
              );
            } finally {
              await p.close();
            }
          },
        );

        await t.test(
          'time that costs nothing: no bill while it runs, 25.00 at the end',
          async () => {
            const on = await hire(FREE, '2026-01-01T00:00', 59);
            await on.elapsed(since('2026-02-02'));
            assert.deepEqual(
              await f.press(on),
              [],
              'a bill is made because of the fee alone',
            );
            await on.elapsed(since('2026-03-02'));
            assert.deepEqual(await f.press(on), [['loan_set_up 2500']]);
          },
        );

        t.diagnostic(await databaseSize(pool));
      },
      { prepared: [ROOMS.local], credits: true, onTestClock: true },
    );
  },
);
