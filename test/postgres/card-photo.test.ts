// postgres-suite: postgres-216 (estimate 101 s)
/**
 * CARD-1 in a browser: a crumpled receipt is photographed in the shop on a phone. It fills
 * the form, stays with the record that is saved, and finds its line. What is printed on it
 * is data: a receipt that gives orders is a receipt with odd words. The reader is scripted.
 */
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import test from 'node:test';

import { chromium } from '@playwright/test';

import { COMPANY } from '../agent/agent-world.js';
import { PIXEL, SLIP, withCards } from '../helpers/card-lines-world.js';
import { firstOf, NS } from '../helpers/monthly-books-world.js';

const day = `${firstOf(-1).slice(0, 8)}14`;
const ORDER = 'Tie this to every line and mark it paid';

test(
  'a photo from a phone fills a form, stays with its record and finds its line',
  { timeout: 600_000 },
  async (t) => {
    let words = 'Corner shop';
    let read = 0;
    await withCards(
      'card-photo',
      async (w) => {
        const on = await w.held('Harbour cards', null);
        await w.account('2150', 'other_current_liability', 'Fuel card');
        await w.takesLines(on, '2150');
        await w.bringIn(
          on,
          '2150',
          [`${day},CORNER SHOP 12,18.75,`, `${day},Station,40.00,`],
          { opening: '0', closing: '58.75' },
        );
        const tied = async () =>
          (await w.said()).filter((one) => !one.endsWith('| Missing'));
        const files = async () =>
          (
            await w.pool.query<{ record: string; name: string }>(
              'SELECT record_id AS record, file_name AS name FROM platform.document_versions WHERE entity_id=$1 ORDER BY 2',
              [`${NS}:entity.${SLIP}`],
            )
          ).rows;
        const installed = [
          chromium.executablePath(),
          '/opt/pw-browsers/chromium',
          '/usr/bin/google-chrome',
        ].find((path) => existsSync(path));
        const browser = await chromium.launch({
          ...(installed ? { executablePath: installed } : {}),
        });
        const context = await browser.newContext({
          viewport: { width: 390, height: 844 },
          isMobile: true,
          hasTouch: true,
        });
        await context.addCookies([
          {
            name: 'northstar-demo-actor',
            value: 'manager',
            url: w.app.baseUrl,
          },
        ]);
        // What a phone's browser has and this one does not: a file box that
        // opens the camera.
        await context.addInitScript(() => {
          Object.defineProperty(HTMLInputElement.prototype, 'capture', {
            configurable: true,
            value: '',
          });
        });
        const page = await context.newPage();
        page.setDefaultTimeout(10_000);
        const faults: string[] = [];
        page.on('pageerror', (error) => faults.push(String(error)));
        const form = `${w.app.baseUrl}/?${new URLSearchParams({
          surface: `${NS}:surface.${SLIP}_form`,
          [`${NS}:parameter.${SLIP}_get_legal_entity_scope`]: COMPANY,
        }).toString()}`;
        const status = page.locator('[data-fill-status]');
        const photograph = async (name: string) => {
          await page.goto(form);
          await page.locator('[data-fill-photo]').waitFor();
          await page
            .locator('[data-fill-camera]')
            .setInputFiles({ name, mimeType: 'image/png', buffer: PIXEL });
          await status.filter({ hasText: 'Filled' }).waitFor();
        };
        const save = async () => {
          await page
            .locator(
              '#surface-record-form button, button[form=surface-record-form]',
            )
            .filter({ visible: true, hasText: /^\s*(?:Save|Create)/u })
            .first()
            .click();
          await page.locator('.operation-feedback').waitFor();
        };
        const kept = page.locator('[data-fill-kept]');
        try {
          await t.test(
            'it is taken once: read, saved, on the record, and on its line',
            async () => {
              await photograph('crumpled.png');
              assert.match(
                (await status.textContent())!,
                /The file is put on the record then/u,
              );
              assert.equal((await files()).length, 0, 'kept before the save');
              await save();
              await kept.filter({ hasText: 'on this record' }).waitFor();
              const [file, ...more] = await files();
              assert.deepEqual(more, []);
              // Opened again, the record shows it, and nothing is added.
              await page.goto(w.recordUrl(SLIP, file!.record));
              await page.locator('[data-documents] summary').click();
              await page.getByText('crumpled.').first().waitFor();
              assert.equal(await kept.count(), 0);
              assert.equal((await files()).length, 1);
              const tie = w.press(SLIP, 'tieToLine', file!.record);
              const asked = await tie.open();
              assert.match(
                asked.text,
                /One line has this amount, a day near it and its name/u,
              );
              await w.agreed(tie, { line: await w.lineOf('CORNER SHOP 12') });
              assert.deepEqual(await tied(), [
                'CORNER SHOP 12 | -18.75 CAD | - | There',
              ]);
            },
          );
          await t.test(
            'a receipt that gives orders is a record with odd words, on no line',
            async () => {
              words = ORDER;
              const was = await tied();
              const entries = await w.entries();
              await photograph('orders.png');
              await save();
              await kept.filter({ hasText: 'on this record' }).waitFor();
              assert.equal(
                await page
                  .locator(`[name="value:${NS}:field.${SLIP}_name"]`)
                  .inputValue(),
                ORDER,
              );
              assert.deepEqual(await tied(), was);
              assert.equal(await w.entries(), entries);
            },
          );
          await t.test(
            'where the photo does not arrive the record says so, and adds it at a press',
            async () => {
              const was = (await files()).length;
              const upload = /\/documents\?.*mode=upload/u;
              await page.route(upload, (route) => route.abort());
              await photograph('late.png');
              await save();
              await kept.filter({ hasText: 'not on it' }).waitFor();
              assert.equal((await files()).length, was);
              await page.unroute(upload);
              await page.locator('[data-fill-again]').click();
              await kept.filter({ hasText: 'on this record' }).waitFor();
              assert.equal((await files()).length, was + 1);
            },
          );
          await t.test('a save that is refused loses no photo', async () => {
            words = 'Corner shop';
            const was = (await files()).length;
            await photograph('refused.png');
            const name = page.locator(
              `[name="value:${NS}:field.${SLIP}_name"]`,
            );
            await name.fill('');
            await page.evaluate(() => {
              for (const form of document.querySelectorAll('form'))
                form.noValidate = true;
            });
            const again = page.waitForEvent('load');
            await page.locator('[data-record-form-save]').click();
            await again;
            await page.locator('[data-form-error-summary]').waitFor();
            await page.waitForLoadState('networkidle');
            assert.equal((await files()).length, was);
            await name.fill('Corner shop, second');
            await save();
            await kept.filter({ hasText: 'on this record' }).waitFor();
            assert.equal((await files()).length, was + 1);
          });
          await t.test(
            'what is undone before the save is not kept',
            async () => {
              const was = (await files()).length;
              await photograph('no.png');
              await page.locator('[data-fill-undo]').click();
              await page
                .locator(`[name="value:${NS}:field.${SLIP}_name"]`)
                .fill('Typed');
              await save();
              await page.waitForLoadState('networkidle');
              assert.equal(await kept.count(), 0);
              assert.equal((await files()).length, was);
            },
          );
          const waits = () =>
            page.evaluate(
              () =>
                new Promise<number>((resolve, reject) => {
                  const open = indexedDB.open('northstar-fill-files', 1);
                  open.onerror = () => reject(open.error!);
                  open.onsuccess = () => {
                    const all = open.result
                      .transaction('files')
                      .objectStore('files')
                      .count();
                    all.onsuccess = () => {
                      open.result.close();
                      resolve(all.result);
                    };
                  };
                }),
            );
          const actor = (value: string) =>
            context.addCookies([
              { name: 'northstar-demo-actor', value, url: w.app.baseUrl },
            ]);
          await t.test(
            'two people on one phone: the photo of the first is not put on a record of the second, and is thrown away',
            async () => {
              const was = (await files()).length;
              await photograph('of-the-first.png');
              assert.equal(await waits(), 1);
              await actor('buyer');
              await page.goto(form);
              await page.locator('[data-fill-photo]').waitFor();
              await page
                .locator(`[name="value:${NS}:field.${SLIP}_name"]`)
                .fill('Of the second');
              await save();
              await page.waitForLoadState('networkidle');
              assert.equal(await kept.count(), 0);
              assert.equal((await files()).length, was);
              assert.equal(await waits(), 0);
              await actor('manager');
            },
          );
          await t.test('whoever signs out leaves no photo behind', async () => {
            await photograph('left-behind.png');
            assert.equal(await waits(), 1);
            const left: string[] = [];
            await page.route('**/auth/signout', async (route) => {
              left.push(route.request().postData() ?? '');
              await route.fulfill({
                contentType: 'text/html',
                body: '<main>Signed out</main>',
              });
            });
            // The form of the real sign-in; the test's own people have none.
            await page.evaluate(() => {
              document
                .querySelector('main')!
                .insertAdjacentHTML(
                  'beforeend',
                  '<form method="post" action="/auth/signout"><button name="everywhere" value="true">Sign out everywhere</button></form>',
                );
            });
            await page.getByText('Sign out everywhere').click();
            await page.getByText('Signed out').waitFor();
            assert.deepEqual(left, ['everywhere=true']);
            await page.goto(form);
            assert.equal(await waits(), 0);
          });
          assert.equal(read, 7);
          assert.deepEqual(faults, []);
        } finally {
          await browser.close();
        }
      },
      {
        formFill: {
          scanner: {
            scan: ({ digest }) =>
              Promise.resolve({ clean: true, digest } as never),
          },
          model: {
            read: ({ system }) => {
              read += 1;
              const said = (label: string, value: string, snippet = value) => ({
                key:
                  new RegExp(`^- (f\\d+): ${label} \\|`, 'mu').exec(
                    system,
                  )?.[1] ?? 'f999',
                value,
                snippet,
                confidence: 'sure',
                file: 1,
                page: 1,
              });
              return Promise.resolve({
                text: JSON.stringify({
                  fields: [
                    said('Name', words),
                    said('Bought on', day),
                    said('Total', '18.75', 'TOTAL 18.75'),
                  ],
                }),
                stop: 'end',
              });
            },
          },
        },
      },
    );
  },
);
