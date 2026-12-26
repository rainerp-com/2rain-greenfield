/** PAIRS-1: every pair of parts that worked still works, share 3 of 10. */
import test from 'node:test';

import { pairsOfShare } from '../helpers/part-pairs-suite.js';

for (const [name, check] of pairsOfShare(3)) test(name, check);
