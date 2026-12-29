// postgres-suite: postgres-826 (estimate 120 s)
/**
 * NEW-BESIDE-1 in Chromium, on record types that no line of the program names:
 * a pottery writes down what goes into a firing, and the glaze is not there
 * yet. "+ New" beside the link, on a plain form, on a line of a slip, in the
 * form of a button and on a phone. What was typed in the first form stays,
 * whatever happens in the small one.
 */
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import test from 'node:test';

import { chromium, type Page } from '@playwright/test';

import { startComposedApplication } from '../../apps/api/src/composition-root.js';
import { COMPANY, worldOver } from '../agent/agent-world.js';
import { installableRelease } from '../helpers/combined-business.js';
import {
  AT_DRYING,
  BATCHES,
  DRYINGS,
  GLAZES,
  N,
  newBesideDesign,
  SLIPS,
} from '../helpers/new-beside-design.js';
import {
  LINEAGE_INSTALL_VOLUME,
  withEphemeralPostgres,
} from '../helpers/postgres.js';
import { scannerTypes } from '../helpers/scanner-keys.js';

test(
  'a new one beside the link, and nothing typed is lost',
  { timeout: 600_000 },
  async (t) => {
    await withEphemeralPostgres(
      'new-beside-clicks',
      async ({ connection: c }) => {
        const databaseUrl = `postgresql://${String(c.user)}@${String(c.host)}:${String(c.port)}/${String(c.database)}`;
        const app = await startComposedApplication({
          compiledApplication: installableRelease(newBesideDesign()),
          databaseUrl,
          port: 0,
          tenantSlug: 'new-beside-clicks',
        });
        const world = worldOver(app.runtime, String(c.database), databaseUrl);
        const browser = await chromium.launch({
          ...(existsSync('/usr/bin/google-chrome')
            ? { channel: 'chrome' }
            : {}),
        });
        try {
          const opened = async (
            options: Parameters<typeof browser.newContext>[0] = {},
            actor = 'manager',
          ): Promise<Page> => {
            const context = await browser.newContext(options);
            await context.addCookies([
              { name: 'northstar-demo-actor', value: actor, url: app.baseUrl },
            ]);
            const page = await context.newPage();
            page.setDefaultTimeout(15_000);
            return page;
          };
          const form = (page: Page, of: string) =>
            page.goto(
              `${app.baseUrl}/?surface=${N}surface.${of}_form&${N}parameter.${of}_get_legal_entity_scope=${COMPANY}`,
            );
          const all = async (of: string) =>
            (await world.list(`${N}query.${of}_list`)).map((one) => ({
              ...one,
              name: String(one.values[`${N}field.${of}_name`]),
            }));
          const names = async (of: string) =>
            (await all(of)).map(({ name }) => name).sort();
          const small = (page: Page) =>
            page.frameLocator('dialog.beside-dialog iframe');
          const gone = (page: Page) =>
            page.locator('dialog.beside-dialog').waitFor({ state: 'detached' });

          await world.create(GLAZES, { name: 'Ash white' });
          const page = await opened();

          await t.test(
            'a plain form: refused, given up, then saved and chosen',
            async () => {
              await form(page, BATCHES);
              await page.getByLabel(/^Name/u).fill('Monday batch');
              await page.getByLabel(/^Remark/u).fill('Third shelf');
              const add = page
                .locator(`[data-beside-for$="${BATCHES}_glaze"]`)
                .first();
              assert.equal(await add.innerText(), '+ New glazes');
              await add.click();
              const asked = small(page).locator('.form-field label');
              await asked.first().waitFor();
              // The required one and the one the company ticked; no other.
              assert.deepEqual(
                (await asked.allInnerTexts()).map(
                  (one) => one.trim().split('\n')[0],
                ),
                ['Name', 'Colour'],
              );
              assert.match(
                await small(page).locator('[data-beside-note]').innerText(),
                /saved as a record of its own when you press Save/u,
              );
              // Refused: its own words, and the first form stands behind it.
              await small(page).getByRole('button', { name: 'Save' }).click();
              await small(page)
                .getByText('Enter a value for Name.')
                .first()
                .waitFor();
              await small(page).locator('[data-beside-cancel]').click();
              await gone(page);
              assert.deepEqual(await names(GLAZES), ['Ash white']);
              await add.click();
              await small(page).getByLabel(/^Name/u).fill('Copper red');
              // Escape says first that what was typed goes, and then gives it up.
              await small(page).getByLabel(/^Name/u).press('Escape');
              assert.match(
                await page.locator('[data-beside-state]').innerText(),
                /What you typed here goes/u,
              );
              await small(page).getByLabel(/^Name/u).press('Escape');
              await gone(page);
              await add.click();
              await small(page).getByLabel(/^Name/u).fill('Copper red');
              await small(page)
                .getByLabel(/^Colour/u)
                .fill('Red');
              await small(page)
                .getByLabel(/^Colour/u)
                .press('Enter');
              await gone(page);
              const box = page.locator(
                `select[name="relation:${N}relation.${BATCHES}_glaze"]`,
              );
              assert.equal(
                await box.evaluate(
                  (one: HTMLSelectElement) => one.selectedOptions[0]!.text,
                ),
                'Copper red',
              );
              assert.equal(
                await page.locator('[data-beside-told]').innerText(),
                '“Copper red” was added.',
              );
              assert.equal(
                await page.getByLabel(/^Name/u).inputValue(),
                'Monday batch',
              );
              assert.equal(
                await page.getByLabel(/^Remark/u).inputValue(),
                'Third shelf',
              );
              // Enter in the first form still saves it.
              await page.getByLabel(/^Name/u).press('Enter');
              await page.getByText(/complete\./u).waitFor();
              const [batch] = await all(BATCHES);
              assert.equal(batch!.name, 'Monday batch');
              assert.deepEqual(await names(GLAZES), [
                'Ash white',
                'Copper red',
              ]);
            },
          );

          await t.test(
            'a line of a slip: the search words are the name, what the link fills in follows, scanned lines stay',
            async () => {
              await form(page, SLIPS);
              await page.getByLabel(/^Name/u).first().fill('Tuesday slip');
              await page
                .getByRole('button', { name: 'Add line', exact: true })
                .click();
              await page.waitForLoadState('load');
              await page.getByLabel('Line 1 how many').fill('12');
              const glaze = page.getByRole('combobox', {
                name: 'Line 1 glaze',
              });
              await glaze.click();
              await glaze.fill('Cobalt');
              await page.getByRole('option', { name: '+ New glazes' }).click();
              const name = small(page).getByLabel(/^Name/u);
              await name.waitFor();
              assert.equal(await name.inputValue(), 'Cobalt');
              // A scan stays in the small form, as words that name nothing.
              await name.selectText();
              await scannerTypes(page, 'HINGE-1');
              await page.waitForTimeout(400);
              assert.equal(await name.inputValue(), 'HINGE-1');
              await name.fill('Cobalt blue');
              await small(page).getByRole('button', { name: 'Save' }).click();
              await gone(page);
              await page.waitForFunction(
                () =>
                  document.querySelector<HTMLInputElement>(
                    'input[aria-label="Line 1 glaze"]',
                  )?.value === 'Cobalt blue',
              );
              assert.equal(
                await page.getByLabel('Line 1 how many').inputValue(),
                '12',
              );
              assert.equal(
                await page.getByLabel(/^Name/u).first().inputValue(),
                'Tuesday slip',
              );
              await page
                .getByRole('button', { name: 'Save draft', exact: true })
                .click();
              await page.waitForURL(/_detail/u);
              const said = await page.locator('main').innerText();
              assert.match(said, /Cobalt blue/u);
              assert.match(said, /12/u);
            },
          );

          await t.test(
            'one that is there already is offered first, and pressed twice makes one',
            async () => {
              await form(page, BATCHES);
              await page.getByLabel(/^Name/u).fill('Wednesday batch');
              const add = page.locator('[data-beside-new]').first();
              await add.click();
              await small(page).getByLabel(/^Name/u).fill('copper  RED');
              await small(page).getByRole('button', { name: 'Save' }).click();
              await small(page)
                .getByRole('button', { name: 'Use Copper red' })
                .click();
              await gone(page);
              const chosen = page.locator('select[data-takes]').first();
              assert.equal(
                await chosen.evaluate(
                  (one: HTMLSelectElement) => one.selectedOptions[0]!.text,
                ),
                'Copper red',
              );
              assert.equal((await names(GLAZES)).length, 3);
              await add.click();
              await small(page).getByLabel(/^Name/u).fill('Tenmoku');
              await small(page)
                .getByRole('button', { name: 'Save' })
                .evaluate((one: HTMLButtonElement) => {
                  one.click();
                  one.form!.submit();
                });
              await gone(page);
              assert.equal(
                (await names(GLAZES)).filter((one) => one === 'Tenmoku').length,
                1,
              );
            },
          );

          await t.test('the form of a button', async () => {
            const { recordId } = await world.create(DRYINGS, {
              name: 'North rack',
            });
            await page.goto(
              `${app.baseUrl}/?surface=${N}surface.${DRYINGS}_detail&record=${recordId}&${N}parameter.${DRYINGS}_get_legal_entity_scope=${COMPANY}`,
            );
            await page
              .locator('summary[aria-label="More record actions"]')
              .click();
            await page
              .locator('summary', { hasText: 'Custom actions' })
              .click();
            await page.getByRole('button', { name: AT_DRYING }).click();
            await page.locator('[name="find:to"]').fill('Celadon');
            await page.locator('[data-beside-new]').click();
            const name = small(page).getByLabel(/^Name/u);
            await name.waitFor();
            assert.equal(await name.inputValue(), 'Celadon');
            await small(page).getByRole('button', { name: 'Save' }).click();
            await gone(page);
            await page
              .getByRole('button', { name: 'Review', exact: true })
              .click();
            assert.match(await page.locator('main').innerText(), /Celadon/u);
            await page
              .locator('[data-step-review] button.primary-action')
              .click();
            await page.locator('[data-step-done]').first().waitFor();
            assert.match(await page.locator('main').innerText(), /Celadon/u);
          });

          await t.test('a phone at 390 px', async () => {
            const phone = await opened({
              viewport: { width: 390, height: 844 },
              hasTouch: true,
              isMobile: true,
            });
            await form(phone, BATCHES);
            await phone.getByLabel(/^Name/u).fill('On the phone');
            await phone.locator('[data-beside-new]').first().click();
            const name = small(phone).getByLabel(/^Name/u);
            await name.fill('Shino');
            const frame = await phone
              .locator('dialog.beside-dialog iframe')
              .boundingBox();
            assert.equal(frame!.x, 0);
            assert.equal(frame!.width, 390);
            assert.ok(frame!.height >= 700);
            for (const where of [
              phone,
              phone.frames().find((one) => one.url().includes('beside='))!,
            ])
              assert.ok(
                await where.evaluate(
                  () => document.documentElement.scrollWidth <= innerWidth,
                ),
              );
            await small(phone).getByRole('button', { name: 'Save' }).click();
            await gone(phone);
            assert.equal(
              await phone.getByLabel(/^Name/u).inputValue(),
              'On the phone',
            );
            assert.ok((await names(GLAZES)).includes('Shino'));
            await phone.context().close();
          });

          await t.test(
            'without a script: a page of its own that comes back',
            async () => {
              const plain = await opened({ javaScriptEnabled: false });
              await form(plain, BATCHES);
              await plain.getByLabel(/^Name/u).fill('By hand');
              await plain.getByLabel(/^Remark/u).fill('No script here');
              await plain.locator('[data-beside-new]').first().click();
              await plain.locator('[data-beside-note]').waitFor();
              await plain.locator('[data-beside-cancel]').click();
              assert.equal(
                await plain.getByLabel(/^Remark/u).inputValue(),
                'No script here',
              );
              await plain.locator('[data-beside-new]').first().click();
              await plain.getByLabel(/^Name/u).fill('Wood ash');
              await plain
                .getByRole('button', { name: 'Save', exact: true })
                .last()
                .click();
              assert.equal(
                await plain.locator('[data-beside-said]').innerText(),
                '“Wood ash” was added.',
              );
              assert.equal(
                await plain.getByLabel(/^Name/u).inputValue(),
                'By hand',
              );
              assert.equal(
                await plain
                  .locator('select[data-takes]')
                  .first()
                  .evaluate(
                    (one: HTMLSelectElement) => one.selectedOptions[0]!.text,
                  ),
                'Wood ash',
              );
              // The line editor comes back with its lines.
              await form(plain, SLIPS);
              await plain.getByLabel(/^Name/u).first().fill('Slip by hand');
              await plain
                .getByRole('button', { name: 'Add line', exact: true })
                .click();
              await plain.getByLabel('Line 1 how many').fill('7');
              await plain
                .getByRole('option', { name: '+ New glazes' })
                .first()
                .click({ force: true });
              await plain.getByLabel(/^Name/u).fill('Rutile');
              await plain
                .getByRole('button', { name: 'Save', exact: true })
                .last()
                .click();
              assert.equal(
                await plain
                  .getByRole('combobox', { name: 'Line 1 glaze' })
                  .inputValue(),
                'Rutile',
              );
              assert.equal(
                await plain.getByLabel('Line 1 how many').inputValue(),
                '7',
              );
              assert.equal(
                await plain.getByLabel(/^Name/u).first().inputValue(),
                'Slip by hand',
              );
              await plain.context().close();
            },
          );
        } finally {
          await browser.close();
          await app.close();
        }
      },
      LINEAGE_INSTALL_VOLUME,
    );
  },
);
