// postgres-suite: postgres-731 (estimate 950 s)
/**
 * STARTER-2, by clicking: the fourth round, on a company where the first three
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

test('the starter goes on with its fourth round where three are live', async (t) => {
  await withStarterWorld('starter-fourth', async (world) => {
    const before = await publishRounds(world, [[0], [1, 2]]);
    assert.equal(before.length, 19);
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
        [
          'supplier-payments',
          'supplier-credits',
          // SOURCES-MORE-1: two numbers in place of "Recent documents" and
          // "Due this week".
          'this-week',
          'today',
        ],
      ],
    );
    const steps = await shownSteps(page);
    assert.deepEqual(
      Object.keys(steps).filter((step) => steps[step] !== 'live'),
      ['credit-limit'],
    );
    assert.equal(steps['credit-limit'], 'open');
    o.assertClean('after the fourth round of the starter');
  });
});
