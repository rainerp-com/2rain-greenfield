// postgres-suite: postgres-581 (estimate 90 s)
/**
 * SALES-TAX-T8 clicked in a real browser: the menu entry, a quarter, a figure
 * opened down to its bill, the print, the spreadsheet, a tie that fails, a
 * person without the right, and a phone. Every rate, name and number is
 * invented: tax A 10 %, tax B 4 %.
 */
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import test from 'node:test';

import { chromium, type Page } from '@playwright/test';

import {
  NARROW_DEVICES,
  narrowObserver,
} from '../../apps/web/test/browser/measure-narrow.js';
import {
  LINEAGE_INSTALL_VOLUME,
  withEphemeralPostgres,
} from '../helpers/postgres.js';
import { taxReportWorld } from '../helpers/tax-report-world.js';

test('SALES-TAX-T8 clicks', { timeout: 900_000 }, async (t) => {
  const slug = 'tax-report-clicks';
  await withEphemeralPostgres(
    slug,
    async ({ pool, connection: c }) => {
      const databaseUrl = `postgresql://${String(c.user)}@${String(c.host)}:${String(c.port)}/${String(c.database)}`;
      const w = await taxReportWorld(pool, databaseUrl, slug);
      const { app } = w;
      const browser = await chromium.launch({
        ...(existsSync('/usr/bin/google-chrome') ? { channel: 'chrome' } : {}),
      });
      try {
        const harbour = await w.company('Harbour Tax');
        const lines = ['33.33', '33.33', '33.33'].map((amount) => ({ amount }));
        const invoice = await w.issue('fee_note', '2026-01-15', lines, {
          company: harbour.id,
        });
        await w.issue('supplier_bill', '2026-02-10', [{ amount: '50' }], {
          company: harbour.id,
        });
        await w.byHand(
          '2026-02-20',
          [
            [harbour.at['6000']!, 'D', 200],
            [harbour.at['2100']!, 'C', 200],
          ],
          'manual',
          harbour.id,
        );
        const person = async (
          actor: 'manager' | 'buyer',
          device: Parameters<typeof browser.newContext>[0] = {},
        ) => {
          const context = await browser.newContext(device);
          await context.addCookies([
            { name: 'northstar-demo-actor', value: actor, url: app.baseUrl },
          ]);
          const page = await context.newPage();
          page.setDefaultTimeout(20_000);
          return page;
        };
        const page = await person('manager');
        const said = async (on: Page = page) =>
          (await on.locator('main').innerText()).replace(/\s+/gu, ' ');
        const open = async (on: Page = page) => {
          await on.goto(app.baseUrl);
          await on.locator('.shell-account > summary').click();
          await on
            .getByRole('link', { name: 'Tax report', exact: true })
            .click();
          await on.getByRole('heading', { name: 'Tax report' }).waitFor();
        };
        const quarter = async (on: Page = page) => {
          await on
            .locator('main select[name=company]')
            .selectOption({ label: 'Harbour Tax' });
          await on.getByLabel('From', { exact: true }).fill('2026-01-01');
          await on.getByLabel('Through', { exact: true }).fill('2026-03-31');
          await on
            .locator('main')
            .getByRole('button', { name: 'Show', exact: true })
            .click();
          await on.locator('[data-tax-tie]').waitFor();
        };
        const rows = (table: string, on: Page = page) =>
          on.locator(`[data-tax-table="${table}"] tbody tr`).allInnerTexts();
        const flat = (list: readonly string[]) =>
          list.map((row) => row.replace(/\s+/gu, ' ').trim());

        await t.test(
          'from the menu to a quarter: both taxes, and the books agree',
          async () => {
            await open();
            await page
              .locator('main select[name=company]')
              .selectOption({ label: 'Harbour Tax' });
            await page
              .locator('main')
              .getByRole('button', { name: 'Show', exact: true })
              .click();
            assert.match(await said(), /This is the current month\./u);
            await quarter();
            assert.deepEqual(flat(await rows('taxes')), [
              'Tax A Place 1 99.99 0.00 10.00 5.00 0.00 5.00 0.00',
              'Tax B Place 1 99.99 0.00 4.00 0.00 0.00 4.00 2.00',
            ]);
            assert.deepEqual(flat(await rows('accounts')), [
              '1300 tax recoverable 5.00 0.00 0.00 5.00 0.00',
              '2100 tax payable 10.00 2.00 0.00 12.00 0.00',
              '2110 tax payable 4.00 0.00 0.00 4.00 0.00',
            ]);
            const text = await said();
            assert.match(text, /agrees with the tax accounts in the books/u);
            assert.deepEqual(flat(await rows('sales')), [
              'All sales 99.99',
              'On documents with a tax answer 99.99',
              'On documents without tax settings 0.00',
            ]);
            assert.match(text, /Your accountant decides/u);
            assert.match(
              text,
              /Which day counts\. Here a bill counts on its own date/u,
            );
            assert.match(text, /Made on /u);
            assert.match(text, /Every document issued in this period is in/u);
          },
        );
        await t.test(
          'a figure opens its bills, a bill opens its own page',
          async () => {
            const taxA = page
              .locator('[data-tax-table="taxes"] tbody tr')
              .first();
            await taxA
              .getByRole('link', { name: '10.00', exact: true })
              .click();
            await page
              .getByRole('heading', { name: 'Tax on sales: Tax A' })
              .waitFor();
            const behind = await said();
            assert.match(
              behind,
              /2026-01-15 Fee note FN-000001 Issued 1 10\.00/u,
            );
            assert.match(behind, /Total of all 1 10\.00/u);
            await page
              .getByRole('link', { name: 'Fee note FN-000001' })
              .click();
            await page.waitForLoadState('load');
            assert.ok(page.url().includes(invoice), page.url());
            await page.goBack();
            await page
              .locator('main')
              .getByRole('link', { name: 'Tax report', exact: true })
              .click();
            await page
              .locator('[data-tax-table="accounts"]')
              .getByRole('link', { name: '2.00', exact: true })
              .click();
            assert.match(
              await said(),
              /Entered by hand: account 2100 .*2026-02-20 Journal entry Entered by hand 3 2\.00/u,
            );
            await page
              .locator('main')
              .getByRole('link', { name: 'Tax report', exact: true })
              .click();
          },
        );
        await t.test(
          'it prints without links and exports numbers a spreadsheet can add',
          async () => {
            const waiting = page.waitForEvent('download');
            await page.getByRole('link', { name: 'Export CSV' }).click();
            const file = await waiting;
            assert.match(
              file.suggestedFilename(),
              /^tax-report-2026-01-01-2026-03-31-.*\.csv$/u,
            );
            const csv = readFileSync(await file.path(), 'utf8');
            assert.match(csv, /^Tax report,Harbour Tax\r\n/u);
            assert.match(csv, /Agrees with the books,Yes\r\n/u);
            assert.match(
              csv,
              /CAD,Tax A,Place 1,99\.99,0\.00,10\.00,5\.00,0\.00,5\.00,0\.00\r\n/u,
            );
            assert.match(
              csv,
              /CAD,2100,tax payable,10\.00,2\.00,0\.00,12\.00,0\.00\r\n/u,
            );
            await page
              .locator('main')
              .getByRole('link', { name: 'Print', exact: true })
              .click();
            await page.locator('.print-document').waitFor();
            const paper = await said();
            assert.match(paper, /Harbour Tax/iu);
            assert.match(paper, /2026-01-01 to 2026-03-31/u);
            assert.match(paper, /Your accountant decides/iu);
            assert.match(paper, /Made on /u);
            assert.match(paper, /Tax A Place 1 99\.99 0\.00 10\.00 5\.00/u);
            assert.equal(await page.locator('.print-document a').count(), 0);
          },
        );
        await t.test(
          'a tie that fails is said above the figures and names the bill',
          async (t) => {
            const shift = (cents: number) =>
              w.planted(
                `UPDATE platform.ledger_lines l SET amount = l.amount + $2 FROM platform.ledger_entries x
                  WHERE x.entry_id = l.entry_id AND x.record_id = $1 AND l.qualifier = 'tax-a'`,
                [invoice, cents],
              );
            await shift(-100);
            // Also when the case fails, so that the next one starts whole.
            t.after(() => shift(100));
            await open();
            await quarter();
            const alert = page.locator('[data-tax-tie="differs"]');
            const text = (await alert.innerText()).replace(/\s+/gu, ' ');
            assert.match(
              text,
              /Account 2100 tax payable, CAD: -1\.00 is left over/u,
            );
            assert.match(
              text,
              /2026-01-15: Fee note FN-000001 holds CAD 10\.00 of Tax A, on sales, but the books hold 9\.00 on account 2100/u,
              'a tie that fails does not name its bill',
            );
            await page
              .locator('main')
              .getByRole('link', { name: 'Print', exact: true })
              .click();
            assert.match(
              await said(),
              /Does not agree with the books/iu,
              'the print hides a tie that fails',
            );
          },
        );
        await t.test(
          'a person without the ledger reports finds no entry and no page',
          async () => {
            // Who closes the books has the engine's right, but not the report.
            const { holds, everything, role } = await w.secondPerson();
            await holds(null, everything);
            await holds(null, await role('bookkeeping_books_close'));
            const buyer = await person('buyer');
            await buyer.goto(app.baseUrl);
            await buyer.locator('.shell-account > summary').click();
            assert.equal(
              await buyer
                .getByRole('link', { name: 'Tax report', exact: true })
                .count(),
              0,
              'the menu names the report to a person who may not read it',
            );
            const answer = await buyer.goto(
              `${app.baseUrl}/?taxReport=&company=${harbour.id}&from=2026-01-01&through=2026-03-31`,
            );
            assert.equal(answer?.status(), 404);
            const text = await said(buyer);
            assert.match(text, /not available to you for this company/u);
            assert.doesNotMatch(text, /10\.00/u);
            for (const output of ['csv', 'print']) {
              const refused = await buyer.request.get(
                `${app.baseUrl}/?taxReport=&company=${harbour.id}&output=${output}`,
              );
              assert.equal(refused.status(), 404, output);
            }
          },
        );
        await t.test('nothing is cut off on a phone', async () => {
          const findings: string[] = [];
          for (const device of NARROW_DEVICES) {
            const phone = await person('manager', device);
            const observe = narrowObserver(phone, findings);
            await open(phone);
            await quarter(phone);
            await observe('the report');
            await phone
              .locator('[data-tax-table="taxes"]')
              .getByRole('link', { name: '10.00', exact: true })
              .click();
            await phone.locator('[data-tax-behind]').waitFor();
            await observe('the bills behind a figure');
            await phone.context().close();
          }
          assert.deepEqual(findings, []);
        });
      } finally {
        await browser.close();
        await app.close();
      }
    },
    LINEAGE_INSTALL_VOLUME,
  );
});
