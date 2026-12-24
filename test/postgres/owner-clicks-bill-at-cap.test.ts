// postgres-suite: postgres-222 (estimate 250 s)
import test from 'node:test';
import {
  billReachedByClicks,
  dayWords as on,
} from '../helpers/owner-clicks-reached.js';
import { TIME_RATES_DESIGN } from '../helpers/owner-clicks-rental-designs.js';

// BILL-AT-CAP-1, clicked by the owner alone through the deployed staff ERP,
// identity and worker processes: a price rule with an hourly, a daily, a
// weekly and a 4-week price, billed as the form proposes for them; a machine
// out for sixteen days and still out; "Ready to bill" beside the orders says
// that the whole 28 days are owed and since when; one press drafts them, and
// the invoice is issued twelve days before those 28 days end. Only the booking
// engine's clock is set back, while the machine is held and handed over.
// Machines and orders are a test case only (rule 17).
const LONG = 'per 4 weeks (28 days)';
const PRICES = [
  ['per hour', '25', 'CAD 25.00'],
  ['per day', '100', 'CAD 100.00'],
  ['per week', '400', 'CAD 400.00'],
  [LONG, '1000', 'CAD 1000.00'],
] as const;
const REASON = `Whole 28 days, ${on(16)} to ${on(-12)}: the 28-day price was reached on ${on(1)}. 4 weeks, counted from the hand-over on ${on(16)}, 10:00: 4-week rate 1,000.00, cheaper than 4 x 400.00.`;
const DESIGN = {
  ...TIME_RATES_DESIGN,
  ticks: ['Also per day', 'Also per week', `Also ${LONG}`],
  says: [
    `per hour, per day, per week and ${LONG}`,
    'When it is billed: at least every 28 days, and as soon as the 28-day price is reached.',
    'Coming back later in that period costs nothing more and gives nothing back.',
  ],
};

test('BILL-AT-CAP-1: an owner bills a whole 28 days on day 16, from the list of what is ready to bill, by clicking', (t) =>
  billReachedByClicks(t, {
    design: DESIGN,
    prices: PRICES,
    total: '1,000.00',
    why: REASON,
    lines: ['100000'],
    reasons: [REASON],
    posted: '100000',
  }));
