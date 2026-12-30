"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-587 (estimate 107 s)
const strict_1 = __importDefault(require("node:assert/strict"));
const node_child_process_1 = require("node:child_process");
const node_util_1 = require("node:util");
const node_test_1 = __importDefault(require("node:test"));
const staff_books_form_js_1 = require("../helpers/staff-books-form.js");
const staff_browser_fixture_js_1 = require("../helpers/staff-browser-fixture.js");
const staff_planning_session_js_1 = require("../helpers/staff-planning-session.js");
const staff_reversing_journal_js_1 = require("../helpers/staff-reversing-journal.js");
const staff_worker_process_js_1 = require("../helpers/staff-worker-process.js");
// SIGNIN-CARE-1: the deployed staff worker, as its own process. It does no
// housekeeping of its own accord; named, it reverses a journal on its day.
/** The part of a company's page that names them. */
const REVERSALS_PART = 'data-record-part="default/northstar.journals:source.to_reverse"';
(0, node_test_1.default)('the staff worker reverses a journal only when its deployment names it', async (t) => {
    await (0, staff_browser_fixture_js_1.withStaffBrowser)(async (f) => {
        const { handle, actor, visit } = await (0, staff_planning_session_js_1.planningSession)(f);
        const books = await (0, staff_reversing_journal_js_1.reversingJournals)(f, handle, actor.principalId);
        await books.books('2026-01-01');
        const unit = await books.unit('Unit 17');
        const draft = await books.post('2026-01-10', '2026-01-31', unit);
        const later = await books.post('2026-01-12', '2099-01-31', unit);
        const [original] = await books.stored(draft);
        strict_1.default.ok(original);
        const settings = async () => (0, staff_reversing_journal_js_1.panelText)((await visit('/?customize=activation')).html, 'data-housekeeping') ?? '';
        const today = async () => {
            const page = await visit('/?' +
                new URLSearchParams({
                    surface: 'northstar.app:surface.inventory_today',
                    'northstar.app:parameter.on_hand_legal_entity_id': f.company,
                }).toString());
            strict_1.default.equal(page.status, 200, 'Today did not open');
            return (0, staff_reversing_journal_js_1.panelText)(page.html, 'data-reversals-waiting');
        };
        const COMPANY = '/?surface=northstar.app%3Asurface.legal_entity_detail&record=' +
            f.company;
        await t.test('before it is opened, the command and the pages say what waits', async () => {
            strict_1.default.ok(f.review);
            const { stdout } = await (0, node_util_1.promisify)(node_child_process_1.execFile)(process.execPath, ['--import', 'tsx', 'apps/api/src/staff-main.ts', 'housekeeping'], {
                env: {
                    ...process.env,
                    STAFF_TENANT_ID: f.realm.tenantId,
                    STAFF_ENVIRONMENT_ID: f.realm.environmentId,
                    STAFF_ERP_ORIGIN: f.realm.erpOrigin,
                    STAFF_IDENTITY_ORIGIN: f.realm.identityOrigin,
                    STAFF_RP_ID: f.realm.rpId,
                    STAFF_PUBLISHING_DATABASE_URL: f.review.databaseUrl('postgres'),
                },
            });
            strict_1.default.deepEqual(JSON.parse(stdout), {
                reversals: {
                    overdue: 1,
                    earliest: '2026-01-31',
                    totals: [{ currency: 'CAD', count: 1, amount: '350.00' }],
                },
                bookings: { waiting: 0 },
            });
            strict_1.default.deepEqual(await books.stored(draft), [original]);
            strict_1.default.match(books.cards[0], /, to be reversed by hand on 2026-01-31$/u);
            const shown = await settings();
            strict_1.default.match(shown, /Reverse a journal on the day it names: off\./u);
            strict_1.default.match(shown, /1, CAD 350\.00 in all\./u);
            const notice = /1 journals?|A journal still has to be reversed/u;
            strict_1.default.match((await today()) ?? 'no notice on Today', notice);
            strict_1.default.match((0, staff_reversing_journal_js_1.panelText)((await visit(COMPANY)).html, REVERSALS_PART) ??
                'no notice on the company page', notice);
        });
        const passes = (output) => output.split('{"decisions":').length - 1;
        await t.test('absent: nothing runs, as before this packet', async () => {
            const worker = (0, staff_worker_process_js_1.startStaffWorkerProcess)(f);
            await worker.until(() => Promise.resolve(passes(worker.output()) >= 4), 'the worker made no passes');
            await worker.stop();
            strict_1.default.deepEqual(await books.stored(draft), [original], 'a worker nobody told to do so posted to the books');
            strict_1.default.doesNotMatch(worker.output(), /HOUSEKEEPING/u);
            const connected = await f.pool.query("SELECT FROM platform.ledger_scheduled_reversals WHERE state <> 'due' OR attempts <> 0");
            strict_1.default.equal(connected.rowCount, 0);
        });
        await t.test('a wrong name stops the worker, with the names it takes', async () => {
            const worker = (0, staff_worker_process_js_1.startStaffWorkerProcess)(f, 1, {
                STAFF_WORKER_HOUSEKEEPING: 'reversal@2026-12-23/9',
            });
            const deadline = Date.now() + 30_000;
            while (!worker.output().includes('STAFF_SERVICE_EXITED') &&
                Date.now() < deadline)
                await new Promise((resolve) => setTimeout(resolve, 200));
            await worker.stop();
            strict_1.default.match(worker.output(), /STAFF_SERVICE_EXITED/u);
            strict_1.default.equal(passes(worker.output()), 0);
        });
        await t.test('without its ruling the job does not start, and the worker does', async () => {
            const before = await books.stored(draft);
            const worker = (0, staff_worker_process_js_1.startStaffWorkerProcess)(f, 1, {
                STAFF_WORKER_HOUSEKEEPING: 'reversals',
            });
            await worker.until(() => Promise.resolve(passes(worker.output()) >= 4), 'the worker made no passes');
            await worker.stop();
            strict_1.default.deepEqual(await books.stored(draft), before, 'a job opened without a ruling posted to the books');
            strict_1.default.match(worker.output(), /STAFF_HOUSEKEEPING_REFUSED \{"work":"reversals"/u);
        });
        await t.test('named: the exact mirror once, on its day, and the month closes', async () => {
            const named = { STAFF_WORKER_HOUSEKEEPING: staff_reversing_journal_js_1.RULED };
            const second = await books.post('2026-01-15', '2026-01-31', unit);
            const worker = (0, staff_worker_process_js_1.startStaffWorkerProcess)(f, 1, named);
            await worker.until(async () => (await books.stored(second)).length > 1, 'the due reversal was not posted');
            await worker.stop();
            strict_1.default.match(worker.output(), /STAFF_HOUSEKEEPING \{"reversals":\d\}/u);
            const again = (0, staff_worker_process_js_1.startStaffWorkerProcess)(f, 1, named);
            await again.until(() => Promise.resolve(passes(again.output()) >= 3), 'the second worker made no passes');
            await again.stop();
            strict_1.default.deepEqual(await books.stored(draft), [
                original,
                {
                    kind: 'reversal',
                    day: '2026-01-31',
                    lines: original.lines.map((line) => line.replace(/ ([DC]) /u, (_, side) => side === 'D' ? ' C ' : ' D ')),
                },
            ]);
            strict_1.default.equal((await books.stored(second)).length, 2);
            strict_1.default.equal((await books.stored(later)).length, 1);
            const { confirmed } = await (0, staff_books_form_js_1.staffBooksForm)(f, handle).run(f.company, staff_reversing_journal_js_1.CLOSE_BOOKS, { date: '2026-01-31', prior: '', acknowledged: '' });
            strict_1.default.doesNotMatch(confirmed.html, /data-close-stopped/u);
            strict_1.default.equal(await books.closedThrough(), '2026-01-31');
        });
        await t.test('the pages say who, what runs here, and why one could not be posted', async () => {
            strict_1.default.match((0, staff_reversing_journal_js_1.panelText)((await visit((0, staff_reversing_journal_js_1.journalPage)(f.company, draft))).html, 'data-journal-reversal') ?? '', /posted by the system, approved by Pilot owner with the journal itself\./u);
            strict_1.default.match(await settings(), /Reverse a journal on the day it names: on since [\d-]+, under the owner’s ruling of 2026-12-23, answer 9\./u);
            strict_1.default.equal(await today(), null);
            // The entry becomes the source of an asset in service: the ledger
            // refuses its mirror by that name (0212) until the asset is gone.
            const blocked = await books.post('2026-02-03', '2026-02-28', unit, '90');
            strict_1.default.match(books.cards.at(-1), /, reversing automatically on 2026-02-28$/u);
            await f.pool.query(`CREATE FUNCTION public.asset_in_service() RETURNS trigger LANGUAGE plpgsql AS $$ BEGIN
               IF NEW.reverses_entry_id = TG_ARGV[0]::uuid THEN RAISE EXCEPTION 'fixedAsset.sourceCapitalized: %', 'in service'; END IF;
               RETURN NEW; END $$`);
            const { rows } = await f.pool.query('SELECT entry_id FROM platform.ledger_entries WHERE record_id=$1', [blocked]);
            await f.pool.query(`CREATE TRIGGER asset_in_service BEFORE INSERT ON platform.ledger_entries
             FOR EACH ROW EXECUTE FUNCTION public.asset_in_service('${rows[0].entry_id}')`);
            const worker = (0, staff_worker_process_js_1.startStaffWorkerProcess)(f, 1, {
                STAFF_WORKER_HOUSEKEEPING: staff_reversing_journal_js_1.RULED,
            });
            await worker.until(() => Promise.resolve(worker.output().includes('LEDGER_REVERSAL_DEFERRED')), 'the refused reversal was not tried');
            await worker.stop();
            const why = /The system tried to post it on \d{1,2} \w+ \d{4}, \d\d:\d\d and could not\. A fixed asset in service was registered from this entry\. Withdraw that asset first, or ask your bookkeeper/u;
            const page = (0, staff_reversing_journal_js_1.journalPage)(f.company, blocked);
            for (const [where, text] of [
                [
                    'the journal',
                    (0, staff_reversing_journal_js_1.panelText)((await visit(page)).html, 'data-journal-reversal'),
                ],
                ['Today', await today()],
                [
                    'the company page',
                    (0, staff_reversing_journal_js_1.panelText)((await visit(COMPANY)).html, REVERSALS_PART),
                ],
            ])
                strict_1.default.match(text ?? '', why, where + ' does not say why the reversal was not posted');
            const press = async () => books.press(await books.review(blocked));
            strict_1.default.match(await press(), /^The reversal was not posted\. A fixed asset in service/u);
            strict_1.default.equal((await books.stored(blocked)).length, 1);
            await f.pool.query('DROP TRIGGER asset_in_service ON platform.ledger_entries');
            strict_1.default.equal(await press(), 'succeeded');
            strict_1.default.equal((await books.stored(blocked)).length, 2);
            strict_1.default.equal(await today(), null, 'the notice outlived the reversal');
        });
    }, { drafts: true, initial: (0, staff_reversing_journal_js_1.reversingJournalInitial)() });
});
