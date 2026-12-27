// postgres-suite: postgres-730 (estimate 90 s)
/**
 * INTERCO-REPORT-1 clicked in a real browser: from a company's page beside its
 * statements to both companies together, a difference, and a phone. Every name
 * and amount is invented.
 */
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import test from 'node:test';

import { chromium, type Page } from '@playwright/test';

import {
  NARROW_DEVICES,
  narrowObserver,
} from '../../apps/web/test/browser/measure-narrow.js';
import {
  companiesTogetherWorld,
  rentalAndShop,
} from '../helpers/companies-together-world.js';
import {
  LINEAGE_INSTALL_VOLUME,
  withEphemeralPostgres,
} from '../helpers/postgres.js';

test('INTERCO-REPORT-1 clicks', { timeout: 900_000 }, async (t) => {
  const slug = 'companies-together-clicks';
  await withEphemeralPostgres(
    slug,
    async ({ pool, connection: c }) => {
      const databaseUrl = `postgresql://${String(c.user)}@${String(c.host)}:${String(c.port)}/${String(c.database)}`;
      const w = await companiesTogetherWorld(pool, databaseUrl, slug);
      const { app } = w;
      const browser = await chromium.launch({
        ...(existsSync('/usr/bin/google-chrome') ? { channel: 'chrome' } : {}),
      });
      try {
        const { rental, shop } = await rentalAndShop(w);
        await w.step(rental, shop, '300.00', '2026-03-10', ['4900', '6900']);
        await w.entry(shop, '2026-03-20', [
          ['2510', 'D', 5000],
          ['1000', 'C', 5000],
        ]);
        const open = async (
          device: Parameters<typeof browser.newContext>[0] = {},
        ) => {
          const context = await browser.newContext(device);
          await context.addCookies([
            {
              name: 'northstar-demo-actor',
              value: 'manager',
              url: app.baseUrl,
            },
          ]);
          const page = await context.newPage();
          page.setDefaultTimeout(20_000);
          return page;
        };
        const rows = async (page: Page, table: string) =>
          (
            await page
              .locator(`[data-together-table="${table}"] tr`)
              .allInnerTexts()
          ).map((row) => row.replace(/\s+/gu, ' ').trim());
        const page = await open();
        const link = page.getByRole('link', {
          name: 'All companies together',
          exact: true,
        });
        await t.test(
          'from the statement of one company to both together',
          async () => {
            await page.goto(
              `${app.baseUrl}/?surface=northstar.app%3Asurface.legal_entity_detail&record=${rental.id}`,
            );
            await page
              .getByRole('link', { name: 'Income statement', exact: true })
              .click();
            await page.getByLabel('From', { exact: true }).fill('2026-01-01');
            await page
              .getByLabel('Through', { exact: true })
              .fill('2026-12-31');
            await page.getByRole('button', { name: 'Run report' }).click();
            await link.click();
            await page
              .getByRole('heading', { name: 'All companies together' })
              .waitFor();
            // The company and the days came along.
            assert.equal(
              await page.getByLabel('Rental North').isChecked(),
              true,
            );
            assert.equal(
              await page.getByLabel('Through', { exact: true }).inputValue(),
              '2026-12-31',
            );
            await page.getByLabel('Repair South').check();
            await page
              .locator('main')
              .getByRole('button', { name: 'Show', exact: true })
              .click();
            await page.locator('[data-together-table="income"]').waitFor();
            const income = await rows(page, 'income');
            assert.deepEqual(income.slice(-3), [
              'Income 5,300.00 3,000.00 -300.00 8,000.00',
              'Costs 1,200.00 1,700.00 -300.00 2,600.00',
              'Result 4,100.00 1,300.00 0.00 5,400.00',
            ]);
            assert.deepEqual((await rows(page, 'balance')).slice(-4), [
              'Assets 4,100.00 2,050.00 -800.00 5,350.00',
              'Does not match: what Repair South owes Rental North 50.00',
              'Liabilities and equity 4,100.00 2,050.00 -750.00 5,400.00',
              'Balanced 0.00',
            ]);
            assert.equal(
              await page.locator('[data-together-difference]').innerText(),
              'Rental North says Repair South owes it 800.00; Repair South says 750.00: 50.00 CAD does not match.',
            );
            assert.match(
              await page.locator('[data-together-steps]').innerText(),
              /2026-03-10: 300\.00, income 4900 Management fees of Rental North and cost 6900 Management fees of Repair South\./u,
            );
          },
        );
        const address = page.url();
        await t.test('one company alone is told to choose two', async () => {
          await page.getByLabel('Repair South').uncheck();
          await page
            .locator('main')
            .getByRole('button', { name: 'Show', exact: true })
            .click();
          assert.equal(
            await page.getByRole('alert').innerText(),
            'Choose two companies or more.',
          );
        });
        await t.test(
          'a phone and a small tablet: nothing is cut off',
          async () => {
            const findings: string[] = [];
            for (const device of NARROW_DEVICES) {
              const phone = await open(device);
              const observe = narrowObserver(phone, findings);
              await phone.goto(address);
              await phone.locator('[data-together-table="income"]').waitFor();
              await observe('all companies together');
              await phone.context().close();
            }
            assert.deepEqual(findings, []);
          },
        );
      } finally {
        await browser.close();
        await app.close();
      }
    },
    LINEAGE_INSTALL_VOLUME,
  );
});
