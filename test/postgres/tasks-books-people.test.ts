// postgres-suite: postgres-729 (estimate 300 s)
/**
 * TASKS-BOOKS, task 3 of the forty everyday tasks, by clicking in the real
 * sign-in: Nora gives four people their work. The one that may clock and take
 * parts opens no invoice, by its list or by its address, and reads the names of
 * items and customers. A role that is taken away ends at the next page.
 */
import test from 'node:test';

import {
  OFFICE_STEPS,
  readyMade,
  ROLE_STEPS,
} from '../helpers/tasks-books-company.js';
import { fourPeople } from '../helpers/tasks-books-people.js';
import { withThreeInOne } from '../helpers/three-in-one.js';
import { threeInOneInitial } from '../helpers/three-in-one-setup.js';

test('task 3: four people get their work', (t) =>
  withThreeInOne(t, fourPeople, {
    // A role is given by the worker, after its decision is signed.
    worker: true,
    initial: () =>
      threeInOneInitial([...readyMade(), ...OFFICE_STEPS, ...ROLE_STEPS]),
  }));
