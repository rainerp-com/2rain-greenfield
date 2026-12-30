"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-274 (estimate 379 s)
/**
 * TOTALS-SHOWN-1 on PostgreSQL, clicked in a browser from a company with no
 * records: the owner asks for the total of an order's lines on the Customize
 * form, approves it, makes it live, types an order and reads the figure on the
 * page and in the list. A total made before anybody could place one is live
 * and unseen, and is then placed by its own form. A person who may not read
 * the lines sees no figure and no zero.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_crypto_1 = require("node:crypto");
const node_fs_1 = require("node:fs");
const node_test_1 = __importDefault(require("node:test"));
const test_1 = require("@playwright/test");
const composition_root_js_1 = require("../../apps/api/src/composition-root.js");
const agent_world_js_1 = require("../agent/agent-world.js");
const postgres_js_1 = require("../helpers/postgres.js");
const ns = 'northstar.app:';
const ORDER = ns + 'entity.custom_order';
const LINES = ns + 'entity.custom_order_lines';
const line = (local) => `${ns}field.custom_order_lines_${local}`;
const f = (fieldId) => ({ kind: 'field', fieldId });
const money = {
    type: 'money',
    currency: { kind: 'stored', fieldLabel: 'Currency' },
};
const member = (entity, value) => ({
    kind: 'addDerivedValue',
    schemaVersion: 'v6',
    entity,
    value,
});
/** An order with priced lines: quantity x price, less a percent off. */
const DESIGN = {
    kind: 'changeSet',
    patches: [
        {
            kind: 'addRecordType',
            label: 'Order',
            companyOwnership: 'entityOwned',
            fields: [
                { label: 'Name', type: 'text', required: true },
                { label: 'Currency', type: 'currency', required: true },
            ],
        },
        {
            kind: 'addLineTable',
            entity: ORDER,
            label: 'Lines',
            fields: [
                { label: 'What', type: 'text', required: true },
                { label: 'Quantity', type: 'decimal', scale: 2, required: true },
                { label: 'Price', ...money, required: true },
                { label: 'Percent off', type: 'decimal', scale: 2 },
                { label: 'Amount', ...money },
            ],
        },
        member(ORDER, {
            kind: 'createOnly',
            fieldId: ns + 'field.custom_order_currency',
        }),
        member(LINES, {
            kind: 'derived',
            fieldId: line('amount'),
            expression: {
                kind: 'arithmetic',
                operator: 'multiply',
                left: f(line('quantity')),
                right: f(line('price')),
            },
            pricing: { percentOffFieldId: line('percent_off') },
        }),
        // As every change drafted before this packet: it names no place.
        member(ORDER, {
            kind: 'total',
            label: 'Number of lines',
            relationId: ns + 'relation.custom_order_lines_parent',
            operator: 'count',
        }),
    ],
};
/** What a page shows beside a label, or null when it does not show it. */
async function beside(page, label) {
    const row = page
        .locator('main dl > div')
        .filter({ has: page.locator('dt', { hasText: label }) });
    return (await row.count()) ? row.locator('dd').innerText() : null;
}
(0, node_test_1.default)('TOTALS-SHOWN-1: an owner asks for the total of an order’s lines by form and reads it on the page and in the list', { timeout: 900_000 }, async (t) => {
    await (0, postgres_js_1.withEphemeralPostgres)('totals-shown', async ({ connection, pool }) => {
        const options = {
            databaseUrl: `postgresql://${String(connection.user)}@${String(connection.host)}:${String(connection.port)}/${String(connection.database)}`,
            tenantSlug: 'totals-shown',
        };
        const app = await (0, composition_root_js_1.startComposedApplication)({ ...options, port: 0 });
        const opened = await (0, composition_root_js_1.openCustomizeService)(options);
        const browser = await test_1.chromium.launch((0, node_fs_1.existsSync)('/usr/bin/google-chrome')
            ? { channel: 'chrome' }
            : (0, node_fs_1.existsSync)(test_1.chromium.executablePath())
                ? {}
                : { executablePath: '/opt/pw-browsers/chromium' });
        try {
            const set = await opened.service.draft(DESIGN, 'visualBuilder');
            strict_1.default.ok(set.status === 'drafted', JSON.stringify(set));
            await opened.service.approve(set.patchId);
            await opened.service.activate(set.patchId);
            const page = await browser.newPage({
                viewport: { width: 1280, height: 900 },
            });
            const faults = [];
            page.on('pageerror', (error) => faults.push(error.message));
            const main = page.locator('main');
            /** Draft on Customize, read what the approver reads, go live. */
            const publish = async (form, fill, button, says) => {
                await page.goto(app.baseUrl + '/?customize');
                await fill();
                await page
                    .locator(`[data-customize-form="${form}"]`)
                    .getByRole('button', { name: button })
                    .click({ timeout: 120_000 });
                const text = await main.innerText();
                for (const line of says)
                    strict_1.default.match(text, line);
                await main
                    .getByRole('button', { name: 'Approve' })
                    .click({ timeout: 180_000 });
                await main
                    .getByRole('button', { name: 'Activate now' })
                    .click({ timeout: 180_000 });
                strict_1.default.match(await main.innerText(), /The change is live/u);
            };
            const form = (name) => page.locator(`[data-customize-form="${name}"]`);
            await publish('addLineTotal', async () => {
                const offered = await form('addLineTotal')
                    .locator('option')
                    .allTextContents();
                strict_1.default.ok(!offered.some((text) => text.includes('Percent off of its')), 'a value that may be empty is offered to add up');
                await form('addLineTotal')
                    .getByLabel('What to total')
                    .selectOption({
                    label: 'Order: Amount of its Lines, added up',
                });
                await form('addLineTotal')
                    .getByLabel('Name of the total')
                    .fill('Order total');
                for (const box of [
                    'Show it on the record page',
                    'Show it in the list',
                ])
                    strict_1.default.ok(await form('addLineTotal').getByLabel(box).isChecked(), box);
            }, 'Draft the total', [
                /“Order total” stands on the “Order” page, under “Lines”/u,
                /in the “Order” list, which then shows at most 25 rows a page/u,
            ]);
            const orders = app.baseUrl + `/?surface=${ns}surface.custom_order_list`;
            const type = async (row, values) => {
                for (const [label, value] of Object.entries(values))
                    await page.getByLabel(`Line ${String(row)} ${label}`).fill(value);
            };
            await page.goto(orders);
            await page.getByRole('link', { name: 'New order' }).click();
            await page.getByLabel('Name').fill('Order 1');
            await page.getByLabel('Currency').selectOption('CAD');
            await type(1, {
                what: 'Doors',
                quantity: '2',
                price: '1000',
                'percent off': '10',
            });
            const saved = page.waitForURL(/custom_order_detail/u);
            await page.getByRole('button', { name: 'Save draft' }).click();
            await saved;
            // 2 x 1,000.00 less 10 %.
            strict_1.default.equal(await beside(page, 'Order total'), '1,800.00 CAD');
            strict_1.default.equal(await beside(page, 'Number of lines'), null, 'a total nobody placed is on the page');
            // One more line, by the owner's own Edit.
            await page.getByRole('link', { name: 'Edit', exact: true }).click();
            await page.getByRole('button', { name: 'Add line' }).click();
            await type(2, { what: 'Hinges', quantity: '4', price: '12.5' });
            const again = page.waitForURL(/custom_order_detail/u);
            await page.getByRole('button', { name: 'Save draft' }).click();
            await again;
            strict_1.default.equal(await beside(page, 'Order total'), '1,850.00 CAD');
            // On a phone it stands under the lines, not beside them.
            await page.setViewportSize({ width: 390, height: 844 });
            const rows = await page
                .locator('[data-composition-dataset] table')
                .boundingBox();
            const figure = await page
                .locator('[data-totals-under-rows]')
                .boundingBox();
            strict_1.default.ok(rows && figure && figure.y >= rows.y + rows.height - 1);
            strict_1.default.ok(figure.x >= 0 && figure.x + figure.width <= 390);
            await page.setViewportSize({ width: 1280, height: 900 });
            const cell = (name) => page
                .getByRole('row')
                .filter({ hasText: name })
                .locator('[data-column-label="Order total"]');
            await page.goto(orders);
            strict_1.default.equal(await cell('Order 1').innerText(), '1,850.00 CAD');
            strict_1.default.equal(await cell('Order 1').evaluate((node) => getComputedStyle(node).textAlign), 'right');
            // The one made before: placed by its form, and not made again.
            await publish('showTotal', async () => {
                await form('showTotal').getByLabel('Total').selectOption({
                    label: 'Order: Number of lines (not on the record page, not in the list)',
                });
                await form('showTotal')
                    .getByLabel('Show it in the list')
                    .uncheck();
            }, 'Draft showing it', [/“Number of lines” stands on the “Order” page, under “Lines”/u]);
            await page.goto(orders);
            await page.getByRole('link', { name: 'Open Order Order 1' }).click();
            strict_1.default.equal(await beside(page, 'Number of lines'), '2');
            strict_1.default.equal(await beside(page, 'Order total'), '1,850.00 CAD');
            await t.test('every row of a full page reads its own figure', async () => {
                const world = (0, agent_world_js_1.worldOver)(app.runtime, String(connection.database));
                const field = (local) => `${ns}field.custom_order_${local}`;
                for (let n = 2; n <= 27; n += 1) {
                    const recordId = (0, node_crypto_1.randomUUID)();
                    const order = await world.invoke('custom_order_create', {
                        recordId,
                        legalEntityId: agent_world_js_1.COMPANY,
                        values: {
                            [field('name')]: `Order ${String(n)}.`,
                            [field('currency')]: n % 2 ? 'USD' : 'CAD',
                        },
                    });
                    strict_1.default.equal(order.outcome, 'succeeded', JSON.stringify(order));
                    // The last has no lines yet.
                    if (n === 27)
                        continue;
                    const made = await world.invoke('custom_order_lines_create', {
                        recordId: (0, node_crypto_1.randomUUID)(),
                        legalEntityId: agent_world_js_1.COMPANY,
                        values: {
                            [line('line_number')]: '1',
                            [line('what')]: 'Part',
                            [line('quantity')]: String(n),
                            [line('price')]: '1.25',
                        },
                        relations: {
                            [`${ns}relation.custom_order_lines_parent`]: recordId,
                        },
                    });
                    strict_1.default.equal(made.outcome, 'succeeded', JSON.stringify(made));
                }
                const started = performance.now();
                await page.goto(orders);
                t.diagnostic(`a page of 25 totals: ${(performance.now() - started).toFixed(0)} ms`);
                const seen = new Map();
                for (;;) {
                    const texts = await page
                        .locator('tr[data-record-id]')
                        .evaluateAll((all) => all.map((row) => [
                        row.querySelector('.record-link').textContent ?? '',
                        row
                            .querySelector('[data-column-label="Order total"]')
                            .textContent.trim(),
                    ]));
                    strict_1.default.ok(texts.length <= 25, String(texts.length));
                    for (const [name, text] of texts)
                        seen.set(name, text);
                    const next = page.getByRole('link', { name: 'Next' });
                    if (!(await next.count()))
                        break;
                    await next.click();
                }
                strict_1.default.equal(seen.size, 27);
                for (let n = 2; n <= 26; n += 1)
                    strict_1.default.equal(seen.get(`Order ${String(n)}.`), `${(Math.round(n * 125) / 100).toFixed(2)} ${n % 2 ? 'USD' : 'CAD'}`);
                t.diagnostic(`with no lines: ${String(seen.get('Order 27.'))}`);
            });
            await t.test('a person who may not read the lines sees no figure', async () => {
                const revoked = await pool.query('UPDATE platform.current_policy_permission_grants SET revoked_at=now() WHERE permission_id=$1 AND revoked_at IS NULL', [ns + 'permission.custom_order_lines_read']);
                strict_1.default.ok(revoked.rowCount);
                await page.goto(orders);
                strict_1.default.match(await main.innerText(), /Order total: not shown to you\./u);
                strict_1.default.equal(await page.locator('[data-column-label="Order total"]').count(), 0);
                strict_1.default.doesNotMatch(await main.innerText(), /\d\.\d\d/u);
                await page
                    .getByRole('link', { name: 'Open Order Order 1' })
                    .first()
                    .click();
                strict_1.default.equal(await beside(page, 'Order total'), 'not shown to you');
                strict_1.default.doesNotMatch(await main.innerText(), /1,850/u);
            });
            strict_1.default.deepEqual(faults, []);
            const size = await pool.query('SELECT (pg_database_size(current_database())/1048576)::text AS mb');
            t.diagnostic(`database ${size.rows[0].mb} MB`);
        }
        finally {
            await browser.close();
            await opened.close();
            await app.close();
        }
    }, postgres_js_1.LINEAGE_INSTALL_VOLUME);
});
