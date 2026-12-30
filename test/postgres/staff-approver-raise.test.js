"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-198 (estimate 430 s)
require("../helpers/use-orders-design.js");
const strict_1 = __importDefault(require("node:assert/strict"));
const node_crypto_1 = require("node:crypto");
const promises_1 = require("node:fs/promises");
const node_test_1 = __importDefault(require("node:test"));
const compiled_release_files_js_1 = require("../../apps/web/scripts/compiled-release-files.js");
const pg_1 = __importDefault(require("pg"));
const composition_root_js_1 = require("../../apps/api/src/composition-root.js");
const erp_capabilities_js_1 = require("../../apps/api/src/erp-capabilities.js");
const staff_decisions_js_1 = require("../../apps/api/src/staff-decisions.js");
const staff_identity_js_1 = require("../../apps/api/src/staff-identity.js");
const staff_protocol_js_1 = require("../../apps/api/src/staff-protocol.js");
const composed_application_runtime_js_1 = require("../../packages/postgres-provider/src/composed-application-runtime.js");
const inventory_provider_error_mappings_js_1 = require("../../packages/postgres-provider/src/inventory-provider-error-mappings.js");
const inventory_write_invariants_js_1 = require("../../packages/postgres-provider/src/inventory-write-invariants.js");
const unbound_permission_acknowledgement_js_1 = require("../../apps/web/scripts/unbound-permission-acknowledgement.js");
const customization_service_js_1 = require("../../packages/postgres-provider/src/customization-service.js");
const customization_upgrade_suite_js_1 = require("../helpers/customization-upgrade-suite.js");
const staff_browser_fixture_js_1 = require("../helpers/staff-browser-fixture.js");
const staff_browser_sign_in_js_1 = require("../helpers/staff-browser-sign-in.js");
const staff_passkey_review_js_1 = require("../helpers/staff-passkey-review.js");
const staff_planning_session_js_1 = require("../helpers/staff-planning-session.js");
const staff_preview_client_js_1 = require("../helpers/staff-preview-client.js");
const staff_priced_receipt_js_1 = require("../helpers/staff-priced-receipt.js");
// OWNER-SEAT-3: the owner raises a design reviewer to full approver (its own
// eligibility event; the policy trigger refuses every other unchanged event),
// picking the person from a list on the decisions screen; a decision the
// verifier refuses reads "Not applied, because ..." instead of "Confirmed";
// a drafted platform upgrade is staged by the staff worker of the new release
// (once, however many passes), decided by the raised approver and made live by
// the worker; removing the approver stops their stored approval when the
// worker applies it. Review fixes (OWNER-SEAT-3 round 2): exact terms for a
// one-company person and for removal; the people list pages, searches and
// tells same-named people apart, after every pending decision; an upgrade the
// worker cannot stage is shown on Customize and not prepared again each pass;
// the storage login is checked before staging; an older release's worker
// never stages a downgrade.
// No service call stages, approves or activates anything in this test.
const ns = 'northstar.app:';
const ONE_COMPANY = "With a staff role for one company only, they can still retry or cancel that company's workflows and decide its workflow approval steps (when they also hold that step's permission).";
const REMOVAL = 'Removal takes effect when the staff worker next applies decisions (every 30 seconds by default), not at the moment you confirm; until then they can still approve. From then on they approve nothing that needs this standing, and approvals they stored that are not yet live can no longer go live. If the removal cannot be applied, Find receipt says why.';
const refused = {
    status: 403,
    body: { message: 'Staff access could not be verified.' },
};
/** A JSON request from the signed-in identity page's own session. */
const caller = (page) => (path, body) => page.evaluate(async ({ path, body }) => {
    const res = await fetch(path, {
        method: 'POST',
        credentials: 'same-origin',
        redirect: 'error',
        headers: {
            'content-type': 'application/json',
            'x-erp-csrf': document
                .querySelector('meta[name=csrf]')
                .getAttribute('content'),
        },
        body: JSON.stringify(body),
    });
    return { status: res.status, body: (await res.json()) };
}, { path, body });
(0, node_test_1.default)('the owner raises a design reviewer to full approver from a list; a refused decision says so; the worker stages a drafted upgrade once and the raised approver takes it live; removal stops a stored approval', async () => {
    await (0, staff_browser_fixture_js_1.withStaffBrowser)(async (f) => {
        const { realm: r, pool, review } = f;
        strict_1.default.ok(review);
        const { tenantId, environmentId } = r;
        const origin = r.identityOrigin;
        const latest = async (principal) => (await pool.query(`SELECT e.eligible, e.changed_by::text, p.decision_kind AS kind, p.outcome,
                    e.authority_event_id::text AS proof
               FROM platform.release_approver_eligibility_events e
               LEFT JOIN platform.staff_decision_proofs p
                 ON p.proof_id=e.authority_event_id AND p.tenant_id=e.tenant_id
              WHERE e.tenant_id=$1 AND e.principal_id=$2
              ORDER BY e.policy_version DESC LIMIT 1`, [tenantId, principal])).rows[0] ?? null;
        const events = async (principal) => (await pool.query(`SELECT count(*)::integer AS n FROM platform.release_approver_eligibility_events
              WHERE tenant_id=$1 AND principal_id=$2`, [tenantId, principal])).rows[0].n;
        const designOnly = async (principal) => (await pool.query('SELECT north_star_internal.staff_design_review_only($1,$2) AS only', [tenantId, principal])).rows[0].only;
        /** A fixture staff account (active, never signed in). */
        const person = async (name, invited = false) => {
            const id = (0, node_crypto_1.randomUUID)();
            await pool.query(`INSERT INTO platform.staff_accounts(tenant_id,environment_id,principal_id,user_handle,display_name,recovery_contact,status)
           VALUES($1,$2,$3,decode(md5(random()::text)||md5(random()::text),'hex'),$4,'attended','active')`, [tenantId, environmentId, id, name]);
            // A fresh invitation (as a person invited today has).
            if (invited)
                await pool.query(`INSERT INTO platform.staff_invitations(tenant_id,environment_id,principal_id,token_digest,kind,expires_at)
             VALUES($1,$2,$3,decode(md5(random()::text)||md5(random()::text),'hex'),'invite',now()+interval '24 hours')`, [tenantId, environmentId, id]);
            return id;
        };
        // Every browser here shares one address; age the identity server's
        // per-address request window between steps (as OWNER-SEAT-2 does).
        const nextWindow = () => pool.query("UPDATE platform.staff_attempts SET window_start=window_start-interval '15 minutes' WHERE tenant_id=$1 AND environment_id=$2", [tenantId, environmentId]);
        // A second company (tenant) with its own installed owner.
        const other = {
            ...r,
            tenantId: (0, node_crypto_1.randomUUID)(),
            environmentId: (0, node_crypto_1.randomUUID)(),
        };
        await pool.query('INSERT INTO platform.tenants(id,slug) VALUES($1,$1::uuid::text)', [other.tenantId]);
        await pool.query('INSERT INTO platform.environments(tenant_id,id,slug) VALUES($1,$2,$2::uuid::text)', [other.tenantId, other.environmentId]);
        await (0, staff_identity_js_1.bootstrapStaff)(pool, other, {
            name: 'Other owner',
            contact: 'attended channel',
        });
        const browser = await (0, staff_browser_sign_in_js_1.launchStaffBrowser)(f);
        const verifier = new pg_1.default.Pool({
            ...pool.options,
            user: 'north_star_activation_verifier',
        });
        try {
            const { page: ownerPage } = await (0, staff_browser_sign_in_js_1.ownerPageFor)(browser, f);
            const { invoke } = await (0, staff_priced_receipt_js_1.staffStockCommands)(f, await (0, staff_preview_client_js_1.ownerSession)(f));
            const locationId = (0, node_crypto_1.randomUUID)();
            await invoke('location_create', {
                recordId: locationId,
                relations: {},
                values: {
                    [ns + 'field.location_code']: 'NORTH',
                    [ns + 'field.location_name']: 'North depot',
                    [ns + 'field.location_type']: ns + 'option.warehouse',
                },
            });
            f.locationId = locationId;
            const session = await (0, staff_planning_session_js_1.planningSession)(f);
            const owner = session.actor.principalId;
            const invite = async (name, browser) => {
                await ownerPage.goto(origin + '/staff');
                await ownerPage.getByLabel('Staff name', { exact: true }).fill(name);
                await ownerPage
                    .getByLabel('Verified recovery contact')
                    .fill('attended handoff');
                await ownerPage
                    .getByRole('button', { name: 'Invite staff member' })
                    .click();
                const link = ownerPage.getByLabel('Enrollment link');
                await link.waitFor();
                const token = (await link.inputValue()).split('#invite=')[1];
                const context = await browser.newContext();
                const page = await context.newPage();
                page.setDefaultTimeout(15000);
                await (0, staff_browser_sign_in_js_1.passkeyDevice)(context, page);
                await (0, staff_browser_sign_in_js_1.enroll)(page, f, token);
                await (0, staff_browser_sign_in_js_1.signIn)(page, f);
                const principal = (await pool.query(`SELECT principal_id::text FROM platform.staff_accounts
                WHERE tenant_id=$1 AND environment_id=$2 AND display_name=$3 AND status='active'`, [tenantId, environmentId, name])).rows[0].principal_id;
                strict_1.default.ok(principal);
                return { page, principal };
            };
            const { page: raisedPage, principal: raised } = await invite('Raised person', browser);
            const { principal: later } = await invite('Later person', browser);
            // Review the chosen decision and confirm it with the passkey.
            const sign = async () => {
                await ownerPage.getByRole('button', { name: 'Review terms' }).click();
                await ownerPage.waitForFunction(() => !document.querySelector('button[value=decision]').disabled);
                const terms = (await ownerPage.locator('#terms').textContent());
                await ownerPage
                    .getByRole('button', { name: 'Confirm with passkey' })
                    .click();
                const confirmed = ownerPage.getByText(/Confirmed\. Decision reference /u);
                await confirmed.waitFor();
                const proof = (await confirmed.textContent())
                    .split('Decision reference ')[1]
                    .trim();
                return { proof, terms };
            };
            const typed = async (kind, outcome, target) => {
                await ownerPage.goto(origin + '/decisions');
                await ownerPage
                    .locator('select[name=kind]')
                    .selectOption({ label: kind + ' · ' + outcome });
                await ownerPage.locator('textarea[name=targets]').fill(target);
                return sign();
            };
            /** The owner picks a person from the decisions screen's list. */
            const listed = async () => (await (0, staff_passkey_review_js_1.pending)(ownerPage, origin)).filter((row) => row.kind === 'approver');
            const pick = async (name) => {
                const rows = await listed();
                const index = rows.findIndex((row) => row.label.startsWith(name + ' ·'));
                strict_1.default.ok(index >= 0, name + ' is not in the list of appointable people');
                await ownerPage
                    .getByRole('button', { name: /^approver ·/u })
                    .nth(index)
                    .click();
                strict_1.default.equal(await ownerPage.locator('textarea[name=targets]').inputValue(), rows[index].target);
                return sign();
            };
            const verify = async (proof, what = 'decision') => {
                const results = await (0, staff_decisions_js_1.runDecisionVerifier)(verifier, r);
                strict_1.default.deepEqual(results
                    .filter((row) => 'proof' in row && row.proof === proof)
                    .map((row) => row.status), ['recorded'], 'the verifier did not record the ' + what);
            };
            // 1. The owner names a design reviewer by passkey.
            await verify((await typed('Name design reviewer', 'appoint', raised)).proof);
            strict_1.default.equal(await designOnly(raised), true);
            strict_1.default.equal(await events(raised), 1);
            // 2. The list: the people who may be appointed, by name, sign-in
            // name and what they are now; never the owner; not another company's.
            const choices = await listed();
            strict_1.default.deepEqual(choices.map((row) => [row.target, row.label]).sort(), [
                [
                    raised,
                    'Raised person · Staff ID ' + raised + ' · now design reviewer',
                ],
                [
                    later,
                    'Later person · Staff ID ' + later + ' · now no approval role',
                ],
            ].sort(), 'the appointable people are not listed by name and standing');
            strict_1.default.deepEqual((await pool.query('SELECT id::text FROM north_star_internal.staff_approver_choices($1,$2)', [other.tenantId, other.environmentId])).rows.filter((row) => [raised, later, owner].includes(row.id)), [], 'another company lists this company people');
            // 3. The raise, picked from the list. The terms state the truth.
            const raise = await pick('Raised person');
            for (const fact of [
                'every company and every environment',
                'a workflow approval step',
                'voids every approval that is stored but not yet live',
                'only while they hold a staff role for all companies',
                ONE_COMPANY,
            ])
                strict_1.default.ok(raise.terms.includes(fact), 'the terms omit: ' + fact);
            await verify(raise.proof, 'raise');
            strict_1.default.deepEqual(await latest(raised), {
                eligible: true,
                changed_by: owner,
                kind: 'approver',
                outcome: 'appoint',
                proof: raise.proof,
            }, 'the raise did not take effect');
            strict_1.default.equal(await designOnly(raised), false);
            strict_1.default.equal(await events(raised), 2, 'the raise is not its own event');
            // The trigger still refuses any other unchanged event.
            await strict_1.default.rejects(pool.query('SELECT platform.set_release_approver_eligibility($1,$2,true,$3,$4)', [tenantId, raised, owner, (0, node_crypto_1.randomUUID)()]), /must change current eligibility/u);
            // Lowering a full approver to design reviewer is refused before
            // signing (remove first); raised is no longer offered for appoint.
            const ownerCall = caller(ownerPage);
            strict_1.default.deepEqual(await ownerCall('/review', {
                kind: 'reviewer',
                outcome: 'appoint',
                company: null,
                targets: [raised],
            }), refused, 'a full approver was offered for lowering');
            strict_1.default.ok(!(await listed()).some((row) => row.target === raised), 'a full approver is offered for appointment again');
            // Review fix M1: the exact terms for a person whose only staff role
            // is for one company (a fixture account and membership).
            const oneCompany = await person('Zed one company');
            await pool.query('INSERT INTO platform.current_policy_roles(tenant_id,environment_id,role_id,role_key) VALUES($1,$2,$3,$4)', [tenantId, environmentId, oneCompany, 'one-company-' + oneCompany]);
            await pool.query('INSERT INTO platform.current_policy_memberships(tenant_id,environment_id,membership_id,principal_id,role_id,legal_entity_id) VALUES($1,$2,$3,$4,$5,$6)', [
                tenantId,
                environmentId,
                (0, node_crypto_1.randomUUID)(),
                oneCompany,
                oneCompany,
                f.company,
            ]);
            const oneCompanyTerms = (await ownerCall('/review', {
                kind: 'approver',
                outcome: 'appoint',
                company: null,
                targets: [oneCompany],
            }));
            strict_1.default.equal(oneCompanyTerms.status, 200);
            strict_1.default.equal(oneCompanyTerms.body.terms.targets[0].needs, 'They approve releases, upgrades and designs only while they hold a staff role for all companies; they hold none now, so they cannot approve those until you give them one. ' +
                ONE_COMPANY, 'the terms for a one-company person are not the exact truth');
            await nextWindow();
            // 4. A decision the verifier refuses is shown as not applied. The
            // owner signs "design reviewer" for Later person, then "approver"
            // from the list; the first goes through first, so the second's
            // reviewed terms no longer hold.
            const first = await typed('Name design reviewer', 'appoint', later);
            const second = await pick('Later person');
            const results = await (0, staff_decisions_js_1.runDecisionVerifier)(verifier, r);
            strict_1.default.deepEqual(results
                .filter((row) => 'proof' in row &&
                [first.proof, second.proof].includes(row.proof))
                .map((row) => row.status), ['recorded', 'refused'], 'a decision whose reviewed terms changed was applied');
            await ownerPage.getByRole('button', { name: 'Find receipt' }).click();
            const shown = ownerPage
                .getByRole('status')
                .filter({ hasText: /Not applied|Confirmed|Awaiting|recorded/u });
            await shown.waitFor();
            strict_1.default.equal(await shown.textContent(), 'Not applied, because the terms changed after you reviewed them. Review the decision again.', 'a refused decision is not shown as not applied');
            strict_1.default.equal((await (0, staff_decisions_js_1.runDecisionVerifier)(verifier, r)).filter((row) => 'proof' in row && row.proof === second.proof).length, 0, 'a refused decision is retried');
            strict_1.default.equal(await designOnly(later), true);
            await nextWindow();
            // BATCH-248: the page itself asks for receipts after a confirmation.
            // They have their own allowance, as limited as the one to decide.
            const asked = [];
            for (let i = 0; i < 31; i++)
                asked.push((await ownerCall('/receipt', { reference: second.proof })).status);
            strict_1.default.equal(asked[0], 200, 'the receipt could not be read');
            strict_1.default.equal(asked.at(-1), 403, 'receipts are not limited');
            strict_1.default.equal((await ownerCall('/choices', { search: '', after: '' })).status, 200, 'asking for receipts used up the allowance to decide');
            await nextWindow();
            // 5. The owner drafts a design; the raised approver approves it and
            // the staff worker makes it live.
            const { visit, builder, handle } = session;
            const form = new URLSearchParams({
                _csrf: (0, staff_protocol_js_1.csrf)(handle),
                previewBase: (0, staff_preview_client_js_1.field)((await visit(builder)).html, 'previewBase'),
                previewHeaderLink: ns + 'entity.party',
                previewLink: ns + 'entity.item',
                previewLinkLabel: 'Product',
                previewLines: 'Entries',
                previewValue: 'Requested',
                previewType: 'exactDecimal',
                previewLabel: 'Dispatch orders',
                previewHeaderLinkLabel: 'Customer',
                previewStock: 'demandAndTakeWithCost',
            });
            const proposal = await visit(builder, form);
            strict_1.default.equal(proposal.status, 200, 'expected a stock proposal');
            form.set('previewSave', (0, staff_preview_client_js_1.field)(proposal.html, 'previewSave'));
            const saved = await visit(builder, form);
            strict_1.default.equal(saved.status, 200, 'expected a saved plan');
            form.delete('previewSave');
            const reviewToken = (0, staff_preview_client_js_1.field)(saved.html, 'previewReview');
            form.set('previewReview', reviewToken);
            strict_1.default.ok((await visit(builder, form)).html.includes('Sent for review'));
            const patch = reviewToken.split('.')[0];
            const designPrep = (await pool.query(`SELECT preparation_id FROM platform.release_activation_preparations
              WHERE tenant_id=$1 AND environment_id=$2 AND staff_review_patch_id=$3`, [tenantId, environmentId, patch])).rows[0].preparation_id;
            const { proof: designApproval } = await (0, staff_passkey_review_js_1.confirm)(raisedPage, origin, designPrep);
            strict_1.default.deepEqual((await review.activations()).map((row) => row.status), ['SWAPPED_VERIFIED'], 'the approved design did not go live');
            strict_1.default.ok(designApproval);
            const designed = await session.active();
            await nextWindow();
            // 6. A platform upgrade arrives: the new release boots (drafting the
            // replay of the owner's patch) and its staff worker, on its passes,
            // stages it once for a decision.
            const authored = JSON.parse(await (0, promises_1.readFile)('apps/web/release/app.authored.json', 'utf8'));
            const compiled = (0, compiled_release_files_js_1.readCompiledRelease)('apps/web/release/app.compiled');
            // The new platform release also adds an optional purchase order
            // field: its upgrade changes storage (the materializer branch).
            const next = (0, customization_upgrade_suite_js_1.platformLabelVariant)('Upgraded stock code', false, undefined, compiled, false, true, authored);
            const booted = await (0, composed_application_runtime_js_1.createComposedApplicationRuntime)({
                authenticateRequest: async () => null,
                compiledApplication: next.envelope,
                customization: {
                    acknowledgement: next.acknowledgement,
                    firstPartyAuthored: next.authored,
                },
                databaseUrl: review.databaseUrl('postgres'),
                tenantSlug: 'staff-browser',
                migrationsDirectory: 'db/migrations',
                providerErrorMappings: inventory_provider_error_mappings_js_1.INVENTORY_PROVIDER_ERROR_MAPPINGS,
                writeInvariants: inventory_write_invariants_js_1.INVENTORY_WRITE_INVARIANTS,
                inventoryScopeProvisioning: composition_root_js_1.COMPOSED_APPLICATION_INVENTORY_SCOPE,
                capabilityOperationExecutorFactories: erp_capabilities_js_1.CAPABILITY_EXECUTOR_FACTORIES,
            });
            const drafted = booted.customizationUpgrade;
            await booted.close();
            strict_1.default.ok(drafted?.status === 'drafted', JSON.stringify(drafted));
            const release = {
                authored: next.authored,
                compiled: next.envelope,
                acknowledgement: next.acknowledgement,
            };
            const candidate = (await pool.query(`SELECT candidate_release_id::text AS candidate FROM platform.customization_upgrades
              WHERE tenant_id=$1 AND environment_id=$2 AND upgrade_id=$3`, [tenantId, environmentId, drafted.upgradeId])).rows[0].candidate;
            const staged = async () => (await pool.query(`SELECT p.preparation_id, EXISTS (SELECT FROM north_star_internal.module_storage_generations g
                        WHERE g.tenant_id=p.tenant_id AND g.environment_id=p.environment_id
                          AND g.preparation_id=p.preparation_id) AS storage
                 FROM platform.release_activation_preparations p
                WHERE p.tenant_id=$1 AND p.environment_id=$2 AND p.target_release_id=$3`, [tenantId, environmentId, candidate])).rows;
            const generations = async () => (await pool.query(`SELECT count(*)::integer AS n FROM north_star_internal.module_storage_generations
                WHERE tenant_id=$1 AND environment_id=$2 AND target_release_id=$3`, [tenantId, environmentId, candidate])).rows[0].n;
            // The owner's Customize page (the builder), where approved changes
            // that are waiting are shown too.
            const customizeShows = async () => {
                const page = await visit(builder);
                strict_1.default.equal(page.status, 200);
                return page.html;
            };
            // Review fix 7: the storage login is fully checked before staging. A
            // worker opened while it could not log in, with a login that then
            // logs in holding CREATEDB, stages nothing (and says why).
            const storageLogin = {
                materializer: review.databaseUrl('north_star_module_materializer'),
            };
            const loginStaged = [];
            await pool.query('ALTER ROLE north_star_module_materializer NOLOGIN CREATEDB');
            try {
                await review.activations({
                    release,
                    logins: storageLogin,
                    staging: new Map(),
                    staged: loginStaged,
                });
                await pool.query('ALTER ROLE north_star_module_materializer LOGIN');
                await review.activations({
                    release,
                    logins: storageLogin,
                    staging: new Map(),
                    staged: loginStaged,
                });
            }
            finally {
                await pool.query('ALTER ROLE north_star_module_materializer LOGIN NOCREATEDB');
            }
            strict_1.default.equal(await generations(), 0, 'a storage login that fails its check prepared storage');
            strict_1.default.deepEqual(loginStaged.map((row) => row.code), [
                'CUSTOMIZE_UPGRADE_STORAGE_LOGIN',
                'CUSTOMIZE_UPGRADE_STORAGE_LOGIN',
            ], 'a storage login that fails its check was used to stage: ' +
                JSON.stringify(loginStaged));
            strict_1.default.match(await customizeShows(), /could not be put up for a decision, because the staff worker&#39;s storage login could not log in or did not pass its check/u, 'a staging refused for its storage login is not shown on Customize');
            // Review fixes 2 and 3: a staging refused after its storage was
            // prepared (a test seam refuses admission) is remembered by that
            // worker: later passes at the same live pointer prepare nothing
            // again. The owner reads why on Customize, in a plain sentence.
            let storagePrepared = 0;
            const refusing = {
                afterStagedStorage: async () => {
                    storagePrepared += 1;
                    throw new customization_service_js_1.CustomizationServiceRefusal('CUSTOMIZE_TARGET_NOT_FOUND', 'admission refused this candidate in the test');
                },
            };
            const memory = new Map();
            const refusedStaged = [];
            // STAFF-APPROVAL-MERGE-1 (review M1): the worker's clock, injected.
            let clock = 0;
            const stagingClock = () => clock;
            for (let pass = 0; pass < 3; pass += 1)
                await review.activations({
                    release,
                    seams: refusing,
                    staging: memory,
                    staged: refusedStaged,
                    stagingClock,
                });
            strict_1.default.equal(storagePrepared, 1, 'a refused upgrade prepared storage again on a later pass');
            strict_1.default.equal(await generations(), 1);
            strict_1.default.deepEqual(refusedStaged.map((row) => [row.status, row.code, row.held ?? false]), [
                ['refused', 'CUSTOMIZE_TARGET_NOT_FOUND', false],
                ['refused', 'CUSTOMIZE_TARGET_NOT_FOUND', true],
                ['refused', 'CUSTOMIZE_TARGET_NOT_FOUND', true],
            ]);
            strict_1.default.match(await customizeShows(), /A platform upgrade is not ready for a decision<\/h2><p>This platform upgrade could not be put up for a decision, because admission refused this candidate in the test\. Your current release stays live\. The staff worker prepared storage for it, so it tries again by itself in 30 minutes\.<\/p>/u, 'a refused staging is not shown to the owner on Customize');
            // STAFF-APPROVAL-MERGE-1 (OWNER-SEAT-3 review M1, M3): 30 minutes
            // later it is tried again by itself, with no restart; the storage the
            // refused attempt prepared was retired, not left behind.
            const preparedGenerations = async () => (await pool.query(`SELECT count(*)::integer AS n FROM north_star_internal.module_storage_generations
                WHERE tenant_id=$1 AND environment_id=$2 AND target_release_id=$3 AND state='PREPARED'`, [tenantId, environmentId, candidate])).rows[0].n;
            strict_1.default.equal(await preparedGenerations(), 0, 'a refused staging left its storage prepared');
            clock += 30 * 60_000 - 1;
            await review.activations({
                release,
                seams: refusing,
                staging: memory,
                stagingClock,
            });
            strict_1.default.equal(storagePrepared, 1, 'it was retried before 30 minutes');
            clock += 1;
            await review.activations({
                release,
                seams: refusing,
                staging: memory,
                stagingClock,
            });
            strict_1.default.equal(storagePrepared, 2, 'a refused staging was not tried again by itself after 30 minutes');
            // M3: an error that clears by itself (a statement timeout) is retried
            // on the next passes, but the third in a row is remembered; no pass
            // leaves its storage behind.
            let timedOut = 0;
            const timingOut = {
                afterStagedStorage: async () => {
                    timedOut += 1;
                    throw Object.assign(new Error('canceling statement due to statement timeout'), {
                        code: '57014',
                    });
                },
            };
            const timeoutMemory = new Map();
            for (let pass = 0; pass < 5; pass += 1)
                await review.activations({
                    release,
                    seams: timingOut,
                    staging: timeoutMemory,
                    stagingClock,
                });
            strict_1.default.equal(timedOut, 3, 'a recurring database error prepared storage on every pass');
            strict_1.default.equal(await preparedGenerations(), 0, 'a staging that failed with a database error left its storage prepared');
            strict_1.default.deepEqual(await staged(), []);
            // CONTROLS-MAIN-1: a staging cut before its own clean-up could run
            // (the retire is refused here, as if the process had died) leaves its
            // storage prepared; the next staging retires it before preparing its
            // own (kept, it makes that staging refused, so the upgrade is stuck).
            await pool.query(`
          CREATE FUNCTION north_star_internal.cut_test_retire() RETURNS trigger LANGUAGE plpgsql AS $$
            BEGIN RAISE EXCEPTION 'test cut before the clean-up'; END $$;
          CREATE TRIGGER cut_test_retire BEFORE UPDATE ON north_star_internal.module_storage_generations
            FOR EACH ROW WHEN (NEW.state = 'EXPIRED')
            EXECUTE FUNCTION north_star_internal.cut_test_retire()`);
            try {
                await review.activations({
                    release,
                    seams: {
                        afterStagedStorage: async () => {
                            throw new Error('test cut after storage');
                        },
                    },
                    staging: new Map(),
                });
            }
            finally {
                await pool.query('DROP TRIGGER cut_test_retire ON north_star_internal.module_storage_generations');
            }
            const cutGenerations = (await pool.query(`SELECT generation_id FROM north_star_internal.module_storage_generations
              WHERE tenant_id=$1 AND environment_id=$2 AND target_release_id=$3 AND state='PREPARED'`, [tenantId, environmentId, candidate])).rows;
            strict_1.default.equal(cutGenerations.length, 1, 'the cut staging left no prepared storage to clean up');
            // The old release's worker stages nothing; the new one (restarted:
            // an empty memory) stages once.
            strict_1.default.deepEqual(await review.activations(), []);
            strict_1.default.deepEqual(await staged(), []);
            // STAFF-APPROVAL-MERGE-1 review M4: the first staging's insert
            // commits and its reply is lost (the seam throws right after the
            // commit). The staged decision keeps its storage; the next pass finds
            // it as already staged.
            const lostReply = [];
            await review.activations({
                release,
                seams: {
                    afterUpgradePreparationInserted: async () => {
                        throw new Error('Connection terminated unexpectedly');
                    },
                },
                staging: new Map(),
                staged: lostReply,
            });
            strict_1.default.deepEqual((await pool.query('SELECT state FROM north_star_internal.module_storage_generations WHERE generation_id=$1', [cutGenerations[0].generation_id])).rows, [{ state: 'EXPIRED' }], 'storage a cut upgrade staging left behind was not retired by the next staging');
            // A dropped connection is an error that clears by itself: the pass
            // reports it and the next pass tries again.
            strict_1.default.deepEqual(lostReply.map((row) => row.status), ['FAILED']);
            strict_1.default.deepEqual(await review.activations({ release }), []);
            strict_1.default.deepEqual(await review.activations({ release }), []);
            const preparations = await staged();
            strict_1.default.equal(preparations.length, 1, 'staging twice gave ' + preparations.length + ' decisions');
            const upgradePrep = preparations[0].preparation_id;
            strict_1.default.deepEqual((await pool.query(`SELECT state FROM north_star_internal.module_storage_generations
                WHERE tenant_id=$1 AND environment_id=$2 AND preparation_id=$3`, [tenantId, environmentId, upgradePrep])).rows.map((row) => row.state), ['PREPARED'], 'a staged upgrade whose reply was lost had its storage retired');
            strict_1.default.equal(await preparedGenerations(), 1, 'the staging after a cut did not leave exactly one prepared generation');
            // A prepared storage generation: the storage-changing branch.
            strict_1.default.equal(preparations[0].storage, true, 'no storage was prepared');
            // Staged: the refusal is no longer shown.
            strict_1.default.doesNotMatch(await customizeShows(), /could not be put up for a decision/u, 'a staging refusal is still shown after the upgrade was staged');
            // It appears by itself on the raised approver's screen, once; never
            // on the owner's (the owner authored the replayed patch).
            strict_1.default.deepEqual((await (0, staff_passkey_review_js_1.pending)(raisedPage, origin))
                .filter((row) => row.kind === 'customize')
                .map((row) => row.target), [upgradePrep]);
            strict_1.default.ok(!(await (0, staff_passkey_review_js_1.pending)(ownerPage, origin)).some((row) => row.target === upgradePrep), 'the owner is offered an upgrade replaying their own patch');
            await nextWindow();
            // Review fixes 4 and 5: sixty more people, all invited today, two of
            // them with the same name. The staged upgrade keeps its place in the
            // raised approver's list; the owner's list says more people match,
            // pages through all of them and searches them by name; the two
            // same-named people are told apart by their Staff ID.
            const twins = [
                await person('Sam Lee', true),
                await person('Sam Lee', true),
            ];
            for (let n = 1; n <= 58; n += 1)
                await person('Zed bulk ' + String(n).padStart(2, '0'), true);
            strict_1.default.deepEqual((await (0, staff_passkey_review_js_1.pending)(raisedPage, origin))
                .filter((row) => row.kind === 'customize')
                .map((row) => row.target), [upgradePrep], 'people pushed the staged upgrade out of the pending list');
            const firstPage = (await (0, staff_passkey_review_js_1.pending)(ownerPage, origin));
            const more = firstPage.find((row) => row.kind === 'more');
            strict_1.default.ok(more, 'more than 50 people match, and the list does not say so');
            await ownerPage
                .getByText(/^More than 50 people match\. Type part of a name/u)
                .waitFor();
            const secondPage = (await ownerCall('/choices', { after: more.target }))
                .body;
            const everyone = [...firstPage, ...secondPage]
                .filter((row) => row.kind === 'approver')
                .map((row) => row.target);
            strict_1.default.equal(firstPage.filter((row) => row.kind === 'approver').length, 50);
            strict_1.default.ok(!secondPage.some((row) => row.kind === 'more'));
            // Later person, Zed one company, the two Sam Lees and 58 more.
            strict_1.default.equal(new Set(everyone).size, 62, 'paging lost or repeated people');
            strict_1.default.ok(everyone.includes(later) && twins.every((t) => everyone.includes(t)));
            const sams = (await ownerCall('/choices', { search: 'sam LEE' })).body.filter((row) => row.kind === 'approver');
            strict_1.default.deepEqual(sams.map((row) => row.label).sort(), twins
                .map((t) => 'Sam Lee · Staff ID ' + t + ' · now no approval role')
                .sort(), 'two people with the same name cannot be told apart');
            await nextWindow();
            // 7. The raised approver approves it; before the worker runs, the
            // owner removes them. The worker's next pass applies the removal
            // first, then refuses their stored approval: it never goes live.
            const { proof: storedApproval } = await (0, staff_passkey_review_js_1.confirm)(raisedPage, origin, upgradePrep);
            await verify(storedApproval);
            const removal = await typed('Name second approver', 'remove', raised);
            // Review fix M2: the exact removal terms.
            strict_1.default.ok(removal.terms.includes(REMOVAL), 'the removal terms are not the exact truth: ' + removal.terms);
            const afterRemoval = await review.activations({ release });
            strict_1.default.equal((await session.active()).release, designed.release, 'a removed approver stored approval went live');
            strict_1.default.deepEqual(afterRemoval.map((row) => row.status), ['REFUSED']);
            strict_1.default.deepEqual(await latest(raised), {
                eligible: false,
                changed_by: owner,
                kind: 'approver',
                outcome: 'remove',
                proof: removal.proof,
            });
            await nextWindow();
            // 8. The owner names them again from the list; they approve again
            // (the earlier approval was voided) and the worker takes it live.
            await verify((await pick('Raised person')).proof);
            strict_1.default.deepEqual((await staged()).map((row) => row.preparation_id), [upgradePrep], 'a refused approval made the worker stage the upgrade again');
            await (0, staff_passkey_review_js_1.confirm)(raisedPage, origin, upgradePrep);
            strict_1.default.deepEqual((await review.activations({ release })).map((row) => row.status), 
            // The voided approval stays refused; the new one goes live.
            ['REFUSED', 'SWAPPED_VERIFIED'], 'the approved upgrade did not go live');
            strict_1.default.equal((await session.active()).release, candidate);
            // Review fix 6: the older release starts again after the upgrade
            // went live (a rollback of the deployment, or a straggler). Here the
            // upgrade added storage, so drafting the way back is already refused
            // (storage is never dropped) and its worker stages nothing. Where the
            // downgrade does draft, its worker refuses it: staff-second-approver.
            const older = await (0, composed_application_runtime_js_1.createComposedApplicationRuntime)({
                authenticateRequest: async () => null,
                compiledApplication: compiled,
                customization: {
                    acknowledgement: (0, unbound_permission_acknowledgement_js_1.readUnboundPermissionAcknowledgementFor)('apps/web/release/app.authored.json', authored.package
                        .packageId),
                    firstPartyAuthored: authored,
                },
                databaseUrl: review.databaseUrl('postgres'),
                tenantSlug: 'staff-browser',
                migrationsDirectory: 'db/migrations',
                providerErrorMappings: inventory_provider_error_mappings_js_1.INVENTORY_PROVIDER_ERROR_MAPPINGS,
                writeInvariants: inventory_write_invariants_js_1.INVENTORY_WRITE_INVARIANTS,
                inventoryScopeProvisioning: composition_root_js_1.COMPOSED_APPLICATION_INVENTORY_SCOPE,
                capabilityOperationExecutorFactories: erp_capabilities_js_1.CAPABILITY_EXECUTOR_FACTORIES,
            });
            const downgrade = older.customizationUpgrade;
            await older.close();
            strict_1.default.equal(downgrade?.status, 'rejected', JSON.stringify(downgrade));
            const allPreparations = async () => (await pool.query('SELECT count(*)::integer AS n FROM platform.release_activation_preparations WHERE tenant_id=$1 AND environment_id=$2', [tenantId, environmentId])).rows[0].n;
            const before = await allPreparations();
            const olderStaged = [];
            strict_1.default.deepEqual(await review.activations({ staged: olderStaged }), []);
            strict_1.default.equal(await allPreparations(), before, 'an older release worker staged a downgrade');
            strict_1.default.deepEqual(olderStaged, []);
        }
        finally {
            await verifier.end();
            await browser.close();
        }
    }, { drafts: true, blank: true });
});
