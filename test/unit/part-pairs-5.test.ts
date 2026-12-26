/** PAIRS-1: every pair of parts that worked still works, share 5 of 10. */
import test from 'node:test';

import { pairsOfShare } from '../helpers/part-pairs-suite.js';

for (const [name, check] of pairsOfShare(5)) test(name, check);
