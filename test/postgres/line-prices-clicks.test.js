"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-691 (estimate 240 s)
/**
 * PRICE-LIST-ANY-1 clicked in a real browser: on orders that are there, live
 * and with a saved line, the owner says in Customize that a line starts from
 * the price lists and that its amount is quantity times price, reads what the
 * approver reads and puts both live. On the pages 12 pieces are 108.00 and
 * the saved line keeps its amount.
 *
 * Orders are a test case only (rule 17).
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_crypto_1 = require("node:crypto");
const node_fs_1 = require("node:fs");
const node_test_1 = __importDefault(require("node:test"));
const test_1 = require("@playwright/test");
const composition_root_js_1 = require("../../apps/api/src/composition-root.js");
const agent_world_js_1 = require("../agent/agent-world.js");
const combined_business_js_1 = require("../helpers/combined-business.js");
const line_prices_fixture_js_1 = require("../helpers/line-prices-fixture.js");
const postgres_js_1 = require("../helpers/postgres.js");
const three_in_one_setup_js_1 = require("../helpers/three-in-one-setup.js");
const N = 'northstar.app:';
(0, node_test_1.default)('prices and amounts of an order, by clicking', { timeout: 900_000 }, (t) => (0, postgres_js_1.withEphemeralPostgres)('line-prices-clicks', async ({ connection: c }) => {
    const app = await (0, composition_root_js_1.startComposedApplication)({
        compiledApplication: (0, combined_business_js_1.installableRelease)((0, three_in_one_setup_js_1.composeSteps)(line_prices_fixture_js_1.PRICE_SETUP).changes.map(({ patch }) => patch)),
        databaseUrl: `postgresql://${String(c.user)}@${String(c.host)}:${String(c.port)}/${String(c.database)}`,
        port: 0,
        tenantSlug: 'line-prices-clicks',
    });
    const browser = await test_1.chromium.launch({
        ...((0, node_fs_1.existsSync)('/usr/bin/google-chrome') ? { channel: 'chrome' } : {}),
    });
    try {
        const world = (0, agent_world_js_1.worldOver)(app.runtime, String(c.database));
        const make = async (type, values, relations = {}) => {
            const recordId = (0, node_crypto_1.randomUUID)();
            const done = await world.invoke(`${type}_create`, {
                recordId,
                values: Object.fromEntries(Object.entries(values).map(([key, value]) => [
                    `${N}field.${type}_${key}`,
                    value,
                ])),
                relations: Object.fromEntries(Object.entries(relations).map(([key, id]) => [
                    `${N}relation.${type}_${key}`,
                    id,
                ])),
            });
            strict_1.default.equal(done.outcome, 'succeeded', JSON.stringify(done));
            return recordId;
        };
        const customer = await make('party', { number: 'C-1', name: 'Plain' });
        const bolt = await make('item', {
            sku: 'BOLT',
            name: 'Bolt',
            base_unit: 'EA',
            description: 'Bolt',
        });
        const list = await make('price_list', {
            code: 'A',
            name: 'List A',
            currency: 'CAD',
            priority: '10',
            status: `${N}option.price_list_status_active`,
        });
        for (const [minimum_quantity, unit_price] of [
            ['1', '10'],
            ['10', '9'],
        ])
            await make('price_list_entry', { item_id: bolt, minimum_quantity, unit_price }, { price_list: list });
        await make('price_list_assignment', { party_id: customer }, { price_list: list });
        const { recordId: order } = await world.create(line_prices_fixture_js_1.ORDERS, { name: 'Order 1', currency: 'CAD', order_date: '2026-07-02' }, { customer });
        const line = async (number, values) => (await world.create(line_prices_fixture_js_1.LINES, { line_number: number, quantity: '12', ...values }, { parent: order, item: bolt })).recordId;
        const old = await line('1', { price: '7', amount: '85' });
        const context = await browser.newContext();
        await context.addCookies([
            { name: 'northstar-demo-actor', value: 'manager', url: app.baseUrl },
        ]);
        const page = await context.newPage();
        page.setDefaultTimeout(30_000);
        const said = async () => (await page.locator('main').innerText()).replace(/\s+/gu, ' ');
        const live = async () => {
            for (const step of ['Approve', 'Activate now']) {
                const button = page
                    .getByRole('button', { name: step, exact: true })
                    .first();
                await button.waitFor().catch(async () => {
                    strict_1.default.fail(`no ${step}: ${(await said()).slice(0, 1500)}`);
                });
                await button.click({ timeout: 120_000 });
                await page.waitForLoadState('load', { timeout: 180_000 });
            }
        };
        await t.test('the price starts from the price lists', async () => {
            await page.goto(`${app.baseUrl}/?customize`);
            const form = page.locator('form', {
                has: page.locator('input[name="changeKind"]'),
                hasText: 'What a field starts as',
            });
            const offers = form.locator('select[name="offer"]');
            await offers.selectOption({ label: 'Price of Lines of Orders' });
            await form.getByRole('button', { name: 'Continue' }).click();
            await page
                .locator('select[name="from"]')
                .selectOption(`priceLists ${(0, line_prices_fixture_js_1.relation)(`${line_prices_fixture_js_1.LINES}_item`)}`);
            await page
                .locator('select[name="quantityField"]')
                .selectOption({ label: 'Quantity' });
            await page
                .locator('select[name="whose"]')
                .selectOption((0, line_prices_fixture_js_1.relation)(`${line_prices_fixture_js_1.ORDERS}_customer`));
            await page
                .locator('select[name="day"]')
                .selectOption((0, line_prices_fixture_js_1.field)(`${line_prices_fixture_js_1.ORDERS}_order_date`));
            await page.getByRole('button', { name: 'Draft change' }).click();
            const words = await said();
            strict_1.default.match(words, /starts as the closest price in the price lists/u);
            strict_1.default.match(words, /Saved records keep the price they have/u);
            strict_1.default.match(words, /Nothing is converted/u);
            strict_1.default.match(words, /Fixes “Currency” on Orders/u);
            await live();
        });
        await t.test('the amount is quantity times price', async () => {
            await page.goto(`${app.baseUrl}/?customize`);
            const picker = page.locator('form[data-customize-form="formulaPicker"]');
            await picker
                .locator('select')
                .first()
                .selectOption(`${N}entity.${line_prices_fixture_js_1.LINES}`);
            await picker.getByRole('button').first().click();
            await page
                .locator('select[name="fieldId"]')
                .selectOption((0, line_prices_fixture_js_1.field)(`${line_prices_fixture_js_1.LINES}_amount`));
            await page
                .locator('textarea[name="formula"]')
                .fill('[Quantity] * [Price]');
            await page.locator('input[name="saved"]').check();
            await page.getByRole('button', { name: 'Draft formula' }).click();
            strict_1.default.match(await said(), /Saved records keep the “Amount” they have until something it is made of is changed/u);
            await live();
        });
        await t.test('12 pieces are 108.00; the saved line stays', async () => {
            const fresh = await line('2', {});
            await page.goto(`${app.baseUrl}/?surface=${N}surface.${line_prices_fixture_js_1.ORDERS}_detail&record=${order}&${N}parameter.${line_prices_fixture_js_1.ORDERS}_get_legal_entity_scope=${agent_world_js_1.COMPANY}`);
            const words = await said();
            strict_1.default.match(words, /108\.00/u);
            strict_1.default.match(words, /85\.00/u);
            strict_1.default.match(words, /Price list “A”, from 10/u);
            const amount = async (id) => Number((await world.read(line_prices_fixture_js_1.LINES, id)).values[(0, line_prices_fixture_js_1.field)(`${line_prices_fixture_js_1.LINES}_amount`)]);
            strict_1.default.equal(await amount(fresh), 108);
            strict_1.default.equal(await amount(old), 85);
            // The line's own form: 8 pieces, and the price is asked again.
            await page.goto(`${app.baseUrl}/?surface=${N}surface.${line_prices_fixture_js_1.LINES}_form&record=${fresh}&${N}parameter.${line_prices_fixture_js_1.LINES}_get_legal_entity_scope=${agent_world_js_1.COMPANY}`);
            strict_1.default.match(await said(), /For another quantity it is asked again/u);
            await page
                .getByLabel(/^Quantity/u)
                .first()
                .fill('8');
            await page.getByRole('button', { name: /^Save/u }).first().click();
            await page.waitForLoadState('load');
            strict_1.default.equal(await amount(fresh), 80);
        });
    }
    finally {
        await browser.close();
        await app.close();
    }
}, postgres_js_1.LINEAGE_INSTALL_VOLUME));
