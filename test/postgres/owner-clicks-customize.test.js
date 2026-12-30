"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-529 (estimate 257 s)
const node_test_1 = __importDefault(require("node:test"));
const strict_1 = __importDefault(require("node:assert/strict"));
const from_blank_debts_js_1 = require("../helpers/from-blank-debts.js");
const owner_clicks_journey_js_1 = require("../helpers/owner-clicks-journey.js");
const owner_clicks_js_1 = require("../helpers/owner-clicks.js");
const owner_clicks_designs_js_1 = require("../helpers/owner-clicks-designs.js");
const staff_browser_fixture_js_1 = require("../helpers/staff-browser-fixture.js");
const staff_browser_sign_in_js_1 = require("../helpers/staff-browser-sign-in.js");
const staff_worker_process_js_1 = require("../helpers/staff-worker-process.js");
// SIGNIN-PAGE-1. A blank company on the deployed processes, the ERP with
// STAFF_ERP_CUSTOMIZE=on. The owner reaches the page from Customize, saves a
// field and sends it for review by clicking; it is approved on Decisions and
// the staff worker makes it live. The page itself approves nothing.
(0, node_test_1.default)('an owner adds a field on the signed-in Customize page and it goes live only through Decisions', async () => {
    let worker;
    try {
        await (0, staff_browser_fixture_js_1.withStaffBrowser)(async (f) => {
            const { realm, pool } = f;
            worker = (0, staff_worker_process_js_1.startStaffWorkerProcess)(f);
            const browser = await (0, staff_browser_sign_in_js_1.launchStaffBrowser)(f);
            f.review.onClose(() => browser.close());
            const { page } = await (0, staff_browser_sign_in_js_1.ownerPageFor)(browser, f);
            const o = (0, owner_clicks_js_1.ownerClicks)(page, realm.erpOrigin, realm.identityOrigin);
            await o.watch();
            await (0, owner_clicks_journey_js_1.clickFirstLocation)(o);
            await (0, owner_clicks_designs_js_1.openBuilder)(o);
            await page.getByRole('link', { name: 'All your changes' }).click();
            await page
                .getByRole('heading', { name: 'Customize this application' })
                .waitFor();
            const names = async () => (await page.getByRole('button').allInnerTexts()).join('|');
            strict_1.default.doesNotMatch(await names(), /Approve|Activate|Roll back/u);
            const form = page.locator('form[data-customize-form=addField]');
            await form
                .locator('select[name=entity]')
                .selectOption({ label: 'Location' });
            await form.locator('[name=field_1_label]').fill('Dock code');
            page.setDefaultTimeout(owner_clicks_js_1.COMPILE_WAIT);
            await page.getByRole('button', { name: 'Draft fields' }).click();
            await page
                .getByRole('heading', { name: 'Review the change' })
                .waitFor();
            page.setDefaultTimeout(15_000);
            strict_1.default.doesNotMatch(await names(), /Approve|Activate|Roll back/u);
            const { rows } = await pool.query(`SELECT a.display_name AS author
             FROM platform.customization_patches p
             JOIN platform.staff_accounts a
               ON (a.tenant_id,a.environment_id,a.principal_id)
                 =(p.tenant_id,p.environment_id,p.authored_by)
            WHERE p.tenant_id=$1`, [realm.tenantId]);
            strict_1.default.deepEqual(rows, [{ author: 'Pilot owner' }]);
            await page.getByRole('button', { name: 'Send for review' }).click();
            await page.getByRole('heading', { name: 'Sent for review' }).waitFor();
            const line = page.locator('[data-review-request] strong').first();
            const title = (await line.innerText()).trim();
            await (0, owner_clicks_designs_js_1.openBuilder)(o);
            for (const deadline = Date.now() + 90_000;;) {
                const state = (await o.requestLine(title)) ?? '';
                if (/: Ready on Decisions/u.test(state))
                    break;
                strict_1.default.doesNotMatch(state, /Refused: /u);
                strict_1.default.ok(Date.now() < deadline, 'not prepared: ' + state);
                await page.waitForTimeout(1000);
            }
            await (0, owner_clicks_designs_js_1.openDecisionsFromCustomize)(o, title);
            await (0, owner_clicks_designs_js_1.approveOnDecisions)(page, title, true);
            await (0, owner_clicks_designs_js_1.waitUntilLive)(o, title);
            await page.getByRole('link', { name: 'All your changes' }).click();
            await page.locator('[data-patch-state="live"]').waitFor();
        }, {
            blank: true,
            drafts: true,
            deployed: true,
            debts: new from_blank_debts_js_1.DebtLedger(),
            customize: {},
        });
    }
    finally {
        await worker?.stop();
    }
});
