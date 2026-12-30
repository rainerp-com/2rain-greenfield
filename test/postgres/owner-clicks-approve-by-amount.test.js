"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-573 (estimate 240 s)
/**
 * APPROVE-BY-AMOUNT-1, clicked: the signed-in owner sets who approves a claim
 * from which amount, on the approval form that is there, after it was opened by
 * its own name. Then exactly 1,000.00 goes through with nobody asked, 1,000.01
 * waits for Sam, and 12,000.00 for Sam and after that for the owner.
 *
 * Disclosed fixture setup: the company starts with the record type, its plain
 * approval and the role Lead in its release; the design's own steps are clicked
 * in owner-clicks-approval-people.test.ts.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_fs_1 = require("node:fs");
const node_test_1 = __importDefault(require("node:test"));
const compiled_release_files_js_1 = require("../../apps/web/scripts/compiled-release-files.js");
const apply_js_1 = require("../../packages/customization/src/apply.js");
const patch_js_1 = require("../../packages/customization/src/patch.js");
const application_before_stock_count_workflow_js_1 = require("../helpers/application-before-stock-count-workflow.js");
const owner_clicks_js_1 = require("../helpers/owner-clicks.js");
const owner_clicks_designs_js_1 = require("../helpers/owner-clicks-designs.js");
const owner_clicks_repair_js_1 = require("../helpers/owner-clicks-repair.js");
const staff_browser_fixture_js_1 = require("../helpers/staff-browser-fixture.js");
const staff_parts_js_1 = require("../helpers/staff-parts.js");
const staff_browser_sign_in_js_1 = require("../helpers/staff-browser-sign-in.js");
const NS = 'northstar.app';
const CLAIMS = `${NS}:entity.custom_claims`;
const right = (local) => `${NS}:permission.${local}`;
/** Claims with an amount, an approval of Agree by anyone, and a role Lead. */
function claims() {
    const patches = [
        {
            kind: 'addRecordType',
            label: 'Claims',
            companyOwnership: 'entityOwned',
            fields: [
                { label: 'Name', type: 'text', required: true },
                {
                    label: 'Amount',
                    type: 'money',
                    currency: { kind: 'fixed', code: 'CAD' },
                    required: true,
                },
            ],
        },
        {
            kind: 'declareLifecycle',
            entity: CLAIMS,
            initial: 'Draft',
            states: [{ label: 'Draft' }, { label: 'Agreed' }],
            transitions: [{ label: 'Agree', from: 'Draft', to: 'Agreed' }],
        },
        { kind: 'requireApproval', entity: CLAIMS, action: 'Agree' },
        {
            kind: 'saveStaffRole',
            role: {
                roleKey: 'lead',
                label: 'Lead',
                applicationPermissions: [
                    right('custom_claims_read'),
                    right('custom_claims_approve_agree'),
                    right('legal_entity_read'),
                ],
            },
        },
    ].map((patch) => {
        const parsed = (0, patch_js_1.parseCustomizationPatch)(patch);
        strict_1.default.ok(parsed.status === 'parsed', JSON.stringify(parsed));
        return parsed.patch;
    });
    const shipped = JSON.parse((0, node_fs_1.readFileSync)('apps/web/release/app.authored.json', 'utf8'));
    const applied = (0, apply_js_1.applyCustomizationPatches)(shipped, patches);
    strict_1.default.ok(applied.status === 'applied', JSON.stringify(applied));
    const authored = { ...applied.authored, package: shipped.package };
    return {
        authored,
        compiled: (0, application_before_stock_count_workflow_js_1.nextPlatformRelease)((0, compiled_release_files_js_1.readCompiledRelease)('apps/web/release/app.compiled'), authored, (0, apply_js_1.customPermissionBindings)(authored)),
    };
}
(0, node_test_1.default)('an owner sets who approves from which amount by clicking, and it holds to the cent', async () => {
    const people = {};
    try {
        await (0, staff_browser_fixture_js_1.withStaffBrowser)(async (f) => {
            const { realm } = f;
            const review = f.review;
            const browser = await (0, staff_browser_sign_in_js_1.launchStaffBrowser)(f);
            review.onClose(() => browser.close());
            const { page } = await (0, staff_browser_sign_in_js_1.ownerPageFor)(browser, f);
            const o = (people.owner = (0, owner_clicks_js_1.ownerClicks)(page, realm.erpOrigin, realm.identityOrigin));
            await o.sidebar('Locations');
            await o.sidebar('Companies');
            await o.open('DEFAULT');
            const company = o.record();
            // Closed until it is opened by its own name.
            const form = () => o.form('Preview approval');
            await (0, owner_clicks_designs_js_1.openBuilder)(o);
            await o.reveal('Approval of a move');
            strict_1.default.equal(await page.locator('[data-approval-amounts]').count(), 0);
            await (0, staff_parts_js_1.setStaffPart)(f, 'open-kinds', 'approvalAmount');
            await (0, owner_clicks_designs_js_1.openBuilder)(o);
            await o.reveal('Approval of a move');
            await o.fill('Move', 'Claims: Agree (approved by anyone who may)', form());
            await o.fill('Amount', 'Claims: Amount (CAD)', form());
            await o.fill('Above (limit 1)', '1,000', form());
            await o.fill('Approved by (limit 1)', 'Lead', form());
            await o.fill('And above (limit 2)', '10,000.00', form());
            await o.fill('Approved by (limit 2)', 'The owner', form());
            await o.press('Preview approval');
            const told = /Claims "Agree": decided by amount \("Amount"\): up to 1,000\.00 CAD nobody approves; above 1,000\.00 CAD the staff role "Lead"; above 10,000\.00 CAD the owner, after the one before/u;
            strict_1.default.match(await o.text(), told);
            await o.press('Save draft', owner_clicks_js_1.COMPILE_WAIT);
            strict_1.default.match(await o.text(), /Draft saved for review/u);
            // The database's own wall: closed by its name, and the owner's to write.
            const wall = async (author) => (await f.pool.query(`SELECT north_star_internal.staff_part_waits(k.tenant_id,k.environment_id,c.change) AS waits,
                      north_star_internal.staff_approvals_kept(k.tenant_id,k.environment_id,p.release_id,c.change,
                        CASE WHEN $3 = 'owner' THEN k.authored_by ELSE gen_random_uuid() END) AS kept
                 FROM platform.customization_patches k
                 JOIN platform.active_release_pointers p USING (tenant_id, environment_id)
                 CROSS JOIN LATERAL (SELECT convert_from(k.payload,'UTF8')::jsonb AS change) c
                WHERE (k.tenant_id,k.environment_id)=($1,$2) AND k.patch_kind='requireApproval'`, [realm.tenantId, realm.environmentId, author])).rows;
            strict_1.default.deepEqual(await wall('owner'), [{ waits: false, kept: true }]);
            strict_1.default.equal((await wall('other'))[0]?.kept, false, 'APPROVE-BY-AMOUNT-1 seat: limits by a person without the owner’s seat were let through');
            await (0, staff_parts_js_1.setStaffPart)(f, 'close-kinds', 'approvalAmount');
            strict_1.default.equal((await wall('owner'))[0]?.waits, true, 'APPROVE-BY-AMOUNT-1 closed: the database lets limits through that nobody opened');
            await (0, staff_parts_js_1.setStaffPart)(f, 'open-kinds', 'approvalAmount');
            await o.press('Send for review', 4 * owner_clicks_js_1.COMPILE_WAIT);
            strict_1.default.match(await o.text(), /Sent for review/u);
            const title = 'Approval of Agree: who approves, by amount';
            let line;
            for (const deadline = Date.now() + 120_000;;) {
                line = await o.requestLine(title);
                if (/Ready on Decisions/u.test(line ?? ''))
                    break;
                strict_1.default.ok(Date.now() < deadline, 'its request line says: ' + line);
                await new Promise((resolve) => setTimeout(resolve, 2000));
                await (0, owner_clicks_designs_js_1.openBuilder)(o);
            }
            // The reviewer's press on Decisions is clicked in the journey named above.
            const [prepared] = (await f.pool.query(`SELECT p.preparation_id::text AS id, k.authored_by::text AS author,
                    north_star_internal.staff_release_terms(p.tenant_id,p.environment_id,p.preparation_id,'customize')->>'diff' AS diff
               FROM platform.release_activation_preparations p
               JOIN platform.customization_patches k ON k.patch_id = p.staff_review_patch_id
              WHERE (p.tenant_id,p.environment_id)=($1,$2)`, [realm.tenantId, realm.environmentId])).rows;
            strict_1.default.match((prepared?.diff ?? '').replaceAll('\\"', '"'), told, 'the reviewer does not read the limits');
            await review.approve(prepared.id, prepared.author);
            await review.activations();
            const { token, staffId } = await (0, owner_clicks_repair_js_1.inviteStaff)(page, f, 'Sam Lead');
            const context = await (await (0, staff_browser_sign_in_js_1.secondComputer)(f, '127.0.0.3')).newContext();
            const theirs = await context.newPage();
            theirs.setDefaultTimeout(15000);
            await (0, staff_browser_sign_in_js_1.passkeyDevice)(context, theirs);
            await (0, staff_browser_sign_in_js_1.enroll)(theirs, f, token);
            await (0, staff_browser_sign_in_js_1.signIn)(theirs, f);
            // The staff worker applies the decision, as it does beside a deployment.
            let given = false;
            await Promise.all([
                (0, owner_clicks_repair_js_1.giveRole)(page, f, {
                    staffId,
                    person: 'Sam Lead',
                    company,
                    role: 'Lead',
                }).finally(() => (given = true)),
                (async () => {
                    while (!given) {
                        await review.activations();
                        await new Promise((resolve) => setTimeout(resolve, 1000));
                    }
                })(),
            ]);
            const sam = (people.sam = (0, owner_clicks_js_1.ownerClicks)(theirs, realm.erpOrigin, realm.identityOrigin));
            const claim = async (name, amount) => {
                await o.home();
                await o.sidebar('Claims');
                await o.press('New');
                await o.fill('Name', name);
                await o.fill('Amount CAD', amount);
                await o.press('Save');
                strict_1.default.equal(await o.heading(), 'Edit ' + name);
                await o.sidebar('Claims');
                await o.open(name);
                strict_1.default.equal(await o.heading(), name);
                return o.address();
            };
            const agree = async (at) => {
                await o.visit(at);
                await o.press('Agree');
                strict_1.default.equal((await o.preview()).title, 'Confirm Agree');
                await o.press('Confirm Agree');
                strict_1.default.match(await o.text(), /Agree complete\./u);
            };
            const ask = async (at) => {
                await o.visit(at);
                await o.press('Agree');
                strict_1.default.equal(await o.heading(), 'Agree needs an approval');
                await o.press('Ask for approval');
                strict_1.default.equal(await o.heading(), 'Approval asked for');
            };
            const samApproves = async (at, amount, says) => {
                await sam.visit(at);
                strict_1.default.match(await sam.text(), amount);
                await sam.fill('Reason', 'Receipts checked');
                await sam.press('Approve');
                strict_1.default.match(await sam.text(), says);
            };
            await agree(await claim('Exactly the limit', '1000.00'));
            const cent = await claim('One cent more', '1000.01');
            await ask(cent);
            await samApproves(cent, /1,000\.01 CAD/u, /Decision recorded\./u);
            await agree(cent);
            const large = await claim('Large', '12000');
            await ask(large);
            await samApproves(large, /12,000\.00 CAD .*1 of 2/u, /also needs the next approver/u);
            await o.visit(large);
            await o.press('Agree');
            strict_1.default.equal(await o.heading(), 'Agree is waiting for approval');
            await o.visit(large);
            strict_1.default.match(await o.text(), /2 of 2/u);
            await o.fill('Reason', 'Within the year’s plan');
            await o.press('Approve');
            strict_1.default.match(await o.text(), /Decision recorded\./u);
            await agree(large);
            for (const [who, clicks] of Object.entries(people))
                clicks.assertClean('for ' + who);
        }, {
            drafts: true,
            clientAddresses: true,
            sticky: () => true,
            initial: claims(),
        });
    }
    catch (error) {
        if (error instanceof Error)
            error.message += Object.entries(people)
                .map(([who, clicks]) => `\nlast steps, ${who}:\n` + clicks.trace().slice(-12).join('\n'))
                .join('');
        throw error;
    }
});
