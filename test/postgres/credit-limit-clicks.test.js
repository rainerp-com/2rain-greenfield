"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-395 (estimate 170 s)
/**
 * CREDIT-LIMIT-2 clicked in a real browser: the owner opens Customize, says
 * where a project stops, reads what the approver reads and puts it live. On the
 * project's page a person reads the figures before the yes, is stopped over the
 * limit, and lets that one through with a reason. Projects are a test case only
 * (rule 17).
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_fs_1 = require("node:fs");
const node_test_1 = __importDefault(require("node:test"));
const test_1 = require("@playwright/test");
const composition_root_js_1 = require("../../apps/api/src/composition-root.js");
const agent_world_js_1 = require("../agent/agent-world.js");
const billed_shares_fixture_js_1 = require("../helpers/billed-shares-fixture.js");
const billed_shares_world_js_1 = require("../helpers/billed-shares-world.js");
const combined_business_js_1 = require("../helpers/combined-business.js");
const credit_limit_projects_js_1 = require("../helpers/credit-limit-projects.js");
const docgen_fixture_js_1 = require("../helpers/docgen-fixture.js");
const postgres_js_1 = require("../helpers/postgres.js");
const f = docgen_fixture_js_1.DOCGEN_BILL.field;
(0, node_test_1.default)('the credit limit, by clicking', { timeout: 900_000 }, async (t) => {
    await (0, postgres_js_1.withEphemeralPostgres)('credit-clicks', async ({ connection: c, pool }) => {
        const app = await (0, composition_root_js_1.startComposedApplication)({
            compiledApplication: (0, combined_business_js_1.installableRelease)(credit_limit_projects_js_1.creditProjects),
            databaseUrl: `postgresql://${String(c.user)}@${String(c.host)}:${String(c.port)}/${String(c.database)}`,
            port: 0,
            tenantSlug: 'credit-clicks',
        });
        const browser = await test_1.chromium.launch({
            ...((0, node_fs_1.existsSync)('/usr/bin/google-chrome') ? { channel: 'chrome' } : {}),
        });
        try {
            const context = await browser.newContext();
            await context.addCookies([
                { name: 'northstar-demo-actor', value: 'manager', url: app.baseUrl },
            ]);
            const page = await context.newPage();
            page.setDefaultTimeout(20_000);
            const said = async () => (await page.locator('body').innerText()).replace(/\s+/gu, ' ');
            const w = await (0, billed_shares_world_js_1.sharesWorld)(app.runtime, pool, String(c.database));
            const customer = await w.made('custom_client_create', {
                relations: {},
                values: { [f('client_name')]: 'Harbour', [credit_limit_projects_js_1.LINE]: '5000' },
            });
            await t.test('the owner says where a project stops', async () => {
                await page.goto(`${app.baseUrl}/?customize`);
                const form = page
                    .locator('form[data-customize-form="creditLimit"]')
                    .first();
                await form
                    .locator('select[name="operationId"]')
                    .selectOption({ label: 'Agree (to Agreed)' });
                await form
                    .locator('select[name="limit"]')
                    .selectOption({ label: 'Credit line' });
                await form
                    .locator('select[name="amount"]')
                    .selectOption({ label: 'Agreed, added up over its Phases' });
                await form.getByLabel('Agreed', { exact: true }).check();
                await form
                    .locator('select[name="letThrough"]')
                    .selectOption({ label: 'Agree over the limit (to Agreed)' });
                await form
                    .locator('select[name="reason"]')
                    .selectOption({ label: 'Why' });
                await form
                    .getByRole('button', { name: 'Add rule on an action' })
                    .click();
                const review = await said();
                strict_1.default.match(review, /Agree on Project is refused when it would take the customer over the “Credit line” of the customer\..*0\.00 is nothing on credit\./u);
                strict_1.default.match(review, /Who may do it is a right of its own/u);
                strict_1.default.match(review, /Customers with 0 as their credit limit: 0 /u);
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
            const open = (id) => page.goto(`${app.baseUrl}/?surface=${billed_shares_fixture_js_1.NS}surface.custom_project_detail&record=${id}&${billed_shares_fixture_js_1.NS}parameter.custom_project_get_legal_entity_scope=${agent_world_js_1.COMPANY}`);
            const press = async (name) => {
                await page.locator('main details').evaluateAll((menus) => {
                    for (const menu of menus)
                        menu.open = true;
                });
                await page.getByRole('button', { name, exact: true }).first().click();
                await page.waitForLoadState('load');
                return said();
            };
            const confirm = async () => {
                await page
                    .getByRole('button', { name: /^Confirm/u })
                    .first()
                    .click();
                await page.waitForLoadState('load');
                return said();
            };
            const stage = async (id) => String((await w.world.read('custom_project', id)).values[`${billed_shares_fixture_js_1.NS}derived_state_field.machine.custom_project`]).split('custom_project_')[1];
            const first = await w.project('Pier 1', [['Frame', '4200']], customer);
            const second = await w.project('Pier 2', [['Frame', '800.01']], customer);
            await t.test('within the limit the figures stand there', async () => {
                await open(first.id);
                strict_1.default.match(await press('Agree'), /Pier 1 is within the credit limit of Harbour\. .*Pier 1 CAD 4,200\.00: together CAD 4,200\.00\. The limit is CAD 5,000\.00\./u);
                await confirm();
                strict_1.default.equal(await stage(first.id), 'agreed');
            });
            await t.test('over the limit it says so before the yes', async () => {
                await open(second.id);
                const over = /Pier 2 goes over the credit limit of Harbour\. Open invoices less payments and credits CAD 0\.00, agreed and not billed CAD 4,200\.00, Pier 2 CAD 800\.01: together CAD 5,000\.01\. The limit is CAD 5,000\.00, so CAD 0\.01 is over\./u;
                strict_1.default.match(await press('Agree'), over);
                strict_1.default.match(await confirm(), over);
                strict_1.default.equal(await stage(second.id), 'open');
            });
            await t.test('one is let through, with a reason', async () => {
                await open(second.id);
                strict_1.default.match(await press('Agree over the limit'), /so CAD 0\.01 is over\./u);
                strict_1.default.match(await confirm(), /“Why” on Pier 2 is empty\./u);
                strict_1.default.equal(await stage(second.id), 'open');
                // The reason is typed on the project itself.
                await open(second.id);
                await page
                    .getByRole('link', { name: 'Edit', exact: true })
                    .first()
                    .click();
                await page
                    .getByLabel('Why', { exact: false })
                    .first()
                    .fill('One cent, agreed by phone');
                await page.getByRole('button', { name: /^Save/u }).first().click();
                await page.waitForLoadState('load');
                strict_1.default.match(await said(), /One cent, agreed by phone/u);
                await open(second.id);
                strict_1.default.match(await press('Agree over the limit'), /so CAD 0\.01 is over\./u);
                await confirm();
                strict_1.default.equal(await stage(second.id), 'agreed');
            });
        }
        finally {
            await browser.close();
            await app.close();
        }
    }, postgres_js_1.LINEAGE_INSTALL_VOLUME);
});
