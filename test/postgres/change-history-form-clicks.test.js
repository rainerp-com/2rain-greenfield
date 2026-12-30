"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-423 (estimate 180 s)
/**
 * HISTORY-1, the Customize form clicked in a real browser: an owner asks for
 * the list on a type that has none, approves it and makes it live, and the
 * page of a record made before that shows who made it.
 */
require("../helpers/use-orders-design.js");
const node_fs_1 = require("node:fs");
const node_test_1 = __importDefault(require("node:test"));
const test_1 = require("@playwright/test");
const change_history_fixture_js_1 = require("../helpers/change-history-fixture.js");
const change_history_world_js_1 = require("../helpers/change-history-world.js");
const owner_clicks_js_1 = require("../helpers/owner-clicks.js");
(0, node_test_1.default)('an owner puts the list on a page through the Customize form, by clicking', { timeout: 900_000 }, async () => {
    await (0, change_history_world_js_1.withHistoryWorld)(async (w) => {
        const plain = await w.add('custom_plain', { name: 'Made before' });
        const browser = await test_1.chromium.launch((0, node_fs_1.existsSync)(test_1.chromium.executablePath()) ? {} : { channel: 'chrome' });
        try {
            const context = await browser.newContext();
            await context.addCookies([
                {
                    name: 'northstar-demo-actor',
                    value: 'manager',
                    url: w.f.app.baseUrl,
                },
            ]);
            const page = await context.newPage();
            page.setDefaultTimeout(15_000);
            const record = async () => {
                await page.goto(`${w.f.app.baseUrl}/?surface=${encodeURIComponent(`${change_history_fixture_js_1.NS}:surface.custom_plain_list`)}`);
                await page
                    .locator(`[data-record-id="${plain.recordId}"] a`)
                    .first()
                    .click();
                await (0, test_1.expect)(page.locator('main')).toContainText('Made before');
            };
            await record();
            await (0, test_1.expect)(page.locator('[data-known="northstar.history:source.changes"]')).toHaveCount(0);
            await page.goto(`${w.f.app.baseUrl}/?customize`);
            const form = page
                .locator('form')
                .filter({ hasText: 'Changes on the page' });
            await form
                .getByLabel('On')
                .selectOption({ label: 'Plain: list its changes on its page' });
            await form.getByRole('button', { name: 'Continue' }).click();
            page.setDefaultTimeout(owner_clicks_js_1.COMPILE_WAIT);
            await page.getByRole('button', { name: 'Draft change' }).click();
            await (0, test_1.expect)(page.locator('main')).toContainText('The page of “Plain” lists its changes: who changed what, when');
            await (0, test_1.expect)(page.locator('main')).toContainText('somebody the reader shares no company with is not named');
            // Approving checks the whole release: minutes on a small machine.
            page.setDefaultTimeout(4 * owner_clicks_js_1.COMPILE_WAIT);
            await page.getByRole('button', { name: 'Approve' }).click();
            await page.getByRole('button', { name: 'Activate now' }).click();
            await (0, test_1.expect)(page.locator('main')).toContainText('The change is live');
            page.setDefaultTimeout(15_000);
            await record();
            const panel = page.locator('[data-known="northstar.history:source.changes"]');
            await (0, test_1.expect)(panel).toContainText(change_history_world_js_1.PEOPLE.buyer);
            await (0, test_1.expect)(panel).toContainText('Created');
        }
        finally {
            await browser.close();
        }
    }, (0, change_history_fixture_js_1.historyRelease)([...(0, change_history_fixture_js_1.orderTypes)(), (0, change_history_fixture_js_1.shows)(change_history_fixture_js_1.ORDER)]));
});
