"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-801 (estimate 110 s)
/**
 * BOOKS-GAPS-1, point 2 on PostgreSQL: money between two own accounts, by a
 * button on a record type no line of the program knows. 1,000.00 in the bank,
 * 400.00 of it goes to the till: 600.00 and 400.00, no income and no cost, one
 * posted journal that the reconciliation of each account finds, that the cash
 * flow counts as nothing, and that is turned back like any other.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_crypto_1 = require("node:crypto");
const node_test_1 = __importDefault(require("node:test"));
const agent_world_js_1 = require("../agent/agent-world.js");
const books_gaps_world_js_1 = require("../helpers/books-gaps-world.js");
const ledger_file_world_js_1 = require("../helpers/ledger-file-world.js");
const monthly_books_world_js_1 = require("../helpers/monthly-books-world.js");
const source_report_designs_js_1 = require("../helpers/source-report-designs.js");
const REPORT = (0, source_report_designs_js_1.cashFlowReport)();
const dayBefore = (day) => new Date(Date.parse(day) - 86_400_000).toISOString().slice(0, 10);
(0, node_test_1.default)('money between two own accounts is one posted journal', { timeout: 600_000 }, async (t) => {
    const move = (0, books_gaps_world_js_1.bookButton)([books_gaps_world_js_1.logType], books_gaps_world_js_1.LOG, 'moveMoney', 'Bring money to the till');
    const back = (0, books_gaps_world_js_1.bookButton)([], 'bookkeeping_draft', 'turnBack', 'Take back');
    await (0, monthly_books_world_js_1.withMonthlyBooks)('books-gaps-money', [books_gaps_world_js_1.logType, move.button, back.button, REPORT], async (w) => {
        const g = (0, books_gaps_world_js_1.booksGaps)(w);
        const f = await (0, ledger_file_world_js_1.ledgerFileWorld)(w);
        const day = (0, monthly_books_world_js_1.firstOf)(-1);
        const record = await g.log('Low tide');
        const at = (more = {}) => g.at(books_gaps_world_js_1.LOG, record, move.actionId, more);
        const asked = {
            company: agent_world_js_1.COMPANY,
            from: '1010',
            to: '1000',
            amount: '400',
            currency: 'cad',
            day,
            words: '',
        };
        await f.write(agent_world_js_1.COMPANY, (0, monthly_books_world_js_1.firstOf)(-2), [
            ['1010', 'D', 100_000],
            ['3000', 'C', 100_000],
        ]);
        await t.test('from, to, amount and day, read and booked', async () => {
            const form = await at().open();
            strict_1.default.equal(form.status, 200, form.text.slice(0, 500));
            strict_1.default.match(form.html, /1000 Till/u);
            strict_1.default.match(form.html, /1010 Bank/u);
            strict_1.default.doesNotMatch(form.html, /1050 Undeposited|6000 Rent/u);
            const review = await at().review(asked);
            strict_1.default.equal(review.status, 200, review.text.slice(0, 600));
            strict_1.default.deepEqual((0, books_gaps_world_js_1.cellsOf)(review.html).slice(-2), [
                ['1000 Till', '400.00', ''],
                ['1010 Bank', '', '400.00'],
            ]);
            strict_1.default.equal((await g.entries()).length, 1, 'the review posted');
            const key = (0, node_crypto_1.randomUUID)();
            const both = await Promise.all([
                at().yes(review, key),
                at().yes(review, key),
            ]);
            strict_1.default.ok(both.some(({ text }) => /The money is booked/u.test(text)), both.map(({ text }) => text.slice(0, 500)).join('\n'));
            await at().yes(review, key);
            strict_1.default.deepEqual((await g.entries()).slice(1), [`2 ${day} manual 1000D40000 1010C40000`], 'one form did not book the money exactly once');
            strict_1.default.deepEqual(await w.books(), {
                '1000': '40000',
                '1010': '60000',
                '3000': '-100000',
            });
        });
        await t.test('refused in words, and nothing is booked', async () => {
            const usd = (0, node_crypto_1.randomUUID)();
            await w.asOwner('SELECT north_star_internal.ledger_put_account($1,$2,$3,$4,$5,true)', [agent_world_js_1.COMPANY, usd, '1020', 'northstar.ledger:role.cash', 'Dollar bank']);
            w.accounts.set(`${agent_world_js_1.COMPANY} 1020`, usd);
            await f.write(agent_world_js_1.COMPANY, day, [
                ['1020', 'D', 5_000],
                ['3000', 'C', 5_000],
            ], 'USD');
            for (const [more, words] of [
                [
                    { to: '1020' },
                    /1020 Dollar bank holds USD, and this amount is in CAD/u,
                ],
                [
                    { to: '1020', currency: 'USD' },
                    /1010 Bank holds CAD, and this amount is in USD/u,
                ],
                [{ to: '1010' }, /two different accounts/u],
                [{ to: '6000' }, /no cash or bank account in use/u],
                [{ amount: '0.005' }, /at most 2 decimals/u],
                [{ day: (0, monthly_books_world_js_1.firstOf)(1) }, /that day or an earlier one/u],
            ]) {
                const refused = await at().review({ ...asked, ...more });
                strict_1.default.equal(refused.status, 422, refused.text.slice(0, 400));
                strict_1.default.match(refused.text, words);
            }
            await w.closeThrough(dayBefore((0, monthly_books_world_js_1.firstOf)(0)));
            const closed = await at().review(asked);
            strict_1.default.match(closed.text, /The books are closed through/u);
            await w.closeThrough(null);
            strict_1.default.equal((await g.entries()).length, 3);
        });
        await t.test('the month closes between the review and the yes', async () => {
            const review = await at().review(asked);
            await w.closeThrough(dayBefore((0, monthly_books_world_js_1.firstOf)(0)));
            const late = await at().yes(review);
            strict_1.default.notEqual(late.status, 200);
            await w.closeThrough(null);
            strict_1.default.equal((await g.entries()).length, 3);
            strict_1.default.equal((await w.drafts('From 1010 Bank to 1000 Till')).length, 1, 'a refused press left a draft behind');
        });
        await t.test('each account finds its side; the cash flow finds nothing', async () => {
            const month = { from: day, through: dayBefore((0, monthly_books_world_js_1.firstOf)(0)) };
            for (const [code, amount] of [
                ['1000', '400.00'],
                ['1010', '-400.00'],
            ]) {
                const statement = await w.world.invoke('bookkeeping_bank_statement', {
                    recordId: agent_world_js_1.COMPANY,
                    expectedRevision: 1,
                    arguments: {
                        bankAccountId: code,
                        currency: 'CAD',
                        periodStart: month.from,
                        periodEnd: month.through,
                        openingBalance: code === '1000' ? '0' : '1000.00',
                        closingBalance: code === '1000' ? '400.00' : '600.00',
                        statementCsv: `Date,Amount,Description\n${day},${amount},Own transfer\n`,
                    },
                });
                strict_1.default.equal(statement.outcome, 'succeeded', JSON.stringify(statement));
                const matched = await w.world.invoke('bookkeeping_bank_match', {
                    recordId: agent_world_js_1.COMPANY,
                    expectedRevision: 1,
                    arguments: {
                        bankAccountId: code,
                        pairs: code === '1000' ? '1=2' : '1=2:2',
                        unmatch: '',
                    },
                });
                strict_1.default.equal(matched.outcome, 'succeeded', JSON.stringify(matched));
            }
            const report = await w.visit((0, source_report_designs_js_1.booksReportUrl)(w.app.baseUrl, REPORT, agent_world_js_1.COMPANY, month));
            const cad = (0, books_gaps_world_js_1.cellsOf)(report.html).map((cells) => cells.join(' '));
            strict_1.default.deepEqual(cad.filter((line) => /^(?:Movement|Together 1)/u.test(line))[0], 'Movement 0.00 0.00 0.00', `a transfer between own accounts is in the cash flow: ${cad.join(' | ')}`);
            strict_1.default.ok(cad.includes('Together 1,000.00 0.00 1,000.00'));
        });
        await t.test('its journal is turned back like any other', async () => {
            const [journal] = await w.drafts('From 1010 Bank to 1000 Till');
            const its = g.at('bookkeeping_draft', journal.id, back.actionId);
            const done = await its.yes(await its.review({ day: (0, monthly_books_world_js_1.today)() }));
            strict_1.default.match(done.text, /was turned back on/u, done.text.slice(0, 400));
            const books = await w.books();
            strict_1.default.deepEqual([books['1000'], books['1010']], ['0', '100000']);
        });
        await t.test('who holds a part of the rights, and another company', async () => {
            const other = await f.company('SHED', 'Tool Shed');
            const buyer = at({ actor: 'buyer' });
            await g.holds('buyer', agent_world_js_1.COMPANY);
            const review = await buyer.review(asked);
            strict_1.default.equal(review.status, 200, review.text.slice(0, 400));
            const theirs = await buyer.review({ ...asked, company: other });
            const nobody = await buyer.review({
                ...asked,
                company: (0, node_crypto_1.randomUUID)(),
            });
            strict_1.default.equal(theirs.status, 404);
            strict_1.default.equal(theirs.text, nobody.text);
            const was = (await g.entries()).length;
            for (const right of [
                'northstar.ledger:permission.journal_post',
                'northstar.app:permission.bookkeeping_draft_create',
                'northstar.app:permission.bookkeeping_draft_post',
            ]) {
                await g.holds('buyer', agent_world_js_1.COMPANY, [right]);
                strict_1.default.notEqual((await buyer.yes(review)).status, 200);
                strict_1.default.equal((await g.entries()).length, was, `money was booked without ${right}`);
            }
            strict_1.default.deepEqual(await g.entries(other), []);
        });
    });
});
