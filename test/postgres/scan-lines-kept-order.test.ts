// postgres-suite: postgres-726 (estimate 90 s)
/**
 * SCAN-1 slice 2 in Chromium, the two claims that need the editor of the retired
 * orders: a pop-up over a form ("+ New vendor") keeps the scan to itself, and a
 * price that came with a scanned line is no change of it. No record type of a
 * company can have either yet; everything else is `scan-lines-kept-clicks`.
 *
 * By hand: an order line says 5 and somebody types 12. A scan in the pop-up "New
 * vendor", then Save: 12.
 */
import '../helpers/use-orders-design.js';
import assert from 'node:assert/strict';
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
const VENDOR = '71000000-0000-4000-8000-000000000001';
const ITEM = '71000000-0000-4000-8000-000000000011';
const entity = (local: string) => `${N}entity.${local}`;
const DESIGN = [
  { kind: 'declareRecordCodes', entity: entity('item'), codes: 'add' },
] as unknown as CustomizationPatch[];

test(
  'a scan beside a pop-up and beside a price, on the retired orders',
  { timeout: 900_000 },
  async (t) => {
    await withEphemeralPostgres(
      'scan-lines-kept-order',
      async ({ connection: c }) => {
        const databaseUrl = `postgresql://${String(c.user)}@${String(c.host)}:${String(c.port)}/${String(c.database)}`;
        const app = await startComposedApplication({
          compiledApplication: installableRelease(DESIGN),
          databaseUrl,
          port: 0,
          tenantSlug: 'scan-lines-kept-order',
        });
        const world = worldOver(app.runtime, String(c.database), databaseUrl);
        const browser = await chromium.launch({
          ...(existsSync('/usr/bin/google-chrome')
            ? { channel: 'chrome' }
            : {}),
        });
        try {
          const headers = { cookie: 'northstar-demo-actor=manager' };
          const coded = (of: string, recordId: string, code: string) =>
            app.runtime.entry.run({ headers }, (view) =>
              app.runtime.recordCodes.add(
                view,
                COMPANY,
                { entityId: entity(of), recordId },
                code,
              ),
            );
          await coded('item', ITEM, 'HINGE-1');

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
          const form = (of: string) =>
            page.goto(
              `${app.baseUrl}/?surface=${N}surface.${of}_form&${N}parameter.${of}_get_legal_entity_scope=${COMPANY}`,
            );
          const edit = async (of: string, recordId: string, read = of) => {
            await page.goto(
              `${app.baseUrl}/?surface=${N}surface.${of}_detail&record=${recordId}&${N}parameter.${read}_get_legal_entity_scope=${COMPANY}`,
            );
            await page.getByRole('link', { name: 'Edit', exact: true }).click();
            await page.locator('tr[data-draft-line]').first().waitFor();
          };
          const save = async () => {
            await page
              .getByRole('button', { name: 'Save draft', exact: true })
              .click();
            await page.waitForURL(/_detail/u);
          };
          const scan = (code: string) => scannerTypes(page, code);
          const nowhere = () => page.locator('h1').first().click();
          const did = page.locator('[data-scan-did]');
          /** What is stored: one number of each line of a record. */
          const storedIn = async (
            of: string,
            parent: string,
            field = 'how_many',
            link = 'parent',
          ) =>
            (
              await world.list(`${N}query.${of}_list`, {
                parentScope: {
                  relationId: `${N}relation.${of}_${link}`,
                  recordId: parent,
                },
              })
            )
              .map((one) => Number(one.values[`${N}field.${of}_${field}`]))
              .sort((a, b) => a - b);

          await t.test(
            'a pop-up over the form keeps the scan: 5 retyped as 12 is saved as 12',
            async () => {
              const order = await world.create('purchase_order', {
                supplier_party_id: VENDOR,
                order_date: '2026-01-01T00:00:00.000Z',
                expected_date: null,
                currency: 'CAD',
                notes: null,
              });
              await world.create(
                'purchase_order_line',
                {
                  line_number: '1',
                  item_id: ITEM,
                  ordered_quantity: '5',
                  unit_price: '2',
                },
                { order: order.recordId },
              );
              await edit(
                'purchase_order',
                order.recordId,
                'commercial_purchase_order',
              );
              const quantity = page.getByLabel('Line 1 quantity', {
                exact: true,
              });
              await quantity.fill('12');
              const vendor = page.getByRole('combobox', {
                name: 'Vendor',
                exact: true,
              });
              await vendor.click();
              await vendor.fill('Hinge maker');
              await page.getByRole('option', { name: '+ New vendor' }).click();
              const popup = page.locator('dialog.editor-create');
              await popup.getByLabel('Name *').selectText();
              await scan('HINGE-1');
              await page.waitForTimeout(800);
              // The words stay in the pop-up, as a text that names nothing here.
              assert.equal(
                await popup.getByLabel('Name *').inputValue(),
                'HINGE-1',
              );
              assert.equal(await quantity.inputValue(), '12');
              assert.ok(await quantity.isEnabled());
              await popup.getByLabel('Vendor number *').fill('V-900');
              await popup
                .getByRole('button', { name: 'Create and use' })
                .click();
              await popup.waitFor({ state: 'detached' });
              assert.equal(await quantity.inputValue(), '12');
              assert.ok(await quantity.isEnabled());
              await save();
              assert.deepEqual(
                await storedIn(
                  'purchase_order_line',
                  order.recordId,
                  'ordered_quantity',
                  'order',
                ),
                [12],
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
                patch: { [`${N}field.item_standard_cost_cad`]: '12.5' },
              });
              assert.equal(priced.outcome, 'succeeded', JSON.stringify(priced));
              await form('purchase_order');
              await nowhere();
              await scan('HINGE-1');
              await did.filter({ hasText: 'added' }).waitFor();
              assert.notEqual(
                await page
                  .getByLabel('Line 1 unit cost', { exact: true })
                  .inputValue(),
                '',
              );
              await did.getByRole('button', { name: 'Undo' }).click();
              await page.waitForLoadState('load');
              assert.match(await did.innerText(), /last scan was taken back/u);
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
