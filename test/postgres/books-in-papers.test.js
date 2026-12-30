"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-865 (estimate 100 s)
/**
 * BOOKS-IN-1: the same block on a kind of paper a company made this morning,
 * which no line of the program names: lines from a list, each paper issued with
 * them, and voided when the list is taken back. Who may not post brings nothing
 * in, and a second company sees nothing.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importDefault(require("node:test"));
const agent_world_js_1 = require("../agent/agent-world.js");
const as_drafted_js_1 = require("../helpers/as-drafted.js");
const books_gaps_world_js_1 = require("../helpers/books-gaps-world.js");
const books_in_world_js_1 = require("../helpers/books-in-world.js");
const ledger_file_world_js_1 = require("../helpers/ledger-file-world.js");
const monthly_books_world_js_1 = require("../helpers/monthly-books-world.js");
const workbook_js_1 = require("../helpers/workbook.js");
const BILL = 'custom_office_bill';
const f = (name) => `${monthly_books_world_js_1.NS}:field.${BILL}_${name}`;
const billPage = () => (0, as_drafted_js_1.asDrafted)((0, monthly_books_world_js_1.booksAuthored)([(0, monthly_books_world_js_1.supplierTypes)()]), {
    kind: 'declareFileImport',
    entity: monthly_books_world_js_1.BILL_TYPE,
    take: true,
    step: `${monthly_books_world_js_1.NS}:operation.${BILL}_action_issue`,
    same: [f('name')],
    ifSame: 'refuse',
    lineType: `${monthly_books_world_js_1.BILL_TYPE}_lines`,
});
const said = (html) => Object.fromEntries([...html.matchAll(/name="(currency-\d+)"/gu)].map(([, name]) => [
    name,
    'CAD',
]));
(0, node_test_1.default)('papers of a type a company made come in with their lines and are issued', async (t) => {
    await (0, books_in_world_js_1.withBooksIn)('books-in-papers', [(0, monthly_books_world_js_1.supplierTypes)(), billPage(), (0, books_in_world_js_1.entriesPage)([(0, monthly_books_world_js_1.supplierTypes)(), billPage()])], async (w) => {
        const day = (0, monthly_books_world_js_1.firstOf)(-1);
        await w.supplier('Quill & Sons');
        const file = (0, workbook_js_1.workbook)([
            {
                name: 'Bills',
                rows: [
                    ['Name', 'Supplier', 'Document date', 'Currency', 'Lines: Amount'],
                    ['Paper', 'Quill & Sons', day, 'CAD', '120.00'],
                    ['Paper', 'Quill & Sons', day, 'CAD', '30.50'],
                    ['Ink', 'Quill & Sons', day, 'CAD', '49.50'],
                    ['Nibs', 'Nobody', day, 'CAD', '10.00'],
                ],
            },
        ]);
        const checked = async () => {
            const read = await w.upload(BILL, file, 'bills.xlsx');
            return w.settle(BILL, await w.postForm(BILL, {
                ...w.columnsOf(read.html),
                ...said(read.html),
            }));
        };
        let jobId = '';
        await t.test('each is issued with its lines, once', async () => {
            const page = await checked();
            const text = (0, books_in_world_js_1.words)(page.html);
            strict_1.default.match(text, /New 2 records with 3 lines/u);
            strict_1.default.match(text, /Nobody/u);
            strict_1.default.equal(await w.entryCount(), 0);
            const done = await w.settle(BILL, await w.pressJob(BILL, page, 'begin'));
            jobId = done.jobId;
            strict_1.default.match((0, books_in_world_js_1.words)(done.html), /Saved: 2/u);
            strict_1.default.equal((await w.balances())['2000'], '-20000');
            strict_1.default.match((0, books_in_world_js_1.words)((await checked()).html), /In already, not added again 2 records/u);
        });
        await t.test('taken back they are void, not archived', async () => {
            const undo = await w.postForm(BILL, {
                importAction: 'takeBack',
                importId: jobId,
            });
            strict_1.default.doesNotMatch((0, books_in_world_js_1.words)(undo.html), /archived/u);
            const done = await w.settle(BILL, await w.pressJob(BILL, undo, 'begin'));
            strict_1.default.match((0, books_in_world_js_1.words)(done.html), /Taken back: 2\. Stay: 0\./u);
            strict_1.default.equal((await w.balances())['2000'], '0');
            strict_1.default.equal(await w.entryCount(), 4);
            const again = await w.settle(BILL, await w.pressJob(BILL, await checked(), 'begin'));
            strict_1.default.match((0, books_in_world_js_1.words)(again.html), /Saved: 2/u);
            strict_1.default.equal((await w.balances())['2000'], '-20000');
        });
        await t.test('what it would post changed since it was read: nothing is posted', async () => {
            const other = (0, workbook_js_1.workbook)([
                {
                    name: 'Bills',
                    rows: [
                        [
                            'Name',
                            'Supplier',
                            'Document date',
                            'Currency',
                            'Lines: Amount',
                        ],
                        ['Desks', 'Quill & Sons', day, 'CAD', '75.00'],
                    ],
                },
            ]);
            const read = await w.upload(BILL, other, 'desks.xlsx');
            const page = await w.settle(BILL, await w.postForm(BILL, {
                ...w.columnsOf(read.html),
                ...said(read.html),
            }));
            strict_1.default.match((0, books_in_world_js_1.words)(page.html), /New 1 record with 1 line/u);
            await w.asOwner("SELECT north_star_internal.ledger_put_account($1,$2,'2000','northstar.ledger:role.payable','Owed to others',true)", [agent_world_js_1.COMPANY, w.accounts.get(`${agent_world_js_1.COMPANY} 2000`)]);
            const was = await w.entryCount();
            const done = await w.settle(BILL, await w.pressJob(BILL, page, 'begin'));
            strict_1.default.equal(await w.entryCount(), was, 'another entry was posted');
            strict_1.default.match((0, books_in_world_js_1.words)(done.html), /came out differently/u);
        });
        await t.test('without the right to post nothing comes in, and another company has its own', async () => {
            const g = (0, books_gaps_world_js_1.booksGaps)(w);
            const other = await (await (0, ledger_file_world_js_1.ledgerFileWorld)(w)).company('SHED', 'Tool Shed');
            const entries = (0, workbook_js_1.workbook)([
                {
                    name: 'Journal',
                    rows: [
                        ['Entry number', 'Date', 'Memo', 'Account', 'Debit', 'Credit'],
                        ['1', day, 'Rent', '6000', '20.00', ''],
                        ['1', day, 'Rent', '1010', '', '20.00'],
                    ],
                },
            ]);
            const POST = 'northstar.ledger:permission.journal_post';
            await g.holds('buyer', agent_world_js_1.COMPANY);
            const bring = async (actor, company) => {
                const how = { actor, ...(company && { company }) };
                const read = await w.upload(books_in_world_js_1.JOURNAL, entries, 'one.xlsx', how);
                if (read.status !== 200)
                    return read;
                return w.settle(books_in_world_js_1.JOURNAL, await w.postForm(books_in_world_js_1.JOURNAL, { ...w.columnsOf(read.html), ...said(read.html) }, how), how);
            };
            const page = await bring('buyer');
            strict_1.default.match((0, books_in_world_js_1.words)(page.html), /New 1 record/u);
            const was = await w.entryCount();
            // The right goes between the check and the yes.
            await g.holds('buyer', agent_world_js_1.COMPANY, [POST]);
            const late = await w
                .pressJob(books_in_world_js_1.JOURNAL, page, 'begin', { actor: 'buyer' })
                .then((one) => w.settle(books_in_world_js_1.JOURNAL, one, { actor: 'buyer' }));
            strict_1.default.doesNotMatch((0, books_in_world_js_1.words)(late.html), /Saved: 1/u);
            strict_1.default.equal(await w.entryCount(), was, 'posted without the right');
            // The same list is another entry in another company.
            const theirs = await bring('manager', other);
            await w.settle(books_in_world_js_1.JOURNAL, await w.pressJob(books_in_world_js_1.JOURNAL, theirs, 'begin', { company: other }), { company: other });
            strict_1.default.equal(await w.entryCount(other), 1);
            strict_1.default.equal(await w.entryCount(), was);
            const own = await w.get(w.importPath(books_in_world_js_1.JOURNAL));
            strict_1.default.doesNotMatch(own.html, /one\.xlsx.*importId/u);
        });
    });
});
