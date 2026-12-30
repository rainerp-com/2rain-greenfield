"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-551 (estimate 230 s)
/**
 * NUMBER-OWN-1 clicked in a real browser: the owner opens Customize, says that
 * Jobs number themselves, is told that a first number is taken, reads what the
 * approver reads, and puts it live. The old jobs keep their names until
 * somebody presses "Give numbers"; then the list and a visit call them by
 * their number.
 *
 * Jobs and visits are a test case only (rule 17).
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_fs_1 = require("node:fs");
const node_test_1 = __importDefault(require("node:test"));
const test_1 = require("@playwright/test");
const composition_root_js_1 = require("../../apps/api/src/composition-root.js");
const agent_world_js_1 = require("../agent/agent-world.js");
const combined_business_js_1 = require("../helpers/combined-business.js");
const own_numbering_fixture_js_1 = require("../helpers/own-numbering-fixture.js");
const many_rows_js_1 = require("../helpers/many-rows.js");
const postgres_js_1 = require("../helpers/postgres.js");
const three_in_one_setup_js_1 = require("../helpers/three-in-one-setup.js");
const N = 'northstar.app:';
(0, node_test_1.default)('jobs number themselves, by clicking', { timeout: 900_000 }, async (t) => {
    await (0, postgres_js_1.withEphemeralPostgres)('own-numbering-clicks', async ({ connection: c, pool }) => {
        const app = await (0, composition_root_js_1.startComposedApplication)({
            compiledApplication: (0, combined_business_js_1.installableRelease)((0, three_in_one_setup_js_1.composeSteps)(own_numbering_fixture_js_1.NUMBER_SETUP).changes.map(({ patch }) => patch)),
            databaseUrl: `postgresql://${String(c.user)}@${String(c.host)}:${String(c.port)}/${String(c.database)}`,
            port: 0,
            tenantSlug: 'own-numbering-clicks',
        });
        const world = (0, agent_world_js_1.worldOver)(app.runtime, String(c.database));
        const gate = (await world.create(own_numbering_fixture_js_1.JOBS, { title: 'Gate' })).recordId;
        await world.create(own_numbering_fixture_js_1.JOBS, { title: 'Fence', old_number: 'J-0007' });
        const visit = (await world.create(own_numbering_fixture_js_1.VISITS, { name: 'Monday' }, { job: gate })).recordId;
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
            const open = (type, id) => page.goto(`${app.baseUrl}/?surface=${N}surface.${type}_detail&record=${id}&${N}parameter.${type}_get_legal_entity_scope=${agent_world_js_1.COMPANY}`);
            /** The form of "Number by itself" on Jobs, opened and filled. */
            const draft = async (typed, chosen) => {
                await page.goto(`${app.baseUrl}/?customize`);
                const form = page.locator('form', {
                    has: page.locator('input[name="changeKind"]'),
                    hasText: 'Number by itself',
                });
                await form
                    .locator('select[name="offer"]')
                    .selectOption({ label: 'Jobs' });
                await form.getByRole('button', { name: 'Continue' }).click();
                for (const [name, value] of Object.entries(typed))
                    await page.locator(`main input[name="${name}"]`).fill(value);
                for (const [name, label] of Object.entries(chosen))
                    await page
                        .locator(`main select[name="${name}"]`)
                        .selectOption({ label });
                await page.getByRole('button', { name: 'Draft change' }).click();
                await page.waitForLoadState('load');
                return said();
            };
            await t.test('a first number that is taken is refused in words', async () => {
                strict_1.default.match(await draft({ prefix: 'J', start: '0001' }, { numberField: 'Old number' }), /J-0007 is already in “Old number” \(archived records count too\).*Start at 0008 or higher/u);
            });
            await t.test('the owner numbers Jobs and reads what happens', async () => {
                const review = await draft({ prefix: 'J', start: '0101', label: 'Job number' }, {
                    earlier: 'Get one by a press on their list, oldest first',
                    name: 'Yes, on pages, in lists and in links',
                });
                strict_1.default.match(review, /Jobs is numbered by itself in “Job number”: the next record gets J-0101, then J-0102\./u);
                strict_1.default.match(review, /presses “Give numbers” on their list/u);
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
            await t.test('the old jobs get theirs by the press', async () => {
                await open(own_numbering_fixture_js_1.VISITS, visit);
                strict_1.default.match(await said(), /Gate/u);
                await page.goto(`${app.baseUrl}/?surface=${N}surface.${own_numbering_fixture_js_1.JOBS}_list`);
                await page.getByRole('button', { name: 'Give numbers (2)' }).click();
                await page.waitForLoadState('load');
                strict_1.default.match(await said(), /2 records of “Jobs”.*none J-0101 to J-0102/u);
                await page.getByRole('button', { name: 'Give numbers' }).click();
                await page.waitForLoadState('load');
                strict_1.default.match(await said(), /2 records got their number: J-0101 to J-0102\. Every record has its number\./u);
                await page.getByRole('link', { name: 'Back', exact: true }).click();
                await page.waitForLoadState('load');
                const row = page.locator('main tr', { hasText: 'Gate' });
                strict_1.default.equal(await row.getByRole('link', { name: 'J-0101' }).count(), 1);
                await open(own_numbering_fixture_js_1.VISITS, visit);
                const words = await said();
                strict_1.default.match(words, /J-0101/u);
                strict_1.default.doesNotMatch(words, /Gate/u);
            });
            await t.test('after one press the page goes on by itself, until every record has its number', async () => {
                // Two hundred more from before: several parts of a few seconds.
                const jobs = await (0, many_rows_js_1.tableOf)(pool, gate);
                const number = jobs.columns.find((name) => jobs.row[name] === 'J-0101');
                const title = jobs.columns.find((name) => jobs.row[name] === 'Gate');
                await (0, many_rows_js_1.manyRows)(pool, jobs, 200, {
                    [number]: 'NULL',
                    [title]: `'Earlier ' || n`,
                });
                let sent = 0;
                page.on('request', (request) => {
                    if (request.method() === 'POST')
                        sent += 1;
                });
                await page.goto(`${app.baseUrl}/?surface=${N}surface.${own_numbering_fixture_js_1.JOBS}_list`);
                await page
                    .getByRole('button', { name: 'Give numbers (200)' })
                    .click();
                await page.waitForLoadState('load');
                strict_1.default.match(await said(), /none J-0103 to J-0302.*After your press the page goes on by itself/u);
                await page.getByRole('button', { name: 'Give numbers' }).click();
                await page
                    .getByText('Every record has its number.')
                    .waitFor({ timeout: 120_000 });
                strict_1.default.match(await said(), /to J-0302\. Every record has its number/u);
                const { rows } = await pool.query(`SELECT count(DISTINCT "${number}")::int AS given
                 FROM north_star_module."${jobs.name}"
                WHERE "${number}" LIKE 'J-%' AND archived_at IS NULL`);
                strict_1.default.equal(rows[0].given, 202);
                t.diagnostic(`one press, ${String(sent)} parts`);
            });
            await t.test('the page of a job is called by its number', async () => {
                await open(own_numbering_fixture_js_1.JOBS, gate);
                strict_1.default.match(await page.locator('main h1').first().innerText(), /J-0101/u);
                // Found by either name.
                for (const words of ['J-0101', 'Gate']) {
                    await page.goto(`${app.baseUrl}/?surface=${N}surface.${own_numbering_fixture_js_1.JOBS}_list&q=${words}`);
                    const found = await said();
                    strict_1.default.match(found, /J-0101.*Gate/u, words);
                    strict_1.default.doesNotMatch(found, /Fence/u, 'the search finds all');
                }
            });
        }
        finally {
            await browser.close();
            await app.close();
        }
    }, postgres_js_1.LINEAGE_INSTALL_VOLUME);
});
