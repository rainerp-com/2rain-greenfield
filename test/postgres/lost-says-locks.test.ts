// postgres-suite: postgres-674 (estimate 460 s)
/**
 * LOST-SAYS-1, part 7: one order of locks for a hire (ADR-0094, point 9):
 * crossings, and the first pairs of presses on one hire.
 */
import test, { after } from 'node:test';

import { locksWorldOf } from '../helpers/lost-of-several-locks.js';
import {
  CROSSING_CASES,
  FOLLOWED_CASES,
  PAIR_CASES,
} from '../helpers/says-locks.js';
import { LOCK_STEPS } from '../helpers/says-locks-steps.js';
import { endWriters } from '../helpers/two-connections.js';

const world = locksWorldOf('lost-says-locks', LOCK_STEPS, '80');
after(world.close);

for (const { name, run } of [
  ...CROSSING_CASES,
  ...FOLLOWED_CASES,
  ...PAIR_CASES.slice(0, 7),
])
  test(name, async () => {
    try {
      await run(await world.open());
    } finally {
      await endWriters();
    }
  });
