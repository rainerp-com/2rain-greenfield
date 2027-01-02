// postgres-suite: postgres-248 (estimate 300 s)
/**
 * LOST-UNIT-2: what a person reads who presses at the same moment as somebody
 * else, or whose step is refused; and a unit followed by its number.
 */
import '../helpers/use-orders-design.js';
import test, { after } from 'node:test';

import { PAGE_CASES } from '../helpers/lost-unit-page-cases.js';
import { NUMBER_CASES, READ_CASES } from '../helpers/lost-unit-told-cases.js';
import { lostWorld, type LostWorld } from '../helpers/lost-unit-world.js';

let opened: Promise<LostWorld> | undefined;
const world = () =>
  (opened ??= lostWorld('lost-unit-pages', { told: true }).then(async (w) => {
    await w.receive(['9400', '9400']);
    return w;
  }));
// The worlds themselves are closed by the helper that opened them.
after(async () => {
  await (await opened)?.admin.end();
});

for (const { name, run } of [...NUMBER_CASES, ...READ_CASES, ...PAGE_CASES])
  test(name, async () => run(await world()));
