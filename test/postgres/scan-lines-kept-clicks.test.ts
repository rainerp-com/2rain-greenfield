// postgres-suite: postgres-842 (estimate 200 s)
/**
 * SCAN-1 slice 2 in Chromium: a scan never loses what somebody typed and never
 * says a number that is not saved. A pop-up over a form keeps the scan to
 * itself; an answer that got lost, or a draft that waits, leaves the lines as
 * they are; a number fixed when its line was saved, or kept from the person's
 * role, is not counted on. An unknown code chooses nothing, a scanner that ends
 * with two keys sends nothing, and no page with something typed in it is left.
 *
 * By hand: an order line says 5 and somebody types 12. A scan in the pop-up "New
 * vendor", then Save: 12.
 */
import assert from 'node:assert/strict';
import { existsSync } from 'node:fs';
import test from 'node:test';

import { chromium, type Page } from '@playwright/test';

import { startComposedApplication } from '../../apps/api/src/composition-root.js';
import type { CustomizationPatch } from '../../packages/customization/src/index.js';
import { COMPANY, worldOver } from '../agent/agent-world.js';
import { installableRelease } from '../helpers/combined-business.js';
import {
  LINEAGE_INSTALL_VOLUME,
  withEphemeralPostgres,
} from '../helpers/postgres.js';

const N = 'northstar.app:';
const KETTLES = 'custom_kettles';
const CRATES = 'custom_crates';
const TRAYS = 'custom_trays';
const RACKS = 'custom_racks';
const LOANS = 'custom_loans';
const PACKER = 'packer';
const VENDOR = '71000000-0000-4000-8000-000000000001';
const ITEM = '71000000-0000-4000-8000-000000000011';
const entity = (local: string) => `${N}entity.${local}`;
const type = (label: string, more: readonly object[] = []) => ({
  kind: 'addRecordType',
  label,
  companyOwnership: 'entityOwned',
  fields: [{ label: 'Name', type: 'text', required: true }, ...more],
});
/** A type with lines, each with a kettle and how many. */
const packed = (label: string, local: string, more: readonly object[] = []) => [
  type(label),
  {
    kind: 'addLineTable',
    entity: entity(local),
    label: 'Packed',
    fields: [
      { label: 'Note', type: 'text' },
      { label: 'How many', type: 'decimal', scale: 0 },
      ...more,
    ],
  },
  {
    kind: 'addLink',
    entity: entity(`${local}_lines`),
    target: entity(KETTLES),
    label: 'Kettle',
  },
];
const DESIGN = [
  type('Kettles'),
  ...packed('Crates', CRATES),
  ...packed('Trays', TRAYS),
  // Two numbers: which one counts nobody can tell, whoever looks.
  ...packed('Racks', RACKS, [{ label: 'Board', type: 'decimal', scale: 0 }]),
  {
    kind: 'addDerivedValue',
    schemaVersion: 'v6',
    entity: entity(`${TRAYS}_lines`),
    value: {
      kind: 'createOnly',
      fieldId: `${N}field.${TRAYS}_lines_how_many`,
    },
  },
  type('Loans', [{ label: 'Back on', type: 'date' }]),
  {
    kind: 'addLink',
    entity: entity(LOANS),
    target: entity(KETTLES),
    label: 'Kettle',
  },
  { kind: 'declareRecordCodes', entity: entity(KETTLES), codes: 'add' },
  { kind: 'declareRecordCodes', entity: entity('item'), codes: 'add' },
  {
    kind: 'saveStaffRole',
    role: {
      roleKey: PACKER,
      label: 'Packer',
      applicationPermissions: [`${N}permission.${CRATES}_read`],
    },
  },
  ...[CRATES, RACKS].map((of) => ({
    kind: 'declareRoleReads',
    roleKey: PACKER,
    entity: entity(`${of}_lines`),
    hiddenFields: [`${N}field.${of}_lines_how_many`],
  })),
] as unknown as CustomizationPatch[];

