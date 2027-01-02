// postgres-suite: postgres-700 (estimate 120 s)
/**
 * LOST-UNIT-1B: “Report lost” where the time is billed by the order's own dates,
 * and an order may book a second unit.
 */
import '../helpers/use-orders-design.js';
import test, { after } from 'node:test';

import {
  LOST_DATES_CASES,
  LOST_HELPER_CASES,
} from '../helpers/lost-unit-cases.js';
import { ALONE_CASES } from '../helpers/lost-unit-told-cases.js';
import { lostWorld, type LostWorld } from '../helpers/lost-unit-world.js';

let opened: Promise<LostWorld> | undefined;
const world = () =>
  (opened ??= lostWorld('lost-unit-dates', { bare: true, dates: true }).then(
    async (w) => {
      await w.receive(['9400']);
      return w;
    },
  ));
// The worlds themselves are closed by the helper that opened them.
after(async () => {
  await (await opened)?.admin.end();
});

for (const { name, run } of [
  ...LOST_DATES_CASES,
  ...LOST_HELPER_CASES,
  ...ALONE_CASES,
])
  test(name, async () => run(await world()));
