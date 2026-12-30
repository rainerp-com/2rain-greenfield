"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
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
require("../helpers/use-orders-design.js");
const strict_1 = __importDefault(require("node:assert/strict"));
const node_fs_1 = require("node:fs");
const node_test_1 = __importDefault(require("node:test"));
const test_1 = require("@playwright/test");
const composition_root_js_1 = require("../../apps/api/src/composition-root.js");
const agent_world_js_1 = require("../agent/agent-world.js");
const combined_business_js_1 = require("../helpers/combined-business.js");
const postgres_js_1 = require("../helpers/postgres.js");
const scanner_keys_js_1 = require("../helpers/scanner-keys.js");
const N = 'northstar.app:';
const VENDOR = '71000000-0000-4000-8000-000000000001';
const ITEM = '71000000-0000-4000-8000-000000000011';
const entity = (local) => `${N}entity.${local}`;
const DESIGN = [
    { kind: 'declareRecordCodes', entity: entity('item'), codes: 'add' },
];
(0, node_test_1.default)('a scan beside a pop-up and beside a price, on the retired orders', { timeout: 900_000 }, async (t) => {
    await (0, postgres_js_1.withEphemeralPostgres)('scan-lines-kept-order', async ({ connection: c }) => {
        const databaseUrl = `postgresql://${String(c.user)}@${String(c.host)}:${String(c.port)}/${String(c.database)}`;
        const app = await (0, composition_root_js_1.startComposedApplication)({
            compiledApplication: (0, combined_business_js_1.installableRelease)(DESIGN),
            databaseUrl,
            port: 0,
            tenantSlug: 'scan-lines-kept-order',
        });
        const world = (0, agent_world_js_1.worldOver)(app.runtime, String(c.database), databaseUrl);
        const browser = await test_1.chromium.launch({
            ...((0, node_fs_1.existsSync)('/usr/bin/google-chrome')
                ? { channel: 'chrome' }
                : {}),
        });
        try {
            const headers = { cookie: 'northstar-demo-actor=manager' };
            const coded = (of, recordId, code) => app.runtime.entry.run({ headers }, (view) => app.runtime.recordCodes.add(view, agent_world_js_1.COMPANY, { entityId: entity(of), recordId }, code));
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
            const form = (of) => page.goto(`${app.baseUrl}/?surface=${N}surface.${of}_form&${N}parameter.${of}_get_legal_entity_scope=${agent_world_js_1.COMPANY}`);
            const edit = async (of, recordId, read = of) => {
                await page.goto(`${app.baseUrl}/?surface=${N}surface.${of}_detail&record=${recordId}&${N}parameter.${read}_get_legal_entity_scope=${agent_world_js_1.COMPANY}`);
                await page.getByRole('link', { name: 'Edit', exact: true }).click();
                await page.locator('tr[data-draft-line]').first().waitFor();
            };
            const save = async () => {
                await page
                    .getByRole('button', { name: 'Save draft', exact: true })
                    .click();
                await page.waitForURL(/_detail/u);
            };
            const scan = (code) => (0, scanner_keys_js_1.scannerTypes)(page, code);
            const nowhere = () => page.locator('h1').first().click();
            const did = page.locator('[data-scan-did]');
            /** What is stored: one number of each line of a record. */
            const storedIn = async (of, parent, field = 'how_many', link = 'parent') => (await world.list(`${N}query.${of}_list`, {
                parentScope: {
                    relationId: `${N}relation.${of}_${link}`,
                    recordId: parent,
                },
            }))
                .map((one) => Number(one.values[`${N}field.${of}_${field}`]))
                .sort((a, b) => a - b);
            await t.test('a pop-up over the form keeps the scan: 5 retyped as 12 is saved as 12', async () => {
                const order = await world.create('purchase_order', {
                    supplier_party_id: VENDOR,
                    order_date: '2026-01-01T00:00:00.000Z',
                    expected_date: null,
                    currency: 'CAD',
                    notes: null,
                });
                await world.create('purchase_order_line', {
                    line_number: '1',
                    item_id: ITEM,
                    ordered_quantity: '5',
                    unit_price: '2',
                }, { order: order.recordId });
                await edit('purchase_order', order.recordId, 'commercial_purchase_order');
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
                strict_1.default.equal(await popup.getByLabel('Name *').inputValue(), 'HINGE-1');
                strict_1.default.equal(await quantity.inputValue(), '12');
                strict_1.default.ok(await quantity.isEnabled());
                await popup.getByLabel('Vendor number *').fill('V-900');
                await popup
                    .getByRole('button', { name: 'Create and use' })
                    .click();
                await popup.waitFor({ state: 'detached' });
                strict_1.default.equal(await quantity.inputValue(), '12');
                strict_1.default.ok(await quantity.isEnabled());
                await save();
                strict_1.default.deepEqual(await storedIn('purchase_order_line', order.recordId, 'ordered_quantity', 'order'), [12]);
            });
            await t.test('a price that came with the line is the same price: Undo takes the line back', async () => {
                const item = await world.read('item', ITEM);
                const priced = await world.invoke('item_update', {
                    recordId: ITEM,
                    expectedRevision: item.revision,
                    patch: { [`${N}field.item_standard_cost_cad`]: '12.5' },
                });
                strict_1.default.equal(priced.outcome, 'succeeded', JSON.stringify(priced));
                await form('purchase_order');
                await nowhere();
                await scan('HINGE-1');
                await did.filter({ hasText: 'added' }).waitFor();
                strict_1.default.notEqual(await page
                    .getByLabel('Line 1 unit cost', { exact: true })
                    .inputValue(), '');
                await did.getByRole('button', { name: 'Undo' }).click();
                await page.waitForLoadState('load');
                strict_1.default.match(await did.innerText(), /last scan was taken back/u);
            });
        }
        finally {
            await browser.close();
            await app.close();
        }
    }, postgres_js_1.LINEAGE_INSTALL_VOLUME);
});