test(
  'a scan loses nothing that was typed, and counts only what is saved',
  { timeout: 900_000 },
  async (t) => {
    await withEphemeralPostgres(
      'scan-lines-kept-clicks',
      async ({ connection: c, pool }) => {
        const databaseUrl = `postgresql://${String(c.user)}@${String(c.host)}:${String(c.port)}/${String(c.database)}`;
        const app = await startComposedApplication({
          compiledApplication: installableRelease(DESIGN),
          databaseUrl,
          port: 0,
          tenantSlug: 'scan-lines-kept-clicks',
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
          const kettle = async (name: string, code?: string) => {
            const { recordId } = await world.create(KETTLES, { name });
            if (code) await coded(KETTLES, recordId, code);
            return recordId;
          };
          const red = await kettle('Red kettle', '5901234123457');
          const other = await kettle('Blue kettle', 'KT 200');
          await kettle('BRG-6204 kettle');
          await kettle('BRG-6205 kettle');
          await coded('item', ITEM, 'HINGE-1');
          const lines = async (
            of: string,
            howMany: string,
            more: Record<string, string> = {},
          ) => {
            const { recordId } = await world.create(of, { name: `One ${of}` });
            await world.create(
              `${of}_lines`,
              { line_number: '1', how_many: howMany, ...more },
              { parent: recordId, kettle: red },
            );
            return recordId;
          };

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
          const said = async (of: Page = page) =>
            (await of.locator('main').innerText()).replace(/\s+/gu, ' ');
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
          const scan = (code: string, ...ends: string[]) =>
            page.keyboard.type(code).then(async () => {
              for (const end of ends.length ? ends : ['Enter'])
                await page.keyboard.press(end);
            });
          const nowhere = () => page.locator('h1').first().click();
          const sent: string[] = [];
          page.on('request', (request) => {
            if (request.method() === 'POST' && request.isNavigationRequest())
              sent.push(request.postData() ?? '');
          });
          const did = page.locator('[data-scan-did]');
          const told = page.locator('[data-scan-said]');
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
            'an answer that got lost: what was typed stays, and the page goes on',
            async () => {
              await form(CRATES);
              await page.getByLabel(/^Name/u).fill('Lost and found');
              await nowhere();
              await scan('5901234123457');
              await did.filter({ hasText: 'How many 1' }).waitFor();
              const many = page.getByLabel('Line 1 how many');
              await many.fill('8');
              await nowhere();
              // The server counts it, and nobody hears of it.
              await page.route(
                // Not the question what was scanned, which says its page.
                (url) =>
                  url.href.includes(`${CRATES}_form`) &&
                  !url.searchParams.has('scanned'),
                async (route) => {
                  if (route.request().method() !== 'POST')
                    return route.fallback();
                  await route.fetch();
                  await route.abort();
                },
                { times: 1 },
              );
              await scan('5901234123457');
              await told.filter({ hasText: 'its answer got lost' }).waitFor();
              assert.equal(await many.inputValue(), '8');
              // The next one is told that the draft is another by now.
              await scan('KT 200');
              await page.locator('#draft-editor-live [role="alert"]').waitFor();
              assert.equal(await many.inputValue(), '8');
              assert.equal(
                await page.locator('tr[data-draft-line]').count(),
                1,
              );
              await scan('KT 200');
              await did.filter({ hasText: 'Blue kettle' }).waitFor();
              assert.equal(await many.inputValue(), '8');
              await save();
              assert.match(await said(), /Lost and found/u);
              assert.match(await said(), /Blue kettle/u);
              const crate = new URL(page.url()).searchParams.get('record')!;
              assert.deepEqual(
                await storedIn(`${CRATES}_lines`, crate),
                [1, 8],
              );
            },
          );

          await t.test(
            'a number that was fixed when the line was saved is not counted on',
            async () => {
              const tray = await lines(TRAYS, '3');
              await edit(TRAYS, tray);
              await nowhere();
              await scan('5901234123457');
              await did
                .filter({ hasText: 'cannot be changed there any more' })
                .waitFor();
              assert.match(await did.innerText(), /It was not counted/u);
              assert.equal(
                await page.locator('tr[data-draft-line]').count(),
                1,
              );
              // The way it says: a line by hand, and that one is counted on.
              await page
                .getByRole('button', { name: 'Add line', exact: true })
                .click();
              await page.waitForLoadState('load');
              await page
                .getByRole('combobox', { name: 'Line 2 kettle' })
                .click();
              await scan('5901234123457');
              await did.filter({ hasText: 'Kettle: Red kettle' }).waitFor();
              await page.getByLabel('Line 2 how many').fill('1');
              await nowhere();
              await scan('5901234123457');
              await did.filter({ hasText: 'line 2, How many 2' }).waitFor();
              await save();
              assert.deepEqual(await storedIn(`${TRAYS}_lines`, tray), [2, 3]);
            },
          );

          await t.test(
            'an unknown code in a box shows what is like it and chooses none',
            async () => {
              await form(CRATES);
              await page
                .getByRole('button', { name: 'Add line', exact: true })
                .click();
              await page.waitForLoadState('load');
              const box = page.getByRole('combobox', { name: 'Line 1 kettle' });
              await box.click();
              await scan('BRG-62');
              await told.filter({ hasText: '“BRG-62” is' }).waitFor();
              await page.getByRole('option', { name: /BRG-6205/u }).waitFor();
              await page.waitForTimeout(500);
              assert.equal(await box.inputValue(), 'BRG-62');
              assert.equal(
                await page.getByRole('option', { name: /BRG-620/u }).count(),
                2,
              );
            },
          );

          await t.test(
            'a scanner that ends with two keys sends nothing, and a half date goes',
            async () => {
              for (const ends of [
                ['Enter', 'Enter'],
                ['Tab', 'Enter'],
              ]) {
                await form(LOANS);
                sent.length = 0;
                await page.getByLabel(/^Name/u).fill('');
                await page.getByLabel(/^Name/u).click();
                await scan('KT 200', ...ends);
                await told.filter({ hasText: 'Kettle: Blue kettle' }).waitFor();
                await page.waitForTimeout(400);
                assert.equal(sent.join('\n'), '');
              }
              const back = page.getByLabel('Back on');
              await back.fill('');
              await back.click();
              await scan('KT 200');
              await told.filter({ hasText: 'Kettle: Blue kettle' }).waitFor();
              await page.waitForTimeout(300);
              assert.deepEqual(
                await back.evaluate((one: HTMLInputElement) => [
                  one.value,
                  one.validity.badInput,
                ]),
                ['', false],
              );
            },
          );

          await t.test(
            'no page with something typed in it is left; one without is',
            async () => {
              const blue = `${app.baseUrl}/?surface=${N}surface.${KETTLES}_detail&record=${other}&${N}parameter.${KETTLES}_get_legal_entity_scope=${COMPANY}`;
              await page.goto(blue);
              const at = page.url();
              // Any form at all on a page of any kind: a note, a day, a rule.
              await page.evaluate(() => {
                const note = document.createElement('form');
                note.method = 'post';
                const box = document.createElement('input');
                box.setAttribute('aria-label', 'Any note');
                note.append(box);
                document.querySelector('main')!.append(note);
              });
              const text = page.getByLabel('Any note');
              await text.fill('Something half written');
              await nowhere();
              await scan('5901234123457');
              const link = told.getByRole('link', { name: 'Open it' });
              await link.waitFor();
              assert.equal(await link.getAttribute('target'), '_blank');
              assert.equal(page.url(), at);
              assert.equal(await text.inputValue(), 'Something half written');
              await text.fill('');
              await nowhere();
              await scan('5901234123457');
              await page.waitForURL(new RegExp(red, 'u'));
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

          await t.test(
            'a number kept from the role is neither counted nor told',
            async () => {
              const crate = await lines(CRATES, '5');
              const rack = await lines(RACKS, '5', { board: '2' });
              const who = await app.runtime.entry.run({ headers }, (view) =>
                Promise.resolve([
                  view.tenantId,
                  view.environmentId,
                  view.principalId,
                ]),
              );
              const called = (key: string) =>
                pool.query(
                  `UPDATE platform.current_policy_roles r SET role_key = $4 || r.role_id::text
                     FROM platform.current_policy_memberships m
                    WHERE (m.tenant_id, m.environment_id, m.role_id) = (r.tenant_id, r.environment_id, r.role_id)
                      AND (r.tenant_id, r.environment_id) = ($1, $2) AND m.principal_id = $3`,
                  [...who, key],
                );
              // From here on the manager is a packer, who sees no "How many".
              await called(`staff-business:${PACKER}:`);
              await edit(CRATES, crate);
              assert.equal(await page.getByLabel('Line 1 how many').count(), 0);
              await nowhere();
              await scan('5901234123457');
              await did.filter({ hasText: 'is not shown to you' }).waitFor();
              const words = await did.innerText();
              assert.match(words, /No line was changed/u);
              assert.doesNotMatch(words, /\d/u);
              // Nothing else on the page says that there is such a box.
              assert.doesNotMatch(await page.content(), /How many/u);
              assert.equal(
                await page.locator('tr[data-draft-line]').count(),
                1,
              );
              await save();
              // Where another number stands beside it, that one is not taken for it.
              await edit(RACKS, rack);
              await nowhere();
              await scan('5901234123457');
              await did
                .filter({ hasText: 'does not know which box says how many' })
                .waitFor();
              assert.equal(
                await page.getByLabel('Line 1 board').inputValue(),
                '2',
              );
              await called('demo-');
              assert.deepEqual(await storedIn(`${CRATES}_lines`, crate), [5]);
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
