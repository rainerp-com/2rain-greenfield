// postgres-suite: postgres-597 (estimate 560 s)
/**
 * LOST-UNIT-2, step 3: an order with several units, one of which is lost.
 */
import test from 'node:test';

import { LOST_OF_SEVERAL } from '../helpers/lost-of-several-steps.js';
import { lostOfSeveralLocks } from '../helpers/lost-of-several-locks.js';
import { lostOfSeveralCases } from '../helpers/lost-of-several.js';
import { withProofWorld } from '../helpers/proof-world.js';

test('one unit of several is lost', { timeout: 900_000 }, async (t) => {
  await withProofWorld('lost-of-several', LOST_OF_SEVERAL, async (w) => {
    await lostOfSeveralCases(t, w);
    await lostOfSeveralLocks(t, w);
  });
});
