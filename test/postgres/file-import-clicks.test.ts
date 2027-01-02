// postgres-suite: postgres-595 (estimate 166 s)
/**
 * IMPORT-FILE-1, clicked in a real browser: an owner lets a list take a file
 * through the Customize form, brings a file in, saves the good row, gets the
 * wrong one back as a file, and takes the import back.
 */
import '../helpers/use-orders-design.js';
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import test from 'node:test';
import { chromium, expect } from '@playwright/test';

import { PEOPLE } from '../helpers/change-history-world.js';
import { shopRelease, withShop } from '../helpers/file-import-world.js';
import { COMPILE_WAIT } from '../helpers/owner-clicks.js';

const FILE = [
  'Code,Name,Bought on,Price,Supplier',
  'P-1,Yard pump,2026-01-05,120.50,',
  'P-2,,2026-01-06,80.00,',
  '',
].join('\r\n');

test(
  'an owner lets a list take a file, brings one in and takes it back, by clicking',
  { timeout: 900_000 },
  async () => {
    await withShop(async (w) => {
      const browser = await chromium.launch(
        existsSync(chromium.executablePath()) ? {} : { channel: 'chrome' },
      );
      try {
        const context = await browser.newContext({ acceptDownloads: true });
        await context.addCookies([
          {
            name: 'northstar-demo-actor',
            value: 'manager',
            url: w.f.app.baseUrl,
          },
        ]);
        const page = await context.newPage();
        const main = page.locator('main');
        const press = (name: string) =>
          page.getByRole('button', { name, exact: true }).click();
        page.setDefaultTimeout(15_000);
        await page.goto(w.f.app.baseUrl + w.listPath('custom_pump'));
        await expect(main).toContainText('New');
        await expect(page.getByText('Import from a file')).toHaveCount(0);

        await page.goto(`${w.f.app.baseUrl}/?customize`);
        const form = page
          .locator('form')
          .filter({ hasText: 'Records from a file' });
        await form
          .getByLabel('On')
          .selectOption({ label: 'Pump: its list takes a file of records' });
        await form.getByRole('button', { name: 'Continue' }).click();
        page.setDefaultTimeout(COMPILE_WAIT);
        await press('Draft change');
        await expect(main).toContainText(
          'The list of “Pump” takes a file of records',
        );
        // Approving checks the whole release: minutes on a small machine.
        page.setDefaultTimeout(4 * COMPILE_WAIT);
        await press('Approve');
        await press('Activate now');
        await expect(main).toContainText('The change is live');
        page.setDefaultTimeout(15_000);

        await page.goto(w.f.app.baseUrl + w.listPath('custom_pump'));
        await page.getByRole('link', { name: 'Import from a file' }).click();
        await page.getByLabel('CSV file').setInputFiles({
          name: 'old pumps.csv',
          mimeType: 'text/csv',
          buffer: Buffer.from(FILE),
        });
        await press('Read the file');
        await press('Check the file');
        await expect(main).toContainText(
          'Say in which currency the amounts of "Price" are',
        );
        await page.getByLabel('Currency of Price').selectOption('CAD');
        await press('Check the file');
        await expect(main).toContainText('1 of 2 rows are good');
        await expect(main).toContainText('This value is required.');
        const [download] = await Promise.all([
          page.waitForEvent('download'),
          page
            .getByRole('link', { name: 'Get the row that is not saved' })
            .click(),
        ]);
        assert.equal(
          download.suggestedFilename(),
          'old pumps - to correct.csv',
        );
        assert.match(
          readFileSync(await download.path(), 'utf8'),
          /"P-2","","2026-01-06","80\.00","","Name: This value is required\."/u,
        );
        await page
          .getByRole('button', { name: /^Save the 1 good row/u })
          .click();
        await expect(main).toContainText('Added 1 record');
        await page.getByRole('link', { name: 'Open the list' }).click();
        await page.locator('[data-record-id] a').first().click();
        await expect(
          page.locator('[data-known="northstar.origin:source.file"]'),
        ).toContainText(`From “old pumps.csv”, row 2, by ${PEOPLE.manager}`);

        await page.goto(w.f.app.baseUrl + w.importPath('custom_pump'));
        await press('Take this import back');
        await expect(main).toContainText('Taken back: 1 record archived');
        assert.equal(
          (await w.live('northstar.app:entity.custom_pump')).length,
          0,
        );
      } finally {
        await browser.close();
      }
    }, shopRelease([]));
  },
);
