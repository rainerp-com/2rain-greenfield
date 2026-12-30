// postgres-suite: postgres-746 (estimate 350 s)
/**
 * SCAN-1 in Chromium: the button for the camera is one of the shared catalogue.
 * Turning the camera on puts it on every page; the company, by clicking in
 * Customize, names it, puts one on a list of a type it made up, moves it to a
 * page of its own and takes it off.
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';

import { startComposedApplication } from '../../apps/api/src/composition-root.js';
import type { CustomizationPatch } from '../../packages/customization/src/index.js';
import { COMPANY, worldOver } from '../agent/agent-world.js';
import { installableRelease } from '../helpers/combined-business.js';
import { clicksOn } from '../helpers/happened-world.js';
import {
  LINEAGE_INSTALL_VOLUME,
  withEphemeralPostgres,
} from '../helpers/postgres.js';

const N = 'northstar.app:';
const KETTLES = 'custom_kettles';
const type = (label: string) => ({
  kind: 'addRecordType',
  label,
  companyOwnership: 'entityOwned',
  fields: [{ label: 'Name', type: 'text', required: true }],
});

test(
  'the camera is turned on by clicking, and its button is named, moved and taken off by the company',
  { timeout: 1_200_000 },
  async (t) => {
    await withEphemeralPostgres(
      'scan-camera-placed',
      async ({ connection: c }) => {
        const databaseUrl = `postgresql://${String(c.user)}@${String(c.host)}:${String(c.port)}/${String(c.database)}`;
        const app = await startComposedApplication({
          compiledApplication: installableRelease([
            type('Kettles'),
            type('Walks'),
            {
              kind: 'declareRecordCodes',
              entity: `${N}entity.${KETTLES}`,
              codes: 'addAndMake',
            },
          ] as unknown as CustomizationPatch[]),
          databaseUrl,
          port: 0,
          tenantSlug: 'scan-camera-placed',
        });
        const { page, close } = await clicksOn(app.baseUrl);
        page.setDefaultTimeout(30_000);
        try {
          const loaded = () =>
            page.waitForLoadState('load', { timeout: 180_000 });
          const publish = async (name: string) => {
            await page.getByRole('button', { name, exact: true }).click();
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
          const recordId = randomUUID();
          const made = await worldOver(
            app.runtime,
            String(c.database),
            databaseUrl,
          ).invoke(`${KETTLES}_create`, {
            recordId,
            legalEntityId: COMPANY,
            values: { [`${N}field.${KETTLES}_name`]: 'Red kettle' },
            relations: {},
          });
          assert.equal(made.outcome, 'succeeded', JSON.stringify(made));
          /** The page of one kettle, with its menu open. */
          const kettle = async () => {
            await page.goto(
              `${app.baseUrl}/?surface=${N}surface.${KETTLES}_detail&record=${recordId}&${N}parameter.${KETTLES}_get_legal_entity_scope=${COMPANY}`,
            );
            await page.locator('main details').evaluateAll((all) => {
              for (const one of all) (one as HTMLDetailsElement).open = true;
            });
          };
          const list = (of: string) =>
            page.goto(`${app.baseUrl}/?surface=${N}surface.${of}_list`);
          const opener = (name: string) =>
            page.getByRole('link', { name, exact: true });
          const edit = async (name: string) => {
            await page.goto(`${app.baseUrl}/?customize`);
            await page
              .getByRole('link', { name: `Edit ${name} on Kettles` })
              .first()
              .click();
            await loaded();
          };

          await t.test('turned on, it stands on every page', async () => {
            await page.goto(`${app.baseUrl}/?customize`);
            const form = page.locator('form', {
              has: page.locator('input[name="changeKind"]'),
              hasText: 'Codes to scan',
            });
            await form.evaluate((element) => {
              for (let up: Element | null = element; up; up = up.parentElement)
                if (up instanceof HTMLDetailsElement) up.open = true;
            });
            await form.locator('select[name="offer"]').selectOption({
              label: 'Kettles: the camera of a phone may read codes',
            });
            await form.getByRole('button', { name: 'Continue' }).click();
            await loaded();
            assert.match(
              await publish('Draft change'),
              /add the button "Scan with the camera"/u,
            );
            for (const of of [KETTLES, 'custom_walks']) {
              await list(of);
              assert.equal(await opener('Scan with the camera').count(), 1);
            }
          });

          await t.test('named by the company', async () => {
            await edit('Scan with the camera');
            assert.equal(
              await page.getByLabel('Where it stands').inputValue(),
              'everyPage',
            );
            await page.getByLabel('Button label').fill('Read a tag');
            await publish('Draft button');
            await list('custom_walks');
            assert.equal(await opener('Read a tag').count(), 1);
            assert.equal(await opener('Scan with the camera').count(), 0);
          });

          await t.test('put on the list of another type too', async () => {
            await page.goto(`${app.baseUrl}/?customize`);
            const form = page.locator('form').filter({
              has: page.getByText('Add a button', { exact: true }),
            });
            await form.locator('select[name=popup]').selectOption({
              label: 'Walks — Scan with the camera (above the list)',
            });
            await form.getByRole('button', { name: 'Choose fields' }).click();
            await loaded();
            await page.getByLabel('Button label').fill('Camera for walks');
            assert.match(
              await publish('Draft button'),
              /gives nobody a right\. Whoever may open a page it stands on/u,
            );
            await list('custom_walks');
            assert.equal(await opener('Camera for walks').count(), 1);
            await list(KETTLES);
            assert.equal(await opener('Camera for walks').count(), 0);
          });

          await t.test('moved to its own page, then taken off', async () => {
            await edit('Read a tag');
            await page
              .getByLabel('Where it stands')
              .selectOption({ label: 'By itself: on the page' });
            await publish('Draft button');
            await list(KETTLES);
            assert.equal(await opener('Read a tag').count(), 0);
            await kettle();
            assert.equal(await opener('Read a tag').count(), 1);
            await edit('Read a tag');
            await publish('Draft retirement');
            await page.goto(`${app.baseUrl}/?customize`);
            assert.equal(
              await page
                .getByRole('link', { name: /^Edit Read a tag/u })
                .count(),
              0,
            );
            await kettle();
            assert.equal(await opener('Read a tag').count(), 0);
          });
        } finally {
          await close();
          await app.close();
        }
      },
      LINEAGE_INSTALL_VOLUME,
    );
  },
);
