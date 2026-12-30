"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-859 (estimate 240 s)
/**
 * EXCEL-IN-1 by clicking, once: an owner says in Customize that the rows of a
 * file are the lines of a voyage; a workbook is brought in, its sheet chosen,
 * all of it read, one yes; it is saved, and one press takes it back.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_fs_1 = require("node:fs");
const node_test_1 = __importDefault(require("node:test"));
const test_1 = require("@playwright/test");
const file_jobs_world_js_1 = require("../helpers/file-jobs-world.js");
const owner_clicks_js_1 = require("../helpers/owner-clicks.js");
const workbook_js_1 = require("../helpers/workbook.js");
const FILE = (0, workbook_js_1.workbook)([
    { name: 'Read me', rows: [['Voyages of May'], ['Two sheets']] },
    {
        name: 'Voyages',
        rows: [
            ['Number', 'Captain', 'Harbour', 'Fee'],
            ['V-1', 'Ada Example', 'Northpoint', { n: '12.5' }],
            ['V-1', null, 'Southend', { n: '7.5' }],
            ['V-2', 'Bo Example', 'Eastbay', { e: '#N/A' }],
            ['V-3', 'Cy Example', 'Westpier', { n: '20' }],
        ],
    },
]);
(0, node_test_1.default)('an owner sets it up, and a workbook of voyages goes in and comes out, by clicking', { timeout: 900_000 }, async () => {
    await (0, file_jobs_world_js_1.withFileJobs)(async (w) => {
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
            const press = (name) => page
                .getByRole('button', {
                name,
                ...(typeof name === 'string' && { exact: true }),
            })
                .click();
            page.setDefaultTimeout(15_000);
            await page.goto(`${w.f.app.baseUrl}/?customize`);
            const form = page
                .locator('form')
                .filter({ hasText: 'Records from a file' });
            await form
                .getByLabel('On')
                .selectOption({ label: 'Voyage: its list takes a file of records' });
            await form.getByRole('button', { name: 'Continue' }).click();
            const same = page.getByRole('group', {
                name: 'A row is the same as a record that is there when these agree',
            });
            await same.getByLabel('Number', { exact: true }).check();
            await page
                .getByLabel('Rows that are the same are one record, and each of them is one')
                .selectOption({ index: 1 });
            page.setDefaultTimeout(owner_clicks_js_1.COMPILE_WAIT);
            await press('Draft change');
            await (0, test_1.expect)(main).toContainText('It comes in with all its lines or not at all.');
            // Approving checks the whole release: minutes on a small machine.
            page.setDefaultTimeout(4 * owner_clicks_js_1.COMPILE_WAIT);
            await press('Approve');
            await press('Activate now');
            await (0, test_1.expect)(main).toContainText('The change is live');
            page.setDefaultTimeout(30_000);
            await page.goto(w.f.app.baseUrl + w.listPath('custom_voyage'));
            await page.getByRole('link', { name: 'Import from a file' }).click();
            await page.getByLabel('Excel or CSV file').setInputFiles({
                name: 'voyages.xlsx',
                mimeType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
                buffer: FILE,
            });
            await press('Read the file');
            await page.getByLabel('Sheet').selectOption({ label: 'Voyages' });
            await press('Read this sheet');
            await (0, test_1.expect)(main).toContainText('Northpoint');
            await page.getByLabel('Currency of Fee').selectOption('CAD');
            await press('Check the file');
            const again = page.getByRole('link', { name: 'Look again' });
            for (let times = 0; times < 20 && (await again.count()); times++)
                await again.click();
            await (0, test_1.expect)(main).toContainText('2 records with 3 lines');
            await (0, test_1.expect)(main).toContainText('Read from the sheet “Voyages”');
            await (0, test_1.expect)(main).toContainText('Fee: The spreadsheet shows an error here (#N/A).');
            await (0, test_1.expect)(main).toContainText('40.00 CAD');
            const [download] = await Promise.all([
                page.waitForEvent('download'),
                page
                    .getByRole('link', { name: 'Get the row that is not saved' })
                    .click(),
            ]);
            strict_1.default.equal(download.suggestedFilename(), 'voyages - to correct.csv');
            strict_1.default.match((0, node_fs_1.readFileSync)(await download.path(), 'utf8'), /"V-2","Bo Example","Eastbay","#N\/A","Fee: The spreadsheet/u);
            strict_1.default.equal((await w.live(file_jobs_world_js_1.VOYAGE)).length, 0);
            await press('Add 2 records');
            for (let times = 0; times < 20 && (await again.count()); times++)
                await again.click();
            await (0, test_1.expect)(main).toContainText('Saved: 2. Not saved: 1.');
            strict_1.default.deepEqual([(await w.live(file_jobs_world_js_1.VOYAGE)).length, (await w.live(file_jobs_world_js_1.STOPS)).length], [2, 3]);
            await page.getByRole('link', { name: 'Open the list' }).click();
            await page.getByRole('link', { name: 'V-1' }).first().click();
            await (0, test_1.expect)(page.locator('[data-known="northstar.origin:source.file"]')).toContainText('From “voyages.xlsx”, row 2');
            await page.goto(w.f.app.baseUrl + w.importPath('custom_voyage'));
            await press('Take this import back');
            await (0, test_1.expect)(main).toContainText('it no longer shows in lists, is kept, and can be brought back');
            await press('Take back 2 records');
            for (let times = 0; times < 20 && (await again.count()); times++)
                await again.click();
            await (0, test_1.expect)(main).toContainText('Taken back: 2. Stay: 0.');
            strict_1.default.deepEqual([(await w.live(file_jobs_world_js_1.VOYAGE)).length, (await w.live(file_jobs_world_js_1.STOPS)).length], [0, 0]);
        }
        finally {
            await browser.close();
        }
    }, (0, file_jobs_world_js_1.jobRelease)([]));
});
