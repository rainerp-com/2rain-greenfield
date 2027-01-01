// postgres-suite: postgres-963 (estimate 300 s)
/**
 * CHANGE-1: designs made by chance on a live company, with records
 * (`live-chance-records.ts`). Two of them stand here; `LIVE_DESIGNS=1,2,20`
 * runs those of the twenty that were tried when it was built. The 300 without a
 * database are in the unit tests (`live-chance-1` to `-6`).
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import { recordsByChance } from '../helpers/live-chance-records.js';
import { oneCompany } from '../helpers/taken-back-world.js';

for (const design of (process.env.LIVE_DESIGNS ?? '7,8').split(',').map(Number))
  test(
    `what is live is what stands, with its records: design ${String(design)} of 20`,
    { timeout: 1_200_000 },
    () =>
      oneCompany(`live-chance-${String(design)}`, async (one) => {
        const { live, endings } = await recordsByChance(8_999 + design, one);
        assert.ok(live >= 5, String(live));
        console.log(`# ${String(live)} live, ${String(endings)} endings`);
      }),
  );
