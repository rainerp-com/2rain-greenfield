// postgres-suite: postgres-356 (estimate 260 s)
/**
 * LOST-UNIT-1B: “Report lost” and its undo, composed in Customize
 * (`lost-unit-design.ts`), in a company that keeps its stock in the books.
 */
import test from 'node:test';

import { LOST_CASES } from '../helpers/lost-unit-cases.js';
import { lostWorld } from '../helpers/lost-unit-world.js';

test('report lost and its undo, with stock in the books', async (t) => {
  const w = await lostWorld('lost-unit');
  try {
    await w.receive(['9400']);
    for (const { name, run } of LOST_CASES) await t.test(name, () => run(w));
  } finally {
    await w.close();
  }
});
