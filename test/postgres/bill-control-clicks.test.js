"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-667 (estimate 200 s)
/**
 * BILL-CONTROL-1, clicked: the signed-in owner says how far a line of a supplier
 * bill may be above its agreement, and what becomes of money paid before a bill,
 * on the two forms that are there. Each is closed until it is opened by its own
 * name, on the form and in the database.
 *
 * Disclosed fixture setup: the company starts with its bills, payments, its own
 * agreements, a plain approval of Issue and a role in its release.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_fs_1 = require("node:fs");
const node_test_1 = __importDefault(require("node:test"));
const compiled_release_files_js_1 = require("../../apps/web/scripts/compiled-release-files.js");
const apply_js_1 = require("../../packages/customization/src/apply.js");
const application_before_stock_count_workflow_js_1 = require("../helpers/application-before-stock-count-workflow.js");
const bill_control_designs_js_1 = require("../helpers/bill-control-designs.js");
const monthly_books_designs_js_1 = require("../helpers/monthly-books-designs.js");
const owner_clicks_js_1 = require("../helpers/owner-clicks.js");
const owner_clicks_designs_js_1 = require("../helpers/owner-clicks-designs.js");
const staff_browser_fixture_js_1 = require("../helpers/staff-browser-fixture.js");
const staff_browser_sign_in_js_1 = require("../helpers/staff-browser-sign-in.js");
const staff_parts_js_1 = require("../helpers/staff-parts.js");
function company() {
    const shipped = JSON.parse((0, node_fs_1.readFileSync)('apps/web/release/app.authored.json', 'utf8'));
    const authored = {
        ...(0, monthly_books_designs_js_1.booksAuthored)([
            (0, monthly_books_designs_js_1.supplierTypes)(),
            ...(0, bill_control_designs_js_1.agreements)(),
            (0, bill_control_designs_js_1.plainApproval)(),
            ...(0, bill_control_designs_js_1.roles)(),
        ]),
        package: shipped.package,
    };
    return {
        authored,
        compiled: (0, application_before_stock_count_workflow_js_1.nextPlatformRelease)((0, compiled_release_files_js_1.readCompiledRelease)('apps/web/release/app.compiled'), authored, (0, apply_js_1.customPermissionBindings)(authored)),
    };
}
(0, node_test_1.default)('BILL-CONTROL-1: an owner sets both by clicking, each once it was opened by its name', { timeout: 900_000 }, async () => {
    let o;
    try {
        await (0, staff_browser_fixture_js_1.withStaffBrowser)(async (f) => {
            const { realm } = f;
            const review = f.review;
            const browser = await (0, staff_browser_sign_in_js_1.launchStaffBrowser)(f);
            review.onClose(() => browser.close());
            const { page } = await (0, staff_browser_sign_in_js_1.ownerPageFor)(browser, f);
            const owner = (o = (0, owner_clicks_js_1.ownerClicks)(page, realm.erpOrigin, realm.identityOrigin));
            /** Whether the database still keeps the change that was saved last. */
            const waits = async () => (await f.pool.query(`SELECT north_star_internal.staff_part_waits(tenant_id,environment_id,convert_from(payload,'UTF8')::jsonb) AS waits
                   FROM platform.customization_patches WHERE (tenant_id,environment_id)=($1,$2)
                  ORDER BY created_at DESC LIMIT 1`, [realm.tenantId, realm.environmentId])).rows[0].waits;
            /** Saved, refused by the database while closed, then sent and live. */
            const goLive = async (part, why, words) => {
                await owner.press('Save draft', owner_clicks_js_1.COMPILE_WAIT);
                strict_1.default.match(await owner.text(), /Draft saved for review/u);
                strict_1.default.equal(await waits(), false);
                await (0, staff_parts_js_1.setStaffPart)(f, 'close-kinds', part);
                strict_1.default.equal(await waits(), true, why);
                await (0, staff_parts_js_1.setStaffPart)(f, 'open-kinds', part);
                await owner.press('Send for review', 4 * owner_clicks_js_1.COMPILE_WAIT);
                strict_1.default.match(await owner.text(), /Sent for review/u);
                let ready;
                for (const deadline = Date.now() + 180_000; !ready;) {
                    ready = (await f.pool.query(`SELECT p.preparation_id::text AS id, k.authored_by::text AS author,
                          north_star_internal.staff_release_terms(p.tenant_id,p.environment_id,p.preparation_id,'customize')->>'diff' AS diff
                     FROM platform.release_activation_preparations p
                     JOIN platform.customization_patches k ON k.patch_id = p.staff_review_patch_id
                    WHERE (p.tenant_id,p.environment_id)=($1,$2)
                      AND k.patch_id = (SELECT patch_id FROM platform.customization_patches
                                         WHERE (tenant_id,environment_id)=($1,$2) ORDER BY created_at DESC LIMIT 1)`, [realm.tenantId, realm.environmentId])).rows[0];
                    strict_1.default.ok(Date.now() < deadline, `${part} was never prepared`);
                    await new Promise((resolve) => setTimeout(resolve, 1000));
                }
                strict_1.default.match(ready.diff.replaceAll('\\"', '"'), words, 'who approves does not read what changes');
                await review.approve(ready.id, ready.author);
                await review.activations();
                await (0, owner_clicks_designs_js_1.openBuilder)(owner);
            };
            // ---- how far a line may be above its agreement
            const approval = () => owner.form('Preview approval');
            await (0, owner_clicks_designs_js_1.openBuilder)(owner);
            await owner.reveal('Approval of a move');
            strict_1.default.equal(await page.locator('[data-approval-lines]').count(), 0);
            await (0, staff_parts_js_1.setStaffPart)(f, 'open-kinds', 'approvalLines');
            await (0, owner_clicks_designs_js_1.openBuilder)(owner);
            await owner.reveal('Approval of a move');
            await owner.fill('Move', 'Office bill: Issue (approved by anyone who may)', approval());
            await owner.fill('Figure of the lines (1)', 'Lines: Unit price', approval());
            await owner.fill('May not be above (1)', 'Loom agreement: Agreed price', approval());
            await owner.fill('By more than, in percent (1)', '5', approval());
            await owner.fill('By more than, as an amount (1)', '0.50', approval());
            await owner.fill('Figure of the lines (2)', 'Lines: Quantity', approval());
            await owner.fill('May not be above (2)', 'Loom agreement: Came', approval());
            await owner.fill('By more than, in percent (2)', '0', approval());
            await owner.fill('Who lets a line through that is above', 'Checker', approval());
            await owner.press('Preview approval');
            strict_1.default.match(await owner.text(), /Unit price[\s\S]*5 % or 0\.5/u);
            await goLive('approvalLines', 'BILL-CONTROL-1 closed: approval by lines goes live with nothing opened', /Unit price[\s\S]*Checker/u);
            await owner.reveal('Approval of a move');
            strict_1.default.match(await owner.text(), /Office bill: Issue/u, 'the approval form is gone after it went live');
            // ---- money paid before the bill
            strict_1.default.doesNotMatch(await owner.text(), /paid in advance/u);
            await (0, staff_parts_js_1.setStaffPart)(f, 'open-kinds', 'supplierMoney');
            await (0, owner_clicks_designs_js_1.openBuilder)(owner);
            const money = () => owner.form('Preview refund');
            await owner.reveal('Money back, held or paid in advance');
            strict_1.default.match(await owner.text(), /accountant’s decision/u);
            await owner.fill('Refund record name', 'Early money', money());
            await owner.fill('Credit of a customer, or money paid to a supplier', 'Office payment · Party', money());
            await owner.fill('What to do with the credit', 'Money paid to a supplier: paid in advance, on Prepaid expense', money());
            await owner.fill('Refund number prefix', 'EM', money());
            await owner.fill('Refund application record name', 'Early use', money());
            await owner.press('Preview refund');
            strict_1.default.match(await owner.text(), /It debits Prepaid expense and credits payables/u);
            await goLive('supplierMoney', 'BILL-CONTROL-1 closed: a supplier’s money goes live with nothing opened', /Prepaid expense account until it is used on a bill[\s\S]*accountant’s decision/u);
            await owner.home();
            await owner.sidebar('Early money');
        }, {
            drafts: true,
            clientAddresses: true,
            sticky: () => true,
            initial: company(),
        });
    }
    catch (error) {
        if (error instanceof Error && o)
            error.message += '\nlast steps:\n' + o.trace().slice(-12).join('\n');
        throw error;
    }
});
