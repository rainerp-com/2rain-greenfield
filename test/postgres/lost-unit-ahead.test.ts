// postgres-suite: postgres-761 (estimate 120 s)
/**
 * LOST-UNIT-1B: “Report lost” where the rent is billed in advance, thirty days at
 * a time.
 */
import '../helpers/use-orders-design.js';
import test, { after } from 'node:test';

import { LOST_AHEAD_CASES } from '../helpers/lost-unit-cases.js';
import { lostWorld, type LostWorld } from '../helpers/lost-unit-world.js';

let opened: Promise<LostWorld> | undefined;
const world = () =>
  (opened ??= lostWorld('lost-unit-ahead', { bare: true, ahead: true }).then(
    async (w) => {
      await w.receive(['9400']);
      return w;
    },
  ));
// The worlds themselves are closed by the helper that opened them.
after(async () => {
  await (await opened)?.admin.end();
});

for (const { name, run } of LOST_AHEAD_CASES)
  test(name, async () => run(await world()));
