"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-589 (estimate 100 s)
/**
 * BATCH-254 (NARROW-SCREENS-1 with batch 253's charge preview): the charges a
 * Task is about to draft are read before Confirm. On a phone and on a small
 * tablet every amount is on the screen beside its own name. The agreement and
 * its fee note are a test case only (rule 17).
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importDefault(require("node:test"));
const test_1 = require("@playwright/test");
const measure_narrow_js_1 = require("../../apps/web/test/browser/measure-narrow.js");
const agent_world_js_1 = require("../agent/agent-world.js");
const billing_drafts_world_js_1 = require("../helpers/billing-drafts-world.js");
const charge_so_far_reads_js_1 = require("../helpers/charge-so-far-reads.js");
const NS = 'northstar.app:';
(0, node_test_1.default)('the charges about to be drafted are readable on a phone and a small tablet', { timeout: 400_000 }, async () => {
    await (0, billing_drafts_world_js_1.withBillingDraftsWorld)('narrow-screens-charges', { fees: { rates: { cleaning: '25' } } }, { daily: '30' }, async (w) => {
        const pages = await (0, charge_so_far_reads_js_1.chargePages)(w);
        const browser = await test_1.chromium.launch({ channel: 'chrome' });
        const findings = [];
        try {
            for (const [walk, device] of measure_narrow_js_1.NARROW_DEVICES.entries()) {
                const { hire } = await w.service(`Charged ${String(walk)}`);
                const context = await browser.newContext(device);
                await context.addCookies([
                    {
                        name: 'northstar-demo-actor',
                        value: 'manager',
                        url: pages.baseUrl,
                    },
                ]);
                const page = await context.newPage();
                page.setDefaultTimeout(30_000);
                const see = (0, measure_narrow_js_1.narrowObserver)(page, findings);
                const url = new URL(pages.baseUrl);
                url.searchParams.set('surface', `${NS}surface.custom_agreement_detail`);
                url.searchParams.set('record', hire.recordId);
                url.searchParams.set(`${NS}parameter.custom_agreement_get_legal_entity_scope`, agent_world_js_1.COMPANY);
                await page.goto(url.href);
                const button = (name) => page
                    .getByRole('button', { name })
                    .or(page.getByRole('link', { name }))
                    .filter({ visible: true })
                    .first();
                const opener = button(/^Generate charges$/u);
                if (!(await opener.isVisible()))
                    await page
                        .getByLabel('More record actions', { exact: true })
                        .tap();
                await opener.tap();
                const preview = page.locator('[data-task-step-preview]');
                const review = button(/^Review\b/u);
                await (0, test_1.expect)(async () => {
                    if (await preview.isVisible())
                        return;
                    await review.tap({ timeout: 1_000 });
                    await (0, test_1.expect)(preview).toBeVisible();
                }).toPass({ timeout: 20_000 });
                await see('charges, before Confirm');
                const amounts = preview.locator('td[data-column-label="Amount"]');
                strict_1.default.ok((await amounts.count()) > 0, 'no charge to look at');
                for (const amount of await amounts.all()) {
                    await amount.scrollIntoViewIfNeeded();
                    await (0, test_1.expect)(amount).toBeInViewport({ ratio: 1 });
                    // Its name is drawn in front of it, so the figure is not bare.
                    strict_1.default.equal(await amount.evaluate((cell) => getComputedStyle(cell, '::before').content), '"Amount"', 'an amount about to be drafted has no name beside it');
                }
                await context.close();
            }
        }
        finally {
            await browser.close();
            await pages.close();
        }
        strict_1.default.deepEqual(findings, []);
    });
});
