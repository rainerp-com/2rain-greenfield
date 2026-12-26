/** PAIRS-1: every pair of parts that worked still works, share 8 of 10. */
import test from 'node:test';

import { pairsOfShare } from '../helpers/part-pairs-suite.js';

for (const [name, check] of pairsOfShare(8)) test(name, check);
