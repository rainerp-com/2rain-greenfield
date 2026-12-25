// postgres-suite: postgres-449 (estimate 100 s)
/**
 * BATCH-254 (NARROW-SCREENS-1 with batch 253's charge preview): the charges a
 * Task is about to draft are read before Confirm. On a phone and on a small
 * tablet every amount is on the screen beside its own name. The agreement and
 * its fee note are a test case only (rule 17).
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import { chromium, expect } from '@playwright/test';

import {
  NARROW_DEVICES,
  narrowObserver,
} from '../../apps/web/test/browser/measure-narrow.js';
import { COMPANY } from '../agent/agent-world.js';
import { withBillingDraftsWorld } from '../helpers/billing-drafts-world.js';
import { chargePages } from '../helpers/charge-so-far-reads.js';

const NS = 'northstar.app:';

test(
  'the charges about to be drafted are readable on a phone and a small tablet',
  { timeout: 400_000 },
  async () => {
    await withBillingDraftsWorld(
      'narrow-screens-charges',
      { fees: { rates: { cleaning: '25' } } },
      { daily: '30' },
      async (w) => {
        const pages = await chargePages(w);
        const browser = await chromium.launch({ channel: 'chrome' });
        const findings: string[] = [];
        try {
          for (const [walk, device] of NARROW_DEVICES.entries()) {
            const { hire } = await w.service(`Charged ${String(walk)}`);
            const context = await browser.newContext(device);
            await context.addCookies([
              {
                name: 'northstar-demo-actor',
                value: 'manager',
                url: pages.baseUrl,
              },
            ]);
            const page = await context.newPage();
            page.setDefaultTimeout(30_000);
            const see = narrowObserver(page, findings);
            const url = new URL(pages.baseUrl);
            url.searchParams.set(
              'surface',
              `${NS}surface.custom_agreement_detail`,
            );
            url.searchParams.set('record', hire.recordId);
            url.searchParams.set(
              `${NS}parameter.custom_agreement_get_legal_entity_scope`,
              COMPANY,
            );
            await page.goto(url.href);
            const button = (name: RegExp) =>
              page
                .getByRole('button', { name })
                .or(page.getByRole('link', { name }))
                .filter({ visible: true })
                .first();
            const opener = button(/^Generate charges$/u);
            if (!(await opener.isVisible()))
              await page
                .getByLabel('More record actions', { exact: true })
                .tap();
            await opener.tap();
            const preview = page.locator('[data-task-step-preview]');
            const review = button(/^Review\b/u);
            await expect(async () => {
              if (await preview.isVisible()) return;
              await review.tap({ timeout: 1_000 });
              await expect(preview).toBeVisible();
            }).toPass({ timeout: 20_000 });
            await see('charges, before Confirm');
            const amounts = preview.locator('td[data-column-label="Amount"]');
            assert.ok((await amounts.count()) > 0, 'no charge to look at');
            for (const amount of await amounts.all()) {
              await amount.scrollIntoViewIfNeeded();
              await expect(amount).toBeInViewport({ ratio: 1 });
              // Its name is drawn in front of it, so the figure is not bare.
              assert.equal(
                await amount.evaluate(
                  (cell) => getComputedStyle(cell, '::before').content,
                ),
                '"Amount"',
                'an amount about to be drafted has no name beside it',
              );
            }
            await context.close();
          }
        } finally {
          await browser.close();
          await pages.close();
        }
        assert.deepEqual(findings, []);
      },
    );
  },
);
