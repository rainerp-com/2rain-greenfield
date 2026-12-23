// postgres-suite: postgres-234 (estimate 255 s)
/**
 * THREE-IN-ONE-1, what a long rental costs: agreed for two days and brought
 * back after nine, and three weeks, which cost the month and not three weeks.
 */
import test from 'node:test';

import { billRentals } from '../helpers/three-in-one-rates.js';
import { daysAgo } from '../helpers/three-in-one.js';

const RENTALS = [
  {
    name: 'Agreed two days, back after nine',
    agreed: [daysAgo(25), daysAgo(23)],
    out: [25, '09:00'],
    back: [16, '09:00'],
    cents: 60000,
    why: '9 days: weekly rate 400.00 + 2 x daily rate 100.00, cheaper than 9 x 100.00.',
  },
  {
    name: 'Three weeks',
    agreed: [daysAgo(28), daysAgo(7)],
    out: [28, '09:00'],
    back: [7, '09:00'],
    cents: 100000,
    why: '3 weeks: monthly rate 1,000.00, cheaper than 3 x 400.00.',
  },
] as const;

test('a long rental is billed for the time the unit was out at the cheapest rate', (t) =>
  billRentals(t, RENTALS));
