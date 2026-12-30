"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-579 (estimate 78 s)
const strict_1 = __importDefault(require("node:assert/strict"));
const node_crypto_1 = require("node:crypto");
const node_test_1 = __importDefault(require("node:test"));
const staff_books_form_js_1 = require("../helpers/staff-books-form.js");
const staff_books_start_js_1 = require("../helpers/staff-books-start.js");
const staff_browser_fixture_js_1 = require("../helpers/staff-browser-fixture.js");
const staff_planning_session_js_1 = require("../helpers/staff-planning-session.js");
const staff_reversing_journal_js_1 = require("../helpers/staff-reversing-journal.js");
const visible_text_js_1 = require("../helpers/visible-text.js");
const JOURNAL_RIGHT = {
    permissionId: 'northstar.ledger:permission.journal_post',
    resourceId: 'northstar.ledger:capability.journal',
};
// SIGNIN-CARE-1: in the deployed sign-in no worker reverses a journal, so its
// month could never be closed. The refusal names the journal; a person who may
// post it opens it there, reads the exact mirror and confirms it, once. Every
// step below is a page of the signed-in ERP or a press of one.
(0, node_test_1.default)('a journal that was to be reversed is reversed by hand, once, and the month closes', async (t) => {
    // A review is held by the server that drew it: one server per session, as a
    // deployment's load balancer keeps it. The books Task helper checks both.
    let sticky = false;
    await (0, staff_browser_fixture_js_1.withStaffBrowser)(async (f) => {
        const { handle, actor, visit } = await (0, staff_planning_session_js_1.planningSession)(f);
        const books = await (0, staff_reversing_journal_js_1.reversingJournals)(f, handle, actor.principalId);
        await books.books('2026-01-01');
        const unit = await books.unit('Unit 17');
        const draft = await books.post('2026-01-10', '2026-01-31', unit);
        const later = await books.post('2026-01-12', '2099-01-31', unit, '80');
        const [original] = await books.stored(draft);
        strict_1.default.ok(original);
        const close = async () => {
            sticky = false;
            const { confirmed } = await (0, staff_books_form_js_1.staffBooksForm)(f, handle).run(f.company, staff_reversing_journal_js_1.CLOSE_BOOKS, { date: '2026-01-31', prior: '', acknowledged: '' });
            sticky = true;
            return confirmed.html;
        };
        const journal = (0, staff_reversing_journal_js_1.journalPage)(f.company, draft);
        /** The last press alone, as the ERP's login: the ledger's own checks,
         * with nothing before them. Rolled back whatever it answers. */
        const lastPress = async (recordId, reversalDigest) => {
            const client = await f.pool.connect();
            const [grant, key] = [(0, node_crypto_1.randomUUID)(), (0, node_crypto_1.randomUUID)()];
            const { rows } = await client.query(`SELECT p.release_id AS release, p.fence::text AS fence, e.policy_version::text AS policy
             FROM platform.active_release_pointers p JOIN platform.current_policy_epochs e USING (tenant_id,environment_id)
            WHERE (p.tenant_id,p.environment_id)=($1,$2)`, [f.realm.tenantId, f.realm.environmentId]);
            const { release, fence, policy } = rows[0];
            const { expectedRevision } = held.review.input;
            const input = JSON.stringify({
                recordId,
                expectedRevision,
                arguments: { reversalDigest },
            });
            try {
                await client.query('BEGIN');
                await client.query(`SELECT platform.ledger_attest_approval($1,'northstar.ledger:capability.general_ledger',$2,$3,$4,$4,$5,$6,$7,$8,$9,'UI')`, [
                    grant,
                    f.realm.tenantId,
                    f.realm.environmentId,
                    actor.principalId,
                    release,
                    fence,
                    staff_reversing_journal_js_1.JOURNAL_POST,
                    key,
                    input,
                ]);
                await client.query(`SELECT set_config('north_star.tenant_id',$1,true),set_config('north_star.environment_id',$2,true),
                    set_config('north_star.principal_id',$3,true),set_config('north_star.request_id',$4,true)`, [
                    f.realm.tenantId,
                    f.realm.environmentId,
                    actor.principalId,
                    (0, node_crypto_1.randomUUID)(),
                ]);
                await client.query('SET LOCAL ROLE north_star_runtime');
                await client.query(`SELECT platform.ledger_apply_reversal_post($1,$2,$3,$4,$5,'UI',$6,$7)`, [
                    grant,
                    release,
                    fence,
                    staff_reversing_journal_js_1.JOURNAL_POST,
                    key,
                    'northstar.current-policy/' + policy,
                    input,
                ]);
                return 'posted';
            }
            catch (error) {
                return error.message;
            }
            finally {
                await client.query('ROLLBACK');
                client.release();
            }
        };
        const held = await books.review(draft);
        const digest = held.review.input.arguments
            .reversalDigest;
        await t.test('the refused close names the journal and links to it', async () => {
            const refused = await close();
            const said = /<div role="alert" data-close-stopped="reversals">([\s\S]*?)<\/div>/u.exec(refused)?.[1];
            strict_1.default.ok(said, 'the refused close does not say why');
            strict_1.default.equal(await books.closedThrough(), null);
            strict_1.default.match(said, /The books were not closed\./u);
            const links = [
                ...said.matchAll(/<a href="([^"]+)">([^<]+)<\/a>, to be reversed on ([\d-]+)/gu),
            ].map((link) => link.slice(1));
            strict_1.default.deepEqual(links.map(([, name, day]) => [name, day]), [['Journal entry 1', '2026-01-31']], 'it does not name exactly the one journal that is due');
            strict_1.default.equal(links[0][0].replaceAll('&amp;', '&'), journal);
            strict_1.default.doesNotMatch(refused, /Retry same request/u);
        });
        const press = (html, fields) => new URLSearchParams({
            _csrf: /name="_csrf" value="([^"]+)"/u.exec(html)[1],
            idempotencyKey: (0, node_crypto_1.randomUUID)(),
            ...fields,
        });
        await t.test('without the right to post journals there is nothing to press', async () => {
            const taken = await books.review(draft);
            await (0, staff_books_start_js_1.unseatOwner)(f.pool, f.realm, JOURNAL_RIGHT.permissionId);
            const page = await visit(journal);
            const pressed = await visit(journal, press(page.html, { operationId: staff_reversing_journal_js_1.JOURNAL_POST, recordId: draft }));
            const confirmed = await books.press(taken);
            const last = await lastPress(draft, digest);
            await (0, staff_planning_session_js_1.ownerHolds)(f.pool, f.realm, JOURNAL_RIGHT);
            strict_1.default.notEqual(confirmed, 'succeeded', 'a review taken before the right was lost still posted');
            strict_1.default.equal(last, 'ledger.unavailable', 'the last press does not ask for the right to post journals');
            strict_1.default.equal((await books.stored(draft)).length, 1);
            strict_1.default.equal(page.status, 200);
            strict_1.default.doesNotMatch(page.html, /data-journal-reversal/u, 'the reversal is offered to a person who may not post journals');
            strict_1.default.doesNotMatch(pressed.html, /confirmationGrant/u, 'a person who may not post journals got a reversal to confirm');
        });
        await t.test('the last press posts only what was read', async () => {
            strict_1.default.equal(await lastPress(draft, digest), 'posted');
            strict_1.default.equal(await lastPress(draft, '0'.repeat(64)), 'ledger.previewChanged', 'the last press posted without the digest of what was read');
            strict_1.default.equal((await books.stored(draft)).length, 1);
        });
        await t.test('the journal shows the exact mirror, and the press posts it', async () => {
            const page = await visit(journal);
            strict_1.default.match(page.html, /data-journal-reversal="due"/u);
            const shown = await visit(journal, press(page.html, { operationId: staff_reversing_journal_js_1.JOURNAL_POST, recordId: draft }));
            strict_1.default.equal(shown.status, 200);
            strict_1.default.match(shown.html, /Post the reversal of journal entry 1, dated 2026-01-31\./u);
            const rows = (0, visible_text_js_1.bodyRows)(shown.html).map((row) => [...row.matchAll(/<td[^>]*>([^<]*)<\/td>/gu)].map(([, cell]) => cell));
            strict_1.default.equal((await books.stored(draft)).length, 1, 'the review alone posted something');
            const confirm = new URLSearchParams([
                ...shown.html.matchAll(/<input type="hidden" name="([^"]+)" value="([^"]*)">/gu),
            ].map((input) => [input[1], input[2]]));
            strict_1.default.equal((await visit(journal, confirm)).status, 200);
            const mirror = {
                kind: 'reversal',
                day: '2026-01-31',
                lines: original.lines.map((line) => line.replace(/ ([DC]) /u, (_, side) => side === 'D' ? ' C ' : ' D ')),
            };
            strict_1.default.deepEqual(await books.stored(draft), [original, mirror]);
            strict_1.default.deepEqual(rows, [
                ['6000', '', '350.00', 'Unit 17'],
                ['1000', '350.00', '', ''],
            ], 'the review does not show the exact opposite of the entry');
            // The same press again, and a new look: nothing more to post.
            await visit(journal, confirm);
            strict_1.default.deepEqual(await books.stored(draft), [original, mirror]);
            strict_1.default.match((0, staff_reversing_journal_js_1.panelText)((await visit(journal)).html, 'data-journal-reversal') ??
                '', /was reversed on 2026-01-31 by journal entry 3, confirmed by Pilot owner\./u);
        });
        await t.test('the month then closes', async () => {
            strict_1.default.match(await close(), /<section\b[^>]*\sdata-task-result\srole="status"/u);
            strict_1.default.equal(await books.closedThrough(), '2026-01-31');
        });
        await t.test('never before its day, and by two people at once only once', async () => {
            strict_1.default.match((await visit((0, staff_reversing_journal_js_1.journalPage)(f.company, later))).html, /data-journal-reversal="later"/u);
            await strict_1.default.rejects(books.review(later), /ledger\.reversalNotDue/u);
            // Only the database owner can move the reversal clock (0154).
            const clock = (instant) => f.pool.query(`CREATE OR REPLACE FUNCTION north_star_internal.ledger_reversal_clock() RETURNS timestamptz
             LANGUAGE sql STABLE SET search_path = pg_catalog, pg_temp AS $$ SELECT '${instant}'::timestamptz $$`);
            await clock('2099-02-02T12:00:00Z');
            const [first, second, early] = [
                await books.review(later),
                await books.review(later),
                await books.review(later),
            ];
            await clock('2099-01-30T12:00:00Z');
            strict_1.default.equal(await books.press(early), 'ledger.reversalNotDue', 'a reversal was posted before its day');
            strict_1.default.equal((await books.stored(later)).length, 1);
            await clock('2099-02-02T12:00:00Z');
            strict_1.default.deepEqual((await Promise.all([books.press(first), books.press(second)])).sort(), ['ledger.reversalPosted', 'succeeded'], 'the second of two presses was not told that the reversal is posted');
            strict_1.default.equal((await books.stored(later)).length, 2, 'two presses did not leave exactly one reversal');
        });
    }, {
        drafts: true,
        initial: (0, staff_reversing_journal_js_1.reversingJournalInitial)(),
        sticky: () => sticky,
    });
});
