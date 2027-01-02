// postgres-suite: postgres-270 (estimate 166 s)
/**
 * HISTORY-1, the Customize form clicked in a real browser: an owner asks for
 * the list on a type that has none, approves it and makes it live, and the
 * page of a record made before that shows who made it.
 */
import '../helpers/use-orders-design.js';
import { existsSync } from 'node:fs';
import test from 'node:test';
import { chromium, expect } from '@playwright/test';

import {
  historyRelease,
  NS,
  ORDER,
  orderTypes,
  shows,
} from '../helpers/change-history-fixture.js';
import { PEOPLE, withHistoryWorld } from '../helpers/change-history-world.js';
import { COMPILE_WAIT } from '../helpers/owner-clicks.js';

test(
  'an owner puts the list on a page through the Customize form, by clicking',
  { timeout: 900_000 },
  async () => {
    await withHistoryWorld(
      async (w) => {
        const plain = await w.add('custom_plain', { name: 'Made before' });
        const browser = await chromium.launch(
          existsSync(chromium.executablePath()) ? {} : { channel: 'chrome' },
        );
        try {
          const context = await browser.newContext();
          await context.addCookies([
            {
              name: 'northstar-demo-actor',
              value: 'manager',
              url: w.f.app.baseUrl,
            },
          ]);
          const page = await context.newPage();
          page.setDefaultTimeout(15_000);
          const record = async () => {
            await page.goto(
              `${w.f.app.baseUrl}/?surface=${encodeURIComponent(`${NS}:surface.custom_plain_list`)}`,
            );
            await page
              .locator(`[data-record-id="${plain.recordId}"] a`)
              .first()
              .click();
            await expect(page.locator('main')).toContainText('Made before');
          };
          await record();
          await expect(
            page.locator('[data-known="northstar.history:source.changes"]'),
          ).toHaveCount(0);

          await page.goto(`${w.f.app.baseUrl}/?customize`);
          const form = page
            .locator('form')
            .filter({ hasText: 'Changes on the page' });
          await form
            .getByLabel('On')
            .selectOption({ label: 'Plain: list its changes on its page' });
          await form.getByRole('button', { name: 'Continue' }).click();
          page.setDefaultTimeout(COMPILE_WAIT);
          await page.getByRole('button', { name: 'Draft change' }).click();
          await expect(page.locator('main')).toContainText(
            'The page of “Plain” lists its changes: who changed what, when',
          );
          await expect(page.locator('main')).toContainText(
            'somebody the reader shares no company with is not named',
          );
          // Approving checks the whole release: minutes on a small machine.
          page.setDefaultTimeout(4 * COMPILE_WAIT);
          await page.getByRole('button', { name: 'Approve' }).click();
          await page.getByRole('button', { name: 'Activate now' }).click();
          await expect(page.locator('main')).toContainText(
            'The change is live',
          );
          page.setDefaultTimeout(15_000);

          await record();
          const panel = page.locator(
            '[data-known="northstar.history:source.changes"]',
          );
          await expect(panel).toContainText(PEOPLE.buyer);
          await expect(panel).toContainText('Created');
        } finally {
          await browser.close();
        }
      },
      historyRelease([...orderTypes(), shows(ORDER)]),
    );
  },
);
