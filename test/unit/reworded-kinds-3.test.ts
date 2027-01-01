/** WRITTEN-AT-APPLY-1, test (a), part 3 of 4: `test/helpers/reworded.ts`. */
import test from 'node:test';

import { assertChangedToFitKinds } from '../helpers/changed-to-fit.js';
import { assertLeftOutKinds } from '../helpers/left-out.js';
import { assertLiveTable } from '../helpers/live-table.js';
import { assertRewordedKindsGoOn } from '../helpers/reworded.js';

test('a company whose live design has other words of ours saves and upgrades: kinds, part 3', () => {
  assertRewordedKindsGoOn(3);
});

// UPGRADE-REPAIR-1: the two answers to a newer version, for every kind.
test('a change left out of a newer version takes only what rests on it, and no saved value: kinds, part 3', () => {
  assertLeftOutKinds(3);
});

test('a change made to fit differs in its words only, and keeps every ID: kinds, part 3', () => {
  assertChangedToFitKinds(3);
});

// CHANGE-1: how each kind is changed, or taken off, on a live design.
test('every form of every kind says how it is changed or taken off a live design, or why not: kinds, part 3', async () => {
  await assertLiveTable(3);
});
