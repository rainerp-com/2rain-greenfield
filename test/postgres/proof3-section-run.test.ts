// postgres-suite: postgres-887 (estimate 700 s)
/**
 * PROOF-3: the same shop builds: sections from ready-made ones with their kit
 * and their job, the plan of the shop, and a section billed to its own income
 * account. Set up from blank as `proof3-long-run` is, on a database of its own.
 */
import test from 'node:test';

import { BUILDING_STEPS } from '../helpers/proof3-company.js';
import { buildingDays } from '../helpers/proof3-days.js';
import { withCompany } from '../helpers/proof3-world.js';

test('one company that builds, one run', { timeout: 1_200_000 }, (t) =>
  withCompany('proof3-section-run', BUILDING_STEPS, (company) =>
    buildingDays(t, company),
  ),
);
