// postgres-suite: postgres-666 (estimate 220 s)
/**
 * LOST-UNIT-1B: “Report lost” where a hand-over moves no stock, no stock is in
 * the books, a unit can be exchanged and the time is billed every seven days,
 * charged until the agreed end.
 */
import '../helpers/use-orders-design.js';
import test, { after } from 'node:test';

import { LOST_BARE_CASES } from '../helpers/lost-unit-cases.js';
import {
  EARLIER_CASES,
  UNNUMBERED_CASES,
} from '../helpers/lost-unit-told-cases.js';
import { lostWorld, type LostWorld } from '../helpers/lost-unit-world.js';
import { READER_CASES } from '../helpers/says-cases.js';

let opened: Promise<LostWorld> | undefined;
const world = () =>
  (opened ??= lostWorld('lost-unit-bare', { bare: true }).then(async (w) => {
    await w.receive(['9400', '9400']);
    return w;
  }));
// The worlds themselves are closed by the helper that opened them.
after(async () => {
  await (await opened)?.admin.end();
});

for (const { name, run } of [
  ...LOST_BARE_CASES,
  ...UNNUMBERED_CASES,
  ...EARLIER_CASES,
  ...READER_CASES,
])
  test(name, async () => run(await world()));
