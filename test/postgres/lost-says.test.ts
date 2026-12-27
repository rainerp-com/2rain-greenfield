// postgres-suite: postgres-648 (estimate 680 s)
/**
 * LOST-SAYS-1: a list of steps says what really happened: its reasons, a press
 * sent twice, who comes second, a draft that exists, and a lost one's place.
 */
import '../helpers/use-orders-design.js';
import test, { after } from 'node:test';

import { lostWorld, type LostWorld } from '../helpers/lost-unit-world.js';
import {
  DRAFT_CASES,
  PLACE_CASES,
  REASON_CASES,
  REPEAT_CASES,
  SECOND_CASES,
  UNDO_CASES,
} from '../helpers/says-cases.js';

let opened: Promise<LostWorld> | undefined;
const world = () =>
  (opened ??= lostWorld('lost-says', { says: true }).then(async (w) => {
    await w.receive(Array.from({ length: 16 }, () => '9400'));
    return w;
  }));
// The worlds themselves are closed by the helper that opened them.
after(async () => {
  await (await opened)?.admin.end();
});

for (const { name, run } of [
  ...REASON_CASES,
  ...REPEAT_CASES,
  ...SECOND_CASES,
  ...DRAFT_CASES,
  ...UNDO_CASES,
  ...PLACE_CASES,
])
  test(name, async () => run(await world()));
