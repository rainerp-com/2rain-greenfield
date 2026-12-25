// postgres-suite: postgres-491 (estimate 200 s)
/**
 * SALES-TAX-T7A clicked in a real browser: the owner of a business that buys
 * goods turns sales tax on for supplier bills and gives the journal its tax
 * fields, both on Customize; types the tax a bill prints, reads what will be
 * booked and issues it; and posts a payment of that tax by hand. Every rate
 * and number is invented: tax A is 10 %, claimed in full.
 */
import { existsSync } from 'node:fs';
import test from 'node:test';

import { chromium } from '@playwright/test';

import { startComposedApplication } from '../../apps/api/src/composition-root.js';
import {
  LINEAGE_INSTALL_VOLUME,
  withEphemeralPostgres,
} from '../helpers/postgres.js';
import { supplierCreditApplication } from '../helpers/supplier-credit-design.js';
import { prepare } from '../helpers/supplier-credit-world.js';
import { supplierTaxClicks } from '../helpers/supplier-tax-clicks.js';

test('SALES-TAX-T7A clicks', { timeout: 900_000 }, async (t) => {
  const slug = 'supplier-tax-clicks';
  await withEphemeralPostgres(
    slug,
    async ({ pool, connection: c }) => {
      const databaseUrl = `postgresql://${String(c.user)}@${String(c.host)}:${String(c.port)}/${String(c.database)}`;
      const app = await startComposedApplication({
        databaseUrl,
        port: 0,
        tenantSlug: slug,
        seedProfile: 'distributor',
        compiledApplication: supplierCreditApplication().compiled,
      });
      const installed = [
        chromium.executablePath(),
        '/opt/pw-browsers/chromium',
        '/usr/bin/google-chrome',
      ].find((path) => existsSync(path));
      const browser = await chromium.launch({
        ...(installed ? { executablePath: installed } : {}),
      });
      try {
        const world = await prepare(
          app.runtime,
          pool,
          databaseUrl,
          String(c.database),
          slug,
          true,
          true,
        );
        const context = await browser.newContext();
        await context.addCookies([
          { name: 'northstar-demo-actor', value: 'manager', url: app.baseUrl },
        ]);
        const page = await context.newPage();
        page.setDefaultTimeout(480_000); // Approving checks the whole release: minutes on a small machine.
        await supplierTaxClicks(t, page, app.baseUrl, world);
      } finally {
        await browser.close();
        await app.close();
      }
    },
    LINEAGE_INSTALL_VOLUME,
  );
});
