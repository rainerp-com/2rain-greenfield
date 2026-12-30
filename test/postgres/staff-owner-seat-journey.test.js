"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-546 (estimate 248 s)
require("../helpers/use-orders-design.js");
const strict_1 = __importDefault(require("node:assert/strict"));
const node_crypto_1 = require("node:crypto");
const node_test_1 = __importDefault(require("node:test"));
const pg_1 = __importDefault(require("pg"));
const staff_decisions_js_1 = require("../../apps/api/src/staff-decisions.js");
const staff_identity_js_1 = require("../../apps/api/src/staff-identity.js");
const staff_protocol_js_1 = require("../../apps/api/src/staff-protocol.js");
const capability_engine_grants_js_1 = require("../../packages/canonical-model/src/capability-engine-grants.js");
const declared_report_js_1 = require("../../packages/canonical-model/src/declared-report.js");
const document_attachments_js_1 = require("../../packages/postgres-provider/src/document-attachments.js");
const staff_browser_fixture_js_1 = require("../helpers/staff-browser-fixture.js");
const staff_browser_sign_in_js_1 = require("../helpers/staff-browser-sign-in.js");
const staff_books_start_js_1 = require("../helpers/staff-books-start.js");
const staff_passkey_review_js_1 = require("../helpers/staff-passkey-review.js");
const staff_planning_session_js_1 = require("../helpers/staff-planning-session.js");
const staff_preview_client_js_1 = require("../helpers/staff-preview-client.js");
const staff_priced_receipt_js_1 = require("../helpers/staff-priced-receipt.js");
// OWNER-SEAT-1: a blank company run by the owner the attended install step
// created, with none of the fixture grants (owner working permissions,
// bookkeeping role, owner's assign licence, reviewer membership and
// eligibility, location-create role, Customize author grant). The install
// step seats the owner (every permission of the verified design named one by
// one, so stock setup too, plus the Customize author grant and books
// configuration); the owner starts the books, names a reviewer by passkey,
// the reviewer (whose flag means design review only) approves the owner's
// design, the seat follows the verified design, and the owner assigns a
// published role, which never carries stock setup implicitly.
const ns = 'northstar.app:';
const BOOKS_CONFIGURE = 'northstar.ledger:permission.books_configure';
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
(0, node_test_1.default)('a blank company is run by its seated owner: books, a named reviewer, an approved design and an assigned role, with no fixture grant', async () => {
    await (0, staff_browser_fixture_js_1.withStaffBrowser)(async (f) => {
        const { realm: r, pool, review } = f;
        strict_1.default.ok(review);
        const { tenantId, environmentId } = r;
        const sorted = (rows) => rows
            .map(({ pair }) => pair)
            .sort((x, y) => x.join(' ').localeCompare(y.join(' ')));
        const seatOf = async (scope) => sorted((await pool.query(`SELECT ARRAY[g.permission_id,g.resource_id] AS pair
                 FROM platform.current_policy_permission_grants g
                 JOIN platform.current_policy_roles role USING (tenant_id,environment_id,role_id)
                WHERE (role.tenant_id,role.environment_id)=($1,$2) AND role.role_key='staff-owner'
                  AND role.revoked_at IS NULL AND g.revoked_at IS NULL`, [scope.tenantId, scope.environmentId])).rows);
        // What the seat must hold, derived independently of the SQL: the three
        // runtime boundaries, every active permission of the verified design,
        // the engine grants their operations reach, the Customize author grant
        // and books configuration (owner rulings 2 and 3), and the document
        // rights for its active record types (DOC-GRANTS-1; this design has no
        // customer link, so no contact or disclosure right).
        const verifiedDesign = async () => {
            const { rows } = await pool.query('SELECT definition FROM north_star_internal.staff_verified_app($1,$2)', [tenantId, environmentId]);
            strict_1.default.equal(rows.length, 1, 'no verified design');
            const definition = rows[0].definition;
            const active = definition.permissions.filter((permission) => permission.lifecycle === 'active');
            strict_1.default.equal(definition.customerLinks, undefined);
            const pairs = new Map();
            for (const pair of [
                [
                    'northstar.runtime:permission.semantic-query-boundary',
                    'northstar.runtime:gateway.semantic-query',
                ],
                [
                    'northstar.runtime:permission.semantic-operation-boundary',
                    'northstar.runtime:gateway.semantic-operation',
                ],
                [
                    'northstar.runtime:permission.legal-entity-read-scope',
                    'northstar.runtime:scope.legal-entity',
                ],
                ...active.map((p) => [p.permissionId, p.resource.targetId]),
                ...(0, capability_engine_grants_js_1.engineGrantsForDefinition)(definition, new Set(active.map((p) => p.permissionId))),
                [
                    'northstar.runtime:permission.customize_author',
                    'northstar.runtime:customization.application',
                ],
                [BOOKS_CONFIGURE, 'northstar.ledger:capability.books'],
                ...(0, document_attachments_js_1.documentPermissionBindings)(definition.entities.filter((e) => e.lifecycle === 'active')).map((b) => [b.permissionId, b.resourceId]),
                // ROLE-CHOICES-1: the owner reads the figures of every report.
                ...definition.fields
                    .filter((field) => field.lifecycle !== 'retired')
                    .map(({ fieldId }) => [(0, declared_report_js_1.reportColumnPermission)(fieldId), fieldId]),
            ])
                pairs.set(pair[0], pair);
            return sorted([...pairs.values()].map((pair) => ({ pair })));
        };
        const eligible = async (principal) => (await pool.query(`SELECT (SELECT eligible FROM platform.release_approver_eligibility_events
                      WHERE tenant_id=$1 AND principal_id=$2
                      ORDER BY policy_version DESC LIMIT 1) AS eligible`, [tenantId, principal])).rows[0].eligible;
        // A second tenant with its own installed owner and no verified design.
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
        // 1. The install step seated the owner with the verified design.
        const installed = await verifiedDesign();
        strict_1.default.ok(installed.some(([permission]) => permission === BOOKS_CONFIGURE));
        strict_1.default.deepEqual(await seatOf(r), installed, 'the owner seat');
        // The seat names stock setup (ruling 2); the published Admin role's
        // "all" never carries it (ruling 1).
        const STOCK = [
            'northstar.app:permission.bookkeeping_stock_setup',
            'northstar.ledger:permission.stock_setup',
        ];
        for (const permission of STOCK)
            strict_1.default.ok(installed.some(([held]) => held === permission), 'the owner seat lacks ' + permission);
        const adminGrants = (await pool.query(`SELECT grants FROM north_star_internal.staff_role_catalog($1,$2) WHERE role_key='admin'`, [tenantId, environmentId])).rows[0].grants;
        strict_1.default.ok(adminGrants.some(([held]) => held === BOOKS_CONFIGURE) &&
            !adminGrants.some(([held]) => STOCK.includes(held)), 'an all-permissions role set up stock accounting implicitly');
        strict_1.default.deepEqual(await seatOf(other), [], 'the other tenant seat');
        strict_1.default.equal((await pool.query(`SELECT FROM platform.current_policy_permission_grants g
               JOIN platform.current_policy_roles role USING (tenant_id,environment_id,role_id)
              WHERE (role.tenant_id,role.environment_id)=($1,$2) AND role.role_key='staff-member'`, [tenantId, environmentId])).rowCount, 0, 'the member role holds a grant');
        const browser = await (0, staff_browser_sign_in_js_1.launchStaffBrowser)(f);
        try {
            const { page: ownerPage } = await (0, staff_browser_sign_in_js_1.ownerPageFor)(browser, f);
            // The seated owner creates the company's first location (the Builder
            // opens on a location record); no installer location-create role.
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
            strict_1.default.equal(await eligible(owner), true, 'the install licence');
            // 2. The owner starts the books under the seat alone.
            const accounts = await (0, staff_books_start_js_1.staffStartBooks)(f, session.handle, owner, f.company, '2026-01-01', [{ code: '1300', kind: 'inventory_asset', label: 'Inventory' }], 'form');
            strict_1.default.ok(accounts.inventory_asset, 'the seated owner started books');
            // 3. The owner invites a reviewer, who enrolls on their own device.
            await ownerPage.goto(r.identityOrigin + '/staff');
            await ownerPage
                .getByLabel('Staff name', { exact: true })
                .fill('Design reviewer');
            await ownerPage
                .getByLabel('Verified recovery contact')
                .fill('attended handoff');
            await ownerPage
                .getByRole('button', { name: 'Invite staff member' })
                .click();
            const link = ownerPage.getByLabel('Enrollment link');
            await link.waitFor();
            const token = (await link.inputValue()).split('#invite=')[1];
            const reviewerContext = await browser.newContext();
            const reviewerPage = await reviewerContext.newPage();
            reviewerPage.setDefaultTimeout(15000);
            await (0, staff_browser_sign_in_js_1.passkeyDevice)(reviewerContext, reviewerPage);
            await (0, staff_browser_sign_in_js_1.enroll)(reviewerPage, f, token);
            await (0, staff_browser_sign_in_js_1.signIn)(reviewerPage, f);
            const reviewer = (await pool.query(`SELECT principal_id::text FROM platform.staff_accounts
              WHERE tenant_id=$1 AND environment_id=$2 AND display_name='Design reviewer' AND status='active'`, [tenantId, environmentId])).rows[0].principal_id;
            strict_1.default.ok(reviewer);
            const footprint = async (principal) => (await pool.query(`SELECT (SELECT count(*)::int FROM platform.current_policy_memberships m
                         JOIN platform.current_policy_permission_grants g USING (tenant_id,environment_id,role_id)
                        WHERE (m.tenant_id,m.environment_id,m.principal_id)=($1,$2,$3)
                          AND m.revoked_at IS NULL AND g.revoked_at IS NULL) AS grants,
                      (SELECT count(*)::int FROM platform.current_policy_memberships
                        WHERE (tenant_id,environment_id,principal_id)=($1,$2,$3)
                          AND staff_company_assignment AND revoked_at IS NULL) AS assignments`, [tenantId, environmentId, principal])).rows[0];
            strict_1.default.deepEqual(await footprint(reviewer), {
                grants: 0,
                assignments: 0,
            });
            strict_1.default.equal(await eligible(reviewer), null);
            // 4. The owner sends a design for review.
            const { visit, builder, handle } = session;
            const before = await session.active();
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
            const preparation = (await pool.query(`SELECT preparation_id FROM platform.release_activation_preparations
              WHERE tenant_id=$1 AND environment_id=$2 AND staff_review_patch_id=$3`, [tenantId, environmentId, patch])).rows[0].preparation_id;
            strict_1.default.ok(!(await (0, staff_passkey_review_js_1.pending)(reviewerPage, r.identityOrigin)).some((row) => row.target === preparation), 'an invitation alone authorized a review');
            // 5. The owner names the reviewer by passkey, never themself.
            await ownerPage.goto(r.identityOrigin + '/decisions');
            const ownerCall = caller(ownerPage);
            strict_1.default.deepEqual(await ownerCall('/review', {
                kind: 'reviewer',
                outcome: 'appoint',
                company: null,
                targets: [owner],
            }), refused, 'the owner reviewed naming themself reviewer');
            const verifier = new pg_1.default.Pool({
                ...pool.options,
                user: 'north_star_activation_verifier',
            });
            try {
                const decide = async (choose) => {
                    await ownerPage.goto(r.identityOrigin + '/decisions');
                    await choose();
                    await ownerPage
                        .getByRole('button', { name: 'Review terms' })
                        .click();
                    await ownerPage.waitForFunction(() => !document.querySelector('button[value=decision]').disabled);
                    await ownerPage
                        .getByRole('button', { name: 'Confirm with passkey' })
                        .click();
                    const confirmed = ownerPage.getByText(/Confirmed\. Decision reference /u);
                    await confirmed.waitFor();
                    return (await confirmed.textContent())
                        .split('Decision reference ')[1]
                        .trim();
                };
                const verify = async (proof) => {
                    const results = await (0, staff_decisions_js_1.runDecisionVerifier)(verifier, r);
                    strict_1.default.deepEqual(results
                        .filter((row) => 'proof' in row && row.proof === proof)
                        .map((row) => row.status), ['recorded'], 'the verifier did not record the signed decision');
                };
                const named = await decide(async () => {
                    await ownerPage
                        .locator('select[name=kind]')
                        .selectOption({ label: 'Name design reviewer · appoint' });
                    await ownerPage.locator('textarea[name=targets]').fill(reviewer);
                });
                strict_1.default.equal(await eligible(reviewer), null, 'named before verify');
                await verify(named);
                strict_1.default.equal(await eligible(reviewer), true, 'the named reviewer');
                // Owner ruling 4: the reviewer flag means design review only. The
                // reviewer may decide a customization; never a platform release or
                // a workflow retry. The install-seated owner may decide all three.
                const kindAuthority = (principal, kind, company) => pool
                    .query(`SELECT north_star_internal.staff_check_kind_authority(k,$1,$2,$3,$4,k.outcomes[1],ARRAY[gen_random_uuid()])
                   FROM platform.staff_decision_kinds k WHERE k.kind=$5`, [tenantId, environmentId, principal, company, kind])
                    .then(() => 'allowed', (error) => error.message);
                strict_1.default.equal(await kindAuthority(reviewer, 'customize', null), 'allowed', 'the named reviewer cannot review a design');
                for (const [kind, company] of [
                    ['release', null],
                    ['retry', f.company],
                ]) {
                    strict_1.default.equal(await kindAuthority(reviewer, kind, company), 'decision authority refused', 'a design reviewer passed ' + kind + ' authority');
                    strict_1.default.equal(await kindAuthority(owner, kind, company), 'allowed', 'the seated owner lost ' + kind + ' authority');
                }
                strict_1.default.deepEqual(await footprint(reviewer), {
                    grants: 0,
                    assignments: 0,
                });
                // 6. The reviewer approves the owner's design; it is activated.
                const { proof: approval } = await (0, staff_passkey_review_js_1.confirm)(reviewerPage, r.identityOrigin, preparation);
                await verify(approval);
                strict_1.default.equal((await review.activate(patch)).status, 'activated');
                const live = await session.active();
                strict_1.default.notEqual(live.release, before.release);
                // The seat followed the verified design, in this tenant only.
                const designed = await verifiedDesign();
                const create = ns + 'permission.custom_dispatch_orders_create';
                strict_1.default.ok(designed.some(([permission]) => permission === create));
                strict_1.default.ok(!installed.some(([permission]) => permission === create));
                strict_1.default.deepEqual(await seatOf(r), designed, 'the re-synced seat');
                strict_1.default.deepEqual(await seatOf(other), [], 'the other tenant seat');
                // 6b. The design-review-only bar at its last lines, in one
                // rolled-back transaction. Fixture rows are written with
                // session_replication_role=replica (no triggers, rules or foreign
                // keys), and only the reviewer trigger is set to fire ALWAYS on
                // release_approvals, so each refusal below is that trigger's alone
                // and a missing bar stores a row. Approval rows are the reviewer's
                // own verified approval of the design, re-keyed.
                const bar = await pool.connect();
                try {
                    await bar.query('BEGIN');
                    await bar.query('SET LOCAL session_replication_role = replica');
                    await bar.query('ALTER TABLE platform.release_approvals ENABLE ALWAYS TRIGGER staff_design_reviewer_scope');
                    const reviewed = (await bar.query(`SELECT a.approval_id::text AS approval, p.expected_release_id::text AS expected,
                        p.target_release_id::text AS target, r.app_package_revision_id::text AS revision
                   FROM platform.release_approvals a
                   JOIN platform.release_activation_preparations p USING (tenant_id,environment_id,preparation_id)
                   JOIN platform.tenant_releases r ON (r.tenant_id,r.environment_id,r.release_id)=(p.tenant_id,p.environment_id,p.target_release_id)
                  WHERE (a.tenant_id,a.environment_id,a.preparation_id,a.approving_human_id)=($1,$2,$3,$4)`, [tenantId, environmentId, preparation, reviewer])).rows;
                    strict_1.default.equal(reviewed.length, 1, 'the reviewer approval');
                    const design = reviewed[0];
                    const approveAs = async (approver, prep) => {
                        await bar.query('SAVEPOINT approve');
                        return bar
                            .query(`INSERT INTO platform.release_approvals
                   SELECT (jsonb_populate_record(NULL::platform.release_approvals, to_jsonb(a) || $2::jsonb)).*
                     FROM platform.release_approvals a WHERE a.approval_id=$1`, [
                            design.approval,
                            JSON.stringify({
                                approval_id: (0, node_crypto_1.randomUUID)(),
                                activation_attempt_id: (0, node_crypto_1.randomUUID)(),
                                approving_human_id: approver,
                                preparation_id: prep,
                                staff_proof_id: null,
                                staff_review_target: null,
                            }),
                        ])
                            .then(async ({ rowCount }) => {
                            await bar.query('RELEASE SAVEPOINT approve');
                            return rowCount === 1 ? 'stored' : 'nothing stored';
                        }, async (error) => {
                            await bar.query('ROLLBACK TO SAVEPOINT approve');
                            return error.message;
                        });
                    };
                    // A patch-only preparation: the reviewer approves it.
                    strict_1.default.equal(await approveAs(reviewer, preparation), 'stored', 'the reviewer cannot approve a patch-only design');
                    // A preparation without customization patches (a platform
                    // release: the design preparation re-targeted at the install
                    // release, which no patch produced): refused.
                    const release = (0, node_crypto_1.randomUUID)();
                    await bar.query(`INSERT INTO platform.release_activation_preparations
               SELECT (jsonb_populate_record(NULL::platform.release_activation_preparations, to_jsonb(p) || $2::jsonb)).*
                 FROM platform.release_activation_preparations p
                WHERE (p.tenant_id,p.environment_id,p.preparation_id)=($3,$4,$1)`, [
                        preparation,
                        JSON.stringify({
                            preparation_id: release,
                            target_release_id: design.expected,
                            staff_review_patch_id: null,
                        }),
                        tenantId,
                        environmentId,
                    ]);
                    strict_1.default.equal((await bar.query(`SELECT FROM platform.customization_patches
                    WHERE (tenant_id,environment_id,resulting_release_id)=($1,$2,$3)`, [tenantId, environmentId, design.expected])).rowCount, 0);
                    strict_1.default.equal(await approveAs(reviewer, release), 'decision authority refused', 'a design reviewer approved a platform release');
                    strict_1.default.equal(await approveAs(owner, release), 'stored', 'the seated owner cannot approve a platform release');
                    // An upgrade to a new platform release of a customized company:
                    // the same design preparation, now with an upgrade row for its
                    // expected -> target pair (patches and an upgrade: the upgrade
                    // wins). Refused at the decision and at the insert; the owner
                    // passes both layers (the runtime is the upgrade's maker), but
                    // the decision's terms still refuse the owner as the author of
                    // a replayed patch (OWNER-SEAT-2: staff-second-approver).
                    const payload = Buffer.from(JSON.stringify({
                        version: 'northstar.customization-upgrade/v1',
                        sourceReleaseId: design.expected,
                        baseReleaseId: design.expected,
                        candidateReleaseId: design.target,
                        candidateRevisionId: design.revision,
                        patchIds: [patch],
                    }));
                    await bar.query(`INSERT INTO platform.customization_upgrades
                 (tenant_id,environment_id,upgrade_id,source_release_id,base_release_id,
                  candidate_release_id,candidate_revision_id,payload,payload_digest,authored_by)
               VALUES ($1,$2,gen_random_uuid(),$3,$4,$5,$6,$7,encode(sha256($7),'hex'),gen_random_uuid())`, [
                        tenantId,
                        environmentId,
                        design.expected,
                        design.expected,
                        design.target,
                        design.revision,
                        payload,
                    ]);
                    const customizeAuthority = async (principal) => {
                        await bar.query('SAVEPOINT decide');
                        return bar
                            .query(`SELECT north_star_internal.staff_check_kind_authority(k,$1,$2,$3,NULL,'approve',ARRAY[$4]::uuid[])
                     FROM platform.staff_decision_kinds k WHERE k.kind='customize'`, [tenantId, environmentId, principal, preparation])
                            .then(async () => {
                            await bar.query('RELEASE SAVEPOINT decide');
                            return 'allowed';
                        }, async (error) => {
                            await bar.query('ROLLBACK TO SAVEPOINT decide');
                            return error.message;
                        });
                    };
                    strict_1.default.equal(await customizeAuthority(reviewer), 'decision authority refused', 'a design reviewer was offered a platform upgrade decision');
                    strict_1.default.equal(await customizeAuthority(owner), 'allowed', 'the seated owner cannot decide a platform upgrade');
                    strict_1.default.equal(await approveAs(reviewer, preparation), 'decision authority refused', 'a design reviewer approved a platform upgrade');
                    strict_1.default.equal(await approveAs(owner, preparation), 'stored', 'the seated owner cannot approve a platform upgrade');
                    // Workflow retry and cancel: on a suspended run, the reviewer's
                    // workflow_apply_remedy changes nothing; the owner's cancels it.
                    const run = (0, node_crypto_1.randomUUID)();
                    await bar.query(`INSERT INTO platform.workflow_runs
                 (tenant_id,environment_id,run_id,instance_id,workflow_id,pointer_id,release_id,
                  release_root,initial_fence,execution_fence,status,reason)
               SELECT tenant_id,environment_id,$3,gen_random_uuid(),'owner-seat-remedy',pointer_id,release_id,
                      'root',fence,fence,'SUSPENDED','stale-release-pin'
                 FROM platform.active_release_pointers WHERE (tenant_id,environment_id)=($1,$2)`, [tenantId, environmentId, run]);
                    const remedy = async (principal) => {
                        await bar.query(`SELECT set_config('north_star.tenant_id',$1,true), set_config('north_star.environment_id',$2,true),
                        set_config('north_star.principal_id',$3,true), set_config('north_star.request_id',gen_random_uuid()::text,true)`, [tenantId, environmentId, principal]);
                        return (await bar.query(`SELECT platform.workflow_apply_remedy(r.run_id,r.execution_fence,NULL,'cancel',0) AS applied
                     FROM platform.workflow_runs r WHERE r.run_id=$1`, [run])).rows[0].applied;
                    };
                    const runStatus = async () => (await bar.query('SELECT status FROM platform.workflow_runs WHERE run_id=$1', [run])).rows[0].status;
                    strict_1.default.equal(await remedy(reviewer), false, 'a design reviewer cancelled a suspended workflow run');
                    strict_1.default.equal(await runStatus(), 'SUSPENDED');
                    strict_1.default.equal(await remedy(owner), true, 'the seated owner cannot cancel');
                    strict_1.default.equal(await runStatus(), 'CANCELLED');
                }
                finally {
                    await bar.query('ROLLBACK');
                    bar.release();
                }
                // 7. The owner assigns a published role; the reviewer, as a member
                // holding nothing, can offer or assign none, and the owner cannot
                // assign it to themself.
                const admin = (await pool.query(`SELECT version::text FROM north_star_internal.staff_role_catalog($1,$2)
                WHERE role_key='admin'`, [tenantId, environmentId])).rows;
                strict_1.default.equal(admin.length, 1);
                const adminVersion = admin[0].version;
                await reviewerPage.goto(r.identityOrigin + '/decisions');
                const reviewerCall = caller(reviewerPage);
                strict_1.default.deepEqual(await reviewerCall('/company-roles', { company: f.company }), refused, 'a member without a role was offered company roles');
                strict_1.default.deepEqual(await reviewerCall('/review', {
                    kind: 'grant',
                    outcome: 'grant',
                    company: f.company,
                    targets: [owner, adminVersion],
                }), refused, 'a member without a role reviewed an assignment');
                await ownerPage.goto(r.identityOrigin + '/decisions');
                strict_1.default.deepEqual(await ownerCall('/review', {
                    kind: 'grant',
                    outcome: 'grant',
                    company: f.company,
                    targets: [owner, adminVersion],
                }), refused, 'the owner reviewed assigning a role to themself');
                const granted = await decide(async () => {
                    await ownerPage.locator('select[name=kind]').selectOption('grant');
                    await ownerPage.locator('textarea[name=targets]').fill(reviewer);
                    await ownerPage.locator('input[name=company]').fill(f.company);
                    await ownerPage
                        .getByRole('button', { name: 'Find company staff roles' })
                        .click();
                    await ownerPage
                        .getByRole('button', { name: 'Admin', exact: true })
                        .click();
                    strict_1.default.deepEqual((await ownerPage.locator('textarea[name=targets]').inputValue()).split('\n'), [reviewer, adminVersion]);
                });
                await verify(granted);
                strict_1.default.deepEqual((await pool.query(`SELECT role_id::text AS role FROM platform.current_policy_memberships
                  WHERE (tenant_id,environment_id,principal_id,legal_entity_id)=($1,$2,$3,$4)
                    AND staff_company_assignment AND revoked_at IS NULL`, [tenantId, environmentId, reviewer, f.company])).rows.map((row) => row.role), [adminVersion], 'the verified assignment');
                // The owner holds no company assignment of their own.
                strict_1.default.equal((await footprint(owner)).assignments, 0);
            }
            finally {
                await verifier.end();
            }
        }
        finally {
            await browser.close();
        }
    }, { drafts: true, blank: true });
});
