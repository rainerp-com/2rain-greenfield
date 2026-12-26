// postgres-suite: postgres-730 (estimate 480 s)
/**
 * TASKS-BOOKS: the shared tasks of the forty, in one company on one database
 * that starts blank and is set up by the drafts of Customize's own forms. The
 * days of one month, one after the other: open the books, the ready-made
 * company, the customers, rent and insurance, a bill higher than the order, the
 * count, the bank, the budget and the close. “TODAY WRONG” and “TODAY MISSING”
 * assert what the program does today; the cure turns such a test over. The
 * record is `docs/execution/packets/TASKS-BOOKS.md`.
 */
import test from 'node:test';

import { OFFICE_STEPS, readyMade } from '../helpers/tasks-books-company.js';
import { books, monthEnd } from '../helpers/tasks-books-days.js';
import {
  asDrafted,
  openTasksWorld,
  programClock,
} from '../helpers/tasks-books-world.js';
import { withEphemeralPostgres } from '../helpers/postgres.js';

test('one month of the shared tasks', { timeout: 1_500_000 }, (t) =>
  withEphemeralPostgres(
    'tasks-books',
    async (database) => {
      const six = readyMade();
      const { sent } = asDrafted([...six, ...OFFICE_STEPS]);
      const w = await openTasksWorld(database, 'tasks-books');
      try {
        // Two approvals: the ready-made company, and what the office adds.
        await w.live(sent.slice(0, six.length).map(({ change }) => change));
        await w.live(sent.slice(six.length).map(({ change }) => change));
        await w.startClock();
        await programClock(async () => {
          const shop = await books(t, w);
          await monthEnd(t, w, shop);
        });
      } finally {
        await w.close();
      }
    },
    { dataSizeMegabytes: 2048 },
  ),
);
