"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-503 (estimate 264 s)
const node_test_1 = __importDefault(require("node:test"));
const strict_1 = __importDefault(require("node:assert/strict"));
const from_blank_debts_js_1 = require("../helpers/from-blank-debts.js");
const from_blank_journey_js_1 = require("../helpers/from-blank-journey.js");
const owner_clicks_journey_js_1 = require("../helpers/owner-clicks-journey.js");
const owner_clicks_js_1 = require("../helpers/owner-clicks.js");
const owner_clicks_designs_js_1 = require("../helpers/owner-clicks-designs.js");
const owner_clicks_purchase_designs_js_1 = require("../helpers/owner-clicks-purchase-designs.js");
const staff_browser_fixture_js_1 = require("../helpers/staff-browser-fixture.js");
const staff_browser_sign_in_js_1 = require("../helpers/staff-browser-sign-in.js");
const staff_worker_process_js_1 = require("../helpers/staff-worker-process.js");
/** The owner presses Find receipt until the decision reads as recorded. */
async function untilRecorded(page) {
    for (const deadline = Date.now() + 90_000;;) {
        await page.getByRole('button', { name: 'Find receipt' }).click();
        const status = page.getByRole('status').filter({ hasText: /\S/u });
        const shown = (await status.first().textContent()) ?? '';
        if (shown.startsWith('Decision recorded'))
            return;
        strict_1.default.doesNotMatch(shown, /^Not applied/u, shown);
        strict_1.default.ok(Date.now() < deadline, 'the decision was not applied: ' + shown);
        await page.waitForTimeout(2000);
    }
}
// OWNER-JOURNEYS-5, the second-person path. A company where the owner is
// not alone: through the deployed staff ERP, identity and worker processes
// the owner clicks the first warehouse, invites a second person on Staff
// (who enrols and signs in on their own passkey in their own browser), and
// names them second approver on Decisions by picking the row that shows
// their name. The owner then clicks a design and sends it; Decisions no
// longer offers the owner their own change, and the second person finds it
// by the words its row shows, reviews it and confirms with their passkey;
// the owner sees it live in the sidebar. Both pages' request logs together
// match the ERP listener's one for one.
(0, node_test_1.default)('with a second approver chosen by name, the owner’s design is approved by that person', async (t) => {
    const clock = (0, from_blank_journey_js_1.phaseClock)();
    const debts = new from_blank_debts_js_1.DebtLedger();
    const requests = [];
    let recording = true;
    let clicks;
    let worker;
    try {
        await (0, staff_browser_fixture_js_1.withStaffBrowser)(async (f) => {
            const { realm, pool } = f;
            const identity = realm.identityOrigin;
            worker = (0, staff_worker_process_js_1.startStaffWorkerProcess)(f);
            const browser = await (0, staff_browser_sign_in_js_1.launchStaffBrowser)(f);
            f.review.onClose(() => browser.close());
            const { page } = await (0, staff_browser_sign_in_js_1.ownerPageFor)(browser, f);
            const o = (clicks = (0, owner_clicks_js_1.ownerClicks)(page, realm.erpOrigin, identity));
            requests.splice(0);
            await o.watch();
            await (0, owner_clicks_journey_js_1.clickFirstLocation)(o);
            // The owner invites a second person on Staff; that person enrols
            // with the link the owner hands over and signs in, in their browser.
            await page.goto(identity + '/staff');
            await page.getByLabel('Staff name', { exact: true }).fill('Sam Second');
            await page
                .getByLabel('Verified recovery contact')
                .fill('attended handoff');
            await page.getByRole('button', { name: 'Invite staff member' }).click();
            const link = await page.getByLabel('Enrollment link').inputValue();
            const token = link.split('#invite=')[1];
            strict_1.default.ok(token, 'the Staff page handed over no enrolment link');
            // The owner's stretch so far; the second person's sign-in is not
            // watched (as the owner's is not), their page from then on is.
            o.assertClean('for the owner before the invitation was used');
            (0, owner_clicks_journey_js_1.assertBrowserOnly)(requests.splice(0), o.takeRequests());
            recording = false;
            const context = await browser.newContext();
            const second = await context.newPage();
            second.setDefaultTimeout(15000);
            const theirs = (0, owner_clicks_js_1.ownerClicks)(second, realm.erpOrigin, identity);
            await (0, staff_browser_sign_in_js_1.passkeyDevice)(context, second);
            await (0, staff_browser_sign_in_js_1.enroll)(second, f, token);
            await (0, staff_browser_sign_in_js_1.signIn)(second, f);
            requests.splice(0);
            recording = true;
            await theirs.watch();
            clock.mark('sign-in, warehouse and invitation');
            // The owner names them second approver, picked by their name.
            await page.goto(identity + '/decisions');
            await page
                .getByRole('button', { name: 'Find pending decisions' })
                .click();
            const people = page
                .getByRole('button')
                .filter({ hasText: /^approver · / });
            await people.first().waitFor();
            const named = people.filter({ hasText: 'Sam Second' });
            strict_1.default.equal(await named.count(), 1, 'expected one row naming Sam Second: ' +
                JSON.stringify(await people.allInnerTexts()));
            await named.click();
            await page.getByRole('button', { name: 'Review terms' }).click();
            await page
                .getByRole('button', { name: 'Confirm with passkey', exact: true })
                .click();
            await page.getByText(/Confirmed\. Decision reference /u).waitFor();
            await untilRecorded(page);
            clock.mark('second approver named');
            // The owner's design now waits for the second approver.
            const [design] = owner_clicks_purchase_designs_js_1.SUPPLY_DESIGNS;
            strict_1.default.ok(design?.kind === 'record');
            const title = await (0, owner_clicks_designs_js_1.clickRecordDesign)(o, design);
            // Once the second approver sees it pending (from their account menu,
            // no address typed), by the same words as the owner's request line,
            // the owner does not: they follow their line's link to Decisions.
            await (0, owner_clicks_designs_js_1.openDecisionsFromAccount)(second);
            await (0, owner_clicks_designs_js_1.pendingRow)(second, title);
            await (0, owner_clicks_designs_js_1.openDecisionsFromCustomize)(o, title, 'Ready for a reviewer on Decisions');
            await page
                .getByRole('button', { name: 'Find pending decisions' })
                .click();
            // The list has loaded: some row, or the sentence that there is none.
            await page
                .getByRole('button')
                .filter({ hasText: /^[a-z]+ · / })
                .or(page.getByText('No decisions available.'))
                .first()
                .waitFor();
            strict_1.default.equal(await page
                .getByRole('button')
                .filter({ hasText: /^customize · / })
                .count(), 0, 'the owner was offered their own change beside a second approver');
            await (0, owner_clicks_designs_js_1.approveOnDecisions)(second, title, false);
            await (0, owner_clicks_designs_js_1.waitUntilLive)(o, title, design.entry, false);
            clock.mark('design approved by the second person and live');
            // Read only: the approval is the second person's, not an own one.
            const { rows } = await pool.query(`SELECT u.display_name AS name, a.staff_own_approval AS own
             FROM platform.release_approvals a
             JOIN platform.staff_accounts u
               ON (u.tenant_id,u.environment_id,u.principal_id)
                = (a.tenant_id,a.environment_id,a.approving_human_id::uuid)
            WHERE a.tenant_id=$1 AND a.environment_id=$2`, [realm.tenantId, realm.environmentId]);
            strict_1.default.deepEqual(rows, [{ name: 'Sam Second', own: null }]);
            o.assertClean('for the owner');
            theirs.assertClean('for the second approver');
            (0, owner_clicks_journey_js_1.assertBrowserOnly)(requests, [...o.takeRequests(), ...theirs.takeRequests()], [...o.aborted(), ...theirs.aborted()]);
            o.stop();
            theirs.stop();
        }, {
            drafts: true,
            blank: true,
            deployed: true,
            debts,
            onErpRequest: ({ method, path }) => {
                if (recording)
                    requests.push({ method, path });
            },
        });
    }
    catch (error) {
        t.diagnostic('phases so far: ' + JSON.stringify(clock.seconds));
        for (const line of clicks?.trace() ?? [])
            t.diagnostic(line);
        t.diagnostic('staff worker: ' + (worker?.output().slice(-4000) ?? ''));
        if (error instanceof Error)
            error.message +=
                '\nphases so far: ' +
                    JSON.stringify(clock.seconds) +
                    '\nlast clicked steps:\n' +
                    (clicks?.trace() ?? []).join('\n');
        throw error;
    }
    t.diagnostic(JSON.stringify(clock.seconds));
    t.diagnostic('debts: ' + JSON.stringify(debts.counts()));
    // BATCH-250B (review R5): the slowest page loads, for the record.
    t.diagnostic('slowest steps: ' + JSON.stringify(clicks?.slowest()));
    (0, from_blank_debts_js_1.assertDebts)(debts, {
        operatorInstallsTenantWithCompany: 1,
        operatorInvitesFirstOwner: 1,
    });
});
