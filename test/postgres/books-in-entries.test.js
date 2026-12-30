"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-864 (estimate 120 s)
/**
 * BOOKS-IN-1, part 1: a list of entries with their lines goes into the books in
 * one yes. The wrong ones are named with row and reason, the rest are posted, and
 * one press posts the exact opposite of each.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importDefault(require("node:test"));
const books_in_world_js_1 = require("../helpers/books-in-world.js");
const monthly_books_world_js_1 = require("../helpers/monthly-books-world.js");
const agent_world_js_1 = require("../agent/agent-world.js");
const workbook_js_1 = require("../helpers/workbook.js");
const dayBefore = (day) => new Date(Date.parse(day) - 86_400_000).toISOString().slice(0, 10);
const CAD = (html) => Object.fromEntries([...html.matchAll(/name="(currency-\d+)"/gu)].map(([, name]) => [
    name,
    'CAD',
]));
(0, node_test_1.default)('entries from a list are posted with their lines, and all of them go back', async (t) => {
    await (0, books_in_world_js_1.withBooksIn)('books-in-entries', [(0, books_in_world_js_1.entriesPage)()], async (w) => {
        const [first, second] = [(0, monthly_books_world_js_1.firstOf)(-2), (0, monthly_books_world_js_1.firstOf)(-1)];
        const day = (text) => text;
        const file = (0, workbook_js_1.workbook)([
            {
                name: 'Journal',
                rows: [
                    ['Entry number', 'Date', 'Memo', 'Account', 'Debit', 'Credit'],
                    ['1', day(first), 'Rent', '6000', '350.00', '0.00'],
                    ['1', day(first), 'Rent', '1010', '', '350.00'],
                    ['2', day(second), 'Sales', '1010', '1,200.50', ''],
                    ['2', day(second), 'Sales', '4000', '', '1,000.00'],
                    ['2', day(second), 'Sales', '4000', '', '200.50'],
                    ['3', day(second), 'Uneven', '6000', '10.00', ''],
                    ['3', day(second), 'Uneven', '1010', '', '9.99'],
                    ['4', day(second), 'No account', '6000', '5.00', ''],
                    ['4', day(second), 'No account', '9999', '', '5.00'],
                    ['5', day(second), 'Customers', '1100', '5.00', ''],
                    ['5', day(second), 'Customers', '4000', '', '5.00'],
                    ['6', day(second), 'Minus', '6000', '-5.00', ''],
                    ['6', day(second), 'Minus', '1010', '', '-5.00'],
                    ['7', day('2020-01-05'), 'Too early', '6000', '5.00', ''],
                    ['7', day('2020-01-05'), 'Too early', '1010', '', '5.00'],
                ],
            },
        ]);
        let jobId = '';
        /** The list again, up to its review. */
        const checked = async () => {
            const read = await w.upload(books_in_world_js_1.JOURNAL, file, 'journal.xlsx');
            return w.settle(books_in_world_js_1.JOURNAL, await w.postForm(books_in_world_js_1.JOURNAL, {
                ...w.columnsOf(read.html),
                ...CAD(read.html),
            }));
        };
        await t.test('all of it is checked, and nothing stands', async () => {
            const read = await w.upload(books_in_world_js_1.JOURNAL, file, 'journal.xlsx');
            const form = w.columnsOf(read.html);
            const page = await w.settle(books_in_world_js_1.JOURNAL, await w.postForm(books_in_world_js_1.JOURNAL, { ...form, ...CAD(read.html) }));
            const text = (0, books_in_world_js_1.words)(page.html);
            strict_1.default.match(text, /7 Debit is 10\.00 CAD and credit is 9\.99 CAD: 0\.01 CAD of credit is missing/u);
            strict_1.default.match(text, /Row 10: there is no account 9999/u);
            strict_1.default.match(text, /account 1100 is written by invoices/u);
            strict_1.default.match(text, /-5\.00 stands under Debit/u);
            strict_1.default.match(text, /The books start on/u);
            strict_1.default.match(text, /Debit 1,550\.50 CAD Credit 1,550\.50 CAD/u);
            strict_1.default.match(text, /nobody has them here: 9999/u);
            strict_1.default.equal(await w.entryCount(), 0);
            const done = await w.settle(books_in_world_js_1.JOURNAL, await w.pressJob(books_in_world_js_1.JOURNAL, page, 'begin'));
            jobId = done.jobId;
            strict_1.default.deepEqual(await w.balances(), {
                '1010': '85050',
                '4000': '-120050',
                '6000': '35000',
            });
            strict_1.default.equal(await w.entryCount(), 2);
        });
        await t.test('the same list again brings nothing twice', async () => {
            const read = await w.upload(books_in_world_js_1.JOURNAL, file, 'journal.xlsx');
            const page = await w.settle(books_in_world_js_1.JOURNAL, await w.postForm(books_in_world_js_1.JOURNAL, {
                ...w.columnsOf(read.html),
                ...CAD(read.html),
            }));
            strict_1.default.match((0, books_in_world_js_1.words)(page.html), /In already, not added again 2 records/u);
            strict_1.default.doesNotMatch(page.html, /name="press" value="begin"/u);
        });
        await t.test('one press takes all of it back', async () => {
            const undo = await w.postForm(books_in_world_js_1.JOURNAL, {
                importAction: 'takeBack',
                importId: jobId,
            });
            await w.settle(books_in_world_js_1.JOURNAL, await w.pressJob(books_in_world_js_1.JOURNAL, undo, 'begin'));
            strict_1.default.deepEqual(await w.balances(), {
                '1010': '0',
                '4000': '0',
                '6000': '0',
            });
            strict_1.default.deepEqual(await w.balances(undefined, first), {
                '1010': '0',
                '6000': '0',
            });
            strict_1.default.equal(await w.entryCount(), 4, 'an entry was deleted');
        });
        await t.test('and the same list comes in anew', async () => {
            const read = await w.upload(books_in_world_js_1.JOURNAL, file, 'journal.xlsx');
            const page = await w.settle(books_in_world_js_1.JOURNAL, await w.postForm(books_in_world_js_1.JOURNAL, {
                ...w.columnsOf(read.html),
                ...CAD(read.html),
            }));
            const done = await w.settle(books_in_world_js_1.JOURNAL, await w.pressJob(books_in_world_js_1.JOURNAL, page, 'begin'));
            strict_1.default.match((0, books_in_world_js_1.words)(done.html), /Saved: 2/u);
            strict_1.default.equal(await w.entryCount(), 6);
            strict_1.default.equal((await w.balances())['6000'], '35000');
        });
        await t.test('one whose month was closed stays, and goes back on a day a person names', async () => {
            const start = await w.get(w.importPath(books_in_world_js_1.JOURNAL));
            const [importId] = [
                ...start.html.matchAll(/name="importId" value="([^"]+)"/gu),
            ].map(([, id]) => id);
            strict_1.default.ok(importId, (0, books_in_world_js_1.words)(start.html));
            await w.closeThrough(dayBefore(second));
            const undo = await w.postForm(books_in_world_js_1.JOURNAL, {
                importAction: 'takeBack',
                importId,
            });
            const done = await w.settle(books_in_world_js_1.JOURNAL, await w.pressJob(books_in_world_js_1.JOURNAL, undo, 'begin'));
            strict_1.default.match((0, books_in_world_js_1.words)(done.html), /Taken back: 1\. Stay: 1\./u);
            strict_1.default.match((0, books_in_world_js_1.words)(done.html), /The books are closed through/u);
            strict_1.default.equal((await w.balances())['6000'], '35000');
            const later = await w.postForm(books_in_world_js_1.JOURNAL, {
                importAction: 'job',
                jobId: /name="jobId" value="([^"]+)"/u.exec(done.html)[1],
                key: /name="key" value="([^"]+)"/u.exec(done.html)[1],
                press: 'undoOn',
                day: second,
            });
            strict_1.default.match((0, books_in_world_js_1.words)(later.html), /back: 1 record/u);
            await w.settle(books_in_world_js_1.JOURNAL, await w.pressJob(books_in_world_js_1.JOURNAL, later, 'begin'));
            strict_1.default.equal((await w.balances())['6000'], '0');
            strict_1.default.equal((await w.balances(undefined, first))['6000'], '35000', 'a closed month changed');
            await w.closeThrough(null);
        });
        await t.test('two presses at one moment post it once', async () => {
            const page = await checked();
            const was = await w.entryCount();
            const both = await Promise.all([
                w.pressJob(books_in_world_js_1.JOURNAL, page, 'begin'),
                w.pressJob(books_in_world_js_1.JOURNAL, page, 'begin'),
            ]);
            for (const one of both)
                await w.settle(books_in_world_js_1.JOURNAL, one);
            strict_1.default.equal(await w.entryCount(), was + 2);
            strict_1.default.equal((await w.balances())['6000'], '35000');
        });
        await t.test('one that somebody turned back by hand counts as gone', async () => {
            const [rent] = await w.asOwner(`SELECT x.record_id AS id FROM platform.ledger_entries x WHERE x.entry_kind = 'manual' AND x.accounting_date = $1
            AND NOT EXISTS (SELECT FROM platform.ledger_entries r WHERE r.reverses_entry_id = x.entry_id)`, [first]);
            const day = first;
            const at = await w.asOwner('SELECT digest FROM north_star_internal.ledger_turn_back_plan($1,$2,$3,$4::date)', [agent_world_js_1.COMPANY, `${monthly_books_world_js_1.NS}:entity.${books_in_world_js_1.JOURNAL}`, rent.id, day]);
            const done = await w.world.invoke('bookkeeping_draft_post', {
                recordId: rent.id,
                expectedRevision: 3,
                arguments: { reversalDigest: at[0].digest, reverseOn: day },
            });
            strict_1.default.equal(done.outcome, 'succeeded', JSON.stringify(done));
            const page = await checked();
            strict_1.default.match((0, books_in_world_js_1.words)(page.html), /New 1 record with 2 lines/u);
            strict_1.default.match((0, books_in_world_js_1.words)(page.html), /In already, not added again 1 record/u);
        });
        await t.test('a month that is closed after the check is not posted', async () => {
            const page = await checked();
            await w.closeThrough(dayBefore(second));
            const was = await w.entryCount();
            const done = await w.settle(books_in_world_js_1.JOURNAL, await w.pressJob(books_in_world_js_1.JOURNAL, page, 'begin'));
            strict_1.default.match((0, books_in_world_js_1.words)(done.html), /Not saved: 7/u);
            strict_1.default.equal(await w.entryCount(), was);
            await w.closeThrough(null);
        });
    });
});
