import { test, expect } from '@playwright/test';
import { businesses } from '../../../../test/helpers/dispatch-definition.js';
import { withDispatchDay } from '../../../../test/helpers/dispatch-journey.js';

test('a dispatcher follows every typed assignment to one record with scripts off at 390 px', async ({
  browser,
}) => {
  test.setTimeout(300_000);
  await withDispatchDay(businesses[0]!, async ({ url, owner, definition }) => {
    const context = await browser.newContext({
      javaScriptEnabled: false,
      viewport: { width: 390, height: 844 },
    });
    try {
      await context.addCookies([
        { name: 'northstar-demo-actor', value: 'manager', url: url.origin },
      ]);
      const page = await context.newPage();
      await page.goto(url.href);
      const bars = page
        .locator('.timeline-row')
        .getByRole('link', { name: 'R-204', exact: true });
      await expect(bars).toHaveCount(5);
      for (const link of await bars.all()) {
        await link.focus();
        await page.keyboard.press('Enter');
        expect(page.url()).toContain(owner.recordId);
        await page.goBack();
      }
      await page.locator('.timeline-row h3 a').first().click();
      await expect(page.locator('.timeline-row')).toHaveCount(1);
      await expect(
        page.getByRole('link', { name: 'All resources' }),
      ).toBeVisible();
      await page.getByRole('link', { name: 'Next', exact: true }).click();
      await expect(page.getByText('No displayed assignments')).toBeVisible();
      const ordinary = new URL(url);
      ordinary.searchParams.set('surface', definition.ordinary.surfaceId);
      await page.goto(ordinary.href);
      await expect(
        page.locator('.timeline-row').getByRole('link', { name: 'R-204' }),
      ).toHaveCount(1);
    } finally {
      await context.close();
    }
  });
});
