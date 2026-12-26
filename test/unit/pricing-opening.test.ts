import assert from 'node:assert/strict';
import test from 'node:test';

import { pricingOpening } from '../../packages/canonical-model/src/pricing-opening.js';
import { BillingCalendar } from '../../packages/domain/src/billing/calendar.js';
import { pricingWindows } from '../../packages/domain/src/billing/occurrences.js';

const DAY = 86_400_000;

test('the page finds the pricing period of a moment as the engine does, over changes of the clock and short months', () => {
  for (const zone of ['America/Edmonton', 'Europe/Amsterdam', 'UTC'])
    for (const start of [
      '2026-01-31T16:30:00.000Z',
      '2026-03-07T16:00:00.000Z',
      '2026-10-30T14:15:00.000Z',
      '2027-05-03T15:00:00.000Z',
    ])
      for (const window of [
        'day',
        'week',
        'fourWeek',
        'month',
        'calendarMonth',
      ] as const) {
        const anchor = Date.parse(start);
        const calendar = new BillingCalendar(anchor, zone);
        for (let days = 0; days < 100; days += 1)
          for (const at of [
            calendar.day(days),
            anchor + days * DAY + 5_000_000,
          ]) {
            const engine =
              pricingWindows(calendar, window, at + 1, null).at(-1)?.start ??
              anchor;
            assert.equal(
              new Date(pricingOpening(window, zone, anchor, at)).toISOString(),
              new Date(engine).toISOString(),
              `${zone} ${window} from ${start}, ${String(days)} days`,
            );
          }
      }
});
