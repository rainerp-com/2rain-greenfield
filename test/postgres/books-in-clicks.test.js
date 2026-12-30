"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-867 (estimate 200 s)
/**
 * BOOKS-IN-1 by clicking: a company whose journals take no list adds the page in
 * Customize as it is offered, brings a workbook of entries in, posts it, takes it
 * back, and takes the page off again.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_fs_1 = require("node:fs");
const node_test_1 = __importDefault(require("node:test"));
const test_1 = require("@playwright/test");
const books_in_world_js_1 = require("../helpers/books-in-world.js");
const monthly_books_world_js_1 = require("../helpers/monthly-books-world.js");
const owner_clicks_js_1 = require("../helpers/owner-clicks.js");
const workbook_js_1 = require("../helpers/workbook.js");
(0, node_test_1.default)('entries from a file are set up, posted, taken back and taken off by clicking', { timeout: 900_000 }, async () => {
    await (0, books_in_world_js_1.withBooksIn)('books-in-clicks', [], async (w) => {
        const browser = await test_1.chromium.launch((0, node_fs_1.existsSync)(test_1.chromium.executablePath()) ? {} : { channel: 'chrome' });
        try {
            const base = w.app.baseUrl;
            const context = await browser.newContext();
            await context.addCookies([
                { name: 'northstar-demo-actor', value: 'manager', url: base },
            ]);
            const page = await context.newPage();
            const main = page.locator('main');
            const press = (name) => page.getByRole('button', { name, exact: true }).click();
            page.setDefaultTimeout(15_000);
            // Without the page the list offers nothing of it.
            await page.goto(w.listUrl(books_in_world_js_1.JOURNAL));
            await (0, test_1.expect)(main).toBeVisible();
            strict_1.default.equal(await page.getByText('Entries from a file').count(), 0);
            const setUp = async (label) => {
                await page.goto(`${base}/?customize`);
                const form = page
                    .locator('form')
                    .filter({ hasText: 'Records from a file' });
                await form.getByLabel('On').selectOption({ label });
                page.setDefaultTimeout(owner_clicks_js_1.COMPILE_WAIT);
                await form.getByRole('button', { name: 'Continue' }).click();
            };
            const publish = async (says) => {
                await press('Draft change');
                await (0, test_1.expect)(main).toContainText(says);
                page.setDefaultTimeout(4 * owner_clicks_js_1.COMPILE_WAIT);
                await press('Approve');
                await press('Activate now');
                await (0, test_1.expect)(main).toContainText('The change is live');
                page.setDefaultTimeout(30_000);
            };
            await setUp('Journal draft: its list takes a file of records, and each does “Post it with its lines”');
            await publish('Then each record does “Post it with its lines”');
            await page.goto(w.listUrl(books_in_world_js_1.JOURNAL));
            await page.getByRole('link', { name: 'Entries from a file' }).click();
            await (0, test_1.expect)(main).toContainText('posted to the books');
            await page.getByLabel('Excel or CSV file').setInputFiles({
                name: 'may.xlsx',
                mimeType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
                buffer: (0, workbook_js_1.workbook)([
                    {
                        name: 'Journal',
                        rows: [
                            ['Entry number', 'Date', 'Memo', 'Account', 'Dr', 'Cr'],
                            ['1', (0, monthly_books_world_js_1.firstOf)(-1), 'Rent', '6000', '350.00', ''],
                            ['1', (0, monthly_books_world_js_1.firstOf)(-1), 'Rent', '1010', '', '350.00'],
                            ['2', (0, monthly_books_world_js_1.firstOf)(-1), 'Uneven', '6000', '10.00', ''],
                            ['2', (0, monthly_books_world_js_1.firstOf)(-1), 'Uneven', '1010', '', '9.00'],
                        ],
                    },
                ]),
            });
            await press('Read the file');
            // The words of the list are its own: a person says which is which.
            await page.locator('#column-5').selectOption({ label: 'Debit' });
            await page.locator('#column-6').selectOption({ label: 'Credit' });
            await page.getByLabel('Currency of Dr').selectOption('CAD');
            await page.getByLabel('Currency of Cr').selectOption('CAD');
            await press('Check the file');
            const again = page.getByRole('link', { name: 'Look again' });
            const settled = async () => {
                for (let times = 0; times < 20 && (await again.count()); times++)
                    await again.click();
            };
            await settled();
            await (0, test_1.expect)(main).toContainText('1 record with 2 lines');
            await (0, test_1.expect)(main).toContainText('1.00 CAD of credit is missing');
            await (0, test_1.expect)(main).toContainText('Debit350.00 CAD');
            strict_1.default.equal(await w.entryCount(), 0);
            await press('Post: add 1 record');
            await settled();
            await (0, test_1.expect)(main).toContainText('Saved: 1. Not saved: 1.');
            strict_1.default.deepEqual(await w.balances(), {
                '1010': '-35000',
                '6000': '35000',
            });
            await press('Take this import back');
            await (0, test_1.expect)(main).toContainText('The exact opposite of each is posted');
            await press('Take back 1 record');
            await settled();
            await (0, test_1.expect)(main).toContainText('Taken back: 1. Stay: 0.');
            strict_1.default.deepEqual(await w.balances(), { '1010': '0', '6000': '0' });
            strict_1.default.equal(await w.entryCount(), 2);
            await setUp('Journal draft: its list no longer takes a file (“Entries from a file”)');
            await publish('no longer takes a file of records');
            await page.goto(w.listUrl(books_in_world_js_1.JOURNAL));
            await (0, test_1.expect)(main).toBeVisible();
            strict_1.default.equal(await page.getByText('Entries from a file').count(), 0);
            strict_1.default.equal(await w.entryCount(), 2, 'its entries went with the page');
        }
        finally {
            await browser.close();
        }
    });
});
