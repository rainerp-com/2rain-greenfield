"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-819 (estimate 180 s)
/**
 * IMPORT-FILE-1, clicked in a real browser: an owner lets a list take a file
 * through the Customize form, brings a file in, saves the good row, gets the
 * wrong one back as a file, and takes the import back.
 */
require("../helpers/use-orders-design.js");
const strict_1 = __importDefault(require("node:assert/strict"));
const node_fs_1 = require("node:fs");
const node_test_1 = __importDefault(require("node:test"));
const test_1 = require("@playwright/test");
const change_history_world_js_1 = require("../helpers/change-history-world.js");
const file_import_world_js_1 = require("../helpers/file-import-world.js");
const owner_clicks_js_1 = require("../helpers/owner-clicks.js");
const FILE = [
    'Code,Name,Bought on,Price,Supplier',
    'P-1,Yard pump,2026-01-05,120.50,',
    'P-2,,2026-01-06,80.00,',
    '',
].join('\r\n');
(0, node_test_1.default)('an owner lets a list take a file, brings one in and takes it back, by clicking', { timeout: 900_000 }, async () => {
    await (0, file_import_world_js_1.withShop)(async (w) => {
        const browser = await test_1.chromium.launch((0, node_fs_1.existsSync)(test_1.chromium.executablePath()) ? {} : { channel: 'chrome' });
        try {
            const context = await browser.newContext({ acceptDownloads: true });
            await context.addCookies([
                {
                    name: 'northstar-demo-actor',
                    value: 'manager',
                    url: w.f.app.baseUrl,
                },
            ]);
            const page = await context.newPage();
            const main = page.locator('main');
            const press = (name) => page.getByRole('button', { name, exact: true }).click();
            page.setDefaultTimeout(15_000);
            await page.goto(w.f.app.baseUrl + w.listPath('custom_pump'));
            await (0, test_1.expect)(main).toContainText('New');
            await (0, test_1.expect)(page.getByText('Import from a file')).toHaveCount(0);
            await page.goto(`${w.f.app.baseUrl}/?customize`);
            const form = page
                .locator('form')
                .filter({ hasText: 'Records from a file' });
            await form
                .getByLabel('On')
                .selectOption({ label: 'Pump: its list takes a file of records' });
            await form.getByRole('button', { name: 'Continue' }).click();
            page.setDefaultTimeout(owner_clicks_js_1.COMPILE_WAIT);
            await press('Draft change');
            await (0, test_1.expect)(main).toContainText('The list of “Pump” takes a file of records');
            // Approving checks the whole release: minutes on a small machine.
            page.setDefaultTimeout(4 * owner_clicks_js_1.COMPILE_WAIT);
            await press('Approve');
            await press('Activate now');
            await (0, test_1.expect)(main).toContainText('The change is live');
            page.setDefaultTimeout(15_000);
            await page.goto(w.f.app.baseUrl + w.listPath('custom_pump'));
            await page.getByRole('link', { name: 'Import from a file' }).click();
            await page.getByLabel('CSV file').setInputFiles({
                name: 'old pumps.csv',
                mimeType: 'text/csv',
                buffer: Buffer.from(FILE),
            });
            await press('Read the file');
            await press('Check the file');
            await (0, test_1.expect)(main).toContainText('Say in which currency the amounts of "Price" are');
            await page.getByLabel('Currency of Price').selectOption('CAD');
            await press('Check the file');
            await (0, test_1.expect)(main).toContainText('1 of 2 rows are good');
            await (0, test_1.expect)(main).toContainText('This value is required.');
            const [download] = await Promise.all([
                page.waitForEvent('download'),
                page
                    .getByRole('link', { name: 'Get the row that is not saved' })
                    .click(),
            ]);
            strict_1.default.equal(download.suggestedFilename(), 'old pumps - to correct.csv');
            strict_1.default.match((0, node_fs_1.readFileSync)(await download.path(), 'utf8'), /"P-2","","2026-01-06","80\.00","","Name: This value is required\."/u);
            await page
                .getByRole('button', { name: /^Save the 1 good row/u })
                .click();
            await (0, test_1.expect)(main).toContainText('Added 1 record');
            await page.getByRole('link', { name: 'Open the list' }).click();
            await page.locator('[data-record-id] a').first().click();
            await (0, test_1.expect)(page.locator('[data-known="northstar.origin:source.file"]')).toContainText(`From “old pumps.csv”, row 2, by ${change_history_world_js_1.PEOPLE.manager}`);
            await page.goto(w.f.app.baseUrl + w.importPath('custom_pump'));
            await press('Take this import back');
            await (0, test_1.expect)(main).toContainText('Taken back: 1 record archived');
            strict_1.default.equal((await w.live('northstar.app:entity.custom_pump')).length, 0);
        }
        finally {
            await browser.close();
        }
    }, (0, file_import_world_js_1.shopRelease)([]));
});
