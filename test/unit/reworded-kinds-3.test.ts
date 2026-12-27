/** WRITTEN-AT-APPLY-1, test (a), part 3 of 4: `test/helpers/reworded.ts`. */
import test from 'node:test';

import { assertRewordedKindsGoOn } from '../helpers/reworded.js';

test('a company whose live design has other words of ours saves and upgrades: kinds, part 3', () => {
  assertRewordedKindsGoOn(3);
});
