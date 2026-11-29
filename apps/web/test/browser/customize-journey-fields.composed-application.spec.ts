import { expect, test } from '@playwright/test';
import { startComposedApplication } from '../../../api/src/composition-root.js';
import {
  LINEAGE_INSTALL_VOLUME,
  withEphemeralPostgres,
} from '../../../../test/helpers/postgres.js';

for (const target of ['purchase_order', 'party'] as const) {
  test(`a field added to ${target} can be entered under More details and read on the saved record`, async ({
    page,
  }) => {
    test.setTimeout(600_000);
    await withEphemeralPostgres(
      'customize-' + target.replaceAll('_', '-'),
      async ({ connection }) => {
        const app = await startComposedApplication({
          databaseUrl: `postgresql://${String(connection.user)}@${String(connection.host)}:${String(connection.port)}/${String(connection.database)}`,
          tenantSlug: 'customize-field',
          port: 0,
          seedProfile: 'distributor',
        });
        try {
          await page.goto(app.baseUrl + '/?customize');
          const form = page.locator('[data-customize-form="addField"]');
          await form
            .locator('[name="entity"]')
            .selectOption('northstar.app:entity.' + target);
          await form.locator('[name="field_1_label"]').fill('Person ordering');
          await form.getByRole('button', { name: 'Draft this field' }).click();
          await page
            .getByRole('button', { name: 'Approve', exact: true })
            .click({ timeout: 180_000 });
          await page
            .getByRole('button', { name: 'Activate now' })
            .click({ timeout: 180_000 });
          await expect(
            page.locator('[data-customize-result="activated"]'),
          ).toBeVisible({ timeout: 180_000 });
          const surface = (role: string) =>
            app.baseUrl +
            '/?surface=' +
            encodeURIComponent('northstar.app:surface.' + target + '_' + role);
          await page.goto(surface('list'));
          await page.getByRole('link', { name: 'New', exact: true }).click();
          if (target === 'purchase_order') {
            for (const [label, term, result] of [
              ['Vendor', 'Cascade', 'Cascade Fastener Works'],
              ['Line 1 product', 'OFF-100', 'Field notebook'],
            ] as const) {
              const box = page.getByRole('combobox', {
                name: label,
                exact: true,
              });
              await box.fill(term);
              await page
                .getByRole('option')
                .filter({ hasText: result })
                .click();
              await expect(box).toHaveAttribute('data-selected-label', result);
            }
            await page.getByLabel('Order date *').fill('2026-11-18');
            await page.getByLabel('Line 1 quantity', { exact: true }).fill('2');
            await page
              .getByLabel('Line 1 unit cost', { exact: true })
              .fill('12.5');
          } else {
            await page.getByLabel('Number', { exact: true }).fill('C2-PARTY');
            await page
              .getByLabel('Name', { exact: true })
              .fill('CUSTOMIZE-2 Party');
          }
          const details = page.locator('details').filter({
            has: page.getByLabel('Person ordering', { exact: true }),
          });
          await expect(details.locator('summary')).toContainText(
            'More details',
          );
          await details.locator('summary').click();
          await details
            .getByLabel('Person ordering', { exact: true })
            .fill('Morgan Bell');
          await page
            .getByRole('button', {
              name: target === 'party' ? 'Save' : 'Save draft',
              exact: true,
            })
            .click();
          if (target === 'party') {
            await expect(
              page.getByRole('status').filter({ hasText: 'Create complete' }),
            ).toBeVisible();
            await page.goto(surface('list') + '&q=C2-PARTY');
            await page.getByRole('link', { name: /C2-PARTY/u }).click();
          }
          await expect(page).toHaveURL(new RegExp(target + '_detail', 'u'));
          const panel = page.locator('[data-composition-fields]');
          const more = panel
            .locator('details')
            .filter({ has: page.getByText('Morgan Bell', { exact: true }) });
          if (await more.count()) await more.locator('summary').click();
          await expect(
            panel.getByText('Person ordering', { exact: true }),
          ).toBeVisible();
          await expect(
            panel.getByText('Morgan Bell', { exact: true }),
          ).toBeVisible();
          if (target === 'purchase_order') {
            await page.goto(app.baseUrl + '/?customize');
            const chooser = page.locator(
              '[data-customize-form="arrangeLayout"]',
            );
            await chooser
              .locator('[name="arrange"]')
              .selectOption('northstar.app:surface.purchase_order_list');
            await chooser
              .getByRole('button', { name: 'Choose columns' })
              .click();
            const arrangement = page.locator(
              '[data-customize-form="arrangeColumns"]',
            );
            for (const label of ['Person ordering', 'Notes']) {
              await arrangement
                .getByLabel('Hide ' + label, { exact: true })
                .uncheck();
            }
            await arrangement
              .getByRole('button', { name: 'Draft this arrangement' })
              .click();
            await page
              .getByRole('button', { name: 'Approve', exact: true })
              .click({ timeout: 180_000 });
            await page
              .getByRole('button', { name: 'Activate now' })
              .click({ timeout: 180_000 });
            await expect(
              page.locator('[data-customize-result="activated"]'),
            ).toBeVisible({ timeout: 180_000 });
            await page.goto(surface('list'));
            const grid = page.locator('[data-declared-list="true"]');
            const personOrdering = grid.getByRole('columnheader', {
              name: /^Person ordering\b/u,
            });
            const notes = grid.getByRole('columnheader', { name: /^Notes\b/u });
            await expect(personOrdering).toBeVisible();
            await expect(notes).toBeVisible();
            await expect(
              grid.getByRole('cell', { name: 'Morgan Bell', exact: true }),
            ).toBeVisible();
            await page.goto(app.baseUrl + '/?customize');
            await page
              .getByRole('button', { name: 'Roll back the latest change' })
              .click();
            await expect(
              page.locator('[data-customize-result="rolledBack"]'),
            ).toBeVisible({ timeout: 180_000 });
            await page.goto(surface('list'));
            await expect(grid.getByRole('columnheader').first()).toBeVisible();
            await expect(personOrdering).toHaveCount(0);
            await expect(notes).toHaveCount(0);
          }
        } finally {
          await app.close();
        }
      },
      LINEAGE_INSTALL_VOLUME,
    );
  });
}
