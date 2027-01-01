/** GOODS-ODD-1: a person on ordinary pages: goes there, presses, reads. */
import assert from 'node:assert/strict';

import type { Page } from '@playwright/test';

import { COMPANY } from '../agent/agent-world.js';
import { ns } from './part-for-record-designs.js';

export const plainClicks = (page: Page, origin: string) => {
  const loaded = () => page.waitForLoadState('load', { timeout: 180_000 });
  const said = async () =>
    (await page.locator('main').innerText()).replace(/\s+/gu, ' ');
  const go = async (at: string) => {
    await page.goto(`${origin}/?${at}`);
    await loaded();
    return said();
  };
  return {
    said,
    go,
    record: (type: string, id: string) =>
      go(
        `surface=${encodeURIComponent(`${ns}surface.${type}_detail`)}&record=${id}&${encodeURIComponent(`${ns}parameter.${type}_get_legal_entity_scope`)}=${COMPANY}`,
      ),
    press: async (name: string) => {
      const at = page
        .locator('main button, main a')
        .filter({ hasText: new RegExp(`^\\s*${name}\\s*$`, 'u') })
        .first();
      await at
        .waitFor({ state: 'attached' })
        .catch(async () =>
          assert.fail(`no ${name}: ${(await said()).slice(0, 2500)}`),
        );
      // One that is kept in a menu of the page or of the row.
      if (!(await at.isVisible()))
        await at.evaluate((node) => {
          for (let up = node.parentElement; up; up = up.parentElement)
            if (up instanceof HTMLDetailsElement) up.open = true;
        });
      await at.click();
      await loaded();
      return said();
    },
  };
};
