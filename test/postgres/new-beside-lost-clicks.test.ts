// postgres-suite: postgres-817 (estimate 60 s)
/**
 * NEW-BESIDE-1 in Chromium: what goes wrong around the small form loses nothing
 * of the first one, and makes no record that nobody is told of. A sign-in that
 * ran out, a slow Save, an answer that never comes, and, without a script, a
 * form that is too long to be carried along.
 */
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import test from 'node:test';

import { chromium, type Page } from '@playwright/test';

import { startComposedApplication } from '../../apps/api/src/composition-root.js';
import { COMPANY, worldOver } from '../agent/agent-world.js';
import { installableRelease } from '../helpers/combined-business.js';
import {
  BATCHES,
  beside,
  DRYINGS,
  entity,
  GLAZES,
  N,
  newBesideDesign,
} from '../helpers/new-beside-design.js';
import {
  LINEAGE_INSTALL_VOLUME,
  withEphemeralPostgres,
} from '../helpers/postgres.js';

const RACKS = 'custom_racks';
const DESIGN = newBesideDesign([
  beside(),
  {
    kind: 'addRecordType',
    label: 'Racks',
    companyOwnership: 'entityOwned',
    fields: [
      { label: 'Name', type: 'text', required: true },
      { label: 'Empty from', type: 'date' },
    ],
  },
  {
    kind: 'addLink',
    entity: entity(DRYINGS),
    target: entity(RACKS),
    label: 'Rack',
  },
  beside({
    entity: entity(RACKS),
    asks: [`${N}field.${RACKS}_empty_from`],
  }),
]);

