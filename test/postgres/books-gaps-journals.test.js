"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-800 (estimate 110 s)
/**
 * BOOKS-GAPS-1, point 1 on PostgreSQL: a posted journal turned back by a button
 * its company put on the journal's page. Rent of 350.00 posted twice: one of
 * the two goes, and 350.00 of rent is left. Once, on a day in an open month,
 * by two people at one moment, and never by who may not post a journal.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importDefault(require("node:test"));
const agent_world_js_1 = require("../agent/agent-world.js");
const books_gaps_world_js_1 = require("../helpers/books-gaps-world.js");
const ledger_file_world_js_1 = require("../helpers/ledger-file-world.js");
const monthly_books_world_js_1 = require("../helpers/monthly-books-world.js");
const JOURNAL = 'bookkeeping_draft';
const RENT = [
    ['6000', 'D', '350'],
    ['1010', 'C', '350'],
];
const dayBefore = (day) => new Date(Date.parse(day) - 86_400_000).toISOString().slice(0, 10);
(0, node_test_1.default)('a posted journal is turned back on a day a person names, once', { timeout: 600_000 }, async (t) => {
    const { button, actionId } = (0, books_gaps_world_js_1.bookButton)([], JOURNAL, 'turnBack', 'Take this journal back', 'Yes, post the opposite');
    await (0, monthly_books_world_js_1.withMonthlyBooks)('books-gaps-journals', [button], async (w) => {
        const g = (0, books_gaps_world_js_1.booksGaps)(w);
        const [month, last, now] = [(0, monthly_books_world_js_1.firstOf)(-2), (0, monthly_books_world_js_1.firstOf)(-1), (0, monthly_books_world_js_1.today)()];
        const draft = await w.journal(last, 'Not posted', RENT);
        const twice = await g.posted(month, 'Rent', RENT);
        const kept = await g.posted(month, 'Rent again', RENT);
        const at = (id, more = {}) => g.at(JOURNAL, id, actionId, more);
        const page = async (id, actor = 'manager') => (await w.visit(w.recordUrl(JOURNAL, id), undefined, actor)).text;
        await t.test('the opposite is read before the yes, and posted', async () => {
            strict_1.default.match(await page(twice), /Take this journal back/u);
            strict_1.default.doesNotMatch(await page(draft), /Take this journal back/u, 'a draft has nothing to turn back');
            const form = await at(twice).open();
            strict_1.default.match(form.text, /Journal entry 1 is dated/u);
            const review = await at(twice).review({ day: last });
            strict_1.default.equal(review.status, 200, review.text.slice(0, 600));
            strict_1.default.deepEqual((0, books_gaps_world_js_1.cellsOf)(review.html).slice(-2), [
                ['6000 Rent', '', '350.00'],
                ['1010 Bank', '350.00', ''],
            ], 'the opposite is not on the review');
            strict_1.default.match(review.text, /It posts to the books\./u);
            strict_1.default.equal((await g.entries()).length, 2, 'the review posted');
            const done = await at(twice).yes(review);
            strict_1.default.match(done.text, new RegExp(`Journal entry 1 was turned back on ${last} by journal entry 3`, 'u'));
            strict_1.default.deepEqual(await g.entries(), [
                `1 ${month} manual 6000D35000 1010C35000`,
                `2 ${month} manual 6000D35000 1010C35000`,
                `3 ${last} reversal takes back 1 6000C35000 1010D35000`,
            ]);
            strict_1.default.deepEqual(await w.books(), {
                '1010': '-35000',
                '6000': '35000',
            });
            // Its page names the other entry, and offers nothing more.
            const after = await page(twice);
            strict_1.default.match(after, /was reversed on [\d-]+ by journal entry 3/u);
            strict_1.default.doesNotMatch(after, /Take this journal back/u);
            // The same form again says what it did; a new look says it happens once.
            await at(twice).yes(review);
            const again = await at(twice).review({ day: now });
            strict_1.default.match(again.text, /That happens once\./u);
            strict_1.default.equal((await g.entries()).length, 3);
        });
        await t.test('only on a day in an open month, up to today', async () => {
            await w.closeThrough(dayBefore(last));
            const closed = await at(kept).review({ day: month });
            strict_1.default.equal(closed.status, 422);
            strict_1.default.match(closed.text, /The books are closed through/u);
            const early = await at(kept).review({ day: dayBefore(month) });
            strict_1.default.equal(early.status, 422);
            const later = await at(kept).review({ day: (0, monthly_books_world_js_1.firstOf)(1) });
            strict_1.default.match(later.text, /Name that day or an earlier one/u);
            // The month is closed between the review and the yes.
            const review = await at(kept).review({ day: last });
            strict_1.default.equal(review.status, 200, review.text.slice(0, 400));
            await w.closeThrough(dayBefore((0, monthly_books_world_js_1.firstOf)(0)));
            const late = await at(kept).yes(review);
            strict_1.default.notEqual(late.status, 200);
            strict_1.default.equal((await g.entries()).length, 3, 'a journal was turned back in a closed month');
            await w.closeThrough(null);
            const before = await at(kept).review({ day: dayBefore(month) });
            strict_1.default.match(before.text, /cannot be turned back before that day/u);
        });
        await t.test('two people at one moment turn it back once', async () => {
            const [one, two] = [
                await at(kept).review({ day: last }),
                await at(kept).review({ day: now }),
            ];
            const both = await Promise.all([at(kept).yes(one), at(kept).yes(two)]);
            strict_1.default.equal(both.filter(({ text }) => /was turned back on/u.test(text) &&
                !/That happens once/u.test(text)).length, 1, both.map(({ text }) => text.slice(0, 300)).join('\n'));
            strict_1.default.equal((await g.entries()).length, 4, 'it was turned back twice');
            strict_1.default.deepEqual(await w.books(), { '1010': '0', '6000': '0' });
        });
        await t.test('a journal that names its own day keeps to it', async () => {
            const named = await g.posted(last, 'Accrual', RENT);
            // As its Post writes it for a journal with "Reverse on" (0154).
            await w.asOwner(`INSERT INTO platform.ledger_scheduled_reversals (tenant_id, environment_id, company_id, original_entry_id, currency_code, reverse_on, state)
           SELECT tenant_id, environment_id, company_id, entry_id, currency_code, $2, 'due' FROM platform.ledger_entries WHERE record_id = $1`, [named, (0, monthly_books_world_js_1.firstOf)(2)]);
            const review = await at(named).review({ day: now });
            strict_1.default.equal(review.status, 422);
            strict_1.default.match(review.text, new RegExp(`says itself that it is reversed on ${(0, monthly_books_world_js_1.firstOf)(2)}`, 'u'));
            strict_1.default.equal((await g.entries()).length, 5);
        });
        await t.test('who may not post, and another company', async () => {
            const own = await g.posted(last, 'Cleaning', RENT);
            const f = await (0, ledger_file_world_js_1.ledgerFileWorld)(w);
            const other = await f.company('SHED', 'Tool Shed');
            const theirs = await g.posted(last, 'Their rent', RENT, other);
            // Over the end of a year: December is closed, January takes it back.
            const december = await g.posted('2025-12-20', 'Winter', RENT, other);
            await w.closeThrough('2025-12-31', other);
            const winter = at(december, { company: other });
            const shut = await winter.review({ day: '2025-12-31' });
            strict_1.default.match(shut.text, /The books are closed through 2025-12-31/u);
            const january = await winter.yes(await winter.review({ day: '2026-01-05' }));
            strict_1.default.match(january.text, /was turned back on 2026-01-05/u);
            const POST = 'northstar.ledger:permission.journal_post';
            await g.holds('buyer', agent_world_js_1.COMPANY);
            const buyer = (id, company = agent_world_js_1.COMPANY) => at(id, { actor: 'buyer', company });
            const read = await buyer(own).review({ day: last });
            strict_1.default.equal(read.status, 200, read.text.slice(0, 400));
            const foreign = await buyer(theirs, other).review({ day: last });
            strict_1.default.notEqual(foreign.status, 200);
            strict_1.default.doesNotMatch(foreign.text, /350\.00/u, 'their entry was shown');
            // Asked for in one's own company, by the ID of theirs.
            const crossed = await buyer(theirs).review({ day: last });
            strict_1.default.notEqual(crossed.status, 200);
            strict_1.default.doesNotMatch(crossed.text, /350\.00/u);
            const was = (await g.entries()).length;
            await g.holds('buyer', agent_world_js_1.COMPANY, [POST]);
            strict_1.default.doesNotMatch(await page(own, 'buyer'), /Take this journal back/u);
            const late = await buyer(own).yes(read);
            strict_1.default.notEqual(late.status, 200);
            strict_1.default.equal((await g.entries()).length, was, 'a journal was turned back without the right to post one');
            // The ledger's own last word, with nothing before it.
            await g.holds('buyer', agent_world_js_1.COMPANY);
            strict_1.default.equal((await buyer(own).yes(read)).status, 200);
            strict_1.default.equal((await g.entries()).length, was + 1);
            strict_1.default.deepEqual(await g.entries(other), [
                `1 ${last} manual 6000D35000 1010C35000`,
                '2 2025-12-20 manual 6000D35000 1010C35000',
                '3 2026-01-05 reversal takes back 2 6000C35000 1010D35000',
            ]);
        });
    });
});
