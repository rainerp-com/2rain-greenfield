// postgres-suite: postgres-640 (estimate 330 s)
/**
 * BATCH-283, the blocks work together (RULE ZERO): a beekeeper notes harvests,
 * a record type named nowhere in the code, and makes all of it by clicking in
 * Customize in a real browser. Two files bring 120 of them; a view of its list
 * goes by a day and an amount; a button over ticked rows writes when they were
 * sold; a report on the same rows adds them up; a part of the record's page
 * tells what stands on it. Nothing is written past a form.
 *
 * By hand: row n is worth n times 10.00 and 5.00 more, so all are worth
 * 73,200.00. The first 20 were taken three days ago, the others twenty days
 * ago. More than ten days ago and worth more than 300.00 are rows 30 to 120: 91
 * rows, on two pages. Rows 118, 119 and 120 are sold: 3,585.00, and 69,615.00
 * is not.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import type { Locator } from '@playwright/test';

import { startComposedApplication } from '../../apps/api/src/composition-root.js';
import { plusDays } from '../helpers/due-world.js';
import { clicksOn } from '../helpers/happened-world.js';
import {
  LINEAGE_INSTALL_VOLUME,
  withEphemeralPostgres,
} from '../helpers/postgres.js';

const LIST = 'northstar.app:surface.custom_skep_harvest_list';
const ROWS = 120;
const nameOf = (n: number) => `Skep ${String(n).padStart(3, '0')}`;

test(
  'rows from files, a view by a day and an amount, ticked rows, a report and a part, on a type nobody named',
  { timeout: 900_000 },
  async (t) =>
    withEphemeralPostgres(
      'general-blocks-together',
      async ({ connection: c }) => {
        const app = await startComposedApplication({
          databaseUrl: `postgresql://${String(c.user)}@${String(c.host)}:${String(c.port)}/${String(c.database)}`,
          port: 0,
          tenantSlug: 'general-blocks-together',
          seedProfile: 'blank',
        });
        const { o, page, close } = await clicksOn(app.baseUrl);
        try {
          page.setDefaultTimeout(20_000);
          const main = page.locator('main');
          const said = async () =>
            (await main.innerText()).replace(/\s+/gu, ' ');
          const today = new Intl.DateTimeFormat('en-CA', {
            timeZone: 'America/Edmonton',
          }).format(new Date());
          /** Customize, with every block of it unfolded. */
          const customize = async () => {
            await page.goto(`${app.baseUrl}/?customize`);
            await main.locator('details').evaluateAll((all) => {
              for (const one of all) (one as HTMLDetailsElement).open = true;
            });
          };
          /** Drafts, is read as the approver reads it, and goes live. */
          const live = async (draft: Locator) => {
            await draft.click({ timeout: 180_000 });
            await page.waitForLoadState('load', { timeout: 180_000 });
            const review = await said();
            for (const step of ['Approve', 'Activate now']) {
              const button = main
                .getByRole('button', { name: step, exact: true })
                .first();
              await button.waitFor().catch(async () => {
                assert.fail(`no ${step}: ${(await said()).slice(0, 1500)}`);
              });
              await button.click({ timeout: 180_000 });
              await page.waitForLoadState('load', { timeout: 180_000 });
            }
            assert.match(await said(), /The change is live/u);
            return review;
          };
          const list = () =>
            page.goto(`${app.baseUrl}/?surface=${encodeURIComponent(LIST)}`);
          const cells = async (rows: Locator) =>
            rows.evaluateAll((all) =>
              all.map((row) =>
                [...row.querySelectorAll('td')].map((td) =>
                  td.innerText.trim(),
                ),
              ),
            );

          await t.test('the record type', async () => {
            await customize();
            const type = page.locator(
              'form[data-customize-form="addRecordType"]',
            );
            await type
              .getByLabel('Name of the record type')
              .fill('Skep harvest');
            await type
              .getByLabel('Ownership')
              .selectOption({ label: 'Each record belongs to one company' });
            const row = type.locator('table').first();
            for (const [at, name, kind] of [
              [1, 'Skep', 'text'],
              [2, 'Taken on', 'date'],
              [3, 'Worth', 'money'],
              [4, 'Sold on', 'date'],
            ] as const) {
              const field = `Field ${String(at)}`;
              await row.getByLabel(`${field} name`).fill(name);
              await row.getByLabel(`${field} type`).selectOption(kind);
              if (at < 4) await row.getByLabel(`${field} required`).check();
            }
            await row
              .getByLabel('Field 3 currency', { exact: true })
              .selectOption('CAD');
            await live(
              type.getByRole('button', { name: 'Draft this record type' }),
            );
          });

          await t.test('120 rows from two files', async () => {
            await customize();
            const block = page
              .locator('form')
              .filter({ hasText: 'Records from a file' });
            await block.getByLabel('On').selectOption({
              label: 'Skep harvest: its list takes a file of records',
            });
            await block.getByRole('button', { name: 'Continue' }).click();
            await page
              .getByLabel('Name of the link and the page')
              .fill('Bring the harvests in');
            await live(page.getByRole('button', { name: 'Draft change' }));
            // One file holds a hundred rows at most, so it is two.
            for (const start of [1, 61]) {
              await list();
              await main
                .getByRole('link', { name: 'Bring the harvests in' })
                .click();
              const upload = page
                .locator('form')
                .filter({ has: page.getByLabel('CSV file') });
              await upload.getByLabel('CSV file').setInputFiles({
                name: `harvests ${String(start)}.csv`,
                mimeType: 'text/csv',
                buffer: Buffer.from(
                  [
                    'Skep,Taken on,Worth',
                    ...Array.from(
                      { length: ROWS / 2 },
                      (_, at) => start + at,
                    ).map(
                      (n) =>
                        `${nameOf(n)},${plusDays(today, n <= 20 ? -3 : -20)},${String(n * 10 + 5)}.00`,
                    ),
                  ].join('\r\n'),
                ),
              });
              await upload
                .getByRole('button', { name: 'Read the file' })
                .click();
              await page.waitForLoadState('load');
              // The names of the columns agree; the currency is asked, never guessed.
              await main.getByLabel('Currency of Worth').selectOption('CAD');
              await main
                .getByRole('button', { name: 'Check the file' })
                .click();
              await main
                .locator('form', { has: page.locator('[name="confirmToken"]') })
                .getByRole('button')
                .first()
                .click({ timeout: 60_000 });
              await page.waitForLoadState('load', { timeout: 60_000 });
              assert.match(await said(), /Added 60 records/u);
            }
          });

          await t.test(
            'a view by a day and an amount, and its page 2',
            async () => {
              await customize();
              const picker = page.locator(
                '[data-customize-form="saveListView"]',
              );
              await picker
                .locator('select')
                .selectOption({ label: 'Skep harvest' });
              await picker.getByRole('button', { name: 'Set up view' }).click();
              const form = page.locator('[data-customize-form="savedView"]');
              await form.waitFor();
              await form.getByLabel('View name').fill('Ready to sell');
              await form
                .getByLabel('Sort by', { exact: true })
                .selectOption({ label: 'Skep' });
              for (const [at, what, how, than] of [
                [1, 'Taken on', 'is more than … days ago', '10'],
                [2, 'Worth', 'is more than …', '300'],
              ] as const) {
                const part = (label: string) =>
                  form.getByLabel(`Condition ${String(at)}: ${label}`, {
                    exact: true,
                  });
                await part('what').selectOption({ label: what });
                await part('how').selectOption({ label: how });
                await part('number, day or choice').fill(than);
                if (what === 'Worth')
                  await part('currency').selectOption({ label: 'CAD' });
              }
              await live(form.getByRole('button', { name: 'Draft view' }));
              await list();
              await main
                .getByRole('link', { name: 'Ready to sell' })
                .first()
                .click();
              await page.waitForLoadState('load');
              const names = async () =>
                (await main.locator('tr[data-record-id]').allInnerTexts()).map(
                  (row) => /Skep \d{3}/u.exec(row)![0],
                );
              const first = await names();
              assert.match(await said(), /91 matching records/u);
              await main.getByRole('link', { name: /^Next/u }).first().click();
              await page.waitForLoadState('load');
              const second = await names();
              assert.deepEqual(
                [...first, ...second].toSorted(),
                Array.from({ length: 91 }, (_, at) => nameOf(at + 30)),
                'the two pages are not the 91 rows worked out by hand',
              );
            },
          );

          await t.test(
            'a button over three ticked rows of that view',
            async () => {
              await customize();
              const block = page.locator('form').filter({
                has: page.getByText('Add a button', { exact: true }),
              });
              await block.locator('select[name=popup]').selectOption({
                label: 'Skep harvest — one action (over the ticked rows)',
              });
              await block
                .getByRole('button', { name: 'Choose fields' })
                .click();
              await page.getByLabel('Button label').fill('Sold');
              await page
                .getByLabel('What it does on each ticked row')
                .selectOption({ label: 'Change fields' });
              await page
                .getByLabel('When one row is refused')
                .selectOption({ label: 'Nothing is done: all rows or none' });
              await page
                .locator(
                  'select[name="ticked:ask:northstar.app:field.custom_skep_harvest_sold_on"]',
                )
                .selectOption({ label: 'Once for all rows' });
              await live(page.getByRole('button', { name: 'Draft button' }));
              await list();
              await main
                .getByRole('link', { name: 'Ready to sell' })
                .first()
                .click();
              await page.waitForLoadState('load');
              await main.getByRole('link', { name: /^Next/u }).first().click();
              await page.waitForLoadState('load');
              for (const n of [118, 119, 120])
                await main
                  .getByRole('checkbox', {
                    name: new RegExp(` ${nameOf(n)}$`, 'u'),
                  })
                  .check();
              await o.press('Sold');
              await page.getByLabel('Sold on', { exact: true }).fill(today);
              await o.press('Read what will happen');
              await o.press('Confirm: Sold, 3 rows');
              assert.match(await said(), /Done: 3 rows/u);
            },
          );

          await t.test('a report on the same rows', async () => {
            await page.goto(
              `${app.baseUrl}/?${new URLSearchParams({ customize: '', report: LIST }).toString()}`,
            );
            await page
              .locator('[data-report-sources]')
              .getByRole('link', { name: 'Skep harvest', exact: true })
              .first()
              .click();
            const field = (name: string) => page.locator(`[name="${name}"]`);
            await page.getByLabel('Report name').fill('Worth by day of sale');
            await field('by0.column').selectOption({ label: 'Sold on' });
            await field('figure0.column').selectOption({ label: 'How many' });
            await field('figure1.column').selectOption({ label: 'Worth' });
            await live(page.getByRole('button', { name: 'Draft report' }));
            await list();
            await main
              .getByRole('link', { name: 'Worth by day of sale' })
              .click();
            await page.waitForLoadState('load');
            const rows = await cells(
              main
                .locator('.grouped-report-table')
                .first()
                .locator('tbody tr, tfoot tr'),
            );
            assert.deepEqual(
              rows.map((row) => row.slice(1)).toSorted(),
              [
                ['117', '69,615.00 CAD'],
                ['120', '73,200.00 CAD'],
                ['3', '3,585.00 CAD'],
              ].toSorted(),
              JSON.stringify(rows),
            );
          });

          await t.test('a part of the record’s page', async () => {
            await customize();
            await page
              .locator('#customize-layout-page')
              .selectOption(
                'northstar.app:surface.custom_skep_harvest_detail/detail',
              );
            await page.getByRole('button', { name: 'Choose page' }).click();
            await page.waitForLoadState('load');
            const offer = page.locator('[data-part-add] > details').filter({
              has: page.locator('> summary', {
                hasText: /^Facts of this record$/u,
              }),
            });
            await offer.locator('> summary').click();
            await offer.locator('input[name="label"]').fill('Harvest slip');
            await live(offer.getByRole('button', { name: 'Add to this page' }));
            await list();
            // Nobody sorted this list, so which 50 of the 120 stand on its
            // first page is chance: the record is searched for.
            await main.locator('input[name="q"]').first().fill(nameOf(1));
            await main.locator('input[name="q"]').first().press('Enter');
            await page.waitForURL(/[?&]q=Skep/u);
            await main
              .getByRole('link', { name: nameOf(1) })
              .first()
              .click();
            await page.waitForLoadState('load');
            const slip = page.getByRole('region', {
              name: 'Harvest slip',
              exact: true,
            });
            assert.match(await slip.innerText(), /Skep 001/u);
          });
        } catch (error) {
          console.error(
            '\n' +
              o.trace().slice(-8).join('\n') +
              '\n' +
              (await o.text().catch(() => 'no page')).slice(0, 4000),
          );
          throw error;
        } finally {
          await close();
          await app.close();
        }
      },
      LINEAGE_INSTALL_VOLUME,
    ),
);
