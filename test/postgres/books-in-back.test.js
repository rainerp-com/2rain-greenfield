"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-872 (estimate 120 s)
/**
 * BOOKS-IN-1, the way back on a later day: what a person reads before the yes is
 * what is done. Only an entry that stayed because its own month was closed goes
 * back on the day they name; one whose turn never came goes back on its own day,
 * and one that stayed for another reason is no part of it.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_crypto_1 = require("node:crypto");
const node_test_1 = __importDefault(require("node:test"));
const monthly_books_js_1 = require("../../packages/canonical-model/src/monthly-books.js");
const books_in_world_js_1 = require("../helpers/books-in-world.js");
const agent_world_js_1 = require("../agent/agent-world.js");
const monthly_books_world_js_1 = require("../helpers/monthly-books-world.js");
const workbook_js_1 = require("../helpers/workbook.js");
const dayBefore = (day) => new Date(Date.parse(day) - 86_400_000).toISOString().slice(0, 10);
const ENTRIES = 40;
(0, node_test_1.default)('a later day is for what a closed month held, and the page says which day', async (t) => {
    await (0, books_in_world_js_1.withBooksIn)('books-in-back', [(0, books_in_world_js_1.entriesPage)()], async (w) => {
        // The closed month, the month of all others, and the later day.
        const [shut, open, later] = [(0, monthly_books_world_js_1.firstOf)(-3), (0, monthly_books_world_js_1.firstOf)(-2), (0, monthly_books_world_js_1.firstOf)(-1)];
        const rows = Array.from({ length: ENTRIES }, (_, at) => {
            // The last ones are taken back first: 40 in the closed month, 39 is held.
            const day = at === ENTRIES - 1 ? shut : open;
            return [
                [String(at + 1), day, 'Rent', '6000', '10.00', ''],
                [String(at + 1), day, 'Rent', '1010', '', '10.00'],
            ];
        }).flat();
        const file = (0, workbook_js_1.workbook)([
            {
                name: 'Journal',
                rows: [
                    ['Entry number', 'Date', 'Memo', 'Account', 'Debit', 'Credit'],
                    ...rows,
                ],
            },
        ]);
        const read = await w.upload(books_in_world_js_1.JOURNAL, file, 'journal.xlsx');
        const cad = Object.fromEntries([...read.html.matchAll(/name="(currency-\d+)"/gu)].map(([, name]) => [
            name,
            'CAD',
        ]));
        const page = await w.settle(books_in_world_js_1.JOURNAL, await w.postForm(books_in_world_js_1.JOURNAL, { ...w.columnsOf(read.html), ...cad }));
        const done = await w.settle(books_in_world_js_1.JOURNAL, await w.pressJob(books_in_world_js_1.JOURNAL, page, 'begin'));
        strict_1.default.match((0, books_in_world_js_1.words)(done.html), /Saved: 40\. Not saved: 0\./u);
        const rent = async (through) => (await w.balances(agent_world_js_1.COMPANY, through))['6000'];
        strict_1.default.equal(await rent(), '40000');
        // One of them says itself that it is reversed on a day to come, as its Post
        // writes it: it stays, and no closed month is why.
        await w.asOwner(`INSERT INTO platform.ledger_scheduled_reversals (tenant_id, environment_id, company_id, original_entry_id, currency_code, reverse_on, state)
       SELECT tenant_id, environment_id, company_id, entry_id, currency_code, $1, 'due' FROM platform.ledger_entries
        WHERE entry_kind = 'manual' AND accounting_date = $2 ORDER BY entry_number DESC LIMIT 1`, [(0, monthly_books_world_js_1.firstOf)(2), open]);
        await w.closeThrough(dayBefore(open));
        const asManager = (run) => w.app.runtime.entry.run({ headers: { cookie: 'northstar-demo-actor=manager' } }, run);
        const bulkJobs = w.app.runtime.bulkJobs;
        let stopped = '';
        let left = 0;
        await t.test('a job that was stopped in the middle', async () => {
            const undo = await w.postForm(books_in_world_js_1.JOURNAL, {
                importAction: 'takeBack',
                importId: done.jobId,
            });
            strict_1.default.match((0, books_in_world_js_1.words)(undo.html), /on its own day/u);
            stopped = /name="jobId" value="([^"]+)"/u.exec(undo.html)[1];
            await asManager((view) => bulkJobs.begin(view, agent_world_js_1.COMPANY, stopped, (0, node_crypto_1.randomUUID)()));
            await asManager((view) => bulkJobs.advance(view, agent_world_js_1.COMPANY, stopped, 1));
            const job = await asManager((view) => bulkJobs.turn(view, agent_world_js_1.COMPANY, stopped, 'stop'));
            // Those under way may still end.
            await new Promise((resolve) => setTimeout(resolve, 3_000));
            const now = await asManager((view) => bulkJobs.look(view, agent_world_js_1.COMPANY, stopped));
            left = now.rest;
            strict_1.default.ok(left > 0, `nothing was left of ${String(job.total)}`);
            strict_1.default.equal(now.skipped, 2);
            strict_1.default.equal(await rent(dayBefore(open)), '1000', 'a closed month moved');
        });
        const undoOn = async (jobId, day) => {
            const at = await w.look(books_in_world_js_1.JOURNAL, jobId);
            strict_1.default.match(at.html, /data-import-another-day/u);
            strict_1.default.match((0, books_in_world_js_1.words)(at.html), /anything else that is left is tried on its own day/u);
            const asked = await w.postForm(books_in_world_js_1.JOURNAL, {
                importAction: 'job',
                jobId,
                key: (0, node_crypto_1.randomUUID)(),
                press: 'undoOn',
                day,
            });
            return { ...asked, text: (0, books_in_world_js_1.words)(asked.html) };
        };
        /** The review of a later day: one on that day, all else on their own. */
        const reads = (text, day, others) => {
            strict_1.default.match(text, new RegExp(`1 record of them stayed because the month was closed: The exact opposite of each is posted on ${(0, monthly_books_js_1.repeatDayWords)(day)}, because the month of its own day was closed when it was last tried\\. That month stays as it is`, 'u'), 'the day does not stand on the page before the yes');
            strict_1.default.match(text, new RegExp(`The other ${String(others)} records?: The exact opposite of each is posted, on its own day`, 'u'), 'more goes on the later day than stayed because its month was closed');
        };
        await t.test('a day to come: it stays, with the reason, and another day can be named', async () => {
            // Nothing of it is pressed: the words alone say the day that was typed.
            const asked = await undoOn(stopped, (0, monthly_books_world_js_1.firstOf)(2));
            reads(asked.text, (0, monthly_books_world_js_1.firstOf)(2), left + 1);
        });
        await t.test('the untried ones go back on their own day, the closed one on the later', async () => {
            const asked = await undoOn(stopped, later);
            reads(asked.text, later, left + 1);
            const over = await w.settle(books_in_world_js_1.JOURNAL, await w.pressJob(books_in_world_js_1.JOURNAL, asked, 'begin'));
            const text = (0, books_in_world_js_1.words)(over.html);
            strict_1.default.match(text, new RegExp(`Taken back: ${String(left + 1)}\\. Stay: 1\\. What stayed before because its month was closed goes back on ${(0, monthly_books_js_1.repeatDayWords)(later)}`, 'u'));
            // It stays for a reason of its own, and no day is offered for that.
            strict_1.default.match(text, /says itself that it is reversed on/u);
            strict_1.default.doesNotMatch(over.html, /data-import-another-day/u);
            strict_1.default.equal(await rent(dayBefore(open)), '1000');
            strict_1.default.equal(await rent(dayBefore(later)), '2000', 'an entry of an open month went back on the later day');
            strict_1.default.equal(await rent(), '1000', 'the later day took too little');
        });
        await t.test('what stayed can be tried again, on its own day', async () => {
            await w.closeThrough(null);
            const undo = await w.postForm(books_in_world_js_1.JOURNAL, {
                importAction: 'takeBack',
                importId: done.jobId,
            });
            strict_1.default.match((0, books_in_world_js_1.words)(undo.html), /back: 1 record/u);
            strict_1.default.doesNotMatch(undo.html, /data-import-undo-later/u);
        });
    });
});
