// postgres-suite: postgres-837 (estimate 420 s)
/**
 * IMPORT-BOOKS-1, clicked in a real browser: the owner of a harbour makes
 * three pages from the block “Records from a file” on record types of their
 * own, by clicking in Customize alone. One keeps a year of berth fees and
 * replaces a month; one brings the old dues into the books, with a total that
 * has to tie; one issues what the bank's list says was paid. The words of the
 * trade are this test's only: no code knows a berth, a due or a receipt.
 */
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import test from 'node:test';
import { chromium, expect } from '@playwright/test';

import { harbourDesign, HARBOUR } from '../helpers/harbour-design.js';
import { moveInWorld, NS, START } from '../helpers/move-in-world.js';
import { COMPILE_WAIT } from '../helpers/owner-clicks.js';
import {
  LINEAGE_INSTALL_VOLUME,
  withEphemeralPostgres,
} from '../helpers/postgres.js';

const WAIT = 20_000;
const MONTHS = Array.from(
  { length: 12 },
  (_, at) => `2027-${String(at + 1).padStart(2, '0')}`,
);
const lines = (rows: readonly (readonly string[])[]) =>
  rows.map((row) => row.join('\t')).join('\n');

test(
  'a harbour makes three pages for rows by clicking, and works with them',
  { timeout: 1_500_000 },
  async (t) =>
    withEphemeralPostgres(
      'import-rows-clicks',
      async ({ connection, pool }) => {
        const w = await moveInWorld(
          connection as never,
          pool,
          'import-rows-clicks',
          harbourDesign(),
        );
        const browser = await chromium.launch(
          existsSync(chromium.executablePath()) ? {} : { channel: 'chrome' },
        );
        try {
          await w.books();
          assert.equal(START, '2026-01-15');
          await w.party('C-01', 'Heron Sailing');
          await w.party('C-02', 'Otter Tours');
          const { baseUrl } = w.app;
          const context = await browser.newContext({
            viewport: { width: 1280, height: 900 },
            deviceScaleFactor: 2,
          });
          await context.addCookies([
            { name: 'northstar-demo-actor', value: 'manager', url: baseUrl },
          ]);
          const page = await context.newPage();
          page.setDefaultTimeout(WAIT);
          const main = page.locator('main');
          const press = (name: string | RegExp) =>
            page
              .getByRole('button', {
                name,
                ...(typeof name === 'string' && { exact: true }),
              })
              .click();
          const shot = async (name: string) => {
            if (process.env.ROWS_SHOTS)
              await page.screenshot({
                path: `${process.env.ROWS_SHOTS}/${name}.png`,
                fullPage: true,
              });
          };
          const live = async (draft: string, says: RegExp) => {
            page.setDefaultTimeout(4 * COMPILE_WAIT);
            try {
              await press(draft);
              await expect(main).toContainText(says);
              await press('Approve');
              await press('Activate now');
              await expect(main).toContainText('The change is live');
            } finally {
              page.setDefaultTimeout(WAIT);
            }
          };
          const customize = () => page.goto(`${baseUrl}/?customize`);
          /** One offer of a block of Customize, and its form. */
          const choose = async (block: string, offer: string | RegExp) => {
            await customize();
            const form = page.locator('form').filter({ hasText: block });
            const options = await form
              .getByLabel('On')
              .locator('option')
              .allTextContents();
            const label = options.find((one) =>
              typeof offer === 'string' ? one === offer : offer.test(one),
            );
            assert.ok(label, `${String(offer)} is not in ${options.join('|')}`);
            await form.getByLabel('On').selectOption({ label });
            await form.getByRole('button', { name: 'Continue' }).click();
          };
          const columns = async (...names: string[]) => {
            for (const [at, label] of names.entries())
              await page
                .getByRole('group', { name: /^Columns, in the order/u })
                .getByRole('combobox')
                .nth(at)
                .selectOption({ label });
          };
          const openPage = async (local: string, link: string) => {
            await page.goto(
              `${baseUrl}/?surface=${encodeURIComponent(`${NS}surface.${local}_list`)}`,
            );
            await main.getByRole('link', { name: link, exact: true }).click();
            await expect(
              page.getByRole('heading', { name: link, level: 1 }),
            ).toBeVisible();
          };
          const paste = async (
            rows: string,
            money: string,
            total?: string,
          ): Promise<void> => {
            const form = page.locator('[data-import-paste]');
            await form.getByLabel(`Currency of ${money}`).selectOption('CAD');
            if (total !== undefined)
              await form
                .getByLabel(`Total of ${money} in your list`)
                .fill(total);
            await form.getByLabel('Rows copied from a spreadsheet').fill(rows);
            await form.getByRole('button', { name: 'Check the rows' }).click();
          };
          /** The first form of the page, with a real file. */
          const upload = async (
            text: string,
            money: string,
            total: string,
          ): Promise<void> => {
            const form = page
              .locator('form')
              .filter({ has: page.getByLabel('CSV file') });
            await form.getByLabel(`Currency of ${money}`).selectOption('CAD');
            await form.getByLabel(`Total of ${money} in your list`).fill(total);
            await form.getByLabel('CSV file').setInputFiles({
              name: 'old list.csv',
              mimeType: 'text/csv',
              buffer: Buffer.from(text),
            });
            await form.getByRole('button', { name: 'Read the file' }).click();
          };
          const mayAdd = page.locator('[name="confirmToken"]');

          await t.test('a record type and its page, from nothing', async () => {
            await customize();
            const type = page.locator(
              'form[data-customize-form="addRecordType"]',
            );
            await type.getByLabel('Name of the record type').fill('Berth fee');
            await type
              .getByLabel('Ownership')
              .selectOption({ label: 'Each record belongs to one company' });
            // The first table is the record's own fields; the second its lines'.
            const row = type.locator('table').first();
            await row.getByLabel('Field 1 name').fill('Berth');
            await row.getByLabel('Field 2 name').fill('Month');
            await row.getByLabel('Field 2 type').selectOption('date');
            await row.getByLabel('Field 2 required').check();
            await row.getByLabel('Field 3 name').fill('Fee');
            await row.getByLabel('Field 3 type').selectOption('money');
            await row.getByLabel('Field 3 required').check();
            await row
              .getByLabel('Field 3 currency', { exact: true })
              .selectOption('CAD');
            await live('Draft this record type', /Berth fee/u);

            await choose(
              'Records from a file',
              'Berth fee: its list takes a file of records',
            );
            await page
              .getByLabel('Name of the link and the page')
              .fill('Paste a year of fees');
            await page
              .getByLabel('Text of the button that saves the rows')
              .fill('Keep these fees');
            await columns('Berth', 'Month', 'Fee');
            for (const [group, box] of [
              ['Dates that stand for a whole month', 'Month'],
              ['Ask for the total of', 'Fee'],
              [
                'A row is the same as a record that is there when these agree',
                'Berth',
              ],
              [
                'A row is the same as a record that is there when these agree',
                'Month',
              ],
            ] as const)
              await page
                .getByRole('group', { name: group })
                .getByLabel(box, { exact: true })
                .check();
            await page
              .getByLabel('One column for each month or choice of')
              .selectOption({ label: 'Month' });
            await page
              .getByLabel('Then the row')
              .selectOption({ label: 'replaces what stands on the record' });
            await shot('customize-form');
            await live(
              'Draft change',
              /replaces what stands on it: the page shows both values before the yes/u,
            );
          });

          await t.test('a year pasted, and June again', async () => {
            // A new type of this demo starts with invented rows of its own.
            const sum = async () =>
              (
                await pool.query<{ n: string; s: string }>(
                  `SELECT count(*)::text AS n,coalesce(sum(${HARBOUR.feeColumn}),0)::numeric(20,2)::text AS s
                     FROM north_star_module.${HARBOUR.feeTable}
                      WHERE (tenant_id,environment_id)=($1,$2) AND ${HARBOUR.berthColumn}='Pier 4'`,
                  [...w.scope],
                )
              ).rows[0]!;
            await openPage('custom_berth_fee', 'Paste a year of fees');
            await paste(
              lines([
                ['Berth', ...MONTHS],
                ['Pier 4', ...MONTHS.map(() => '2,000.00')],
              ]),
              'Fee',
              '24,000.00',
            );
            await shot('year-check');
            await press(/^Keep these fees: 12 rows to /u);
            await expect(main).toContainText('Added 12 records');
            assert.deepEqual(await sum(), { n: '12', s: '24000.00' });
            await openPage('custom_berth_fee', 'Paste a year of fees');
            await upload(
              'Berth,Month,Fee\r\nPier 4,June 2027,"2,100.00"\r\n',
              'Fee',
              '2,100.00',
            );
            await expect(page.locator('[data-import-changes]')).toContainText(
              'Fee 2,000.00',
            );
            await press(/^Keep these fees: 1 row to /u);
            await expect(main).toContainText('Changed 1 record');
            assert.deepEqual(await sum(), { n: '12', s: '24100.00' });
          });

          await t.test('old dues come into the books, once', async () => {
            await choose(
              'bring in what was open when the books start',
              'Harbour dues: bring in what was open when the books start',
            );
            await live('Draft change', /Open bills at the start day/u);
            // Its page is an ordinary one of the block: its words and what it
            // asks are changed there.
            await choose(
              'Records from a file',
              /^Harbour dues: change how its list takes a file/u,
            );
            await page
              .getByLabel('Name of the link and the page')
              .fill('Dues of the old harbour master');
            await page
              .getByLabel('Text of the button that saves the rows')
              .fill('Take over');
            await page
              .getByLabel(/^The total/u)
              .selectOption({ label: 'has to be typed every time' });
            await live('Draft change', /A person has to type the total/u);

            const rows = lines([
              ['Heron Sailing', 'D-7', '2025-11-20', '2025-12-20', '1,200.00'],
              ['otter tours', 'D-9', '2026-01-10', '', '300.00'],
            ]);
            const open = () =>
              openPage(HARBOUR.due, 'Dues of the old harbour master');
            await open();
            await paste(rows, 'Amount left', '1,600.00');
            await expect(main).toContainText('100.00 CAD is missing');
            await expect(mayAdd).toHaveCount(0);
            assert.deepEqual(await w.net(), {});
            await open();
            await paste(rows, 'Amount left', '1,500.00');
            await shot('dues-check');
            await press(/^Take over: 2 rows to /u);
            await expect(main).toContainText('Added 2 records');
            await shot('dues-done');
            assert.deepEqual(await w.net(), { 1100: 150_000, 3900: -150_000 });
            await open();
            await paste(rows, 'Amount left', '1,500.00');
            await expect(main).toContainText('Nothing to add');
            await expect(mayAdd).toHaveCount(0);
            // The same list as a file, its total typed too.
            await open();
            const file =
              'Customer,Number,Document date,Due date,Amount left\r\n' +
              'Heron Sailing,D-7,2025-11-20,2025-12-20,"1,200.00"\r\n' +
              'Otter Tours,D-9,2026-01-10,,300.00\r\n';
            await upload(file, 'Amount left', '1,500.00');
            await expect(main).toContainText(/Columns of the file|Nothing to/u);
            const check = page.getByRole('button', { name: 'Check the file' });
            if (await check.count()) await check.click();
            await expect(main).toContainText('Nothing to add');
            await expect(mayAdd).toHaveCount(0);
            assert.deepEqual(await w.net(), { 1100: 150_000, 3900: -150_000 });
          });

          await t.test('what the bank says was paid, is issued', async () => {
            await choose(
              'Records from a file',
              /^Dock receipts: .*, and each does “Issue/u,
            );
            await page
              .getByLabel('Name of the link and the page')
              .fill('From the bank');
            for (const box of ['Name'])
              await page
                .getByRole('group', {
                  name: 'A row is the same as a record that is there when these agree',
                })
                .getByLabel(box, { exact: true })
                .check();
            await columns('Name', 'Customer', 'Document date', 'Amount');
            await live('Draft change', /Then each record does “/u);
            await openPage(HARBOUR.receipt, 'From the bank');
            const rows = lines([
              ['Transfer 11', 'Heron Sailing', '2026-02-02', '500.00'],
              ['Transfer 12', 'Otter Tours', '2026-02-03', '300.00'],
            ]);
            await paste(rows, 'Amount');
            await shot('bank-check');
            assert.equal((await w.net())['1100'], 150_000, 'a check posted');
            await press(/^(?:Add|Save) 2 /u);
            await expect(main).toContainText('Added 2 records');
            const net = await w.net();
            assert.equal(net['1100'], 70_000, JSON.stringify(net));
            await openPage(HARBOUR.receipt, 'From the bank');
            await paste(rows, 'Amount');
            await expect(main).toContainText('Nothing to add');
            assert.deepEqual(await w.net(), net);
            // The name of one that is issued becomes another, and the bank's
            // list comes again next week. It was paid once. Its own Edit is for
            // drafts only, so the name is put there past every page.
            const { rows: made } = await pool.query<{ id: string; r: string }>(
              `SELECT record_id AS id, revision::text AS r FROM north_star_module.${HARBOUR.receiptTable}
                WHERE (tenant_id,environment_id)=($1,$2) AND ${HARBOUR.receiptName}='Transfer 11'`,
              [...w.scope],
            );
            assert.equal(made.length, 1);
            await assert.rejects(
              w.world.invoke(`${HARBOUR.receipt}_update`, {
                recordId: made[0]!.id,
                expectedRevision: Number(made[0]!.r),
                patch: {
                  [`${NS}field.${HARBOUR.receipt}_name`]: 'Heron, dues',
                },
              } as never),
              /precondition/u,
            );
            await pool.query(
              `UPDATE north_star_module.${HARBOUR.receiptTable} SET ${HARBOUR.receiptName}='Heron, dues' WHERE record_id=$1`,
              [made[0]!.id],
            );
            await openPage(HARBOUR.receipt, 'From the bank');
            await paste(rows, 'Amount');
            await expect(main).toContainText(
              'This row was brought in before. Its record is there as',
            );
            await expect(mayAdd).toHaveCount(0);
            assert.deepEqual(await w.net(), net, 'paid twice');
          });
        } finally {
          await browser.close();
          await w.close();
        }
      },
      LINEAGE_INSTALL_VOLUME,
    ),
);
