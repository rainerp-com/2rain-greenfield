"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-580 (estimate 200 s)
/**
 * LOOKUP-KEEP-1 clicked in a real browser: the owner opens Customize, says
 * that a job starts at the hourly price of its customer and otherwise at
 * 95.00, reads what the approver reads, and puts it live. On the form of a new
 * job the price is left empty; the saved job shows 85.00 and where it came
 * from; 80.00 typed over it stays.
 *
 * Jobs and customers are a test case only (rule 17).
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_crypto_1 = require("node:crypto");
const node_fs_1 = require("node:fs");
const node_test_1 = __importDefault(require("node:test"));
const test_1 = require("@playwright/test");
const composition_root_js_1 = require("../../apps/api/src/composition-root.js");
const agent_world_js_1 = require("../agent/agent-world.js");
const combined_business_js_1 = require("../helpers/combined-business.js");
const postgres_js_1 = require("../helpers/postgres.js");
const starting_values_fixture_js_1 = require("../helpers/starting-values-fixture.js");
const three_in_one_setup_js_1 = require("../helpers/three-in-one-setup.js");
const N = 'northstar.app:';
(0, node_test_1.default)('a job starts at the price of its customer, by clicking', { timeout: 900_000 }, async (t) => {
    await (0, postgres_js_1.withEphemeralPostgres)('starting-clicks', async ({ connection: c }) => {
        const app = await (0, composition_root_js_1.startComposedApplication)({
            compiledApplication: (0, combined_business_js_1.installableRelease)((0, three_in_one_setup_js_1.composeSteps)(starting_values_fixture_js_1.STARTING_SETUP).changes.map(({ patch }) => patch)),
            databaseUrl: `postgresql://${String(c.user)}@${String(c.host)}:${String(c.port)}/${String(c.database)}`,
            port: 0,
            tenantSlug: 'starting-clicks',
        });
        const browser = await test_1.chromium.launch({
            ...((0, node_fs_1.existsSync)('/usr/bin/google-chrome')
                ? { channel: 'chrome' }
                : {}),
        });
        try {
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
            const said = async () => (await page.locator('main').innerText()).replace(/\s+/gu, ' ');
            await t.test('the owner says what the price starts as', async () => {
                await page.goto(`${app.baseUrl}/?customize`);
                const form = page.locator('form', {
                    has: page.locator('input[name="changeKind"]'),
                    hasText: 'What a field starts as',
                });
                await form
                    .locator('select[name="offer"]')
                    .selectOption({ label: 'Hourly price of Jobs' });
                await form.getByRole('button', { name: 'Continue' }).click();
                await page
                    .locator('select[name="from"]')
                    .selectOption({ label: 'Hourly price of the Customer' });
                await page.locator('input[name="otherwiseAmount"]').fill('95.00');
                await page.getByRole('button', { name: 'Draft change' }).click();
                strict_1.default.match(await said(), /“Hourly price” on Jobs starts as “Hourly price of Customer”; where there is none, 95\.00\. .*what they typed stays\. .*changes no saved record/u);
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
            });
            const world = (0, agent_world_js_1.worldOver)(app.runtime, String(c.database));
            const customer = (0, node_crypto_1.randomUUID)();
            await world.invoke('party_create', {
                recordId: customer,
                values: {
                    [`${N}field.party_number`]: 'C-1',
                    [`${N}field.party_name`]: 'Agreed',
                    [starting_values_fixture_js_1.OWN_PRICE]: '85',
                },
                relations: {},
            });
            const open = (id, role) => page.goto(`${app.baseUrl}/?surface=${N}surface.${starting_values_fixture_js_1.JOBS}_${role}&record=${id}&${N}parameter.${starting_values_fixture_js_1.JOBS}_get_legal_entity_scope=${agent_world_js_1.COMPANY}`);
            const made = await world.create(starting_values_fixture_js_1.JOBS, { name: 'Pump' }, { customer });
            await t.test('the page shows the price and where it came from', async () => {
                await open(made.recordId, 'detail');
                const words = await said();
                strict_1.default.match(words, /Hourly price (?:CAD )?85\.00/u);
                strict_1.default.match(words, /Hourly price comes from Hourly price of Customer/u);
            });
            await t.test('typed over on the form, it stays', async () => {
                await open(made.recordId, 'form');
                strict_1.default.match(await said(), /Leave it empty and it is filled in when you save, from “Hourly price of Customer”\. What you type stays/u);
                strict_1.default.equal(await page.getByLabel(/looked up|comes from/u).count(), 0);
                await page.getByLabel(/^Hourly price/u).fill('80.00');
                await page.getByRole('button', { name: /^Save/u }).first().click();
                await page.waitForLoadState('load');
                const { values } = await world.read(starting_values_fixture_js_1.JOBS, made.recordId);
                strict_1.default.equal(Number(values[starting_values_fixture_js_1.HOURLY]), 80);
                await open(made.recordId, 'detail');
                strict_1.default.match(await said(), /Typed over: Hourly price of Customer/u);
            });
        }
        finally {
            await browser.close();
            await app.close();
        }
    }, postgres_js_1.LINEAGE_INSTALL_VOLUME);
});
