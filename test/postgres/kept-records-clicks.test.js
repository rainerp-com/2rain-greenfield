"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-480 (estimate 200 s)
/**
 * JOB-RIGHT-1 clicked in a real browser: the owner opens Customize, says that
 * what was agreed stays and that a kind of work can end, reads what the
 * approver reads, and puts each live. On the pages an agreed section is not
 * archived and says why; a kind of work ends, its old line keeps the name, and
 * the list people choose from no longer has it.
 *
 * Jobs and sections are a test case only (rule 17).
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_fs_1 = require("node:fs");
const node_test_1 = __importDefault(require("node:test"));
const test_1 = require("@playwright/test");
const composition_root_js_1 = require("../../apps/api/src/composition-root.js");
const agent_world_js_1 = require("../agent/agent-world.js");
const combined_business_js_1 = require("../helpers/combined-business.js");
const kept_records_fixture_js_1 = require("../helpers/kept-records-fixture.js");
const postgres_js_1 = require("../helpers/postgres.js");
const three_in_one_setup_js_1 = require("../helpers/three-in-one-setup.js");
const N = 'northstar.app:';
(0, node_test_1.default)('what was agreed stays, by clicking', { timeout: 900_000 }, async (t) => {
    await (0, postgres_js_1.withEphemeralPostgres)('kept-clicks', async ({ connection: c }) => {
        const app = await (0, composition_root_js_1.startComposedApplication)({
            compiledApplication: (0, combined_business_js_1.installableRelease)((0, three_in_one_setup_js_1.composeSteps)(kept_records_fixture_js_1.KEPT_SETUP).changes.map(({ patch }) => patch)),
            databaseUrl: `postgresql://${String(c.user)}@${String(c.host)}:${String(c.port)}/${String(c.database)}`,
            port: 0,
            tenantSlug: 'kept-clicks',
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
            const said = async () => (await page.locator('main').innerText()).replace(/\s+/gu, ' ');
            /** One form of Customize: opened, ticked, approved and put live. */
            const change = async (title, on, ticks) => {
                await page.goto(`${app.baseUrl}/?customize`);
                const form = page.locator('form', {
                    has: page.locator('input[name="changeKind"]'),
                    hasText: title,
                });
                await form
                    .locator('select[name="offer"]')
                    .selectOption({ label: on });
                await form.getByRole('button', { name: 'Continue' }).click();
                for (const tick of ticks)
                    await page.getByLabel(tick, { exact: true }).check();
                await page.getByRole('button', { name: 'Draft change' }).click();
                const review = await said();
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
                return review;
            };
            await t.test('the owner says what was agreed stays', async () => {
                strict_1.default.match(await change('What was agreed stays', 'Sections, by their Jobs', [
                    'Agreed',
                    'Closed',
                    'Included',
                ]), /While the linked Jobs is Agreed or Closed, a Sections record that is Included stays as it is: .* “Include” and “Leave out” are refused then too\. No other Sections record can be made or linked there\./u);
            });
            await t.test('and that a kind of work can end', async () => {
                strict_1.default.match(await change('No longer offered, old records keep it', 'Kinds of work', ['Tasks, Sections (kind)']), /A Kinds of work record can be archived while Tasks still name it/u);
            });
            const world = (0, agent_world_js_1.worldOver)(app.runtime, String(c.database));
            const make = async (type, values, links = {}) => (await world.create(type, values, links)).recordId;
            const press = async (type, id, action) => world.invoke(`${type}_action_${action}`, {
                recordId: id,
                expectedRevision: (await world.read(type, id)).revision,
            });
            const open = (type, id) => page.goto(`${app.baseUrl}/?surface=${N}surface.${type}_detail&record=${id}&${N}parameter.${type}_get_legal_entity_scope=${agent_world_js_1.COMPANY}`);
            /** Archive and its confirmation, as the page offers them. */
            const archive = async () => {
                // The page keeps it behind its "More" menu.
                await page.locator('main details').evaluateAll((menus) => {
                    for (const menu of menus)
                        menu.open = true;
                });
                await page
                    .locator('main')
                    .getByRole('button', { name: 'Archive', exact: true })
                    .first()
                    .click();
                const confirm = page.getByRole('button', { name: /^Confirm/u });
                if (await confirm.count())
                    await confirm.first().click();
                await page.waitForLoadState('load');
                return said();
            };
            const job = await make(kept_records_fixture_js_1.JOBS, { name: 'Gate' });
            const north = await make(kept_records_fixture_js_1.SECTIONS, { name: 'North', amount: '10000' }, { job });
            const bench = await make(kept_records_fixture_js_1.KINDS, { name: 'Bench' });
            await make(kept_records_fixture_js_1.KINDS, { name: 'Site' });
            const other = await make(kept_records_fixture_js_1.SECTIONS, { name: 'Other', amount: '1' });
            await make(`${kept_records_fixture_js_1.SECTIONS}_lines`, { line_number: '1', task: 'Weld' }, { parent: other, kind: bench });
            await press(kept_records_fixture_js_1.SECTIONS, north, 'include');
            await press(kept_records_fixture_js_1.JOBS, job, 'agree');
            await t.test('an agreed section is not archived, in words', async () => {
                await open(kept_records_fixture_js_1.SECTIONS, north);
                strict_1.default.match(await archive(), /This Sections record is Included\. While its Jobs is Agreed or Closed it stays as it was agreed, with its lines\. Nothing was changed\. To change it, first use “Back to quote” on the Jobs\./u);
                const { values } = await world.read(kept_records_fixture_js_1.JOBS, job);
                const price = Object.keys(values).find((one) => one.endsWith('_price'));
                strict_1.default.equal(Number(values[price]).toFixed(2), '10000.00');
            });
            await t.test('a kind of work ends and its old line keeps it', async () => {
                await open(kept_records_fixture_js_1.KINDS, bench);
                strict_1.default.doesNotMatch(await archive(), /unavailable|not possible/iu);
                await open(kept_records_fixture_js_1.SECTIONS, other);
                strict_1.default.match(await said(), /Weld.*Bench/u);
                await page.goto(`${app.baseUrl}/?surface=${N}surface.${kept_records_fixture_js_1.KINDS}_list`);
                const offered = await said();
                strict_1.default.match(offered, /Site/u);
                strict_1.default.doesNotMatch(offered, /Bench/u);
            });
        }
        finally {
            await browser.close();
            await app.close();
        }
    }, postgres_js_1.LINEAGE_INSTALL_VOLUME);
});
