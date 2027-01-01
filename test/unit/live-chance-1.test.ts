/** CHANGE-1: 300 designs made by chance, part 1 of 6 (`live-chance.ts`). */
import test from 'node:test';

import { assertByChance } from '../helpers/live-chance.js';

test('what stands is what a person would say, and our next version is the live design to the byte: designs, part 1', () => {
  assertByChance(1);
});
