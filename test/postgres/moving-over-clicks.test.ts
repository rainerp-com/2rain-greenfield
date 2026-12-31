// postgres-suite: postgres-867 (estimate 364 s)
/**
 * BOOKS-IN-1, part 2, by clicking: an owner adds the two pages in Customize as
 * they are offered, brings the accounts of the old books in and says what a word
 * of them means, brings the balances, takes them back, and takes the page off.
 */
import '../helpers/use-books-design.js';
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import test from 'node:test';
import { chromium, expect } from '@playwright/test';

import { moveInDesign } from '../helpers/move-in-design.js';
import {
  COMPANIES,
  JOURNAL,
  listOf,
  withMovingOver,
} from '../helpers/moving-over-world.js';
import { COMPILE_WAIT } from '../helpers/owner-clicks.js';

test(
  'accounts and balances are set up and brought in by clicking',
  { timeout: 1_200_000 },
  async () => {
    await withMovingOver(
      'moving-over-clicks',
      async (w) => {
        await w.books();
        const browser = await chromium.launch(
          existsSync(chromium.executablePath()) ? {} : { channel: 'chrome' },
        );
        try {
          const base = w.app.baseUrl;
          const context = await browser.newContext();
          await context.addCookies([
            { name: 'northstar-demo-actor', value: 'manager', url: base },
          ]);
          const page = await context.newPage();
          const main = page.locator('main');
          const press = (name: string) =>
            page.getByRole('button', { name, exact: true }).click();
          page.setDefaultTimeout(15_000);
          const setUp = async (label: RegExp) => {
            await page.goto(`${base}/?customize`);
            const form = page
              .locator('form')
              .filter({ hasText: 'Records from a file' });
            const names = await form
              .getByLabel('On')
              .locator('option')
              .allTextContents();
            const own = names.find((one) => label.test(one));
            assert.ok(own, `none is ${String(label)}: ${names.join('\n')}`);
            await form.getByLabel('On').selectOption({ label: own });
            page.setDefaultTimeout(COMPILE_WAIT);
            await form.getByRole('button', { name: 'Continue' }).click();
          };
          const publish = async (says: string | RegExp) => {
            await press('Draft change');
            await expect(main).toContainText(says);
            page.setDefaultTimeout(4 * COMPILE_WAIT);
            await press('Approve');
            await press('Activate now');
            await expect(main).toContainText('The change is live');
            page.setDefaultTimeout(30_000);
          };
          const again = page.getByRole('link', { name: 'Look again' });
          const settled = async () => {
            for (let times = 0; times < 30 && (await again.count()); times++)
              await again.click();
          };
          const bring = async (rows: Parameters<typeof listOf>[0]) => {
            await page.getByLabel('Excel or CSV file').setInputFiles({
              name: 'old.xlsx',
              mimeType:
                'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
              buffer: listOf(rows),
            });
            await press('Read the file');
          };
          await setUp(/Add an account for each row/u);
          await publish('Add an account for each row');
          await setUp(/Bring in as the balances when the books start/u);
          await publish('once for each currency');

          await page.goto(w.listUrl(COMPANIES));
          await page
            .getByRole('link', { name: 'Accounts from a file' })
            .click();
          await bring([
            ['Number', 'Name', 'Kind'],
            ['1010', 'Bank', 'Bank account'],
            ['3000', 'Owner', 'Owner'],
          ]);
          await press('Check the file');
          await settled();
          await page
            .getByLabel('Kind of account: Bank account')
            .selectOption({ label: 'Cash and bank' });
          await press('Check the file');
          await settled();
          await expect(main).toContainText('2 of 2 can be saved');
          await page
            .getByRole('button', { name: 'Bring in: add 2 records' })
            .click();
          await settled();
          await expect(main).toContainText('Saved: 2.');

          await page.goto(w.listUrl(JOURNAL));
          await page
            .getByRole('link', { name: 'Balances when the books start' })
            .click();
          await expect(main).toContainText('the day before the books start');
          await bring([
            ['Account', 'Debit', 'Credit'],
            ['1010', '5,000.00', ''],
            ['3000', '', '5,000.00'],
          ]);
          for (const of of ['Debit', 'Credit'])
            await page.getByLabel(`Currency of ${of}`).selectOption('CAD');
          await press('Check the file');
          await settled();
          await expect(main).toContainText('1 record with 2 lines');
          assert.deepEqual(await w.net(), {});
          await press('Bring in: add 1 record');
          await settled();
          await expect(main).toContainText('Saved: 1.');
          assert.deepEqual(await w.net(), { '1010': 500000, '3000': -500000 });
          await press('Take this import back');
          await expect(main).toContainText(
            'The exact opposite of the balances is posted on the same day',
          );
          await press('Take back 1 record');
          await settled();
          await expect(main).toContainText('Taken back: 1. Stay: 0.');
          assert.deepEqual(await w.net(), {});

          await setUp(
            /no longer takes a file \(“Balances when the books start”\)/u,
          );
          await publish('no longer takes a file of records');
          await page.goto(w.listUrl(JOURNAL));
          await expect(main).toBeVisible();
          assert.equal(
            await page.getByText('Balances when the books start').count(),
            0,
          );
          assert.equal((await w.openings()).length, 2);
        } finally {
          await browser.close();
        }
      },
      moveInDesign(),
    );
  },
);
