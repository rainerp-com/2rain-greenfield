// postgres-suite: postgres-105 (estimate 448 s)
/**
 * PROOF-3: one company that repairs, sells and bills, on one database, in one
 * long run: what several scenarios of PROOF-2 left untried. It is set up from
 * blank by the drafts of Customize's own forms, saved, approved and made live.
 * “TODAY WRONG” and “A GAP” assert what the program does today; the cure turns
 * such a test over. The days that build are in `proof3-section-run`,
 * those that hire out in `proof3-hire-run`. The record is
 * `docs/execution/packets/PROOF-3.md`.
 */
import test from 'node:test';

import { REPAIR_STEPS } from '../helpers/proof3-company.js';
import { repairDays } from '../helpers/proof3-days.js';
import { withCompany } from '../helpers/proof3-world.js';

test('one company, one long run', { timeout: 1_700_000 }, (t) =>
  withCompany('proof3-long-run', REPAIR_STEPS, (company) =>
    repairDays(t, company),
  ),
);
