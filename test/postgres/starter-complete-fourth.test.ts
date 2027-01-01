// postgres-suite: postgres-731 (estimate 950 s)
/**
 * STARTER-2, by clicking: the fifth round, on a company where the first four
 * are live already (published as its own changes).
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import {
  roundsByClicking,
  shownSteps,
} from '../helpers/starter-complete-clicks.js';
import { publishRounds } from '../helpers/starter-published.js';
import { withStarterWorld } from '../helpers/starter-world.js';

test('the starter goes on with its fifth round where four are live', async (t) => {
  await withStarterWorld('starter-fourth', async (world) => {
    const before = await publishRounds(world, [[0, 1], [2], [3]]);
    assert.equal(before.length, 20);
    const { o, page } = await world.person('manager');
    const { rounds } = await roundsByClicking(
      page,
      world.app.baseUrl,
      world.pool,
      1,
    );
    t.diagnostic(JSON.stringify(rounds));
    assert.deepEqual(
      rounds.map((round) => [...round.steps]),
      [
        // SOURCES-MORE-1: "Approvals", in place of a hand-made page.
        [
          'return-credit',
          'customer-refunds',
          'approvals-list',
          'what-comes-next',
        ],
      ],
    );
    const steps = await shownSteps(page);
    assert.deepEqual(
      Object.keys(steps).filter((step) => steps[step] !== 'live'),
      ['credit-limit'],
    );
    assert.equal(steps['what-comes-next'], 'live');
    assert.equal(steps['credit-limit'], 'open');
    o.assertClean('after the fifth round of the starter');
  });
});
