// postgres-suite: postgres-629 (estimate 400 s)
/**
 * OPENED-FILLS-1 on PostgreSQL, PROOF-3 row (5) turned round: a check that
 * Confirm opens names the hire and the pump that is booked from its first
 * moment. And a hire that starts with a yes/no of its customer. Set up by the
 * drafts of Customize only. Hires, pumps and checks are a test case (rule 17).
 */
import test from 'node:test';

import { openedFillsDays } from '../helpers/opened-fills-days.js';
import { OPENED_FILLS_STEPS } from '../helpers/opened-fills-steps.js';
import { withProofWorld } from '../helpers/proof-world.js';

test('what Confirm opens names what is booked', { timeout: 900_000 }, (t) =>
  withProofWorld('opened-fills', OPENED_FILLS_STEPS, (w) =>
    openedFillsDays(t, w),
  ),
);
