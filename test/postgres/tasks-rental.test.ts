// postgres-suite: postgres-729 (estimate 400 s)
/**
 * TASKS-RENTAL: ten of the forty everyday tasks (FORTY-TASKS.md: 5, 6, 9, 10,
 * 14, 18, 23, 28, 31 and 37), one company, one database, from blank, one month.
 * “TODAY WRONG” and “TODAY MISSING” assert what the program does today; the
 * cure turns such a test over. The record is
 * `docs/execution/packets/TASKS-RENTAL.md`.
 */
import test from 'node:test';

import { rentalDays } from '../helpers/tasks-rental-days.js';
import { withRental } from '../helpers/tasks-rental-world.js';

test('the month of a rental company', { timeout: 1_700_000 }, (t) =>
  withRental('tasks-rental', (rental) => rentalDays(t, rental)),
);
