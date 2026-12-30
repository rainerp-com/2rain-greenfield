"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-685 (estimate 330 s)
/**
 * STARTER-2: who may use the starter on the Customize page, and a step that is
 * sent twice, on a company nothing is entered in.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importDefault(require("node:test"));
const index_js_1 = require("../../packages/domain/src/starters/index.js");
const starter_complete_clicks_js_1 = require("../helpers/starter-complete-clicks.js");
const starter_counter_js_1 = require("../helpers/starter-counter.js");
const starter_published_js_1 = require("../helpers/starter-published.js");
const starter_world_js_1 = require("../helpers/starter-world.js");
(0, node_test_1.default)('every starter of the file stands on the page, and a step that is undone leaves the others', async () => {
    await (0, starter_world_js_1.withStarterWorld)('starter-undone', async ({ app, person, server }) => {
        // Orders take goods at their cost, so the company receives them first.
        await (0, starter_published_js_1.publishRounds)({ server }, [[0, 1]]);
        const { page } = await person('manager');
        const address = `${app.baseUrl}/?customize`;
        await page.goto(address);
        strict_1.default.deepEqual(await page
            .locator('[data-starter="page"]')
            .evaluateAll((all) => all.map((one) => one.getAttribute('data-starter-id'))), ['distribution', 'counter']);
        const live = async (starter, step) => {
            await page.goto(address);
            const form = (0, starter_complete_clicks_js_1.starterForm)(page, starter);
            for (const box of await form.locator('input[type="checkbox"]').all())
                await box.setChecked((await box.getAttribute('name')) === `step:${step}`);
            for (const name of ['Review these steps', 'Approve', 'Activate now']) {
                const button = (name === 'Review these steps' ? form : page.locator('main')).getByRole('button', { name, exact: true });
                await button.first().click({ timeout: 240_000 });
                await page.waitForLoadState('load');
            }
            strict_1.default.match(await (0, starter_complete_clicks_js_1.said)(page), /The change is live/u);
            await page.goto(address);
        };
        // The second starter's own step goes live; the first says nothing of it.
        await live('counter', 'sales-orders');
        const own = await (0, starter_complete_clicks_js_1.shownSteps)(page, 'counter');
        strict_1.default.equal(own['sales-orders'], 'live');
        strict_1.default.equal(own['customer-returns'], 'open');
        strict_1.default.equal((await (0, starter_complete_clicks_js_1.shownSteps)(page))['sales-orders'], 'open');
        await live('counter', 'customer-returns');
        strict_1.default.equal((await (0, starter_complete_clicks_js_1.shownSteps)(page, 'counter'))['customer-returns'], 'live');
        await page
            .getByRole('button', { name: 'Roll back the latest change' })
            .click({ timeout: 240_000 });
        await page.waitForLoadState('load');
        await page.goto(address);
        const undone = await (0, starter_complete_clicks_js_1.shownSteps)(page, 'counter');
        // Its change stands under Changes, where it can be switched on again.
        strict_1.default.equal(undone['customer-returns'], 'saved');
        strict_1.default.match(await (0, starter_complete_clicks_js_1.said)(page), /Customers bring part of it back: Not live: its change stands under Changes on this page\./u);
        strict_1.default.equal(undone['sales-orders'], 'live');
        strict_1.default.equal(undone['credit-notes'], 'open');
    }, undefined, [index_js_1.DISTRIBUTION_STARTER, starter_counter_js_1.COUNTER]);
});
(0, node_test_1.default)('a starter step sent twice is one change, and nobody without the right to customize sees or sends one', async () => {
    await (0, starter_world_js_1.withStarterWorld)('starter-rights', async ({ app, person, pool }) => {
        const { page } = await person('manager');
        const address = `${app.baseUrl}/?customize`;
        const patches = async () => (await pool.query('SELECT count(*)::text AS n FROM platform.customization_patches')).rows[0].n;
        const post = (form) => page.request.post(address, {
            form: { action: 'starter', starter: 'distribution', ...form },
            headers: { origin: app.baseUrl },
            timeout: 120_000,
        });
        await page.goto(address);
        await (0, starter_complete_clicks_js_1.starterForm)(page)
            .getByRole('button', { name: 'Review these steps' })
            .click({ timeout: 120_000 });
        await page.waitForLoadState('load');
        strict_1.default.match(await (0, starter_complete_clicks_js_1.said)(page), /This change is one step of the starter app/u);
        strict_1.default.equal(await patches(), '1');
        // The page offers it no more; the same step posted again is that change.
        await page.goto(address);
        strict_1.default.equal((await (0, starter_complete_clicks_js_1.shownSteps)(page))['purchase-orders'], 'saved');
        const again = await post({
            'step:purchase-orders': 'yes',
            'name:purchase-orders': 'Purchase orders',
        });
        strict_1.default.equal(again.status(), 200);
        strict_1.default.equal(await patches(), '1', 'a step sent twice made two changes');
        // A step that leans on another is refused, whoever posts it.
        const early = await post({ 'step:hold-stock': 'yes' });
        strict_1.default.equal(early.status(), 422);
        strict_1.default.match(await early.text(), /Not open yet\. Opens once/u);
        const taken = await pool.query(`UPDATE platform.current_policy_permission_grants SET revoked_at=now()
        WHERE permission_id='northstar.runtime:permission.customize_author' AND revoked_at IS NULL`);
        strict_1.default.ok(taken.rowCount, 'nobody held the right');
        await page.goto(address);
        strict_1.default.equal(await page.locator('[data-starter]').count(), 0, 'the starter stands there without the right');
        const direct = await post({
            'step:sales-orders': 'yes',
            'name:sales-orders': 'Sales orders',
            'second:sales-orders': 'Customer invoices',
            'prefix:sales-orders': 'INV',
        });
        strict_1.default.equal(direct.status(), 422);
        strict_1.default.match(await direct.text(), /There is no starter app here for you\./u);
        strict_1.default.equal(await patches(), '1');
    });
});
