// postgres-suite: postgres-216 (estimate 60 s)
/**
 * NEW-BESIDE-1 in Chromium: the form of the other kind of button, a Task that
 * books a unit for a record, on made-up types. The unit is not there yet: it is
 * added beside its box, with a script and without one, and the hours that were
 * typed stay.
 */
import assert from 'node:assert/strict';
import { existsSync, readFileSync } from 'node:fs';
import test from 'node:test';

import { chromium } from '@playwright/test';

import { startComposedApplication } from '../../apps/api/src/composition-root.js';
import type { CustomizationPatch } from '../../packages/customization/src/index.js';
import { COMPANY, worldOver } from '../agent/agent-world.js';
import {
  bookingRuleChain,
  equipmentId,
} from '../helpers/booking-rule-fixture.js';
import { installableRelease } from '../helpers/combined-business.js';
import {
  LINEAGE_INSTALL_VOLUME,
  withEphemeralPostgres,
} from '../helpers/postgres.js';

const N = 'northstar.app:';
const WHICH = `${N}input.custom_visit_equipment_hold_resource`;

test(
  'a new unit beside the box of a button’s form',
  { timeout: 600_000 },
  async (t) => {
    await withEphemeralPostgres(
      'new-beside-task',
      async ({ connection: c }) => {
        const databaseUrl = `postgresql://${String(c.user)}@${String(c.host)}:${String(c.port)}/${String(c.database)}`;
        const app = await startComposedApplication({
          compiledApplication: installableRelease([
            ...bookingRuleChain(
              JSON.parse(
                readFileSync('apps/web/release/app.authored.json', 'utf8'),
              ) as Record<string, unknown>,
            ),
            {
              kind: 'declareNewBeside',
              entity: equipmentId,
              where: 'everywhere',
              asks: [`${N}field.custom_equipment_name`],
            } as unknown as CustomizationPatch,
          ]),
          databaseUrl,
          port: 0,
          tenantSlug: 'new-beside-task',
        });
        const world = worldOver(app.runtime, String(c.database), databaseUrl);
        const browser = await chromium.launch({
          ...(existsSync('/usr/bin/google-chrome')
            ? { channel: 'chrome' }
            : {}),
        });
        try {
          for (const javaScriptEnabled of [true, false])
            await t.test(
              javaScriptEnabled ? 'with a script' : 'without a script',
              async () => {
                const { recordId } = await world.create('custom_visit', {
                  name: 'Monday visit',
                });
                const context = await browser.newContext({ javaScriptEnabled });
                await context.addCookies([
                  {
                    name: 'northstar-demo-actor',
                    value: 'manager',
                    url: app.baseUrl,
                  },
                ]);
                const page = await context.newPage();
                page.setDefaultTimeout(15_000);
                await page.goto(
                  `${app.baseUrl}/?surface=${N}surface.custom_visit_detail&record=${recordId}&${N}parameter.custom_visit_get_legal_entity_scope=${COMPANY}`,
                );
                await page
                  .locator(
                    'button[data-action-id$="custom_visit_equipment_hold"]',
                  )
                  .first()
                  .click();
                const box = page.locator(`select[name="${WHICH}"]`);
                await box.waitFor();
                const starts = page
                  .locator('.composition-inputs input[type="datetime-local"]')
                  .first();
                await starts.fill('2031-03-04T09:00');
                await page.locator('[data-beside-new]').click();
                const small = javaScriptEnabled
                  ? page.frameLocator('dialog.beside-dialog iframe')
                  : page;
                const unit = javaScriptEnabled ? 'Kiln lift' : 'Hand cart';
                await small.getByLabel(/^Name/u).fill(unit);
                await small
                  .getByLabel(/^Status/u)
                  .selectOption({ label: 'Ready' });
                await small
                  .getByRole('button', { name: 'Save', exact: true })
                  .last()
                  .click();
                await page
                  .locator('[data-beside-told], [data-beside-said]')
                  .filter({ hasText: `“${unit}” was added.` })
                  .waitFor();
                assert.equal(
                  await box.evaluate(
                    (one: HTMLSelectElement) => one.selectedOptions[0]!.text,
                  ),
                  unit,
                );
                assert.equal(await starts.inputValue(), '2031-03-04T09:00');
                await context.close();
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
