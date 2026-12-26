// postgres-suite: postgres-595 (estimate 200 s)
/**
 * PROOF-3: the rows of `PROOF-2-list.md` that batch 274 cures, on PostgreSQL
 * with the scenarios' own figures: two pumps on one order (HIRE S40), the days
 * to pay of each customer (S5), and the job that follows its order (S19, S25).
 * The fixed day in the plan (MAKE 21) is in `proof2-make-plan`.
 */
import test from 'node:test';

import { cured, CURED_STEPS } from '../helpers/proof3-cured.js';
import { withProofWorld } from '../helpers/proof-world.js';

test('what batch 274 cures', { timeout: 1_200_000 }, (t) =>
  withProofWorld('proof3-cured', CURED_STEPS, (w) => cured(t, w)),
);
