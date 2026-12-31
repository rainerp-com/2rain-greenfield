// postgres-suite: postgres-968 (estimate 400 s)
/** CHANGE-1: twenty designs made by chance on a live company, with records,
 * part 5 of 5 (`live-chance-records.ts`). */
import assert from 'node:assert/strict';
import test from 'node:test';

import { recordsByChance } from '../helpers/live-chance-records.js';
import { oneCompany } from '../helpers/taken-back-world.js';

for (const design of [0, 1, 2, 3])
  test(
    `what is live is what stands, with its records: design ${String(design + 17)} of 20`,
    { timeout: 1_200_000 },
    () =>
      oneCompany(`live-chance-5-${String(design)}`, async (one) => {
        const { live, endings } = await recordsByChance(
          9000 + 16 + design,
          one,
        );
        assert.ok(live >= 5, String(live));
        console.log(`# ${String(live)} live, ${String(endings)} endings`);
      }),
  );
