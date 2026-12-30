"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-25 (estimate 781 s)
const node_test_1 = __importDefault(require("node:test"));
const strict_1 = __importDefault(require("node:assert/strict"));
const from_blank_debts_js_1 = require("../helpers/from-blank-debts.js");
const from_blank_journey_js_1 = require("../helpers/from-blank-journey.js");
const owner_clicks_journey_js_1 = require("../helpers/owner-clicks-journey.js");
const owner_clicks_js_1 = require("../helpers/owner-clicks.js");
const owner_clicks_designs_js_1 = require("../helpers/owner-clicks-designs.js");
const owner_clicks_repair_js_1 = require("../helpers/owner-clicks-repair.js");
const staff_browser_fixture_js_1 = require("../helpers/staff-browser-fixture.js");
const staff_browser_sign_in_js_1 = require("../helpers/staff-browser-sign-in.js");
const staff_worker_process_js_1 = require("../helpers/staff-worker-process.js");
const QUOTES = {
    name: 'Quotes',
    title: 'Quotes: new record type and 6 more changes',
    header: { type: 'Party', name: 'Customer' },
    lines: 'Quoted lines',
    value: 'Quantity',
    valueType: 'Decimal (up to 20 whole digits and 9 decimal places)',
    columns: [['Price', 'Money in the record’s currency']],
    line: { type: 'Item', name: 'Product' },
    stock: 'Plan outgoing stock · Committed',
};
const DESK = {
    name: 'Quote desk',
    permissions: [
        'Quotes read',
        'Quoted lines read',
        'legal_entity read',
        'Approve Open',
    ],
};
const READER = {
    name: 'Quote reader',
    permissions: ['Quotes read', 'Quoted lines read', 'legal_entity read'],
};
// APPROVAL-FORM-2, slice 3. From a blank company, through the deployed staff
// ERP, identity and worker processes, with only the two hosting debts, the
// owner puts an approval on a move by clicking, names the staff role that
// decides it, and takes it off again: six designs, each sent, approved and
// live on the pages. Between, three people at three computers: the owner asks,
// Lee (who may only read) is offered nothing, Sam (the named role) decides;
// Sam loses the role before the approval is used, so it no longer counts, and
// the owner, now the only person with the right, replaces it.
//
// Not clicked: home, the Staff and Decisions pages the owner opens to manage
// people, the invitation links, and the quote's address, which the owner
// hands over (no list offers it, SHARED-LISTS-1). A design that goes live
// voids a waiting request, so the owner asks after the last one. All pages'
// request logs together match the ERP listener's one for one.
(0, node_test_1.default)('an owner puts an approval on a move, names who decides, has it decided by that person, and takes it off', async (t) => {
    const clock = (0, from_blank_journey_js_1.phaseClock)();
    const debts = new from_blank_debts_js_1.DebtLedger();
    const requests = [];
    let recording = true;
    const people = {};
    let worker;
    try {
        await (0, staff_browser_fixture_js_1.withStaffBrowser)(async (f) => {
            const { realm, pool } = f;
            worker = (0, staff_worker_process_js_1.startStaffWorkerProcess)(f);
            const browser = await (0, staff_browser_sign_in_js_1.launchStaffBrowser)(f);
            f.review.onClose(() => browser.close());
            let { page } = await (0, staff_browser_sign_in_js_1.ownerPageFor)(browser, f);
            let o = (people.owner = (0, owner_clicks_js_1.ownerClicks)(page, realm.erpOrigin, realm.identityOrigin));
            requests.splice(0);
            /** Enrol with a link and sign in, unwatched, at `from`'s computer. */
            const signsIn = async (token, from) => {
                recording = false;
                const context = await (await (0, staff_browser_sign_in_js_1.secondComputer)(f, from)).newContext();
                const theirs = await context.newPage();
                theirs.setDefaultTimeout(15000);
                await (0, staff_browser_sign_in_js_1.passkeyDevice)(context, theirs);
                await (0, staff_browser_sign_in_js_1.enroll)(theirs, f, token);
                await (0, staff_browser_sign_in_js_1.signIn)(theirs, f);
                await theirs.waitForLoadState('networkidle');
                recording = true;
                return theirs;
            };
            await o.watch();
            await (0, owner_clicks_journey_js_1.clickFirstLocation)(o);
            await (0, owner_clicks_journey_js_1.clickProductAndParties)(o, [['C-01', 'Customer A']]);
            await o.sidebar('Locations');
            await o.sidebar('Companies');
            await o.open('DEFAULT');
            const company = o.record();
            clock.mark('sign-in and first records');
            const goLive = async (title, entry, sentence) => {
                await (0, owner_clicks_designs_js_1.openDecisionsFromCustomize)(o, title);
                await (0, owner_clicks_designs_js_1.approveOnDecisions)(page, title, true, sentence ? [sentence] : []);
                await (0, owner_clicks_designs_js_1.waitUntilLive)(o, title, entry);
                clock.mark(title);
            };
            const approval = async (design) => goLive(await (0, owner_clicks_designs_js_1.clickApprovalDesign)(o, design), undefined, design.sentence);
            // Read only: who approved releases, and how. The install's own are
            // there before the first design and belong to no staff account.
            const approvals = async () => (await pool.query(`SELECT u.display_name AS by, a.staff_own_approval->>'reason' AS own, count(*)::int AS n
                 FROM platform.release_approvals a
                 LEFT JOIN platform.staff_accounts u
                   ON (u.tenant_id,u.environment_id,u.principal_id)
                    = (a.tenant_id,a.environment_id,a.approving_human_id::uuid)
                WHERE a.tenant_id=$1 AND a.environment_id=$2 GROUP BY 1, 2 ORDER BY 1 NULLS FIRST, 2`, [realm.tenantId, realm.environmentId])).rows;
            const installed = await approvals();
            strict_1.default.ok(installed.every(({ by, own }) => by === null && own === null), 'somebody approved a design before the first one was made');
            await goLive(await (0, owner_clicks_designs_js_1.clickRecordDesign)(o, QUOTES), 'Quotes');
            await approval({
                move: 'Quotes: Open',
                needed: true,
                title: 'Approval of Open: now needed',
                sentence: /Quotes "Open": now needs an approval, decided by anyone who may "Approve Open"/u,
            });
            await goLive(await (0, owner_clicks_designs_js_1.clickRoleDesign)(o, DESK));
            await goLive(await (0, owner_clicks_designs_js_1.clickRoleDesign)(o, READER));
            await approval({
                move: 'Quotes: Open (approved by anyone who may)',
                needed: true,
                who: 'Quote desk',
                title: 'Approval of Open: who approves',
                sentence: /Quotes "Open": .*the staff role "Quote desk"/u,
            });
            // The owner goes on at a second computer, with a spare passkey from
            // Manage sign-in: one address may send 30 sign-in and decision
            // requests in 15 minutes, and this journey needs 49. Five designs and
            // the spare key use 26 there; people and the last design 23 here.
            await page.goto(realm.identityOrigin + '/account');
            await page
                .getByRole('button', { name: 'Enroll a spare passkey' })
                .click();
            const spare = (await page.getByLabel('Enrollment link').inputValue()).split('#invite=')[1];
            strict_1.default.ok(spare, 'Manage sign-in handed over no enrolment link');
            page = await signsIn(spare, '127.0.0.5');
            o = people.office = (0, owner_clicks_js_1.ownerClicks)(page, realm.erpOrigin, realm.identityOrigin);
            await o.watch();
            clock.mark('the owner at a second computer');
            // A quote on the ordinary form; its address is read off the bar.
            const quote = async (name) => {
                await o.home();
                await o.sidebar('Quotes');
                await o.press('New');
                await o.fill('Name', name);
                await o.fill('Currency', 'CAD');
                await o.choose('Location', 'North', 'North depot');
                await o.choose('Customer', 'Customer', 'Customer A');
                await o.fill('Line 1 description', 'Seals');
                await o.fill('Line 1 quantity', '3');
                await o.fill('Line 1 price', '45');
                await o.choose('Line 1 product', 'Seal', 'Seal kit');
                await o.press('Save draft');
                strict_1.default.equal(await o.heading(), name);
                return o.address();
            };
            const address = await quote('Quote 1');
            // Sam and Lee are invited, enrol and sign in at their own computers,
            // and are each given their role.
            const joins = async (name, key, role, from) => {
                const { token, staffId } = await (0, owner_clicks_repair_js_1.inviteStaff)(page, f, name);
                const theirs = await signsIn(token, from);
                await (0, owner_clicks_repair_js_1.giveRole)(page, f, { staffId, person: name, company, role });
                const clicks = (people[key] = (0, owner_clicks_js_1.ownerClicks)(theirs, realm.erpOrigin, realm.identityOrigin));
                await clicks.watch();
                return { clicks, staffId };
            };
            const { clicks: sam, staffId: samId } = await joins('Sam Desk', 'sam', DESK.name, '127.0.0.3');
            const { clicks: lee } = await joins('Lee Reader', 'lee', READER.name, '127.0.0.4');
            clock.mark('Sam and Lee');
            // The owner asks. Their own request is not theirs to decide.
            const ask = async (at) => {
                await o.visit(at);
                await o.press('Open');
                strict_1.default.equal(await o.heading(), 'Open needs an approval');
                await o.press('Ask for approval');
                strict_1.default.equal(await o.heading(), 'Approval asked for');
                await o.press('Back to record');
            };
            await ask(address);
            strict_1.default.match(await o.text(), /Approval requests Open Pending/u);
            strict_1.default.ok(!(await o.offers('Approve')), 'the owner was offered their own request to decide');
            await lee.visit(address);
            strict_1.default.equal(await lee.heading(), 'Quote 1');
            for (const button of ['Approve', 'Decline'])
                strict_1.default.ok(!(await lee.offers(button)), 'a person outside the named role was offered the decision');
            await sam.visit(address);
            const asked = await sam.text();
            strict_1.default.match(asked, /Approval requests \S+ Pending Requested by Pilot owner/u, 'the approver is not told what is asked and by whom: ' + asked);
            await sam.fill('Reason', 'Price agreed');
            await sam.press('Approve');
            strict_1.default.match(await sam.text(), /Decision recorded\./u);
            clock.mark('asked and decided');
            // Sam leaves the role before the owner uses the approval.
            await (0, owner_clicks_repair_js_1.takeRole)(page, f, {
                staffId: samId,
                person: 'Sam Desk',
                company,
            });
            await o.visit(address);
            const lapsed = await o.text();
            strict_1.default.match(lapsed, /No longer counts .*Sam Desk may no longer approve it\./u, 'an approval by somebody who lost the right still counts: ' + lapsed);
            await o.fill('Reason', 'Sam left the desk; price checked');
            await o.press('Replace approval');
            strict_1.default.match(await o.text(), /Decision recorded\./u);
            const open = async (at) => {
                await o.visit(at);
                await o.press('Open');
                strict_1.default.equal((await o.preview()).title, 'Confirm Open');
                await o.press('Confirm Open');
                strict_1.default.match(await o.text(), /Open complete\./u);
            };
            await open(address);
            clock.mark('replaced and opened');
            // Off. A second quote was still waiting when it went live: it opens
            // with no question. The request disappears from its page without a
            // word (packet record, Found); what the page says is only printed.
            const waiting = await quote('Quote 2');
            await ask(waiting);
            await approval({
                move: 'Quotes: Open (approved by Quote desk)',
                needed: false,
                title: 'Approval of Open: taken off',
                sentence: /Quotes "Open": no longer needs an approval/u,
            });
            await o.visit(waiting);
            t.diagnostic('a request waiting when the approval was taken off: ' +
                (await o.text()));
            await open(waiting);
            clock.mark('taken off and opened');
            // Storage, read only, after the pages.
            const { rows: decisions } = await pool.query(`SELECT d.decision, a.display_name AS by, d.decided_as AS as, d.approver_role_key AS role,
                  d.decision_reason AS reason,
                  (SELECT array_agg(gone->>'name') FROM jsonb_array_elements(d.departures) gone) AS gone
             FROM platform.record_move_approval_decisions d
             JOIN platform.staff_accounts a
               ON (a.tenant_id,a.environment_id,a.principal_id)=(d.tenant_id,d.environment_id,d.decided_by)
            WHERE d.tenant_id=$1 AND d.environment_id=$2 ORDER BY d.recorded_at`, [realm.tenantId, realm.environmentId]);
            strict_1.default.deepEqual(decisions, [
                {
                    decision: 'APPROVED',
                    by: 'Sam Desk',
                    as: 'named-approver',
                    role: 'quote-desk',
                    reason: 'Price agreed',
                    gone: null,
                },
                {
                    decision: 'APPROVED',
                    by: 'Pilot owner',
                    as: 'sole-owner',
                    role: 'quote-desk',
                    reason: 'Sam left the desk; price checked',
                    gone: ['Sam Desk'],
                },
            ]);
            strict_1.default.deepEqual(await approvals(), [...installed, { by: 'Pilot owner', own: 'sole-owner', n: 6 }], 'a design was approved by someone else, or beside the pages');
            const { rows: size } = await pool.query(`SELECT ((SELECT sum(pg_database_size(oid)) FROM pg_database)
             + (SELECT sum(size) FROM pg_ls_waldir()))::bigint / 1048576 AS mb`);
            t.diagnostic('databases and write-ahead log, MB: ' + size[0].mb);
            const all = Object.entries(people);
            for (const [who, clicks] of all)
                clicks.assertClean('for ' + who);
            (0, owner_clicks_journey_js_1.assertBrowserOnly)(requests, all.flatMap(([, clicks]) => clicks.takeRequests()), all.flatMap(([, clicks]) => clicks.aborted()));
            for (const [, clicks] of all)
                clicks.stop();
            // The same approval put back is an ordinary new change: the design
            // (finding B) read that the service would refuse to record it.
            await (0, owner_clicks_designs_js_1.openBuilder)(o);
            const form = () => o.form('Preview approval');
            await o.reveal('Approval of a move');
            await o.fill('Move', 'Quotes: Open', form());
            await o.press('Preview approval');
            await o.press('Save draft', owner_clicks_js_1.COMPILE_WAIT);
            const again = await o.text();
            strict_1.default.match(again, /Draft saved for review/u);
            strict_1.default.ok(await o.offers('Send for review'), again);
        }, {
            drafts: true,
            blank: true,
            deployed: true,
            clientAddresses: true,
            debts,
            onErpRequest: ({ method, path }) => {
                if (recording)
                    requests.push({ method, path });
            },
        });
    }
    catch (error) {
        t.diagnostic('phases so far: ' + JSON.stringify(clock.seconds));
        t.diagnostic('staff worker: ' + (worker?.output().slice(-4000) ?? ''));
        if (error instanceof Error)
            error.message += Object.entries(people)
                .map(([who, clicks]) => `\nlast steps, ${who}:\n` + clicks.trace().slice(-12).join('\n'))
                .join('');
        throw error;
    }
    t.diagnostic(JSON.stringify(clock.seconds));
    (0, from_blank_debts_js_1.assertDebts)(debts, {
        operatorInstallsTenantWithCompany: 1,
        operatorInvitesFirstOwner: 1,
    });
});
