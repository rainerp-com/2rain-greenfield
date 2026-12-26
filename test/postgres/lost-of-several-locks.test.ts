// postgres-suite: postgres-663 (estimate 260 s)
/**
 * LOST-UNIT-2, step 3: the one order of locks where the units of one order are
 * reported lost and taken back beside each other.
 */
import test, { after } from 'node:test';

import { LOCK_CASES, locksWorld } from '../helpers/lost-of-several-locks.js';

after(locksWorld.close);

for (const { name, run } of LOCK_CASES)
  test(name, async () => run(await locksWorld.open()));
