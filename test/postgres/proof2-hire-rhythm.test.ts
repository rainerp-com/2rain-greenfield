// postgres-suite: postgres-357 (estimate 460 s)
/**
 * PROOF-2, SCENARIOS-HIRE.md S5, S13, S39 and S43: bills along the way in two
 * rhythms, at the price reached with percentages, prepared when due, and the
 * customers who may not hire. Every amount is the scenario's own.
 */
import test from 'node:test';

import { RHYTHM_STEPS } from '../helpers/proof2-hire-money-steps.js';
import * as rhythm from '../helpers/proof2-hire-rhythm.js';
import { withProofWorld } from '../helpers/proof-world.js';

test('hires, bills along the way', { timeout: 1_200_000 }, async (t) => {
  await withProofWorld('proof2-hire-rhythm', RHYTHM_STEPS, async (w) => {
    const r = await rhythm.openRhythm(w);
    await t.test('S5 28 days and calendar month: 2,010.00 each', () =>
      rhythm.rhythms(r),
    );
    await t.test('S13 billed when the 28-day price is reached', () =>
      rhythm.reachedPrice(r),
    );
    await t.test('S39 drafts are prepared, and nobody issues them', () =>
      rhythm.preparedDrafts(r),
    );
    await t.test('S43 a customer who ended, or who may only buy', () =>
      rhythm.notAllowed(r),
    );
  });
});
