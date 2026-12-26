// postgres-suite: postgres-655 (estimate 90 s)
/**
 * STARTER-2: who may use the starter on the Customize page, and a step that is
 * sent twice, on a company nothing is entered in.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import {
  said,
  shownSteps,
  starterForm,
} from '../helpers/starter-complete-clicks.js';
import { withStarterWorld } from '../helpers/starter-world.js';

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
        form: { action: 'starter', ...form },
        headers: { origin: app.baseUrl },
        timeout: 120_000,
      });
    await page.goto(address);
    await starterForm(page)
      .locator('input[name="step:sales-orders"]')
      .uncheck();
    await page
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
