// postgres-suite: postgres-806 (estimate 180 s)
/**
 * PARTNER-CODES-1: a company says by clicking that the rows of a type it made
 * are the codes of a partner, reads what that means, publishes it, finds a
 * thing by such a code, and takes it off again. The rows stay.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import { startComposedApplication } from '../../apps/api/src/composition-root.js';
import type { CustomizationPatch } from '../../packages/customization/src/index.js';
import { COMPANY, worldOver } from '../agent/agent-world.js';
import { installableRelease } from '../helpers/combined-business.js';
import { clicksOn } from '../helpers/happened-world.js';
import { entity, gardenTypes } from '../helpers/partner-codes-types.js';
import {
  LINEAGE_INSTALL_VOLUME,
  withEphemeralPostgres,
} from '../helpers/postgres.js';

test(
  'codes of a partner are turned on and off by clicking',
  { timeout: 1_200_000 },
  async (t) => {
    await withEphemeralPostgres(
      'partner-codes-customize',
      async ({ connection: c }) => {
        const databaseUrl = `postgresql://${String(c.user)}@${String(c.host)}:${String(c.port)}/${String(c.database)}`;
        const app = await startComposedApplication({
          compiledApplication: installableRelease(
            gardenTypes() as unknown as CustomizationPatch[],
          ),
          databaseUrl,
          port: 0,
          tenantSlug: 'partner-codes-customize',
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
          const grower = await add('grower', { name: 'Ada' });
          const bulb = await add('bulb', { name: 'Hinge' });
          await add('tag', { mark: '4711' }, { grower, bulb });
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
              has: page.locator('input[name="changeKind"]'),
              hasText: 'Codes of a partner',
            });
            await form.evaluate((element) => {
              for (let up: Element | null = element; up; up = up.parentElement)
                if (up instanceof HTMLDetailsElement) up.open = true;
            });
            await form.locator('select[name="offer"]').selectOption({ label });
            await form.getByRole('button', { name: 'Continue' }).click();
            await loaded();
          };
          const scanned = async () => {
            const answer = await fetch(
              `${app.baseUrl}/?${new URLSearchParams({
                scanned: '4711',
                scannedFor: COMPANY,
              }).toString()}`,
              { headers: { cookie: 'northstar-demo-actor=manager' } },
            );
            return answer.text();
          };

          await t.test('turned on, the code finds the thing', async () => {
            assert.doesNotMatch(await scanned(), /Hinge/u);
            await open('Tag: its records are the codes of a partner');
            for (const [name, label] of [
              ['partner', 'Grower'],
              ['thing', 'Bulb'],
              ['code', 'Mark'],
              ['words', 'Their words'],
            ] as const)
              await page
                .locator(`main select[name="${name}"]`)
                .selectOption({ label });
            const review = await publish();
            assert.match(
              review,
              /One code of one Grower stands for one Bulb/u,
              review,
            );
            assert.match(review, /Nobody gets a new right/u);
            assert.match(await scanned(), /Hinge, 4711 at Ada/u);
          });

          await t.test(
            'taken off, nothing is found and the row stays',
            async () => {
              await open('Tag: its records are no codes');
              const review = await publish();
              assert.match(review, /ordinary records again/u, review);
              assert.doesNotMatch(await scanned(), /Hinge/u);
              await page.goto(
                `${app.baseUrl}/?${new URLSearchParams({
                  surface:
                    entity('tag').replace(':entity.', ':surface.') + '_list',
                }).toString()}`,
              );
              assert.match(await main(), /4711/u);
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
