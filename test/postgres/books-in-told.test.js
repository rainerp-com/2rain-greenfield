"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-875 (estimate 150 s)
/**
 * BOOKS-IN-1: what a list of entries is told before the yes and at the press: a
 * corrected day, an account of a sales tax, one that is switched off or written by
 * stock only, decimals with a comma, a currency without decimals. A job that was
 * stopped is taken up again, two lists that are the same post once, and whoever
 * lost the right to post takes nothing back. The journals of this company carry
 * the trip an entry is for, so each is posted through its review.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_crypto_1 = require("node:crypto");
const node_test_1 = __importDefault(require("node:test"));
const agent_world_js_1 = require("../agent/agent-world.js");
const books_gaps_world_js_1 = require("../helpers/books-gaps-world.js");
const books_in_world_js_1 = require("../helpers/books-in-world.js");
const monthly_books_world_js_1 = require("../helpers/monthly-books-world.js");
const supplier_tax_world_js_1 = require("../helpers/supplier-tax-world.js");
const workbook_js_1 = require("../helpers/workbook.js");
const TRIP = `${monthly_books_world_js_1.NS}:entity.custom_trip`;
const marks = [
    {
        kind: 'addRecordType',
        label: 'Trip',
        companyOwnership: 'entityOwned',
        fields: [{ label: 'Name', type: 'text', required: true }],
    },
    {
        kind: 'declareJournalCostObject',
        entityId: TRIP,
        scope: 'line',
        relationId: `${monthly_books_world_js_1.NS}:relation.custom_bookkeeping_draft_line_trip`,
        operationId: `${monthly_books_world_js_1.NS}:operation.bookkeeping_draft_post`,
    },
];
(0, node_test_1.default)('what a list of entries is told, and what the press asks again', async (t) => {
    await (0, books_in_world_js_1.withBooksIn)('books-in-told', [...marks, (0, books_in_world_js_1.entriesPage)(marks)], async (w) => {
        const g = (0, books_gaps_world_js_1.booksGaps)(w);
        const [early, day] = [(0, monthly_books_world_js_1.firstOf)(-2), (0, monthly_books_world_js_1.firstOf)(-1)];
        const listOf = (entries) => (0, workbook_js_1.workbook)([
            {
                name: 'Journal',
                rows: [
                    ['Entry number', 'Date', 'Memo', 'Account', 'Debit', 'Credit'],
                    ...entries.flatMap(({ n, on = day, legs }) => legs.map((leg) => [n, on, `Entry of ${n}`, ...leg])),
                ],
            },
        ]);
        const rent = (amount) => [
            ['6000', amount, ''],
            ['1010', '', amount],
        ];
        const checked = async (file, currency = 'CAD', how = {}, more = {}) => {
            const read = await w.upload(books_in_world_js_1.JOURNAL, file, 'list.xlsx', how);
            const page = await w.settle(books_in_world_js_1.JOURNAL, await w.postForm(books_in_world_js_1.JOURNAL, {
                ...w.columnsOf(read.html),
                ...Object.fromEntries([...read.html.matchAll(/name="(currency-\d+)"/gu)].map(([, name]) => [name, currency])),
                ...more,
            }, how), how);
            return { ...page, text: (0, books_in_world_js_1.words)(page.html) };
        };
        const posted = async (page, how = {}) => {
            const done = await w.settle(books_in_world_js_1.JOURNAL, await w.pressJob(books_in_world_js_1.JOURNAL, page, 'begin', how), how);
            return { ...done, text: (0, books_in_world_js_1.words)(done.html) };
        };
        await t.test('looking at a list stores no yes', async () => {
            const { operationMediation } = w.app.runtime;
            // The one way to a grant that may be kept as a row.
            const render = operationMediation.renderConfirmationGrant;
            let stored = 0;
            operationMediation.renderConfirmationGrant = (...args) => {
                stored++;
                return render.apply(operationMediation, args);
            };
            try {
                const page = await checked(listOf([{ n: '0', legs: rent('3.00') }]));
                strict_1.default.match(page.text, /New 1 record/u);
                strict_1.default.equal(stored, 0, 'a yes was stored before anybody said one');
                const was = await w.entryCount();
                const done = await posted(page);
                strict_1.default.match(done.text, /Saved: 1\./u);
                strict_1.default.equal(stored, 0);
                strict_1.default.equal(await w.entryCount(), was + 1);
                const undo = await w.postForm(books_in_world_js_1.JOURNAL, {
                    importAction: 'takeBack',
                    importId: done.jobId,
                });
                await w.settle(books_in_world_js_1.JOURNAL, await w.pressJob(books_in_world_js_1.JOURNAL, undo, 'begin'));
            }
            finally {
                operationMediation.renderConfirmationGrant = render;
            }
        });
        await t.test('a corrected day is said before the yes', async () => {
            const list = (on) => listOf([
                { n: '17', on, legs: rent('350.00') },
                { n: '1', legs: rent('4.00') },
            ]);
            const first = await checked(list(early));
            strict_1.default.doesNotMatch(first.text, /are in already with another/u);
            const { jobId } = await posted(first);
            const again = await checked(list(day));
            strict_1.default.match(again.text, new RegExp(`Some of the new ones are in already with another Date: row 2, Entry number 17: ${day} here, ${early} there\\. Both will be there`, 'u'), 'a corrected day makes a second entry without a word');
            strict_1.default.match(again.text, /In already, not added again 1 record/u);
            // Once the first list was taken back, nothing of it is there any more.
            const undo = await w.postForm(books_in_world_js_1.JOURNAL, {
                importAction: 'takeBack',
                importId: jobId,
            });
            await w.settle(books_in_world_js_1.JOURNAL, await w.pressJob(books_in_world_js_1.JOURNAL, undo, 'begin'));
            strict_1.default.doesNotMatch((await checked(list(day))).text, /are in already with another/u);
            strict_1.default.equal((await w.balances())['6000'], '0');
        });
        await t.test('an account that cannot be used is named by its row', async () => {
            const taxes = await (0, supplier_tax_world_js_1.supplierTaxes)(w.pool, [
                w.tenantId,
                w.environmentId,
                agent_world_js_1.COMPANY,
            ]);
            await taxes.account('2300', [supplier_tax_world_js_1.TAX_A], 'tax_payable');
            const put = async (code, active) => {
                const id = w.accounts.get(`${agent_world_js_1.COMPANY} ${code}`) ?? (0, node_crypto_1.randomUUID)();
                await w.asOwner("SELECT north_star_internal.ledger_put_account($1,$2,$3,'northstar.ledger:role.expense',$3,$4)", [agent_world_js_1.COMPANY, id, code, active]);
                return id;
            };
            await put('6200', false);
            const stock = await put('6300', true);
            await w.asOwner('INSERT INTO platform.ledger_origin_accounts VALUES ($1,$2,$3,$4)', [w.tenantId, w.environmentId, agent_world_js_1.COMPANY, stock]);
            const { text } = await checked(listOf([
                {
                    n: 'T',
                    legs: [
                        ['6000', '2.00', ''],
                        ['2300', '', '2.00'],
                    ],
                },
                {
                    n: 'O',
                    legs: [
                        ['6200', '2.00', ''],
                        ['1010', '', '2.00'],
                    ],
                },
                {
                    n: 'S',
                    legs: [
                        ['6300', '2.00', ''],
                        ['1010', '', '2.00'],
                    ],
                },
            ]));
            strict_1.default.match(text, /New 0 records/u);
            strict_1.default.match(text, /Row 3: account 2300 is the account of a sales tax, and these lines have no place to say which tax/u);
            strict_1.default.match(text, /Row 4: account 6200 is switched off/u);
            strict_1.default.match(text, /Row 6: account 6300 is written by stock only/u);
        });
        await t.test('one that is switched off after the check', async () => {
            const page = await checked(listOf([{ n: '30', legs: rent('5.00') }]));
            strict_1.default.match(page.text, /New 1 record/u);
            const was = await w.entryCount();
            const put = (active) => w.asOwner("SELECT north_star_internal.ledger_put_account($1,$2,'6000','northstar.ledger:role.expense','Rent',$3)", [agent_world_js_1.COMPANY, w.accounts.get(`${agent_world_js_1.COMPANY} 6000`), active]);
            await put(false);
            const done = await posted(page);
            strict_1.default.match(done.text, /Row 2: account 6000 is switched off/u);
            strict_1.default.equal(await w.entryCount(), was);
            await put(true);
        });
        await t.test('decimals with a comma, to the cent', async () => {
            const page = await checked(listOf([{ n: '40', legs: rent('1.234,56') }]));
            strict_1.default.match(page.text, /Debit 1,234\.56 CAD Credit 1,234\.56 CAD/u);
            await posted(page);
            strict_1.default.equal((await w.balances())['6000'], '123456');
        });
        await t.test('a currency without decimals, and one the books do not know', async () => {
            const list = listOf([
                { n: '50', legs: rent('1500') },
                { n: '51', legs: rent('10.5') },
            ]);
            strict_1.default.match((await checked(list, 'JPY')).text, /The books do not know the currency “JPY”/u);
            await w.pool.query("INSERT INTO platform.ledger_currencies (currency_code, minor_unit) VALUES ('JPY', 0)");
            const page = await checked(list, 'JPY');
            strict_1.default.match(page.text, /10\.50* has more decimals than its currency/u);
            strict_1.default.match(page.text, /Debit 1,500(?:\.00)? JPY Credit 1,500(?:\.00)? JPY/u);
            await posted(page);
            const yen = await w.asOwner("SELECT amount::text FROM platform.ledger_lines WHERE currency_code = 'JPY' AND side = 'D'");
            strict_1.default.deepEqual(yen, [{ amount: '1500' }]);
        });
        await t.test('the same list twice, both read before the yes', async () => {
            const list = listOf([{ n: '60', legs: rent('6.00') }]);
            const [one, two] = [await checked(list), await checked(list)];
            strict_1.default.match(two.text, /New 1 record/u);
            const was = await w.entryCount();
            await posted(one);
            await posted(two);
            strict_1.default.equal(await w.entryCount(), was + 1, 'it was posted twice');
        });
        await t.test('the yes to turning an entry back is given for what was read alone', async () => {
            const { entry, operationMediation } = w.app.runtime;
            const asked = (operation, more = {}) => entry.run({ headers: { cookie: 'northstar-demo-actor=manager' } }, (view) => Promise.resolve(operationMediation.issueTurnBackGrant(view, `${monthly_books_world_js_1.NS}:operation.${operation}`, {
                recordId: (0, node_crypto_1.randomUUID)(),
                expectedRevision: 3,
                arguments: {
                    reversalDigest: 'a'.repeat(64),
                    reverseOn: day,
                    ...more,
                },
            })));
            strict_1.default.ok(await asked('bookkeeping_draft_post'));
            const post = (operation, given) => entry.run({ headers: { cookie: 'northstar-demo-actor=manager' } }, (view) => Promise.resolve(operationMediation.issueJournalGrant(view, `${monthly_books_world_js_1.NS}:operation.${operation}`, {
                recordId: (0, node_crypto_1.randomUUID)(),
                expectedRevision: 2,
                arguments: given,
            })));
            const postingDigest = 'b'.repeat(64);
            strict_1.default.ok(await post('bookkeeping_draft_post', { postingDigest }));
            for (const no of [
                () => asked('bookkeeping_draft_post', { reversalDigest: '' }),
                () => asked('bookkeeping_draft_post', { reverseOn: 'soon' }),
                () => asked('bookkeeping_draft_post', { application: {} }),
                () => asked('bookkeeping_draft_archive'),
                () => post('bookkeeping_draft_archive', { postingDigest }),
                () => post('bookkeeping_draft_post', {}),
                () => post('bookkeeping_draft_post', { postingDigest, more: 1 }),
            ])
                await strict_1.default.rejects(no, /requires a server-issued confirmation/u);
        });
        await t.test('a posting that was stopped is taken up again', async () => {
            const list = listOf(Array.from({ length: 40 }, (_, at) => ({
                n: `R${String(at)}`,
                legs: rent('1.00'),
            })));
            const page = await checked(list);
            const { jobId } = page;
            const was = await w.entryCount();
            const bulkJobs = w.app.runtime.bulkJobs;
            const now = (run) => w.app.runtime.entry.run({ headers: { cookie: 'northstar-demo-actor=manager' } }, run);
            await now((view) => bulkJobs.begin(view, agent_world_js_1.COMPANY, jobId, (0, node_crypto_1.randomUUID)()));
            await now((view) => bulkJobs.advance(view, agent_world_js_1.COMPANY, jobId, 1));
            await now((view) => bulkJobs.turn(view, agent_world_js_1.COMPANY, jobId, 'stop'));
            await new Promise((resolve) => setTimeout(resolve, 3_000));
            const stopped = await now((view) => bulkJobs.look(view, agent_world_js_1.COMPANY, jobId));
            strict_1.default.ok(stopped.done > 0 && stopped.rest > 0, String(stopped.done));
            strict_1.default.equal(await w.entryCount(), was + stopped.done);
            const rest = await w.settle(books_in_world_js_1.JOURNAL, await w.pressJob(books_in_world_js_1.JOURNAL, await w.look(books_in_world_js_1.JOURNAL, jobId), 'rest'));
            strict_1.default.match((0, books_in_world_js_1.words)(rest.html), new RegExp(`New ${String(stopped.rest)} records?`, 'u'));
            await w.settle(books_in_world_js_1.JOURNAL, await w.pressJob(books_in_world_js_1.JOURNAL, rest, 'begin'));
            strict_1.default.equal(await w.entryCount(), was + 40);
        });
        await t.test('an entry that ended on a day it named itself is still in', async () => {
            const list = listOf([{ n: '70', legs: rent('7.00') }]);
            const { jobId } = await posted(await checked(list));
            const [entry] = await w.asOwner(`SELECT x.record_id AS id FROM platform.ledger_entries x JOIN platform.ledger_lines l USING (tenant_id, environment_id, company_id, entry_id)
              WHERE x.entry_kind = 'manual' AND l.side = 'D' AND l.amount = 700`);
            const undo = await w.postForm(books_in_world_js_1.JOURNAL, {
                importAction: 'takeBack',
                importId: jobId,
            });
            await w.settle(books_in_world_js_1.JOURNAL, await w.pressJob(books_in_world_js_1.JOURNAL, undo, 'begin'));
            // By hand it counts as gone.
            strict_1.default.match((await checked(list)).text, /New 1 record/u);
            // With a day of its own on the journal it does not.
            const { name, column } = w.table(monthly_books_world_js_1.DRAFT);
            await w.pool.query(`UPDATE ${name} SET ${column(`${monthly_books_world_js_1.NS}:field.bookkeeping_draft_reverse_on`)} = $2 WHERE record_id = $1`, [entry.id, day]);
            strict_1.default.match((await checked(list)).text, /In already, not added again 1 record/u, 'an entry that reversed itself was brought in a second time');
        });
        await t.test('without the right to post nothing is taken back', async () => {
            const how = { actor: 'buyer' };
            await g.holds('buyer', agent_world_js_1.COMPANY);
            const { jobId } = await posted(await checked(listOf([{ n: '80', legs: rent('8.00') }]), 'CAD', how), how);
            const was = await w.entryCount();
            const back = () => w.postForm(books_in_world_js_1.JOURNAL, { importAction: 'takeBack', importId: jobId }, how);
            // The right of the ledger is gone: each says so, and stays open.
            await g.holds('buyer', agent_world_js_1.COMPANY, [
                'northstar.ledger:permission.journal_post',
            ]);
            const done = await w.settle(books_in_world_js_1.JOURNAL, await w.pressJob(books_in_world_js_1.JOURNAL, await back(), 'begin', how), how);
            strict_1.default.match((0, books_in_world_js_1.words)(done.html), /Taken back: 0\. Stay: 1\./u);
            strict_1.default.match((0, books_in_world_js_1.words)(done.html), /You do not have the right to undo this now/u, `the reason that is told is not the reason: ${(0, books_in_world_js_1.words)(done.html)}`);
            strict_1.default.doesNotMatch(done.html, /data-import-another-day/u);
            strict_1.default.equal(await w.entryCount(), was);
            // The right of Post itself: then nobody is asked for a yes.
            await g.holds('buyer', agent_world_js_1.COMPANY, [
                `${monthly_books_world_js_1.NS}:permission.bookkeeping_draft_post`,
            ]);
            strict_1.default.equal((await back()).status, 404);
            await strict_1.default.rejects(w.app.runtime.entry.run({ headers: { cookie: 'northstar-demo-actor=buyer' } }, (view) => w.app.runtime.bulkJobs.undo(view, agent_world_js_1.COMPANY, jobId)), /You may not take this back/u, 'who may not post is asked for a yes to taking it back');
            strict_1.default.equal(await w.entryCount(), was);
            // With both again it goes back.
            await g.holds('buyer', agent_world_js_1.COMPANY);
            await w.settle(books_in_world_js_1.JOURNAL, await w.pressJob(books_in_world_js_1.JOURNAL, await back(), 'begin', how), how);
            strict_1.default.equal(await w.entryCount(), was + 1);
        });
    });
});
