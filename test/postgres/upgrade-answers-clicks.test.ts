// postgres-suite: postgres-919 (estimate 420 s)
/**
 * UPGRADE-REPAIR-1, slice 3, clicked in a real browser on a narrow phone and
 * without any script: a bakery reads what stops a new version of ours, answers
 * it, reads the version, approves it, makes it live and goes back again.
 */
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import test from 'node:test';

import { chromium, expect } from '@playwright/test';

import {
  openCustomizeService,
  startComposedApplication,
} from '../../apps/api/src/composition-root.js';
import { worldOver } from '../agent/agent-world.js';
import {
  bakeryVersions,
  CRATES,
  newItem,
  ownPart,
  publish,
  ruleOnShelfLife,
  SHELF_LIFE,
  text,
} from '../helpers/bakery.js';
import { COMPILE_WAIT } from '../helpers/owner-clicks.js';
import {
  LINEAGE_INSTALL_VOLUME,
  withEphemeralPostgres,
} from '../helpers/postgres.js';

test('a bakery answers a new version on a phone, takes it live and goes back, by clicking', async () => {
  await withEphemeralPostgres(
    'upgrade-answers-clicks',
    async ({ connection }) => {
      const { first, next } = bakeryVersions();
      const at = (version: { readonly envelope: unknown }) => ({
        databaseUrl: `postgresql://${String(connection.user)}@${String(connection.host)}:${String(connection.port)}/${String(connection.database)}`,
        tenantSlug: 'bakery-clicks',
        compiledApplication: version.envelope,
        port: 0,
      });
      const loaf = newItem('LOAF', { [CRATES]: '7', [SHELF_LIFE]: '3' });
      const before = await startComposedApplication(at(first));
      try {
        const opened = await openCustomizeService(at(first));
        try {
          await ownPart(opened);
          await ruleOnShelfLife(opened);
          await publish(opened, text('Crate count'));
        } finally {
          await opened.close();
        }
        await worldOver(before.runtime, String(connection.database)).invoke(
          'item_create',
          loaf,
          { actor: 'buyer' },
        );
      } finally {
        await before.close();
      }

      const app = await startComposedApplication(at(next));
      await app.runtime.customizationQuestions;
      const browser = await chromium.launch(
        existsSync(chromium.executablePath()) ? {} : { channel: 'chrome' },
      );
      try {
        const context = await browser.newContext({
          javaScriptEnabled: false,
          viewport: { width: 360, height: 740 },
        });
        await context.addCookies([
          { name: 'northstar-demo-actor', value: 'manager', url: app.baseUrl },
        ]);
        const page = await context.newPage();
        // Preparing and approving check the whole version.
        page.setDefaultTimeout(4 * COMPILE_WAIT);
        const main = page.locator('main');
        const item = async (says: string) => {
          await page.goto(
            `${app.baseUrl}/?${new URLSearchParams({ surface: 'northstar.app:surface.item_detail', record: loaf.recordId }).toString()}`,
          );
          await expect(main).toContainText(says);
        };
        /** Nothing hangs over the edge of the phone. */
        const fits = async () => {
          const box = await main.boundingBox();
          assert.ok(box);
          for (const part of await page
            .locator('[data-customize-upgrade-answers] fieldset')
            .all()) {
            const one = await part.boundingBox();
            assert.ok(one && one.x >= 0 && one.x + one.width <= 360);
          }
        };

        await page.goto(`${app.baseUrl}/?customize`);
        const form = page.locator('[data-customize-upgrade-answers]');
        await expect(form.getByRole('heading')).toHaveText(
          'The new version needs 3 answers from you',
        );
        const shown = await form.innerText();
        for (const code of ['RETIRED_TARGET', 'northstar.app', '{"'])
          assert.ok(!shown.includes(code), `the page shows ${code}`);
        await fits();
        const [layout, rule, field] = await form
          .locator('[data-upgrade-question]')
          .all();
        // Nothing is chosen for anybody; what is checked no more is said.
        await expect(form.locator('input:checked')).toHaveCount(0);
        await expect(rule!.locator('[data-upgrade-decides]')).toContainText(
          'Without it, something is not checked any more.',
        );
        await expect(field!).toContainText(
          '1 record has something saved in “Crate count”.',
        );
        await layout!.getByLabel('Leave it out').check();
        await rule!.getByLabel('Leave it out').check();
        await field!.getByLabel('Change it to fit').check();
        await field!.getByLabel('Name', { exact: true }).fill('Trays');
        await page
          .getByRole('button', {
            name: 'Prepare the new version with these answers',
          })
          .click();

        await expect(main).toContainText('Left out: Adds a validation');
        await expect(main).toContainText(
          'In its place: Adds the field “Trays”.',
        );
        await page.getByRole('button', { name: 'Approve' }).click();
        await page.getByRole('button', { name: 'Activate now' }).click();
        await expect(main).toContainText('is live');
        await item('Trays');
        await expect(main).toContainText('7');

        await page.goto(`${app.baseUrl}/?customize`);
        await page
          .getByRole('button', { name: 'Roll back the latest change' })
          .click();
        await expect(main).toContainText('olled back');
        await item('Baking');
        await expect(main).not.toContainText('Trays');
      } finally {
        await browser.close();
        await app.close();
      }
    },
    LINEAGE_INSTALL_VOLUME,
  );
});
