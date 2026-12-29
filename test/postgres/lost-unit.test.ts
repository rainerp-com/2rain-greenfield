// postgres-suite: postgres-671 (estimate 260 s)
/**
 * LOST-UNIT-1B: “Report lost” and its undo, composed in Customize
 * (`lost-unit-design.ts`), in a company that keeps its stock in the books.
 */
import '../helpers/use-orders-design.js';
import test, { after } from 'node:test';

import { LOST_CASES } from '../helpers/lost-unit-cases.js';
import { lostWorld, type LostWorld } from '../helpers/lost-unit-world.js';

let opened: Promise<LostWorld> | undefined;
const world = () =>
  (opened ??= lostWorld('lost-unit').then(async (w) => {
    // Two cases leave theirs lost.
    await w.receive(['9400', '9400']);
    return w;
  }));
// The worlds themselves are closed by the helper that opened them.
after(async () => {
  await (await opened)?.admin.end();
});

for (const { name, run } of LOST_CASES)
  test(name, async () => run(await world()));
