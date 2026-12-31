/** CHANGE-1: how each kind is changed, or taken off, on a live design, part 2 of 4
 * (`live-table.ts`, `live-changes.json`). */
import test from 'node:test';

import { assertLiveTable } from '../helpers/live-table.js';

test('every form of every kind says how it is changed or taken off a live design, or why not: kinds, part 2', async () => {
  await assertLiveTable(2);
});
