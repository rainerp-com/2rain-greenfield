"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-873 (estimate 90 s)
/**
 * BOOKS-IN-1: two exports pasted one under the other, and both hold the same
 * entry. Nobody but the person can say whether its rows are one entry or were
 * written twice, so they are asked, and without an answer it stays out.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importDefault(require("node:test"));
const books_in_world_js_1 = require("../helpers/books-in-world.js");
const monthly_books_world_js_1 = require("../helpers/monthly-books-world.js");
const workbook_js_1 = require("../helpers/workbook.js");
(0, node_test_1.default)('an entry that stands twice in one file is asked about', async (t) => {
    await (0, books_in_world_js_1.withBooksIn)('books-in-twice', [(0, books_in_world_js_1.entriesPage)()], async (w) => {
        const day = (0, monthly_books_world_js_1.firstOf)(-1);
        const both = (n, memo, amount) => [
            [n, day, memo, '6000', amount, ''],
            [n, day, memo, '1010', '', amount],
        ];
        const file = (0, workbook_js_1.workbook)([
            {
                name: 'Journal',
                rows: [
                    ['Entry number', 'Date', 'Memo', 'Account', 'Debit', 'Credit'],
                    ...both('17', 'Rent', '350.00'),
                    // Its rows stand apart and belong together: 100.00 and 40.00.
                    ['18', day, 'Split', '6000', '100.00', ''],
                    ...both('19', 'Alone', '7.00'),
                    ['18', day, 'Split', '6100', '40.00', ''],
                    ['18', day, 'Split', '1010', '', '140.00'],
                    // Two equal lines in one entry can be right.
                    ['20', day, 'Halves', '6000', '50.00', ''],
                    ['20', day, 'Halves', '6000', '50.00', ''],
                    ['20', day, 'Halves', '1010', '', '100.00'],
                    ...both('17', 'Rent', '350.00'),
                ],
            },
        ]);
        const cad = (html) => Object.fromEntries([...html.matchAll(/name="(currency-\d+)"/gu)].map(([, name]) => [
            name,
            'CAD',
        ]));
        const asked = async () => {
            const read = await w.upload(books_in_world_js_1.JOURNAL, file, 'both.xlsx');
            return w.settle(books_in_world_js_1.JOURNAL, await w.postForm(books_in_world_js_1.JOURNAL, {
                ...w.columnsOf(read.html),
                ...cad(read.html),
            }));
        };
        const answered = async (more) => {
            const page = await asked();
            return w.settle(books_in_world_js_1.JOURNAL, await w.postForm(books_in_world_js_1.JOURNAL, {
                ...w.columnsOf(page.html),
                ...cad(page.html),
                ...more,
            }));
        };
        await t.test('it is named with its rows before anything is checked', async () => {
            const page = await asked();
            const text = (0, books_in_world_js_1.words)(page.html);
            strict_1.default.match(page.html, /data-import-apart/u, 'nobody was asked');
            strict_1.default.match(text, /3 records may be there twice/u);
            strict_1.default.match(text, /17, \S+ 2, 3, 12, 13 Some rows are the same/u);
            strict_1.default.match(text, /18, \S+ 4, 7, 8 The rows stand apart/u);
            strict_1.default.match(text, /20, \S+ 9, 10, 11 Some rows are the same/u);
            strict_1.default.equal(await w.entryCount(), 0);
        });
        await t.test('without an answer they stay out, and are named', async () => {
            const page = await answered({});
            const text = (0, books_in_world_js_1.words)(page.html);
            strict_1.default.match(text, /New 1 record with 2 lines/u);
            strict_1.default.match(text, /Rows 2, 3, 12, 13 have the same Entry number and Date and some of them are the same\. Nobody said whether they are one record or it was written twice, so it stays out/u);
            strict_1.default.match(text, /Rows 4, 7, 8 have the same .+? do not stand together/u);
        });
        await t.test('rows that count as one record are said', async () => {
            const page = await answered({ 'joined-2': 'one' });
            const text = (0, books_in_world_js_1.words)(page.html);
            strict_1.default.match(text, /Rows 2, 3, 12 and 13 count as one record\./u, 'the page does not say which rows were joined');
            // Entry 17 is 700.00 so, and Alone 7.00.
            strict_1.default.match(text, /Debit 707\.00 CAD Credit 707\.00 CAD/u);
        });
        await t.test('an answer is for the records that were asked about', async () => {
            const page = await asked();
            const said = { ...w.columnsOf(page.html), ...cad(page.html) };
            const [first, account] = ['column-1', 'column-4'].map((at) => said[at]);
            // The account names the entry now, so other rows belong together.
            const now = await w.settle(books_in_world_js_1.JOURNAL, await w.postForm(books_in_world_js_1.JOURNAL, {
                ...said,
                joined: 'one',
                'column-1': account,
                'column-4': first,
                // It differs within an account, and would be a fault of its own.
                'column-3': 'ignore',
            }));
            strict_1.default.match(now.html, /data-import-apart/u, 'an answer about other records was taken for these');
            strict_1.default.match((0, books_in_world_js_1.words)(now.html), /1010, \S+ 3, 6, 8, 11, 13/u);
        });
        await t.test('one answer for all, and another for two of them', async () => {
            const page = await answered({
                joined: 'twice',
                'joined-4': 'one',
                'joined-9': 'one',
            });
            const text = (0, books_in_world_js_1.words)(page.html);
            strict_1.default.match(text, /New 4 records with 10 lines/u);
            strict_1.default.match(text, /Debit 597\.00 CAD Credit 597\.00 CAD/u);
            strict_1.default.match(text, /row 12, the same as row 2; row 13, the same as row 3/u);
            const done = await w.settle(books_in_world_js_1.JOURNAL, await w.pressJob(books_in_world_js_1.JOURNAL, page, 'begin'));
            strict_1.default.match((0, books_in_world_js_1.words)(done.html), /Saved: 4\./u);
            strict_1.default.deepEqual(await w.balances(), { '1010': '-59700', '6000': '55700', '6100': '4000' }, 'the entry that stands twice was posted with double the amount');
            strict_1.default.equal(await w.entryCount(), 4);
        });
        await t.test('the same file again brings nothing, whatever is said', async () => {
            const page = await answered({
                joined: 'twice',
                'joined-4': 'one',
                'joined-9': 'one',
            });
            strict_1.default.match((0, books_in_world_js_1.words)(page.html), /In already, not added again 4 records/u);
            // Another word about the same rows makes no second entry of it either.
            const other = (0, books_in_world_js_1.words)((await answered({ joined: 'one' })).html);
            strict_1.default.match(other, /New 0 records/u);
            strict_1.default.match(other, /This was made already, from other values/u);
            strict_1.default.equal(await w.entryCount(), 4);
        });
    });
});
