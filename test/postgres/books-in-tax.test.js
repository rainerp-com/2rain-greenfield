"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-876 (estimate 60 s)
/**
 * BOOKS-IN-1: a list of entries for journals whose lines have a place for the
 * sales tax they are about. What names its tax is posted under it, and what does
 * not is told by its row, before the yes. Taxes and amounts are invented.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importDefault(require("node:test"));
const agent_world_js_1 = require("../agent/agent-world.js");
const books_in_world_js_1 = require("../helpers/books-in-world.js");
const monthly_books_world_js_1 = require("../helpers/monthly-books-world.js");
const supplier_tax_world_js_1 = require("../helpers/supplier-tax-world.js");
const workbook_js_1 = require("../helpers/workbook.js");
const place = [{ kind: 'declareJournalTax', entity: monthly_books_world_js_1.DRAFT }];
const [TAX, USE] = ['tax', 'tax_use'].map((name) => `${monthly_books_world_js_1.NS}:field.custom_bookkeeping_draft_line_${name}`);
(0, node_test_1.default)('a list whose rows name the sales tax they are about', async () => {
    await (0, books_in_world_js_1.withBooksIn)('books-in-tax', [...place, (0, books_in_world_js_1.entriesPage)(place, {}, [TAX, USE])], async (w) => {
        const taxes = await (0, supplier_tax_world_js_1.supplierTaxes)(w.pool, [
            w.tenantId,
            w.environmentId,
            agent_world_js_1.COMPANY,
        ]);
        await taxes.account('2300', [supplier_tax_world_js_1.TAX_A], 'tax_payable');
        const day = (0, monthly_books_world_js_1.firstOf)(-1);
        const pay = (n, tax, use, amount = '12.00') => [
            [n, day, 'To the tax office', '2300', amount, '', tax, use],
            [n, day, 'To the tax office', '1010', '', amount, '', ''],
        ];
        const read = await w.upload(books_in_world_js_1.JOURNAL, (0, workbook_js_1.workbook)([
            {
                name: 'Journal',
                rows: [
                    [
                        'Entry number',
                        'Date',
                        'Memo',
                        'Account',
                        'Debit',
                        'Credit',
                        'Tax',
                        'Tax is',
                    ],
                    ...pay('1', 'Tax A', 'Payment'),
                    ...pay('2', '', ''),
                    ...pay('3', 'Tax Z', 'Payment'),
                    // A tax on an account that is none.
                    ['4', day, 'Rent', '6000', '5.00', '', 'Tax A', 'Payment'],
                    ['4', day, 'Rent', '1010', '', '5.00', '', ''],
                    ['5', day, 'Rent', '6000', '7.00', '', '', ''],
                    ['5', day, 'Rent', '1010', '', '7.00', '', ''],
                ],
            },
        ]), 'tax.xlsx');
        const page = await w.settle(books_in_world_js_1.JOURNAL, await w.postForm(books_in_world_js_1.JOURNAL, {
            ...w.columnsOf(read.html),
            ...Object.fromEntries([...read.html.matchAll(/name="(currency-\d+)"/gu)].map(([, name]) => [name, 'CAD'])),
        }));
        const text = (0, books_in_world_js_1.words)(page.html);
        strict_1.default.match(text, /New 2 records with 4 lines/u);
        strict_1.default.match(text, /Row 4: account 2300 is the account of a sales tax\. Say on this line which tax/u);
        strict_1.default.match(text, /Row 6: account 2300 is not the account of the tax this line names/u);
        strict_1.default.match(text, /Row 8: the line names a sales tax, and account 6000 is no tax account/u);
        const done = await w.settle(books_in_world_js_1.JOURNAL, await w.pressJob(books_in_world_js_1.JOURNAL, page, 'begin'));
        strict_1.default.match((0, books_in_world_js_1.words)(done.html), /Saved: 2\./u);
        strict_1.default.deepEqual(await w.balances(), {
            '1010': '-1900',
            '2300': '1200',
            '6000': '700',
        });
        // Under the tax it names, as one that is typed.
        strict_1.default.deepEqual(await w.asOwner("SELECT l.qualifier, l.side, l.amount::text AS amount FROM platform.ledger_lines l WHERE l.qualifier <> '' AND l.qualifier IS NOT NULL AND l.amount = 1200"), [{ qualifier: supplier_tax_world_js_1.TAX_A, side: 'D', amount: '1200' }]);
    });
});
