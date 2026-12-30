"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-443 (estimate 296 s)
const node_test_1 = __importDefault(require("node:test"));
const strict_1 = __importDefault(require("node:assert/strict"));
const from_blank_debts_js_1 = require("../helpers/from-blank-debts.js");
const from_blank_journey_js_1 = require("../helpers/from-blank-journey.js");
const owner_clicks_journey_js_1 = require("../helpers/owner-clicks-journey.js");
const owner_clicks_js_1 = require("../helpers/owner-clicks.js");
const owner_clicks_designs_js_1 = require("../helpers/owner-clicks-designs.js");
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
// APPROVAL-FORM-1 and -2. From a blank company, through the deployed staff
// ERP, identity and worker processes, the owner clicks a quote-like record
// live, then opens the approval form in Customize: a plain approval of "Open"
// is previewed, saved and sent for review, the staff worker prepares it, and
// the page opens again with that draft filled in. A role that may not approve
// is refused beside the approver. Going live and deciding a record is
// owner-clicks-approval-people's.
(0, node_test_1.default)('an owner clicks an approval of a move into a saved draft and sends it for review', async (t) => {
    const clock = (0, from_blank_journey_js_1.phaseClock)();
    const debts = new from_blank_debts_js_1.DebtLedger();
    const requests = [];
    let clicks;
    let worker;
    try {
        await (0, staff_browser_fixture_js_1.withStaffBrowser)(async (f) => {
            const { realm, pool } = f;
            worker = (0, staff_worker_process_js_1.startStaffWorkerProcess)(f);
            const browser = await (0, staff_browser_sign_in_js_1.launchStaffBrowser)(f);
            f.review.onClose(() => browser.close());
            const { page } = await (0, staff_browser_sign_in_js_1.ownerPageFor)(browser, f);
            const o = (clicks = (0, owner_clicks_js_1.ownerClicks)(page, realm.erpOrigin, realm.identityOrigin));
            requests.splice(0);
            await o.watch();
            await (0, owner_clicks_journey_js_1.clickFirstLocation)(o);
            const title = await (0, owner_clicks_designs_js_1.clickRecordDesign)(o, QUOTES);
            await (0, owner_clicks_designs_js_1.openDecisionsFromCustomize)(o, title);
            await (0, owner_clicks_designs_js_1.approveOnDecisions)(page, title, true);
            await (0, owner_clicks_designs_js_1.waitUntilLive)(o, title, 'Quotes');
            clock.mark('the record is live');
            const drafts = async () => (await pool.query(`SELECT channel, convert_from(payload,'UTF8')::jsonb AS change
                 FROM platform.customization_patches
                WHERE tenant_id=$1 AND environment_id=$2 AND patch_kind='requireApproval'`, [realm.tenantId, realm.environmentId])).rows;
            await (0, owner_clicks_designs_js_1.openBuilder)(o);
            await o.reveal('Approval of a move');
            const form = () => o.form('Preview approval');
            await o.fill('Move', 'Quotes: Open', form());
            await o.fill('Who approves', 'Anyone who may approve it', form());
            await o.press('Preview approval');
            strict_1.default.match(await o.text(), /Quotes "Open": now needs an approval, decided by anyone who may "Approve Open"/u);
            strict_1.default.deepEqual(await drafts(), [], 'a preview saved a draft');
            await o.press('Save draft', owner_clicks_js_1.COMPILE_WAIT);
            const saved = await o.text();
            strict_1.default.match(saved, /Draft saved for review/u);
            strict_1.default.match(saved, /Ask another person to review this change\. Quotes "Open": now needs an approval/u);
            strict_1.default.deepEqual(await drafts(), [
                {
                    channel: 'visualBuilder',
                    change: {
                        kind: 'requireApproval',
                        entity: 'northstar.app:entity.custom_quotes',
                        action: 'Open',
                    },
                },
            ], 'the saved draft is not the approval the page showed');
            await o.press('Send for review');
            strict_1.default.match(await o.text(), /Sent for review/u);
            const APPROVAL_TITLE = 'Approval of Open: now needed';
            let line;
            for (const deadline = Date.now() + 180_000;;) {
                line = await o.requestLine(APPROVAL_TITLE);
                if (/: Ready on Decisions/u.test(line ?? ''))
                    break;
                strict_1.default.doesNotMatch(line ?? '', /Refused: /u);
                strict_1.default.ok(Date.now() < deadline, 'not prepared: ' + line);
                await page.waitForTimeout(1000);
            }
            await (0, owner_clicks_designs_js_1.openDecisionsFromCustomize)(o, APPROVAL_TITLE);
            await (0, owner_clicks_designs_js_1.pendingRow)(page, APPROVAL_TITLE);
            // Opened again, the form holds the saved draft.
            await (0, owner_clicks_designs_js_1.openBuilder)(o);
            strict_1.default.match(await o.text(), /Your saved approval draft is filled in/u);
            strict_1.default.equal(await form()
                .locator('select[name=previewApprovalMove] option:checked')
                .innerText(), 'Quotes: Open');
            o.assertClean('for the owner');
            (0, owner_clicks_journey_js_1.assertBrowserOnly)(requests, o.takeRequests(), o.aborted());
            o.stop();
            clock.mark('approval sent');
            // Unwatched: a refusal answers 422, which the browser reports.
            requests.splice(0);
            await o.fill('Who approves', 'Mechanic/Driver', form());
            await o.press('Preview approval');
            const refused = page.locator('[data-approval-refusal=approver]');
            strict_1.default.match(await refused.innerText(), /“Mechanic\/Driver” is named as the approver of “Quotes” but may not “Approve Open”/u);
            strict_1.default.equal((await drafts()).length, 1);
        }, {
            drafts: true,
            blank: true,
            deployed: true,
            debts,
            onErpRequest: ({ method, path }) => {
                requests.push({ method, path });
            },
        });
    }
    catch (error) {
        t.diagnostic('phases so far: ' + JSON.stringify(clock.seconds));
        t.diagnostic('staff worker: ' + (worker?.output().slice(-4000) ?? ''));
        if (error instanceof Error)
            error.message +=
                '\nlast clicked steps:\n' +
                    (clicks?.trace() ?? []).slice(-12).join('\n');
        throw error;
    }
    t.diagnostic(JSON.stringify(clock.seconds));
    (0, from_blank_debts_js_1.assertDebts)(debts, {
        operatorInstallsTenantWithCompany: 1,
        operatorInvitesFirstOwner: 1,
    });
});
