/** PAGES-1: what is looked for and pressed on a page of the company's own. */
import assert from 'node:assert/strict';

import { COMPANY } from './first-page-world.js';
import type { clicksOn } from './happened-world.js';
import { YARD } from './own-page-world.js';

export function ownPageClicks(
  baseUrl: string,
  clicks: Awaited<ReturnType<typeof clicksOn>>,
) {
  const signIn = (actor: 'manager' | 'buyer') =>
    clicks.page
      .context()
      .addCookies([
        { name: 'northstar-demo-actor', value: actor, url: baseUrl },
      ]);
  const ownPage = () => clicks.page.locator('[data-own-page]');
  const lists = () => clicks.page.locator('[data-own-list]');
  const row = (name: string, list = 0) =>
    lists()
      .nth(list)
      .locator('tbody tr')
      .filter({ has: clicks.page.locator(`a:text-is("${name}")`) });
  const tile = (name: string) =>
    clicks.page.locator('a.launcher-tile', {
      has: clicks.page.locator(`strong:text-is("${name}")`),
    });
  const count = async (name: string) =>
    Number(await tile(name).locator('.launcher-tile__count').innerText());
  const panel = () => clicks.page.locator('[data-own-panel]');
  /** What stands in the panel; one that is still on its way does not. */
  const beside = () =>
    clicks.page.frameLocator(
      '[data-own-frame-place] iframe:not([data-own-coming])',
    );
  const open = async (address = '/') => {
    await clicks.page.goto(baseUrl + address);
    await clicks.page.locator('[data-own-ready]').waitFor();
  };
  const yard = (more: Record<string, string> = {}) =>
    `/?${new URLSearchParams({ own: YARD, company: COMPANY, ...more }).toString()}`;
  const setTheDay = async (
    name: string,
    day: string,
    /** Done once the question stands and before it is answered. */
    before?: () => Promise<void>,
  ) => {
    await row(name)
      .getByRole('button', { name: /^Set the day/u })
      .click();
    const dialog = beside().locator('dialog[open]');
    await dialog.locator('input:visible').first().waitFor();
    assert.match(await dialog.innerText(), new RegExp(name, 'u'));
    await dialog.locator('input:visible').first().fill(day);
    await before?.();
    await dialog.getByRole('button', { name: 'Set the day' }).click();
  };
  return {
    signIn,
    ownPage,
    lists,
    row,
    tile,
    count,
    panel,
    beside,
    open,
    yard,
    setTheDay,
  };
}
