// postgres-suite: postgres-732 (estimate 1000 s)
/**
 * STARTER-2, by clicking: the last round, on a company where the first five
 * are live already (published as its own changes); then nothing is left.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import {
  roundsByClicking,
  said,
  shownSteps,
} from '../helpers/starter-complete-clicks.js';
import { publishRounds } from '../helpers/starter-published.js';
import { withStarterWorld } from '../helpers/starter-world.js';

test('the last round of the starter leaves every step live', async (t) => {
  await withStarterWorld('starter-last', async (world) => {
    const before = await publishRounds(world, [
      [0, 1, 2],
      // The two rounds together exceed the owner's 100-change limit.
      [3],
      [4],
    ]);
    assert.equal(before.length, 24);
    const { o, page } = await world.person('manager');
    const { rounds, words } = await roundsByClicking(
      page,
      world.app.baseUrl,
      world.pool,
    );
    t.diagnostic(JSON.stringify(rounds));
    assert.deepEqual(
      rounds.map((round) => [...round.steps]),
      [['credit-limit']],
    );
    assert.match(words[0]!, /is refused when the customer’s unpaid invoices/u);
    const steps = await shownSteps(page);
    assert.equal(Object.keys(steps).length, 25);
    assert.deepEqual([...new Set(Object.values(steps))], ['live']);
    assert.match(await said(page), /Every step is live\./u);
    o.assertClean('after the last round of the starter');
  });
});
