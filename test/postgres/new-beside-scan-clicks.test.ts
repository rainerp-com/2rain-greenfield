// postgres-suite: postgres-826 (estimate 60 s)
/**
 * NEW-BESIDE-1 and SCAN-1 in Chromium, on a company's own record types: the
 * small form over the lines keeps a scan to itself and the lines as they were
 * typed, and a price that came with a scanned line is no change of it. By hand:
 * a line says 5 and somebody types 12. A scan in the small form, then Save: 12.
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { existsSync } from 'node:fs';
import test from 'node:test';

import { chromium } from '@playwright/test';

import { startComposedApplication } from '../../apps/api/src/composition-root.js';
import type { CustomizationPatch } from '../../packages/customization/src/index.js';
import { COMPANY, worldOver } from '../agent/agent-world.js';
import { installableRelease } from '../helpers/combined-business.js';
import {
  LINEAGE_INSTALL_VOLUME,
  withEphemeralPostgres,
} from '../helpers/postgres.js';
import { scannerTypes } from '../helpers/scanner-keys.js';

const N = 'northstar.app:';
const ITEM = '71000000-0000-4000-8000-000000000011';
const CRATES = 'custom_crates';
const SHELVES = 'custom_shelves';
const TRADES = 'custom_trades';
const entity = (local: string) => `${N}entity.${local}`;
const type = (label: string, more: object = {}) => ({
  kind: 'addRecordType',
  label,
  companyOwnership: 'entityOwned',
  fields: [{ label: 'Name', type: 'text', required: true }],
  ...more,
});
const linkTo = (from: string, target: string, label: string) => ({
  kind: 'addLink',
  entity: entity(from),
  target: entity(target),
  label,
});
const DESIGN = [
  type('Shelves'),
  type('Crates'),
  {
    kind: 'addLineTable',
    entity: entity(CRATES),
    label: 'Packed',
    fields: [
      { label: 'Note', type: 'text' },
      { label: 'How many', type: 'decimal', scale: 0 },
    ],
  },
  linkTo(`${CRATES}_lines`, 'item', 'Thing'),
  linkTo(`${CRATES}_lines`, SHELVES, 'Shelf'),
  // Its lines have an item, a quantity and the price of the catalog.
  type('Trades', { pricedLines: { label: 'Lines', quantityLabel: 'Pieces' } }),
  { kind: 'declareRecordCodes', entity: entity('item'), codes: 'add' },
  ...[SHELVES, 'party'].map((of) => ({
    kind: 'declareNewBeside',
    entity: entity(of),
    where: 'everywhere',
    asks: [],
  })),
] as unknown as CustomizationPatch[];

test(
  'a scan beside a small form and beside a price, on a company’s own types',
  { timeout: 600_000 },
  async (t) => {
    await withEphemeralPostgres(
      'new-beside-scan',
      async ({ connection: c }) => {
        const databaseUrl = `postgresql://${String(c.user)}@${String(c.host)}:${String(c.port)}/${String(c.database)}`;
        const app = await startComposedApplication({
          compiledApplication: installableRelease(DESIGN),
          databaseUrl,
          port: 0,
          tenantSlug: 'new-beside-scan',
        });
        const world = worldOver(app.runtime, String(c.database), databaseUrl);
        const browser = await chromium.launch({
          ...(existsSync('/usr/bin/google-chrome')
            ? { channel: 'chrome' }
            : {}),
        });
        try {
          await app.runtime.entry.run(
            { headers: { cookie: 'northstar-demo-actor=manager' } },
            (view) =>
              app.runtime.recordCodes.add(
                view,
                COMPANY,
                { entityId: entity('item'), recordId: ITEM },
                'HINGE-1',
              ),
          );
          const context = await browser.newContext();
          await context.addCookies([
            {
              name: 'northstar-demo-actor',
              value: 'manager',
              url: app.baseUrl,
            },
          ]);
          const page = await context.newPage();
          page.setDefaultTimeout(15_000);
          const did = page.locator('[data-scan-did]');
          const nowhere = () => page.locator('h1').first().click();

          await t.test(
            'a small form over the lines: 5 retyped as 12 is saved as 12, scanned lines stay',
            async () => {
              const { recordId } = await world.create(CRATES, {
                name: 'Blue crate',
              });
              await world.create(
                `${CRATES}_lines`,
                { line_number: '1', how_many: '5', note: 'by hand' },
                { parent: recordId },
              );
              await page.goto(
                `${app.baseUrl}/?surface=${N}surface.${CRATES}_detail&record=${recordId}&${N}parameter.${CRATES}_get_legal_entity_scope=${COMPANY}`,
              );
              await page
                .getByRole('link', { name: 'Edit', exact: true })
                .click();
              await page.locator('tr[data-draft-line]').first().waitFor();
              // One line comes by a scan.
              await nowhere();
              await scannerTypes(page, 'HINGE-1');
              await did.filter({ hasText: 'How many 1' }).waitFor();
              const quantity = page.getByLabel('Line 1 how many');
              await quantity.fill('12');
              const shelf = page.getByRole('combobox', {
                name: 'Line 2 shelf',
              });
              await shelf.click();
              await shelf.fill('Top');
              await page.getByRole('option', { name: '+ New shelves' }).click();
              const small = page.frameLocator('dialog.beside-dialog iframe');
              const name = small.getByLabel(/^Name/u);
              await name.waitFor();
              await name.selectText();
              await scannerTypes(page, 'HINGE-1');
              await page.waitForTimeout(800);
              // The words stay there, as a text that names nothing here.
              assert.equal(await name.inputValue(), 'HINGE-1');
              assert.equal(await quantity.inputValue(), '12');
              assert.equal(
                await page.locator('tr[data-draft-line]').count(),
                2,
              );
              await name.fill('Top shelf');
              await small.getByRole('button', { name: 'Save' }).click();
              await page
                .locator('dialog.beside-dialog')
                .waitFor({ state: 'detached' });
              await page
                .locator('[data-beside-told]')
                .filter({ hasText: 'was added' })
                .waitFor();
              assert.equal(await shelf.inputValue(), 'Top shelf');
              assert.equal(await quantity.inputValue(), '12');
              assert.ok(await quantity.isEnabled());
              await page
                .getByRole('button', { name: 'Save draft', exact: true })
                .click();
              await page.waitForURL(/_detail/u);
              assert.deepEqual(
                (
                  await world.list(`${N}query.${CRATES}_lines_list`, {
                    parentScope: {
                      relationId: `${N}relation.${CRATES}_lines_parent`,
                      recordId,
                    },
                  })
                )
                  .map((one) =>
                    Number(one.values[`${N}field.${CRATES}_lines_how_many`]),
                  )
                  .sort((a, b) => a - b),
                [1, 12],
              );
            },
          );

          await t.test(
            'a price that came with the line is the same price: Undo takes the line back',
            async () => {
              const item = await world.read('item', ITEM);
              const priced = await world.invoke('item_update', {
                recordId: ITEM,
                expectedRevision: item.revision,
                patch: { [`${N}field.item_price_cad`]: '12.5' },
              });
              assert.equal(priced.outcome, 'succeeded', JSON.stringify(priced));
              await page.goto(
                `${app.baseUrl}/?surface=${N}surface.${TRADES}_form&${N}parameter.${TRADES}_get_legal_entity_scope=${COMPANY}`,
              );
              const currency = page.getByLabel(/^Currency/u);
              await currency.selectOption(
                (await currency
                  .locator('option', { hasText: 'CAD' })
                  .getAttribute('value'))!,
              );
              await page.getByLabel(/^Pricing date/u).fill('2026-12-29');
              const customer = page.getByRole('combobox', {
                name: 'Customer',
                exact: true,
              });
              // One that is there and is no customer cannot be chosen here.
              const other = await world.invoke('party_create', {
                recordId: randomUUID(),
                values: {
                  [`${N}field.party_number`]: 'C-1',
                  [`${N}field.party_name`]: 'Only a supplier',
                },
                relations: {},
              });
              assert.equal(other.outcome, 'succeeded');
              await customer.click();
              await customer.fill('Only a supplier');
              await page.getByRole('option', { name: /^\+ New/u }).click();
              const first = page.frameLocator('dialog.beside-dialog iframe');
              await first.getByLabel(/^Number/u).fill('C-2');
              await first.getByRole('button', { name: 'Save' }).click();
              await first
                .getByRole('button', { name: /^Use .*Only a supplier/u })
                .click();
              await page
                .locator('[data-beside-told]')
                .filter({
                  hasText:
                    /cannot be chosen here: this link takes only what is noted as “Customer”/u,
                })
                .waitFor();
              await customer.click();
              await customer.fill('Nadelwald');
              await page.getByRole('option', { name: /^\+ New/u }).click();
              const small = page.frameLocator('dialog.beside-dialog iframe');
              // Who is chosen here has to be a customer, and becomes one.
              assert.match(
                await small.locator('[data-beside-marks]').innerText(),
                /“Customer”/u,
              );
              await small.getByLabel(/^Number/u).fill('C-77');
              await small.getByRole('button', { name: 'Save' }).click();
              await page
                .locator('[data-beside-told]')
                .filter({ hasText: '“Nadelwald” was added.' })
                .waitFor();
              assert.match(await customer.inputValue(), /Nadelwald/u);
              await nowhere();
              const lines = await page.locator('tr[data-draft-line]').count();
              await scannerTypes(page, 'HINGE-1');
              await did.filter({ hasText: 'added' }).waitFor();
              const last = page.locator('tr[data-draft-line]').last();
              assert.match(await last.innerText(), /12\.5/u);
              await did.getByRole('button', { name: 'Undo' }).click();
              await did
                .filter({ hasText: 'last scan was taken back' })
                .waitFor();
              assert.equal(
                await page.locator('tr[data-draft-line]').count(),
                lines,
              );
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
