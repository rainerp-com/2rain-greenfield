// postgres-suite: postgres-356 (estimate 200 s)
/**
 * LOST-UNIT-1B: “Report lost” where a hand-over moves no stock, no stock is in
 * the books, a unit can be exchanged and the time is billed every seven days,
 * charged until the agreed end.
 */
import test from 'node:test';

import { LOST_BARE_CASES } from '../helpers/lost-unit-cases.js';
import { lostWorld } from '../helpers/lost-unit-world.js';

test('report lost without stock in the books, and rent billed by the week', async (t) => {
  const w = await lostWorld('lost-unit-bare', { bare: true });
  try {
    await w.receive(['9400']);
    for (const { name, run } of LOST_BARE_CASES)
      await t.test(name, () => run(w));
  } finally {
    await w.close();
  }
});
