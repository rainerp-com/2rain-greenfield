// postgres-suite: postgres-379 (estimate 267 s)
/**
 * REPEAT-BILL-1 on PostgreSQL: the daily run prepares the draft invoice of each
 * period on its day, once. An agreement at a fixed 250.00 a month, and time whose
 * 28-day price is reached. The clock is the test's own.
 *
 * Hires, tools and units are a test case only (rule 17).
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import {
  HIRE_INVOICE,
  hireInvoices,
  publishedEarlier,
} from '../helpers/hire-invoices.js';
import { preparing } from '../helpers/prepared-bills.js';
import {
  controls,
  DAY,
  HOUR,
  UNITS,
  withHires,
} from '../helpers/rate-hires.js';

const NS = 'northstar.app:';
const PRICES = ['25', '100', '400', '1000'];
const HIRES = {
  local: 'custom_hires',
  label: 'Hires',
  tools: 'Tools',
  schedule: 'days28Reached',
  rule: 'Time rates',
  units: ['hour', 'day', 'week', 'fourWeek'],
  prices: PRICES,
} as const;
const MONTHS = ['01', '02', '03', '04', '05', '06', '07'].map(
  (m) => `2026-${m}-01`,
);
/** Days from 1 January 2026 to the first of a month, at ten in the morning. */
const since = (day: string) =>
  Date.parse(day) - Date.parse('2026-01-01') + 10 * HOUR;

test(
  'REPEAT-BILL-1: a daily run prepares each period once, on its day, and a person issues it',
  { timeout: 1_800_000 },
  async (t) => {
    await withHires(
      'prepared-bills',
      [HIRES],
      false,
      async ({ app, pool, world, hire, review }) => {
        for (const [on, amounts] of [
          [await hire(HIRES, '2026-05-04T10:00', 2), PRICES],
          [await hire(UNITS, '2026-01-01T00:00', 2), ['250']],
        ] as const) {
          const shown = await review(on, amounts);
          assert.equal(
            (await on.post(controls(shown.html, 'confirmationGrant'))).status,
            303,
          );
        }
        await publishedEarlier({ pool });
        const books = await hireInvoices({ app, pool, world });
        const p = await preparing({ app, pool });
        try {
          const ann = await p.owner();
          const { scheduleId } = await p.setUp(ann, UNITS.local);
          const cents = async (record: string) =>
            (await p.standing(record)).map((l) => [l.from, l.to, l.cents]);
          const month = (k: number) => [MONTHS[k], MONTHS[k + 1], '25000'];
          /** 250.00 a month from 1 January to the end of June (the clocks move). */
          const agreement = () => hire(UNITS, '2026-01-01T00:00', 181 - 1 / 24);

          await t.test(
            '250.00 a month from January to June: six drafts, each on the 1st, dated that day, never twice',
            async () => {
              const on = await agreement();
              await on.elapsed(since('2026-01-31'));
              await p.run(scheduleId);
              assert.deepEqual(await cents(on.recordId), [], 'not due yet');
              for (let k = 0; k < 6; k += 1) {
                await on.elapsed(since(MONTHS[k + 1]!));
                await p.run(scheduleId);
                // The same day again, by another run.
                await p.run(scheduleId);
                assert.deepEqual(
                  await cents(on.recordId),
                  Array.from({ length: k + 1 }, (_, m) => month(m)),
                );
              }
              const lines = await p.standing(on.recordId);
              assert.equal(new Set(lines.map((l) => l.invoice)).size, 6);
              assert.ok(lines.every((l) => l.run));
              const dated = [];
              for (const { invoice } of lines)
                dated.push(
                  (await world.read(HIRE_INVOICE, invoice)).values[
                    `${NS}field.${HIRE_INVOICE}_document_date`
                  ],
                );
              assert.deepEqual(dated, MONTHS.slice(1));
              await on.elapsed(since('2026-12-01'));
              await p.run(scheduleId);
              assert.equal((await p.standing(on.recordId)).length, 6);
            },
          );

          await t.test(
            'nothing ran for three months: each missed period has its own draft, the oldest first',
            async () => {
              const on = await agreement();
              await on.elapsed(since('2026-04-01'));
              await p.run(scheduleId);
              assert.deepEqual(await cents(on.recordId), [0, 1, 2].map(month));
              const lines = await p.standing(on.recordId);
              assert.equal(
                new Set(lines.map((l) => l.invoice)).size,
                3,
                'two missed periods share a draft',
              );
            },
          );

          await t.test(
            'time whose 28-day price is reached is prepared that day, for the whole 28 days, once',
            async () => {
              const hires = await p.setUp(ann, HIRES.local);
              const on = await hire(HIRES, '2026-05-04T10:00', 90);
              await on.out(null);
              await on.elapsed(15 * DAY);
              await p.run(hires.scheduleId);
              assert.deepEqual(await cents(on.recordId), []);
              await on.elapsed(15 * DAY + 4 * HOUR);
              await p.run(hires.scheduleId);
              await p.run(hires.scheduleId);
              assert.deepEqual(
                await cents(on.recordId),
                [['2026-05-04', '2026-06-01', '100000']],
                JSON.stringify(await p.itemsOf(hires.scheduleId)),
              );
            },
          );

          await t.test(
            'a person issues a prepared draft as it is',
            async () => {
              const on = await agreement();
              await on.elapsed(since('2026-02-01'));
              await p.run(scheduleId);
              const [line] = await p.standing(on.recordId);
              await books.issue(line!, '2026-02-01', '250');
              await on.elapsed(since('2026-03-01'));
              await p.run(scheduleId);
              assert.deepEqual(await cents(on.recordId), [month(0), month(1)]);
            },
          );
        } finally {
          await p.close();
        }
      },
      {
        onTestClock: true,
        unitRates: { unit: 'eachMonth', also: [], schedule: 'month' },
        prepared: [HIRES.local, UNITS.local],
      },
    );
  },
);
