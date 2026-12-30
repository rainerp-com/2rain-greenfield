import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { expect, test } from '@playwright/test';
import { require as loadFixture } from 'tsx/cjs/api';
import type * as ApplicationFixture from '../../../../test/helpers/application-before-stock-count-workflow.js';
import type * as OrderFixture from '../../../../test/helpers/filtered-aggregates-fixture.js';
import {
  withEphemeralPostgres,
  LINEAGE_INSTALL_VOLUME,
} from '../../../../test/helpers/postgres-container.js';
import {
  openCustomizeService,
  startComposedApplication,
} from '../../../api/src/composition-root.js';

test('an owner drafts a total for finished visits and reads the preview on a phone', async ({
  page,
}) => {
  test.setTimeout(480_000);
  const { singleTransitionApplication }: typeof ApplicationFixture =
    loadFixture(
      './test/helpers/application-before-stock-count-workflow.ts',
      resolve('package.json'),
    );
  const { basePatches, VISIT, LINK, v }: typeof OrderFixture = loadFixture(
    './test/helpers/filtered-aggregates-fixture.ts',
    resolve('package.json'),
  );
  const compiledApplication = singleTransitionApplication(
    JSON.parse(
      readFileSync(resolve('apps/web/release/app.authored.json'), 'utf8'),
    ),
  ).release;
  await withEphemeralPostgres(
    'stage-total-screen',
    async ({ connection }) => {
      const options = {
        tenantSlug: 'stage-total-screen',
        compiledApplication,
        databaseUrl: `postgresql://postgres@127.0.0.1:${connection.port}/postgres`,
      };
      const app = await startComposedApplication({ ...options, port: 0 });
      const opened = await openCustomizeService(options);
      try {
        const base = await opened.service.draft(
          {
            kind: 'changeSet',
            patches: [
              ...basePatches,
              {
                kind: 'declareLifecycle',
                entity: VISIT,
                initial: 'Planned',
                states: [{ label: 'Planned' }, { label: 'Done' }],
                transitions: [{ label: 'Finish', from: 'Planned', to: 'Done' }],
              },
            ],
          },
          'visualBuilder',
        );
        if (base.status !== 'drafted') throw Error(JSON.stringify(base));
        await opened.service.approve(base.patchId);
        await opened.service.activate(base.patchId);
        const url = `${app.baseUrl}/?customize`;
        const crossSite = await page.request.post(url, {
          headers: { Origin: 'https://outside.invalid' },
          form: {
            action: 'draft',
            kind: 'addStageTotal',
            relationId: LINK,
            measure: v('hours'),
            label: 'Other',
            'stage:Done': 'on',
          },
        });
        expect(crossSite.status()).toBe(403);
        await page.setViewportSize({ width: 1280, height: 850 });
        await page.goto(url);
        const picker = page.locator('[data-customize-form="stageTotalPicker"]');
        await picker
          .getByLabel('Linked records')
          .selectOption({ label: 'Visit → Work order' });
        await picker.getByRole('button', { name: 'Set up total' }).click();
        const form = page.locator('[data-customize-form="addStageTotal"]');
        await form.getByLabel('Name').fill('Done hours');
        await form
          .getByLabel('Measure')
          .selectOption({ label: 'Sum of Hours' });
        await form.getByLabel('Done').check();
        await expect(form.getByLabel('Planned')).not.toBeChecked();
        await form
          .getByRole('button', { name: 'Draft this total' })
          .click({ timeout: 120_000 });
        await expect(page.locator('[data-customize-diff]')).toContainText(
          'Done hours',
        );
        await page.setViewportSize({ width: 390, height: 844 });
        const preview = page.getByRole('region', { name: 'Total preview' });
        await expect(preview).toContainText(
          'adds “Hours” from linked Visit records only in “Done”',
        );
        await expect(preview).toBeVisible();
        expect(
          await page.evaluate(() => document.documentElement.scrollWidth),
        ).toBeLessThanOrEqual(390);
      } finally {
        await opened.close();
        await app.close();
      }
    },
    LINEAGE_INSTALL_VOLUME,
  );
});
