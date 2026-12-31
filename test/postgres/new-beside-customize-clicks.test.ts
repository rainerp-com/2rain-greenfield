// postgres-suite: postgres-775 (estimate 200 s)
/**
 * NEW-BESIDE-1 in Chromium: a company sets up "+ New" beside its links in
 * Customize, changes it and takes it off, by clicks, on record types that no
 * line of the program names; and gets it with a link that it adds.
 */
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import test from 'node:test';

import { chromium } from '@playwright/test';

import { startComposedApplication } from '../../apps/api/src/composition-root.js';
import { COMPANY } from '../agent/agent-world.js';
import { installableRelease } from '../helpers/combined-business.js';
import {
  BATCHES,
  entity,
  GLAZES,
  N,
  newBesideDesign,
  SLIPS,
} from '../helpers/new-beside-design.js';
import {
  LINEAGE_INSTALL_VOLUME,
  withEphemeralPostgres,
} from '../helpers/postgres.js';

test(
  'set up, changed and taken off by clicks',
  { timeout: 900_000 },
  async (t) => {
    await withEphemeralPostgres(
      'new-beside-customize',
      async ({ connection: c }) => {
        const app = await startComposedApplication({
          compiledApplication: installableRelease(newBesideDesign([])),
          databaseUrl: `postgresql://${String(c.user)}@${String(c.host)}:${String(c.port)}/${String(c.database)}`,
          port: 0,
          tenantSlug: 'new-beside-customize',
        });
        const browser = await chromium.launch({
          ...(existsSync('/usr/bin/google-chrome')
            ? { channel: 'chrome' }
            : {}),
        });
        try {
          const context = await browser.newContext();
          await context.addCookies([
            {
              name: 'northstar-demo-actor',
              value: 'manager',
              url: app.baseUrl,
            },
          ]);
          const page = await context.newPage();
          page.setDefaultTimeout(20_000);
          const loaded = () =>
            page.waitForLoadState('load', { timeout: 180_000 });
          const form = (of: string) =>
            page.goto(
              `${app.baseUrl}/?surface=${N}surface.${of}_form&${N}parameter.${of}_get_legal_entity_scope=${COMPANY}`,
            );
          const offered = async (of: string) => {
            await form(of);
            return page.locator('[data-beside-new]').count();
          };
          /** Drafted, read, approved and live; what the approver read. */
          const live = async (draft: string) => {
            await page
              .getByRole('button', { name: draft })
              .click({ timeout: 180_000 });
            await loaded();
            const review = (await page.locator('main').innerText()).replace(
              /\s+/gu,
              ' ',
            );
            for (const step of ['Approve', 'Activate now']) {
              await page
                .getByRole('button', { name: step, exact: true })
                .first()
                .click({ timeout: 180_000 });
              await loaded();
            }
            return review;
          };
          const setting = async () => {
            await page.goto(`${app.baseUrl}/?customize`);
            const list = page.locator('form', {
              has: page.locator(
                'input[name="changeKind"][value="declareNewBeside"]',
              ),
            });
            const glazes = await list
              .locator('option', { hasText: /^Glazes/u })
              .getAttribute('value');
            await list.locator('select[name="offer"]').selectOption(glazes!);
            await list.getByRole('button', { name: 'Continue' }).click();
            await loaded();
            return page.locator('form', {
              has: page.locator('select[name="where"]'),
            });
          };

          await t.test('at one link, with one field more', async () => {
            assert.equal(await offered(BATCHES), 0);
            const asked = await setting();
            await asked.locator('select[name="where"]').selectOption('chosen');
            await asked.getByLabel('Colour', { exact: true }).check();
            await asked.getByLabel('Batches: Glaze').check();
            const review = await live('Draft change');
            assert.match(review, /at “Batches: Glaze”/u);
            assert.match(review, /asks for “Name”, “Colour”/u);
            assert.equal(await offered(BATCHES), 1);
            await page.locator('[data-beside-new]').click();
            await page
              .frameLocator('dialog.beside-dialog iframe')
              .getByLabel(/^Colour/u)
              .waitFor();
          });

          await t.test('changed to every link, on the lines too', async () => {
            const asked = await setting();
            // It says what stands now.
            assert.equal(
              await asked.locator('select[name="where"]').inputValue(),
              'chosen',
            );
            assert.ok(
              await asked.getByLabel('Colour', { exact: true }).isChecked(),
            );
            await asked
              .locator('select[name="where"]')
              .selectOption('everywhere');
            assert.match(await live('Draft change'), /at every link/u);
            await form(SLIPS);
            await page.getByRole('button', { name: 'Add line' }).click();
            await page.getByRole('combobox', { name: 'Line 1 glaze' }).click();
            await page.getByRole('option', { name: '+ New glazes' }).waitFor();
          });

          await t.test('taken off again', async () => {
            const asked = await setting();
            await asked.locator('select[name="where"]').selectOption('nowhere');
            assert.match(
              await live('Draft change'),
              /can no longer be added from other forms/u,
            );
            assert.equal(await offered(BATCHES), 0);
          });

          await t.test('and with a link that is added', async () => {
            await page.goto(`${app.baseUrl}/?customize`);
            const link = page.locator('form[data-customize-form="addLink"]');
            await link
              .locator('select[name="entity"]')
              .selectOption(entity(GLAZES));
            await link.locator('input[name="label"]').fill('First used in');
            await link
              .locator('select[name="target"]')
              .selectOption(entity(BATCHES));
            const tick = link.locator('input[name="newBeside"]');
            assert.match(
              await tick.locator('xpath=..').innerText(),
              /at every link to that record type/u,
            );
            await tick.check();
            assert.match(
              await live('Draft link'),
              /People who may add “Batches” can do so from other forms/u,
            );
            await form(GLAZES);
            assert.equal(
              await page.locator('[data-beside-new]').innerText(),
              '+ New batches',
            );
          });
        } finally {
          await browser.close();
          await app.close();
        }
      },
      LINEAGE_INSTALL_VOLUME,
    );
  },
);
