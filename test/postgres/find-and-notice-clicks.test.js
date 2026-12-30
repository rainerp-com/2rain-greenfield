"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-659 (estimate 300 s)
/**
 * FIND-AND-NOTICE-1, clicked in a real browser: a company says on a view of its
 * own type whom it tells and in which words, takes the two lists that are ready,
 * and uses them: a slip in the box of every page, a number of what waits beside
 * it, the way to the record; then it changes the words and takes them off.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importDefault(require("node:test"));
const composition_root_js_1 = require("../../apps/api/src/composition-root.js");
const agent_world_js_1 = require("../agent/agent-world.js");
const happened_world_js_1 = require("../helpers/happened-world.js");
const role_reads_fixture_js_1 = require("../helpers/role-reads-fixture.js");
const role_reads_world_js_1 = require("../helpers/role-reads-world.js");
(0, node_test_1.default)('FIND-AND-NOTICE-1 clicks', { timeout: 900_000 }, async (t) => {
    const compiledApplication = (0, role_reads_fixture_js_1.keyedRoleReadsRelease)();
    const w = await (0, role_reads_world_js_1.roleReadsWorldOf)('find-notice-clicks', compiledApplication);
    const app = await (0, composition_root_js_1.startComposedApplication)({
        databaseUrl: w.world.databaseUrl,
        port: 0,
        tenantSlug: w.world.tenantSlug,
        compiledApplication: compiledApplication,
    });
    const { o, page, close } = await (0, happened_world_js_1.clicksOn)(app.baseUrl);
    try {
        page.setDefaultTimeout(20_000);
        const said = async () => (await page.locator('main').innerText()).replace(/\s+/gu, ' ');
        const form = () => page.locator('[data-customize-form="savedView"]');
        const setUp = async (list) => {
            await page.goto(`${app.baseUrl}/?customize`);
            const picker = page.locator('[data-customize-form="saveListView"]');
            await picker.evaluate((element) => {
                for (let at = element; at; at = at.parentElement)
                    if (at instanceof HTMLDetailsElement)
                        at.open = true;
            });
            await picker.locator('select').selectOption({ label: list });
            await picker.getByRole('button', { name: 'Set up view' }).click();
            await form().waitFor();
        };
        /** Reads the draft as the approver does, then approves it. */
        const ship = async () => {
            await page.waitForLoadState('load', { timeout: 180_000 });
            const review = await said();
            for (const step of ['Approve', 'Activate now']) {
                const button = page
                    .getByRole('button', { name: step, exact: true })
                    .first();
                await button.waitFor().catch(async () => {
                    strict_1.default.fail(`no ${step}: ${(await said()).slice(0, 1500)}`);
                });
                await button.click({ timeout: 180_000 });
                await page.waitForLoadState('load', { timeout: 180_000 });
            }
            return review;
        };
        const visits = () => page.goto(`${app.baseUrl}/?surface=${agent_world_js_1.NS}:surface.${role_reads_fixture_js_1.VISIT}_list&${agent_world_js_1.NS}:parameter.${role_reads_fixture_js_1.VISIT}_list_legal_entity_scope=${agent_world_js_1.COMPANY}`);
        const names = async () => (await page.locator('tr[data-record-id]').allInnerTexts()).map((row) => row.replace(/\s+/gu, ' ').trim());
        const job = await w.made(role_reads_fixture_js_1.JOB, { name: 'Varnish the skiff', value: '3' }, { technician: w.ana.worker });
        await t.test('the company says whom a view tells, and what', async () => {
            await setUp('Jobs');
            await form().getByLabel('View name').fill('Done, for the technician');
            await form()
                .getByLabel('Only records where Technician is the person looking')
                .check();
            await form()
                .getByLabel('Status', { exact: true })
                .selectOption({ label: 'Done' });
            await form()
                .getByLabel(/^Tell that person about each/u)
                .fill('Your job is done.');
            await form().getByRole('button', { name: 'Draft view' }).click();
            const review = await ship();
            strict_1.default.match(review, /It tells the person that link names: “Your job is done\.”/u);
            strict_1.default.match(review, /Nothing is sent, and no record is changed/u);
        });
        await t.test('and takes the two lists that are ready', async () => {
            for (const list of ['What you are told', 'Find anything']) {
                await setUp(`New list: ${list}`);
                await page
                    .locator('[data-customize-form="readyList"]')
                    .getByRole('button')
                    .click();
                strict_1.default.match(await ship(), /A new list/u);
            }
        });
        await t.test('nothing yet, on every page', async () => {
            await visits();
            const calls = page.locator('[data-shell-calls]');
            strict_1.default.equal((await calls.innerText()).trim(), 'Notices');
            strict_1.default.equal(await calls.getAttribute('data-shell-calls'), '0');
        });
        await t.test('the job is done: one, and it opens the job', async () => {
            await w.act(w.ana, role_reads_fixture_js_1.JOB, 'action_finish', job);
            await visits();
            const calls = page.locator('[data-shell-calls]');
            strict_1.default.match(await calls.innerText(), /Notices\s+1/u);
            await calls.click();
            await page.waitForLoadState('load');
            strict_1.default.match((await names())[0], /^Varnish the skiff Your job is done\./u);
            await page.getByRole('link', { name: /Varnish the skiff/u }).click();
            await page.waitForLoadState('load');
            strict_1.default.match(await said(), /Varnish the skiff/u);
        });
        await t.test('typed with a slip in the box of any page', async () => {
            const type = async (words) => {
                await visits();
                const box = page.locator('.shell-search input[name="q"]');
                await box.fill(words);
                await box.press('Enter');
                await page.waitForLoadState('load');
            };
            await type('varnsih');
            strict_1.default.match((await names())[0], /^Varnish the skiff Jobs .*Nearly/u);
            await type('Varnish the skiff');
            strict_1.default.match(page.url(), new RegExp(`record=${job}`, 'u'));
        });
        await t.test('other words, then none: nobody is told', async () => {
            await setUp('Jobs');
            await page
                .getByRole('link', {
                name: 'Change the view Done, for the technician',
            })
                .click();
            await form().waitFor();
            const words = form().getByLabel(/^Tell that person about each/u);
            strict_1.default.equal(await words.inputValue(), 'Your job is done.');
            await words.fill('Have a look at it.');
            await form().getByRole('button', { name: 'Draft view' }).click();
            await ship();
            await visits();
            await page.locator('[data-shell-calls]').click();
            await page.waitForLoadState('load');
            strict_1.default.match((await names())[0], /Have a look at it\./u);
            await setUp('Jobs');
            await page
                .getByRole('link', {
                name: 'Change the view Done, for the technician',
            })
                .click();
            await form().waitFor();
            await form()
                .getByLabel(/^Tell that person about each/u)
                .fill('');
            await form().getByRole('button', { name: 'Draft view' }).click();
            await ship();
            await visits();
            strict_1.default.equal(await page.locator('[data-shell-calls]').count(), 0);
        });
        void o;
    }
    finally {
        await close();
        await app.close();
        await w.close();
    }
});
