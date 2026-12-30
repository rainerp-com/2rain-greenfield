"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-874 (estimate 90 s)
/**
 * BOOKS-IN-1 in the chat: a file whose entries are posted. The card of the yes
 * says so with its sums, both ways, and the limits a company set for the AI on
 * what moves money hold for it as for a single Post. The answers of the model are
 * the calls below; no AI service is asked.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_crypto_1 = require("node:crypto");
const node_test_1 = __importDefault(require("node:test"));
const surface_runtime_js_1 = require("../../apps/web/src/surface-runtime.js");
const immediate_edits_js_1 = require("../../packages/domain/src/app/immediate-edits.js");
const session_js_1 = require("../../packages/operations-agent/src/session.js");
const agent_world_js_1 = require("../agent/agent-world.js");
const books_in_world_js_1 = require("../helpers/books-in-world.js");
const monthly_books_world_js_1 = require("../helpers/monthly-books-world.js");
const workbook_js_1 = require("../helpers/workbook.js");
const PERSON = { cookie: 'northstar-demo-actor=manager' };
const limit = (more = {}) => ({
    limitId: (0, node_crypto_1.randomUUID)(),
    kinds: ['moneyMoving'],
    recordTypeIds: 'all',
    how: 'never',
    when: 'always',
    above: null,
    ...more,
});
const cad = (cents) => ({ currency: 'CAD', amount: cents });
(0, node_test_1.default)('a file that posts, brought in and taken back in the chat', async (t) => {
    await (0, books_in_world_js_1.withBooksIn)('books-in-chat', [(0, books_in_world_js_1.entriesPage)()], async (w) => {
        const { runtime } = w.app;
        const day = (0, monthly_books_world_js_1.firstOf)(-1);
        const name = 'journal.xlsx';
        const bytes = (0, workbook_js_1.workbook)([
            {
                name: 'Journal',
                rows: [
                    ['Entry number', 'Date', 'Memo', 'Account', 'Debit', 'Credit'],
                    ['1', day, 'Rent', '6000', '350.00', ''],
                    ['1', day, 'Rent', '1010', '', '350.00'],
                    ['2', day, 'Sales', '1010', '1200.50', ''],
                    ['2', day, 'Sales', '4000', '', '1200.50'],
                    ['3', day, 'No account', '6000', '5.00', ''],
                    ['3', day, 'No account', '9999', '', '5.00'],
                ],
            },
        ]);
        const kept = await runtime.entry.run({ headers: PERSON }, (view) => runtime.fileImport.jobs.keep(view, agent_world_js_1.COMPANY, { bytes, name }));
        strict_1.default.ok('job' in kept, JSON.stringify(kept));
        let limits = [];
        let cards = [];
        /** What the person says to a card. */
        let yes = false;
        /** What happens while the person reads the card. */
        let meanwhile = () => { };
        const session = () => new session_js_1.OperationsAgentSession({
            runtime,
            personHeaders: PERSON,
            companyId: agent_world_js_1.COMPANY,
            immediateEdits: (0, immediate_edits_js_1.firstPartyImmediateEdits)(),
            filePages: surface_runtime_js_1.fileImportPages,
            limits: {
                read: () => Promise.resolve(limits),
                somebodyThere: () => true,
            },
            approve: (card) => {
                cards.push(card);
                meanwhile();
                return Promise.resolve(yes);
            },
        });
        const reading = { currencies: { Debit: 'CAD', Credit: 'CAD' } };
        /** Plans it, and does it where the plan was approved. */
        const does = async (intent) => {
            cards = [];
            const chat = session();
            const plan = (await chat.call('erp_plan', { intents: [intent] }))
                .content;
            if (typeof plan.planId !== 'string')
                return { plan, done: null };
            const done = (await chat.call('erp_execute', {
                planId: plan.planId,
                executionIdempotencyKey: (0, node_crypto_1.randomUUID)(),
            })).content;
            return { plan, done };
        };
        const where = await does({ file: name });
        const [{ into }] = where.plan.into;
        const bring = { file: name, into, reading };
        const effect = () => String(cards[0]?.steps[0]?.effect);
        await t.test('“never” on what moves money refuses the plan', async () => {
            limits = [limit()];
            const { plan } = await does(bring);
            strict_1.default.equal(plan.outcome, 'refused', `the plan was made: ${JSON.stringify(plan).slice(0, 300)}`);
            strict_1.default.equal(cards.length, 0);
            strict_1.default.equal(await w.entryCount(), 0);
        });
        await t.test('a limit with an amount counts the entries once', async () => {
            // 350.00 and 1,200.50: 1,550.50 together, however many kinds it is of.
            limits = [limit({ kinds: 'all', above: cad(155050n) })];
            strict_1.default.notEqual((await does({ file: name })).plan.outcome, 'refused');
            limits = [limit({ kinds: 'all', above: cad(155049n) })];
            strict_1.default.equal((await does(bring)).plan.outcome, 'refused');
            strict_1.default.equal(await w.entryCount(), 0);
        });
        await t.test('one that is set between the card and the yes stops it', async () => {
            limits = [];
            yes = true;
            meanwhile = () => {
                limits = [limit()];
            };
            const { done } = await does(bring);
            meanwhile = () => { };
            strict_1.default.equal(cards.length, 1);
            strict_1.default.match(JSON.stringify(done), /does not let the AI do this/u);
            strict_1.default.equal(await w.entryCount(), 0, 'it was posted past the limit');
        });
        await t.test('the card says which rows count as one record', async () => {
            const both = 'both.xlsx';
            const rent = (side) => [
                '9',
                day,
                'Rent',
                side ? '1010' : '6000',
                side ? '' : '350.00',
                side ? '350.00' : '',
            ];
            const again = await runtime.entry.run({ headers: PERSON }, (view) => runtime.fileImport.jobs.keep(view, agent_world_js_1.COMPANY, {
                bytes: (0, workbook_js_1.workbook)([
                    {
                        name: 'Journal',
                        rows: [
                            ['Entry number', 'Date', 'Memo', 'Account', 'Debit', 'Credit'],
                            rent(0),
                            rent(1),
                            rent(0),
                            rent(1),
                        ],
                    },
                ]),
                name: both,
            }));
            strict_1.default.ok('job' in again, JSON.stringify(again));
            limits = [];
            yes = false;
            await does({
                file: both,
                into,
                reading: { ...reading, joined: 'one' },
            });
            yes = true;
            strict_1.default.match(effect(), /Debit together 700\.00 CAD/u);
            strict_1.default.match(effect(), /Rows 2, 3, 4 and 5 count as one record/u, 'the card does not say why it is 700.00');
            strict_1.default.equal(await w.entryCount(), 0);
        });
        let jobId = '';
        await t.test('the card says that it posts, and what comes to', async () => {
            limits = [limit({ kinds: 'all', above: cad(155050n) })];
            const { done, plan } = await does(bring);
            strict_1.default.equal(cards.length, 1, JSON.stringify(plan).slice(0, 500));
            const said = effect();
            strict_1.default.match(said, /adds 2 records with 4 lines/u);
            strict_1.default.match(said, /Each record is posted with its lines: debit and credit agree, or it stays out/u, 'the card does not say that it posts');
            strict_1.default.match(said, /Debit together 1,550\.50 CAD/u);
            strict_1.default.match(said, /Credit together 1,550\.50 CAD/u);
            strict_1.default.match(said, /nobody has them here: 9999/u);
            strict_1.default.match(JSON.stringify(done), /succeeded/u);
            jobId = /importJob=([0-9a-f-]{36})/u.exec(JSON.stringify(cards))[1];
            await w.settle('bookkeeping_draft', await w.look('bookkeeping_draft', jobId));
            strict_1.default.equal(await w.entryCount(), 2);
            strict_1.default.equal((await w.balances())['6000'], '35000');
        });
        await t.test('taking back says what is posted, and is limited', async () => {
            limits = [limit()];
            const no = await does({ job: jobId, turn: 'undo' });
            strict_1.default.equal(no.plan.outcome, 'refused');
            strict_1.default.equal(await w.entryCount(), 2);
            limits = [limit({ above: cad(155050n) })];
            const { done } = await does({ job: jobId, turn: 'undo' });
            const said = effect();
            strict_1.default.match(said, /takes “journal\.xlsx” back: 2 records/u);
            strict_1.default.match(said, /The exact opposite of each is posted, on its own day/u, 'the card says something else than what is done');
            strict_1.default.match(said, /Together 1,?550\.50 CAD is undone/u);
            strict_1.default.doesNotMatch(said, /archived/u);
            strict_1.default.match(JSON.stringify(done), /succeeded/u);
            const back = /"jobId":"([0-9a-f-]{36})"/u.exec(JSON.stringify(done))?.[1];
            if (back)
                await w.settle('bookkeeping_draft', await w.look('bookkeeping_draft', back));
            strict_1.default.equal(await w.entryCount(), 4);
            strict_1.default.equal((await w.balances())['6000'], '0');
        });
    });
});
