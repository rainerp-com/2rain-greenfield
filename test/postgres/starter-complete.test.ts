// postgres-suite: postgres-687 (estimate 700 s)
/**
 * STARTER-2, the whole way by clicking: a company nothing is entered in takes
 * every step of the starter on the Customize page, and sells on what it made.
 * `starter-complete-shop` has the whole trade.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import {
  said,
  shownSteps,
  starterForm,
  takeRound,
  type StarterRound,
} from '../helpers/starter-complete-clicks.js';
import {
  act,
  DISTRIBUTOR as w,
  draftOrder,
  setUpCompany,
} from '../helpers/starter-trade.js';
import { withStarterWorld } from '../helpers/starter-world.js';

test('a blank company takes the whole starter and sells on it', async (t) => {
  await withStarterWorld('starter-complete', async (world) => {
    const { app, pool } = world;
    const { o, page } = await world.person('manager');
    const drafts = async () =>
      (
        await pool.query<{ n: string }>(
          'SELECT count(*)::text AS n FROM platform.customization_patches',
        )
      ).rows[0]!.n;

    const opened = Date.now();
    await page.goto(`${app.baseUrl}/?customize`);
    assert.equal(
      await starterForm(page).locator('input[name="step:hold-stock"]').count(),
      0,
      'a step is offered before the records it names',
    );
    const rounds: StarterRound[] = [];
    const words: string[] = [];
    for (;;) {
      const round = await takeRound(page, app.baseUrl, (review, steps) => {
        words.push(review);
        if (steps.length > 1)
          assert.match(review, /One approval is for all of them\./u);
      });
      if (!round) break;
      rounds.push(round);
      assert.equal(await drafts(), String(rounds.length));
    }
    const seconds = Math.round((Date.now() - opened) / 1000);
    t.diagnostic(
      `from opening the starter to the last step live: ${String(seconds)} s; ${JSON.stringify(rounds)}`,
    );
    assert.equal(rounds.length, 5, JSON.stringify(rounds));
    const steps = await shownSteps(page);
    assert.equal(Object.keys(steps).length, 21);
    assert.deepEqual([...new Set(Object.values(steps))], ['live']);
    assert.match(await said(page), /Every step is live\./u);
    // Every step was read in words before the one approval that carried it.
    for (const said of [
      /holds what is there for its lines, the oldest first/u,
      /starts as the item’s own price in Canadian dollars/u,
      /goes back to a draft, and only after somebody who may approve it says yes/u,
      /is refused when the customer’s unpaid invoices/u,
    ])
      assert.ok(
        words.some((review) => said.test(review)),
        String(said),
      );

    // What the steps made works: with nothing in stock, 6 are to be ordered.
    // The whole trade on them is in `starter-complete-shop`.
    await o.home();
    await setUpCompany(o, '100');
    await draftOrder(o, w, 'Sale 1', 'Customer A', '6', '60');
    assert.match(await o.text(), /10\.00 CAD Price \(CAD\) of Product/u);
    assert.match(
      await act(o, 'Open'),
      /Line 1 · Seal kit: 6 EA still to order\./u,
    );
    o.assertClean('on the company the starter made');
  });
});
