// postgres-suite: postgres-687 (estimate 900 s)
/**
 * STARTER-2, by clicking: a company nothing is entered in takes the first four
 * rounds of the starter on the Customize page. Rounds five and six have files
 * of their own (starter-complete-fourth, starter-complete-last), and what the
 * finished company trades is in starter-complete-trading.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import {
  patchCount,
  roundsByClicking,
  shownSteps,
  starterForm,
} from '../helpers/starter-complete-clicks.js';
import { withStarterWorld } from '../helpers/starter-world.js';

test('a blank company takes the first four rounds of the starter', async (t) => {
  await withStarterWorld('starter-complete', async (world) => {
    const { app, pool } = world;
    const { o, page } = await world.person('manager');
    const opened = Date.now();
    await page.goto(`${app.baseUrl}/?customize`);
    assert.equal(
      await starterForm(page).locator('input[name="step:hold-stock"]').count(),
      0,
      'a step is offered before the records it names',
    );
    const { rounds, words } = await roundsByClicking(
      page,
      app.baseUrl,
      pool,
      4,
    );
    t.diagnostic(
      `from opening the starter to the fourth round live: ${String(Math.round((Date.now() - opened) / 1000))} s; ${JSON.stringify(rounds)}`,
    );
    assert.deepEqual(
      rounds.map((round) => [...round.steps]),
      [
        ['purchase-orders'],
        ['goods-receipts', 'buying-list'],
        ['supplier-bills', 'sales-orders', 'goods-back'],
        [
          'supplier-payments',
          'customer-payments',
          'hold-stock',
          'list-price',
          'approve-changes',
          'over-limit',
          'billed-and-open',
          'customer-returns',
          'credit-notes',
          'supplier-credits',
          'papers',
          // SOURCES-MORE-1: "Issued papers", in place of the old filter, and
          // two numbers in place of "Recent documents" and "Due this week".
          'sent-papers',
          'this-week',
          'today',
        ],
      ],
    );
    const steps = Object.values(await shownSteps(page));
    assert.equal(steps.length, 25);
    assert.equal(steps.filter((state) => state === 'live').length, 20);
    // Every step was read in words before the one approval that carried it.
    for (const said of [
      /holds what is there for its lines, the oldest first/u,
      /starts as the item’s own price in Canadian dollars/u,
      /goes back to a draft, and only after somebody who may approve it says yes/u,
    ])
      assert.ok(
        words.some((review) => said.test(review)),
        String(said),
      );
    assert.equal(await patchCount(pool), '4');
    o.assertClean('after four rounds of the starter');
  });
});
