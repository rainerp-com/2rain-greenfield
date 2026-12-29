// postgres-suite: postgres-685 (estimate 330 s)
/**
 * STARTER-2: who may use the starter on the Customize page, and a step that is
 * sent twice, on a company nothing is entered in.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import { DISTRIBUTION_STARTER } from '../../packages/domain/src/starters/index.js';
import {
  said,
  shownSteps,
  starterForm,
} from '../helpers/starter-complete-clicks.js';
import { COUNTER } from '../helpers/starter-counter.js';
import { publishRounds } from '../helpers/starter-published.js';
import { withStarterWorld } from '../helpers/starter-world.js';

test('every starter of the file stands on the page, and a step that is undone leaves the others', async () => {
  await withStarterWorld(
    'starter-undone',
    async ({ app, person, server }) => {
      // Orders take goods at their cost, so the company receives them first.
      await publishRounds({ server }, [[0, 1]]);
      const { page } = await person('manager');
      const address = `${app.baseUrl}/?customize`;
      await page.goto(address);
      assert.deepEqual(
        await page
          .locator('[data-starter="page"]')
          .evaluateAll((all) =>
            all.map((one) => one.getAttribute('data-starter-id')),
          ),
        ['distribution', 'counter'],
      );
      const live = async (starter: string, step: string) => {
        await page.goto(address);
        const form = starterForm(page, starter);
        for (const box of await form.locator('input[type="checkbox"]').all())
          await box.setChecked(
            (await box.getAttribute('name')) === `step:${step}`,
          );
        for (const name of ['Review these steps', 'Approve', 'Activate now']) {
          const button = (
            name === 'Review these steps' ? form : page.locator('main')
          ).getByRole('button', { name, exact: true });
          await button.first().click({ timeout: 240_000 });
          await page.waitForLoadState('load');
        }
        assert.match(await said(page), /The change is live/u);
        await page.goto(address);
      };
      // The second starter's own step goes live; the first says nothing of it.
      await live('counter', 'sales-orders');
      const own = await shownSteps(page, 'counter');
      assert.equal(own['sales-orders'], 'live');
      assert.equal(own['customer-returns'], 'open');
      assert.equal((await shownSteps(page))['sales-orders'], 'open');
      await live('counter', 'customer-returns');
      assert.equal(
        (await shownSteps(page, 'counter'))['customer-returns'],
        'live',
      );
      await page
        .getByRole('button', { name: 'Roll back the latest change' })
        .click({ timeout: 240_000 });
      await page.waitForLoadState('load');
      await page.goto(address);
      const undone = await shownSteps(page, 'counter');
      // Its change stands under Changes, where it can be switched on again.
      assert.equal(undone['customer-returns'], 'saved');
      assert.match(
        await said(page),
        /Customers bring part of it back: Not live: its change stands under Changes on this page\./u,
      );
      assert.equal(undone['sales-orders'], 'live');
      assert.equal(undone['credit-notes'], 'open');
    },
    undefined,
    [DISTRIBUTION_STARTER, COUNTER],
  );
});

test('a starter step sent twice is one change, and nobody without the right to customize sees or sends one', async () => {
  await withStarterWorld('starter-rights', async ({ app, person, pool }) => {
    const { page } = await person('manager');
    const address = `${app.baseUrl}/?customize`;
    const patches = async () =>
      (
        await pool.query<{ n: string }>(
          'SELECT count(*)::text AS n FROM platform.customization_patches',
        )
      ).rows[0]!.n;
    const post = (form: Record<string, string>) =>
      page.request.post(address, {
        form: { action: 'starter', starter: 'distribution', ...form },
        headers: { origin: app.baseUrl },
        timeout: 120_000,
      });
    await page.goto(address);
    await starterForm(page)
      .getByRole('button', { name: 'Review these steps' })
      .click({ timeout: 120_000 });
    await page.waitForLoadState('load');
    assert.match(
      await said(page),
      /This change is one step of the starter app/u,
    );
    assert.equal(await patches(), '1');
    // The page offers it no more; the same step posted again is that change.
    await page.goto(address);
    assert.equal((await shownSteps(page))['purchase-orders'], 'saved');
    const again = await post({
      'step:purchase-orders': 'yes',
      'name:purchase-orders': 'Purchase orders',
    });
    assert.equal(again.status(), 200);
    assert.equal(await patches(), '1', 'a step sent twice made two changes');
    // A step that leans on another is refused, whoever posts it.
    const early = await post({ 'step:hold-stock': 'yes' });
    assert.equal(early.status(), 422);
    assert.match(await early.text(), /Not open yet\. Opens once/u);

    const taken = await pool.query(
      `UPDATE platform.current_policy_permission_grants SET revoked_at=now()
        WHERE permission_id='northstar.runtime:permission.customize_author' AND revoked_at IS NULL`,
    );
    assert.ok(taken.rowCount, 'nobody held the right');
    await page.goto(address);
    assert.equal(
      await page.locator('[data-starter]').count(),
      0,
      'the starter stands there without the right',
    );
    const direct = await post({
      'step:sales-orders': 'yes',
      'name:sales-orders': 'Sales orders',
      'second:sales-orders': 'Customer invoices',
      'prefix:sales-orders': 'INV',
    });
    assert.equal(direct.status(), 422);
    assert.match(
      await direct.text(),
      /There is no starter app here for you\./u,
    );
    assert.equal(await patches(), '1');
  });
});
