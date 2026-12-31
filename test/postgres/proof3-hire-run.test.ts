// postgres-suite: postgres-948 (estimate 400 s)
/**
 * PROOF-3: the same shop hires out its pumps: the check a hire opens, a hire
 * nobody signed, an exchange, the return and a pump put right to another yard.
 * Set up from blank as `proof3-long-run` is, on a database of its own.
 */
import test from 'node:test';

import { HIRING_STEPS } from '../helpers/proof3-company.js';
import { hiringDays } from '../helpers/proof3-days.js';
import { withCompany } from '../helpers/proof3-world.js';

test('one company that hires out, one run', { timeout: 1_200_000 }, (t) =>
  withCompany('proof3-hire-run', HIRING_STEPS, (company) =>
    hiringDays(t, company),
  ),
);
