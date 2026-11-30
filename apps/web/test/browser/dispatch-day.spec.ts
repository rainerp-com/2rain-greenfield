import { test, expect } from '@playwright/test';
import { fileURLToPath } from 'node:url';
import { startFixtureProcess } from './fixture-process.js';

test('a dispatcher follows every typed assignment to one record with scripts off at 390 px', async ({
  browser,
}) => {
  test.setTimeout(300_000);
  const fixture = await startFixtureProcess({
    command: process.execPath,
    args: [
      '--import',
      'tsx',
      'test/helpers/dispatch-journey.ts',
      '--serve-dispatch',
    ],
    cwd: fileURLToPath(new URL('../../../../', import.meta.url)),
    readyPattern: /DISPATCH_FIXTURE=([^\n]+)\n/u,
    startupMilliseconds: 210000,
    stopMilliseconds: 20000,
  });
  try {
    const data = JSON.parse(fixture.url) as {
      url: string;
      ownerId: string;
      ordinary: string;
    };
    const url = new URL(data.url);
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
      const calendar = page.locator('[data-surface-archetype="calendar"]');
      await expect(calendar.locator('[data-platform-slot]')).toHaveCount(4);
      const bars = calendar
        .locator(
          '[data-platform-slot="calendar:calendarEntries"] .timeline-row',
        )
        .getByRole('link', { name: 'R-204', exact: true });
      await expect(bars).toHaveCount(5);
      for (const link of await bars.all()) {
        await link.focus();
        await page.keyboard.press('Enter');
        await expect(page).toHaveURL(
          (target) =>
            target.searchParams.get('record') === data.ownerId ||
            target.searchParams.get('recordId') === data.ownerId,
        );
        await page.goBack();
      }
      await page.setViewportSize({ width: 1200, height: 900 });
      await page.locator('a.timeline-assignment svg rect').first().click();
      await expect(page).toHaveURL(
        (target) =>
          target.searchParams.get('record') === data.ownerId ||
          target.searchParams.get('recordId') === data.ownerId,
      );
      await page.goBack();
      await page.setViewportSize({ width: 390, height: 844 });
      await page.locator('.timeline-row h3 a').first().click();
      await expect(page.locator('.timeline-row')).toHaveCount(1);
      await expect(
        page.getByRole('link', { name: 'All resources' }),
      ).toBeVisible();
      await page.getByRole('link', { name: 'Next', exact: true }).click();
      await expect(page.getByText('No displayed assignments')).toBeVisible();
      const ordinary = new URL(url);
      ordinary.searchParams.set('surface', data.ordinary);
      await page.goto(ordinary.href);
      await expect(
        page.locator('.timeline-row').getByRole('link', { name: 'R-204' }),
      ).toHaveCount(1);
    } finally {
      await context.close();
    }
  } finally {
    await fixture.stop();
  }
});
