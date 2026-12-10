import type { Page } from '@playwright/test';

/**
 * UI-POLISH-1: on a wide screen the sidebar's groups start closed (but the
 * current page's and the top one), so a journey that goes straight to a
 * destination opens the groups first, as a person would.
 */
export async function openNavigationGroups(page: Page): Promise<void> {
  await page
    .locator('nav[data-nav-memory] details.navigation-group')
    .evaluateAll((groups) => {
      for (const group of groups) (group as HTMLDetailsElement).open = true;
    });
}
