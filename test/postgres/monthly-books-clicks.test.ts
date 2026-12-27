// postgres-suite: postgres-457 (estimate 120 s)
/**
 * BOOKS-MONTH-1 in Chromium: a bookkeeper repeats the rent from its journal,
 * makes the month's draft, marks it ready; pays two bills with one yes; and
 * reads the cash flow statement from the company's page. Clicked throughout.
 */
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import test from 'node:test';
import { chromium, type Browser } from '@playwright/test';

import { COMPANY } from '../agent/agent-world.js';
import {
  firstOf,
  NS,
  paysBills,
  repeats,
  supplierTypes,
  withMonthlyBooks,
} from '../helpers/monthly-books-world.js';
import { cashFlowReport } from '../helpers/source-report-designs.js';
import { ownerClicks } from '../helpers/owner-clicks.js';

test(
  'BOOKS-MONTH-1: a normal month by clicking',
  { timeout: 900_000 },
  async () => {
    await withMonthlyBooks(
      'monthly-books-clicks',
      [supplierTypes(), repeats(), paysBills(), cashFlowReport()],
      async (w) => {
        let browser: Browser | undefined;
        try {
          const rent = await w.journal(firstOf(-1), 'Rent', [
            ['6000', 'D', '2000'],
            ['1010', 'C', '2000'],
          ]);
          const supplier = await w.supplier('Supplier A');
          await w.bill(supplier, 'Paper', '100', firstOf(-1));
          await w.bill(supplier, 'Cleaning', '50', firstOf(-1));
          const installed = [
            chromium.executablePath(),
            '/opt/pw-browsers/chromium',
            '/usr/bin/google-chrome',
          ].find((path) => existsSync(path));
          browser = await chromium.launch({
            ...(installed ? { executablePath: installed } : {}),
          });
          const origin = w.app.baseUrl;
          const context = await browser.newContext();
          await context.addCookies([
            { name: 'northstar-demo-actor', value: 'manager', url: origin },
          ]);
          const tab = await context.newPage();
          const o = ownerClicks(tab, origin, origin);
          const main = tab.locator('main');
          const link = (name: string | RegExp) =>
            main.getByRole('link', { name }).first().click();
          const shot = async (name: string) => {
            if (process.env.BOOKS_SHOTS)
              await tab.screenshot({
                path: `${process.env.BOOKS_SHOTS}/${name}.png`,
                fullPage: true,
              });
          };

          // The rent, from its own journal.
          await o.visit(w.recordUrl('bookkeeping_draft', rent));
          await link('Repeat this journal');
          assert.equal(await o.heading(), 'Repeat this journal');
          await main.getByLabel('Last month').fill(firstOf(11).slice(0, 7));
          await shot('repeat-form');
          await o.press('Repeat it each month');
          assert.equal(await o.heading(), 'Journals that repeat');
          assert.match(await o.text(), /CAD 2,000\.00/u);
          await shot('repeat');
          await o.press('Make this draft');
          assert.match(await o.text(), /the draft is made/u);
          await link('Open the draft');
          assert.match(await o.text(), /Rent/u);
          assert.deepEqual(
            (await w.drafts('Rent')).map((d) => d.day),
            [firstOf(-1), firstOf(0)],
          );

          // Two bills, one supplier, one yes.
          await o.visit(w.listUrl('custom_office_payment'));
          await link('Pay several bills');
          assert.equal(await o.heading(), 'Pay several bills');
          for (const box of await main.getByRole('checkbox').all())
            await box.check();
          await o.press('Read the payments');
          assert.equal(await o.heading(), 'Choose the account');
          await main.getByLabel('1010 Bank').check();
          await o.press('Read the payments');
          assert.equal(await o.heading(), 'Read the payments');
          assert.match(await o.text(), /1 payment, CAD 150\.00/u);
          await shot('pay-review');
          await o.press('Confirm: pay CAD 150.00');
          assert.equal(await o.heading(), 'Paid');
          await link(/Supplier A: CAD 150\.00/u);
          assert.match(await o.text(), /Settled/u);
          assert.equal((await w.books())['1010'], '-15000');

          // The statement, from the list of journals it stands beside.
          await o.visit(w.listUrl('bookkeeping_draft'));
          await link('Cash flow statement');
          assert.equal(await o.heading(), 'Cash flow statement');
          assert.match(
            await o.text(),
            /Suppliers and costs owed\s+0\.00\s+150\.00\s+-150\.00/u,
          );
          assert.match(await o.text(), /, the same\./u);
          await main.getByLabel('Through').fill(firstOf(-1));
          await main.getByLabel('From').fill(firstOf(-1));
          await o.press('Show');
          assert.match(
            await o.text(),
            /0\.00 at the start, plus 0\.00 of movement|There is nothing to list/u,
          );
          await shot('cash');
        } finally {
          await browser?.close();
        }
      },
    );
  },
);