test(
  'what goes wrong loses nothing, and is said',
  { timeout: 600_000 },
  async (t) => {
    await withEphemeralPostgres(
      'new-beside-lost',
      async ({ connection: c }) => {
        const databaseUrl = `postgresql://${String(c.user)}@${String(c.host)}:${String(c.port)}/${String(c.database)}`;
        const app = await startComposedApplication({
          compiledApplication: installableRelease(DESIGN),
          databaseUrl,
          port: 0,
          tenantSlug: 'new-beside-lost',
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

          const isSmall = (url: URL) => url.searchParams.has('beside');
          const close = page.locator('[data-beside-close]');
          const state = page.locator('[data-beside-state]');
          const filled = async (on: Page, name: string) => {
            await form(on, BATCHES);
            await on.getByLabel(/^Name/u).fill(name);
            await on.locator('[data-beside-new]').first().click();
          };
          const kept = async (on: Page, name: string) =>
            assert.equal(await on.getByLabel(/^Name/u).inputValue(), name);

          await t.test(
            'a phone whose sign-in ran out: said, closed, and still typed',
            async () => {
              const phone = await opened({
                viewport: { width: 390, height: 844 },
                hasTouch: true,
                isMobile: true,
              });
              await phone.route(isSmall, (route) =>
                route.fulfill({
                  status: 401,
                  contentType: 'text/html',
                  headers: {
                    'content-security-policy':
                      "default-src 'none'; frame-ancestors 'none'",
                  },
                  body: '<p>Sign in</p>',
                }),
              );
              await filled(phone, 'On the phone');
              await phone
                .locator('[data-beside-state]')
                .filter({
                  hasText:
                    'This could not be opened. What you typed is still here.',
                })
                .waitFor();
              await phone.locator('[data-beside-close]').click();
              await gone(phone);
              await kept(phone, 'On the phone');
              await phone.context().close();
            },
          );

          await t.test(
            'leaving during a slow Save waits for the answer, and the record is chosen',
            async () => {
              await page.route(isSmall, async (route) => {
                if (route.request().method() === 'POST')
                  await new Promise((done) => setTimeout(done, 1200));
                await route.continue();
              });
              await filled(page, 'Slow batch');
              await small(page).getByLabel(/^Name/u).fill('Slow glaze');
              await small(page).getByRole('button', { name: 'Save' }).click();
              await close.click();
              await state.filter({ hasText: 'It is being saved' }).waitFor();
              await gone(page);
              await page
                .locator('[data-beside-told]')
                .filter({ hasText: '“Slow glaze” was added.' })
                .waitFor();
              await kept(page, 'Slow batch');
              await page.unroute(isSmall);
            },
          );

          await t.test(
            'an answer that never comes: it may have been saved, and that is said',
            async () => {
              await page.route(isSmall, async (route) => {
                if (route.request().method() !== 'POST')
                  return route.continue();
                await route.fetch();
                await route.abort();
              });
              await filled(page, 'Lost batch');
              await small(page).getByLabel(/^Name/u).fill('Lost glaze');
              await small(page).getByRole('button', { name: 'Save' }).click();
              await state
                .filter({ hasText: 'It may have been saved.' })
                .waitFor();
              await close.click();
              await gone(page);
              assert.match(
                await page.locator('[data-beside-told]').innerText(),
                /Look for it before you add it again/u,
              );
              await kept(page, 'Lost batch');
              assert.ok((await names(GLAZES)).includes('Lost glaze'));
              await page.unroute(isSmall);
            },
          );

          for (const javaScriptEnabled of [true, false])
            await t.test(
              `Cancel on a date that is far away, ${javaScriptEnabled ? 'with' : 'without'} a script: back on the first form`,
              async () => {
                const on = await opened({ javaScriptEnabled });
                await form(on, DRYINGS);
                await on.getByLabel(/^Name/u).fill('Long drying');
                const add = on.locator('[data-beside-for$="_rack"]');
                await add.click();
                const there = javaScriptEnabled ? small(on) : on;
                await there.getByLabel(/^Name/u).fill('Far rack');
                await there.getByLabel(/^Empty from/u).fill('2098-05-01');
                await there
                  .getByRole('button', { name: 'Save', exact: true })
                  .last()
                  .click();
                await there.locator('[data-far-date]').waitFor();
                await there.locator('[data-beside-cancel]').click();
                if (javaScriptEnabled) await gone(on);
                await kept(on, 'Long drying');
                assert.equal(await add.count(), 1);
                assert.deepEqual(await names(RACKS), []);
                await on.context().close();
              },
            );

          await t.test(
            'without a script: Back and Save again makes one, and a small form has no small form',
            async () => {
              const plain = await opened({ javaScriptEnabled: false });
              await filled(plain, 'By hand');
              assert.equal(await plain.locator('[data-beside-new]').count(), 0);
              const save = plain
                .getByRole('button', { name: 'Save', exact: true })
                .last();
              // Back leads to the answer of a form, which the browser sends once
              // more: the same form, with something else typed in it.
              const again = async (more: Record<string, string>) => {
                const answer = await plain.context().request.post(at, {
                  form: { ...sent, ...more },
                  headers: { origin: new URL(app.baseUrl).origin },
                });
                await plain.setContent(await answer.text());
              };
              const at = new URL(
                (await plain
                  .locator('#surface-record-form')
                  .getAttribute('action'))!,
                app.baseUrl,
              ).href;
              const sent = await plain
                .locator('#surface-record-form')
                .evaluate((one: HTMLFormElement) =>
                  Object.fromEntries(
                    [...new FormData(one)].map(([name, value]) => [
                      name,
                      typeof value === 'string' ? value : '',
                    ]),
                  ),
                );
              await plain.getByLabel(/^Name/u).fill('Once only');
              await save.click();
              await plain.locator('[data-beside-said]').waitFor();
              await again({ [`value:${N}field.${GLAZES}_name`]: 'Twice' });
              assert.match(
                await plain.locator('[data-beside-already]').innerText(),
                /“Once only” was saved already/u,
              );
              const use = plain.getByRole('button', { name: 'Use this one' });
              await again({ besideUse: (await use.getAttribute('value'))! });
              await kept(plain, 'By hand');
              assert.equal(
                await plain
                  .locator('select[data-takes]')
                  .first()
                  .evaluate(
                    (one: HTMLSelectElement) => one.selectedOptions[0]!.text,
                  ),
                'Once only',
              );
              assert.ok(!(await names(GLAZES)).includes('Twice'));

              // Longer than it can be carried: said, and nothing of it goes.
              await form(plain, BATCHES);
              await plain.getByLabel(/^Name/u).fill('Too long');
              const long = 'ä'.repeat(38_000);
              await plain.getByLabel(/^Remark/u).fill(long);
              await plain.locator('[data-beside-new]').first().click();
              assert.match(
                await plain.locator('[data-beside-said]').innerText(),
                /too long to add a record from here. Save it first/u,
              );
              await kept(plain, 'Too long');
              assert.equal(
                (await plain.getByLabel(/^Remark/u).inputValue()).length,
                long.length,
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
