// postgres-suite: postgres-899 (estimate 180 s)
/**
 * OTHER-NAMES-1: a company gives the records of a type it made other names by
 * clicking, reads what that means, publishes it, adds a name, finds the record
 * by it, and takes it off again. The names stay.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import { startComposedApplication } from '../../apps/api/src/composition-root.js';
import type { CustomizationPatch } from '../../packages/customization/src/index.js';
import { COMPANY, worldOver } from '../agent/agent-world.js';
import { installableRelease } from '../helpers/combined-business.js';
import { clicksOn } from '../helpers/happened-world.js';
import { HARNESS_NAMES, kennelTypes } from '../helpers/other-names-types.js';
import {
  LINEAGE_INSTALL_VOLUME,
  withEphemeralPostgres,
} from '../helpers/postgres.js';

test(
  'other names are turned on, written and taken off by clicking',
  { timeout: 1_200_000 },
  async (t) => {
    await withEphemeralPostgres(
      'other-names-customize',
      async ({ connection: c }) => {
        const databaseUrl = `postgresql://${String(c.user)}@${String(c.host)}:${String(c.port)}/${String(c.database)}`;
        const app = await startComposedApplication({
          compiledApplication: installableRelease(
            kennelTypes() as unknown as CustomizationPatch[],
          ),
          databaseUrl,
          port: 0,
          tenantSlug: 'other-names-customize',
        });
        const { page, close } = await clicksOn(app.baseUrl);
        page.setDefaultTimeout(30_000);
        try {
          const world = worldOver(app.runtime, String(c.database), databaseUrl);
          const add = async (
            of: string,
            values: Record<string, string>,
            links: Record<string, string> = {},
          ) => (await world.create(`custom_${of}`, values, links)).recordId;
          const harness = await add('harness', { name: 'Harness RX-1' });
          const loaded = () =>
            page.waitForLoadState('load', { timeout: 180_000 });
          const main = async () =>
            (await page.locator('main').innerText()).replace(/\s+/gu, ' ');
          const publish = async () => {
            await page
              .getByRole('button', { name: 'Draft change', exact: true })
              .click();
            await loaded();
            const review = await main();
            for (const step of ['Approve', 'Activate now']) {
              await page
                .getByRole('button', { name: step, exact: true })
                .first()
                .click({ timeout: 180_000 });
              await loaded();
            }
            return review;
          };
          const open = async (label: string) => {
            await page.goto(`${app.baseUrl}/?customize`);
            const form = page.locator('form', {
              has: page.locator(
                'input[name="changeKind"][value="declareOtherNames"]',
              ),
            });
            await form.evaluate((element) => {
              for (let up: Element | null = element; up; up = up.parentElement)
                if (up instanceof HTMLDetailsElement) up.open = true;
            });
            await form.locator('select[name="offer"]').selectOption({ label });
            await form.getByRole('button', { name: 'Continue' }).click();
            await loaded();
          };
          const list = (of: string, q = '') =>
            page.goto(
              `${app.baseUrl}/?${new URLSearchParams({
                surface: `northstar.app:surface.${of}_list`,
                [`northstar.app:parameter.${of}_list_legal_entity_scope`]:
                  COMPANY,
                ...(q && { q }),
              }).toString()}`,
            );

          const harnessPage = `${app.baseUrl}/?${new URLSearchParams({
            surface: 'northstar.app:surface.custom_harness_detail',
            record: harness,
            'northstar.app:parameter.custom_harness_get_legal_entity_scope':
              COMPANY,
          }).toString()}`;

          await t.test(
            'turned on in one press, it makes the list',
            async () => {
              await open('Harness: its records can have other names');
              assert.match(
                await main(),
                /A list “Other names of Harness” is made/u,
              );
              const review = await publish();
              assert.match(review, /another name of one record of “Harness”/u);
              assert.match(review, /No record is changed/u);
            },
          );

          await t.test(
            'a person adds a name, and it finds the record',
            async () => {
              await list('custom_harness', 'betsy');
              assert.doesNotMatch(await main(), /RX-1/u);
              await page.goto(harnessPage);
              assert.match(await main(), /Other names .*No other name yet/u);
              await page
                .getByRole('link', { name: 'Add another name' })
                .click();
              await loaded();
              await page
                .locator('main form select')
                .first()
                .selectOption({ label: 'Harness RX-1' });
              await page
                .locator('main form input[type="text"]')
                .first()
                .fill('Old Betsy');
              await page
                .getByRole('button', { name: 'Save', exact: true })
                .click();
              await loaded();
              await list('custom_harness', 'betsy');
              assert.match(await main(), /RX-1 .*Also called: Old Betsy/u);
              await page.goto(harnessPage);
              assert.match(await main(), /Other names .*Old Betsy/u);
            },
          );

          await t.test(
            'taken off, the names stay and find nothing',
            async () => {
              await open('Harness: no longer found by other names');
              assert.match(
                await publish(),
                /count again if this is turned on again/u,
              );
              await list('custom_harness', 'betsy');
              assert.doesNotMatch(await main(), /RX-1/u);
              await list(HARNESS_NAMES);
              assert.match(await main(), /Old Betsy/u);
            },
          );
        } finally {
          await close();
          await app.close();
        }
      },
      LINEAGE_INSTALL_VOLUME,
    );
  },
);
