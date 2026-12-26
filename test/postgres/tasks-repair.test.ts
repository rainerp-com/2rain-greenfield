// postgres-suite: postgres-729 (estimate 480 s)
/**
 * TASKS-REPAIR: tasks 7, 15, 17, 19, 20, 21, 24, 26, 27 and 29 of the forty,
 * one after the other in one company that starts blank, each done, undone and
 * done once more with the amounts of the text. A name with “TODAY WRONG” or
 * “TODAY MISSING” asserts what the program does today; the cure turns it over.
 * The record is `docs/execution/packets/TASKS-REPAIR.md`.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import * as days from '../helpers/tasks-repair-days.js';
import { withShop } from '../helpers/tasks-repair-world.js';

test('the ten repair tasks', { timeout: 1_500_000 }, (t) =>
  withShop('tasks-repair', async (s) => {
    const n = await days.arranged(s);
    let j1 = '';
    let bill = '';
    await t.test(
      '7 a job is Draft, Open and Closed; a change nobody approved changes nothing',
      () => days.setUpJobs(s, n),
    );
    await t.test(
      '15 the technician opens J-1 with its story and two photos, and the office sees them; a job is cancelled',
      async () => {
        j1 = await days.takeIn(s, n);
      },
    );
    await t.test(
      '15 TODAY MISSING: a photo cannot be removed again, by anybody',
      () => assert.deepEqual(days.waysOfFiles(s), []),
    );
    await t.test(
      '17 2 pumps at 52.00 for J-1, received, billed and paid; TODAY WRONG: the office cannot type what arrived',
      () => days.pumpsForAJob(s, n, j1),
    );
    await t.test('19 three hours on J-1 with a note, taken off, again', () =>
      days.clockTheWork(s, j1),
    );
    await t.test(
      '20 two pumps taken, one put back: 104.00, then 52.00; undone, again',
      () => days.takeParts(s, n, j1),
    );
    await t.test(
      '21 980.00 is the office’s to approve, 1,450.00 and 1,000.00 are Nora’s; a changed estimate asks again',
      () => days.largeEstimate(s, n),
    );
    await t.test(
      '24 3 h at 95.00 and a pump at 88.00: 373.00 billed and paid; void, and again',
      async () => {
        bill = await days.billTheRepair(s, n, j1);
      },
    );
    await t.test(
      '26 two forgotten hours: 190.00, once; 142.50 before the issue, a credit of 47.50 after it',
      () => days.forgottenHour(s, n),
    );
    await t.test(
      '27 1,262 is 12 hours over, 1,226 has 24 left, after the service 1,512',
      () => days.serviceDue(s, n),
    );
    await t.test(
      '29 45.00 credited and paid back: 328.00; undone 373.00; again',
      () => days.complaint(s, n, { j1, bill }),
    );
    await t.test('the books and the shelf at the end', () =>
      days.atTheEnd(s, n),
    );
  }),
);
