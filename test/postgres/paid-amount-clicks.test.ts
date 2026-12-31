// postgres-suite: postgres-782 (estimate 100 s)
/**
 * OUTSIDE-1-A7 clicked in a real browser: the owner opens Customize, says that a
 * plonk, which nothing bills, is made sure only when 100.00 is held for it,
 * reads what the approver reads and puts it live. On its page the press is
 * refused with what is missing, and goes through once the money is there.
 * Made-up types.
 */
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import test from 'node:test';

import { chromium } from '@playwright/test';

import { withGoingWorld } from '../helpers/going-out-world.js';
import { AMOUNT_BASE, FEES, PLONK } from '../helpers/paid-amount-design.js';
import { entity } from '../helpers/proof-names.js';

test('so much is paid, by clicking', { timeout: 900_000 }, (t) =>
  withGoingWorld(
    'paid-amount-clicks',
    async (w) => {
      const browser = await chromium.launch({
        ...(existsSync('/usr/bin/google-chrome') ? { channel: 'chrome' } : {}),
      });
      try {
        const context = await browser.newContext();
        await context.addCookies([
          {
            name: 'northstar-demo-actor',
            value: 'manager',
            url: w.app.baseUrl,
          },
        ]);
        const page = await context.newPage();
        page.setDefaultTimeout(20_000);
        const said = async () =>
          (await page.locator('body').innerText()).replace(/\s+/gu, ' ');

        await t.test('the owner says how much', async () => {
          const from = performance.now();
          await page.goto(`${w.app.baseUrl}/?customize`);
          t.diagnostic(
            `the page of Customize: ${(performance.now() - from).toFixed(0)} ms, ${String(Math.round((await page.content()).length / 1024))} KB`,
          );
          const form = page
            .locator('form[data-customize-form="billsPaid"]')
            .filter({
              has: page.locator(
                `input[name="entityId"][value="${entity(PLONK)}"]`,
              ),
            });
          assert.equal(await form.locator('input[name="share"]').count(), 0);
          await form
            .locator('select[name="operationId"]')
            .selectOption({ label: 'Make sure (to Sure)' });
          await form.getByLabel('An amount').fill('100');
          await form.getByLabel('Its currency, by three letters').fill('CAD');
          await form.getByLabel('Fees held').check();
          await form
            .getByRole('button', { name: 'Add rule on an action' })
            .click();
          const review = await said();
          assert.match(
            review,
            /Make sure on Plonks is refused until CAD 100\.00 is paid\. It is asked whether or not there is a bill yet/u,
          );
          for (const step of ['Approve', 'Activate now'] as const) {
            const button = page
              .getByRole('button', { name: step, exact: true })
              .first();
            await button.waitFor().catch(async () => {
              assert.fail(`no ${step}: ${(await said()).slice(0, 1500)}`);
            });
            await button.click({ timeout: 120_000 });
            await page.waitForLoadState('load', { timeout: 180_000 });
          }
        });

        await t.test('refused, then paid', async () => {
          const one = await w.create(
            PLONK,
            { name: 'Wibble', currency: 'CAD' },
            { customer: w.customer },
          );
          const press = async () => {
            await page.goto(String(w.urlOf(PLONK, one)));
            await page.locator('main details').evaluateAll((menus) => {
              for (const menu of menus)
                (menu as HTMLDetailsElement).open = true;
            });
            await page
              .getByRole('button', { name: 'Make sure', exact: true })
              .first()
              .click();
            await page.waitForLoadState('load');
            return said();
          };
          assert.match(
            await press(),
            /Wibble is not paid yet: CAD 100\.00 is missing\..*hold it for this record as Fees held/u,
          );
          await w.hold(await w.receive('100'), one, '100', FEES);
          assert.match(
            await press(),
            /What has to be paid for Wibble is paid/u,
          );
          await page
            .getByRole('button', { name: /^Confirm/u })
            .first()
            .click();
          await page.waitForLoadState('load');
          assert.equal(await w.stage(PLONK, one), 'sure');
        });
      } finally {
        await browser.close();
      }
    },
    AMOUNT_BASE,
  ),
);
