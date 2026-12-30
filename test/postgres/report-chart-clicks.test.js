"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-428 (estimate 180 s)
/**
 * BUDGET-CHARTS-1, clicked in a real browser: an owner adds a report with
 * bars to a type of their own, approves it, and reads chart and table, also
 * on a phone. A person who may not read a field of it sees neither.
 */
require("../helpers/use-orders-design.js");
const strict_1 = __importDefault(require("node:assert/strict"));
const node_fs_1 = require("node:fs");
const node_test_1 = __importDefault(require("node:test"));
const test_1 = require("@playwright/test");
const change_history_fixture_js_1 = require("../helpers/change-history-fixture.js");
const change_history_world_js_1 = require("../helpers/change-history-world.js");
const owner_clicks_js_1 = require("../helpers/owner-clicks.js");
const JOB = {
    kind: 'addRecordType',
    label: 'Job',
    companyOwnership: 'entityOwned',
    fields: [
        { label: 'Name', type: 'text', required: true },
        { label: 'Place', type: 'text', required: true },
        { label: 'Day', type: 'date' },
        { label: 'Value', type: 'money', currency: { kind: 'fixed', code: 'CAD' } },
    ],
};
(0, node_test_1.default)('a chart is chosen in Customize and stands beside its table', { timeout: 1_200_000 }, async () => {
    await (0, change_history_world_js_1.withHistoryWorld)(async (w) => {
        // Fourteen places: 1.10 to 14.10, together 106.40.
        for (let n = 1; n <= 14; n += 1)
            await w.add('custom_job', {
                name: `Job ${String(n)}`,
                place: `Place ${String(n).padStart(2, '0')}`,
                // February has no job: the line stops there.
                day: `2027-${n < 5 ? '01' : n < 10 ? '03' : '04'}-10`,
                value: `${String(n)}.1`,
            });
        const browser = await test_1.chromium.launch((0, node_fs_1.existsSync)(test_1.chromium.executablePath()) ? {} : { channel: 'chrome' });
        try {
            const { baseUrl } = w.f.app;
            const as = async (actor, width) => {
                const context = await browser.newContext({
                    viewport: { width, height: 844 },
                });
                await context.addCookies([
                    { name: 'northstar-demo-actor', value: actor, url: baseUrl },
                ]);
                const page = await context.newPage();
                page.setDefaultTimeout(20_000);
                return page;
            };
            const page = await as('manager', 1200);
            const list = `${change_history_fixture_js_1.NS}:surface.custom_job_list`;
            await page.goto(`${baseUrl}/?${new URLSearchParams({ customize: '', report: list }).toString()}`);
            await page.getByLabel('Report name').fill('Value by place');
            await page.getByLabel('Group 1').selectOption({ label: 'Place' });
            await page.getByRole('checkbox', { name: 'Sum Value' }).check();
            await page.getByLabel('Chart beside the table').selectOption('bars');
            await page
                .getByLabel('Of the measure')
                .selectOption({ label: 'Sum Value' });
            page.setDefaultTimeout(4 * owner_clicks_js_1.COMPILE_WAIT);
            await page.getByRole('button', { name: 'Draft report' }).click();
            await (0, test_1.expect)(page.locator('main')).toContainText('bars, the largest by name and the others as one');
            await page.getByRole('button', { name: 'Approve' }).click();
            await page.getByRole('button', { name: 'Activate now' }).click();
            await (0, test_1.expect)(page.locator('main')).toContainText('The change is live');
            page.setDefaultTimeout(20_000);
            await page.goto(`${baseUrl}/?surface=${encodeURIComponent(list)}`);
            await page.getByRole('link', { name: 'Value by place' }).click();
            const bars = page.locator('[data-chart-bar]');
            await (0, test_1.expect)(bars).toHaveCount(12);
            await (0, test_1.expect)(bars.first()).toContainText('place 14');
            await (0, test_1.expect)(bars.first()).toContainText('14.10');
            // 1.10 + 2.10 + 3.10
            await (0, test_1.expect)(bars.last()).toContainText('Other (3 groups)');
            await (0, test_1.expect)(bars.last()).toContainText('6.30');
            await (0, test_1.expect)(page.locator('.grouped-report-table')).toContainText('106.40');
            // The same report as a line over months, made by editing it.
            const barsUrl = page.url();
            await page.goto(`${baseUrl}/?${new URLSearchParams({ customize: '', report: list }).toString()}`);
            await page.getByLabel('Report name').fill('Value by month');
            await page
                .getByLabel('Group 1')
                .selectOption({ label: 'Day by month' });
            await page.getByRole('checkbox', { name: 'Sum Value' }).check();
            await page.getByLabel('Chart beside the table').selectOption('line');
            await page
                .getByLabel('Of the measure')
                .selectOption({ label: 'Sum Value' });
            page.setDefaultTimeout(4 * owner_clicks_js_1.COMPILE_WAIT);
            await page.getByRole('button', { name: 'Draft report' }).click();
            await page.getByRole('button', { name: 'Approve' }).click();
            await page.getByRole('button', { name: 'Activate now' }).click();
            await (0, test_1.expect)(page.locator('main')).toContainText('The change is live');
            page.setDefaultTimeout(20_000);
            await page.goto(`${baseUrl}/?surface=${encodeURIComponent(list)}`);
            await page.getByRole('link', { name: 'Value by month' }).click();
            await (0, test_1.expect)(page.locator('[data-chart-point]')).toHaveCount(3);
            await (0, test_1.expect)(page.locator('.report-chart polyline')).toHaveCount(1);
            await (0, test_1.expect)(page.locator('.report-chart')).toContainText('Where the line stops, there is nothing for that time.');
            await page.goto(barsUrl);
            const phone = await as('manager', 390);
            await phone.goto(page.url());
            await (0, test_1.expect)(phone.locator('[data-chart-bar]')).toHaveCount(12);
            strict_1.default.ok(await phone.evaluate(() => document.documentElement.scrollWidth <=
                document.documentElement.clientWidth), 'the page is wider than the phone');
            const give = await w.rolesFor('buyer');
            const other = await as('buyer', 1200);
            await give({ company: w.f.scope });
            await other.goto(page.url());
            await (0, test_1.expect)(other.locator('[data-chart-bar]')).toHaveCount(12);
            await give({
                company: w.f.scope,
                without: ['custom_report_field_custom_job_value'],
            });
            await other.goto(page.url());
            await (0, test_1.expect)(other.locator('main')).not.toContainText('14.10');
            await (0, test_1.expect)(other.locator('[data-report-chart]')).toHaveCount(0);
            await (0, test_1.expect)(other.locator('.grouped-report-table')).toHaveCount(0);
        }
        finally {
            await browser.close();
        }
    }, (0, change_history_fixture_js_1.historyRelease)([JOB]));
});
