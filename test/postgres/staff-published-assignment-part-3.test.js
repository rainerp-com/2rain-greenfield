"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-51 (estimate 664 s)
/**
 * CI-SPEED-1: part 3 of 3 of staff-published-assignment.test.ts, split by top-level
 * test with no test changed; the shared world is ../helpers/staff-published-assignment-suite.ts.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_crypto_1 = require("node:crypto");
const node_test_1 = __importDefault(require("node:test"));
const staff_browser_sign_in_js_1 = require("../helpers/staff-browser-sign-in.js");
const pg_1 = __importDefault(require("pg"));
const staff_decisions_js_1 = require("../../apps/api/src/staff-decisions.js");
const staff_protocol_js_1 = require("../../apps/api/src/staff-protocol.js");
const storage_js_1 = require("../../packages/compiler/src/storage.js");
const staff_browser_fixture_js_1 = require("../helpers/staff-browser-fixture.js");
const staff_planning_session_js_1 = require("../helpers/staff-planning-session.js");
const staff_passkey_review_js_1 = require("../helpers/staff-passkey-review.js");
const staff_other_approver_js_1 = require("../helpers/staff-other-approver.js");
const staff_preview_client_js_1 = require("../helpers/staff-preview-client.js");
const staff_document_stock_js_1 = require("../helpers/staff-document-stock.js");
const semantic_query_gateway_js_1 = require("../../packages/runtime/src/semantic-query-gateway.js");
const semantic_operation_gateway_js_1 = require("../../packages/runtime/src/semantic-operation-gateway.js");
const staff_protocol_js_2 = require("../../apps/api/src/staff-protocol.js");
const request_context_js_1 = require("../../packages/postgres-provider/src/request-context.js");
const staff_published_assignment_suite_js_1 = require("../helpers/staff-published-assignment-suite.js");
(0, node_test_1.default)('a signed-in owner composes a two-permission role, another person approves it, and the assigned employee can do exactly that until revocation', async () => {
    await (0, staff_browser_fixture_js_1.withStaffBrowser)(async (f) => {
        strict_1.default.ok(f.review);
        const { realm: r, pool } = f;
        const { tenantId, environmentId } = r;
        const browser = await (0, staff_browser_sign_in_js_1.launchStaffBrowser)(f);
        try {
            const { context: ownerContext, page: ownerPage } = await (0, staff_browser_sign_in_js_1.ownerPageFor)(browser, f);
            const cookie = (await ownerContext.cookies(r.erpOrigin)).find((entry) => entry.name === '__Host-erp-session');
            strict_1.default.ok(cookie?.secure && cookie.httpOnly && cookie.value);
            const ownerIdentity = (await ownerContext.cookies(r.identityOrigin)).find((entry) => entry.name === '__Host-identity-session');
            strict_1.default.ok(ownerIdentity?.value);
            const approve = await (0, staff_passkey_review_js_1.inviteReviewer)(f, browser, ownerPage, 'browser');
            const session = await (0, staff_planning_session_js_1.planningSessionFor)(f, cookie.value);
            const { visit, builder, handle } = session;
            const owner = session.actor.principalId;
            // What the owner and the reviewer hold before any role exists.
            const grantsOf = async (principal) => (await pool.query(`SELECT g.permission_id||' '||g.resource_id||' '||coalesce(m.legal_entity_id::text,'*') AS grant
                 FROM platform.current_policy_memberships m
                 JOIN platform.current_policy_roles role USING (tenant_id,environment_id,role_id)
                 JOIN platform.current_policy_permission_grants g USING (tenant_id,environment_id,role_id)
                WHERE (m.tenant_id,m.environment_id,m.principal_id)=($1,$2,$3)
                  AND m.revoked_at IS NULL AND role.revoked_at IS NULL AND g.revoked_at IS NULL
                ORDER BY 1`, [tenantId, environmentId, principal])).rows.map((row) => row.grant);
            const patches = async () => (await pool.query(`SELECT count(*)::int AS n FROM platform.customization_patches
                WHERE tenant_id=$1 AND environment_id=$2`, [tenantId, environmentId])).rows[0].n;
            const catalog = async () => (await pool.query(`SELECT role_key, label, version::text, grants
                 FROM north_star_internal.staff_role_catalog($1,$2) ORDER BY role_key`, [tenantId, environmentId])).rows;
            const termsOf = async (patch) => (await pool.query(`SELECT preparation_id::text AS preparation,
                      north_star_internal.staff_release_terms(tenant_id,environment_id,preparation_id,'customize') AS terms
                 FROM platform.release_activation_preparations
                WHERE tenant_id=$1 AND environment_id=$2 AND staff_review_patch_id=$3`, [tenantId, environmentId, patch])).rows;
            // The Builder offers the declared permissions the owner holds.
            const opened = await visit(builder);
            strict_1.default.equal(opened.status, 200);
            for (const id of [staff_published_assignment_suite_js_1.roleCreate, staff_published_assignment_suite_js_1.roleRead, staff_published_assignment_suite_js_1.roleUpdate])
                strict_1.default.ok(opened.html.includes(`name="previewRolePermission" value="${id}"`), 'the role composer does not offer ' + id);
            let base = (0, staff_preview_client_js_1.field)(opened.html, 'previewBase');
            const form = (permissions, extra = {}) => {
                const body = new URLSearchParams({
                    _csrf: (0, staff_protocol_js_1.csrf)(handle),
                    previewBase: base,
                    previewLabel: staff_published_assignment_suite_js_1.roleLabel,
                    ...extra,
                });
                for (const id of permissions)
                    body.append('previewRolePermission', id);
                return body;
            };
            // A permission the definition does not declare is refused and
            // nothing is saved.
            const before = await patches();
            const undeclared = await visit(builder, form([
                staff_published_assignment_suite_js_1.roleCreate,
                staff_published_assignment_suite_js_1.ns + 'permission.inventory_transaction_approve_all',
            ]));
            strict_1.default.equal(undeclared.status, 422, 'an undeclared permission previewed');
            strict_1.default.equal(await patches(), before);
            // Preview, save and send for review: the ordinary staff draft path.
            const ownerBefore = await grantsOf(owner);
            const previewed = await visit(builder, form([staff_published_assignment_suite_js_1.roleCreate, staff_published_assignment_suite_js_1.roleRead]));
            strict_1.default.equal(previewed.status, 200, 'no role preview');
            strict_1.default.match(previewed.html, /allows exactly/u);
            const saved = await visit(builder, form([staff_published_assignment_suite_js_1.roleCreate, staff_published_assignment_suite_js_1.roleRead], {
                previewSave: (0, staff_preview_client_js_1.field)(previewed.html, 'previewSave'),
            }));
            strict_1.default.equal(saved.status, 200, 'no saved role');
            const reviewToken = (0, staff_preview_client_js_1.field)(saved.html, 'previewRoleReview');
            const patchId = reviewToken.split('.')[0];
            const recorded = (await pool.query(`SELECT patch_kind, authored_by::text, channel FROM platform.customization_patches
              WHERE tenant_id=$1 AND environment_id=$2 AND patch_id=$3`, [tenantId, environmentId, patchId])).rows;
            strict_1.default.deepEqual(recorded, [
                {
                    patch_kind: 'saveStaffRole',
                    authored_by: owner,
                    channel: 'visualBuilder',
                },
            ]);
            const live = await session.active();
            const sent = await visit(builder, form([staff_published_assignment_suite_js_1.roleCreate, staff_published_assignment_suite_js_1.roleRead], { previewRoleReview: reviewToken }));
            strict_1.default.equal(sent.status, 200, 'no role submission');
            strict_1.default.match(sent.html, /Sent for review/u, 'a role on a release with no storage change was not sent for review');
            strict_1.default.equal((await session.active()).release, live.release, 'a submitted role went live before its review');
            strict_1.default.ok(!(await catalog()).some((role) => role.label === staff_published_assignment_suite_js_1.roleLabel), 'the role is offered before its review');
            const terms = (await pool.query(`SELECT north_star_internal.staff_release_terms(tenant_id,environment_id,preparation_id,'customize') AS terms
               FROM platform.release_activation_preparations
              WHERE tenant_id=$1 AND environment_id=$2 AND staff_review_patch_id=$3`, [tenantId, environmentId, patchId])).rows;
            strict_1.default.equal(terms.length, 1, 'the role was not prepared for review');
            strict_1.default.ok(terms[0].terms, 'a role on a release with no storage change is not reviewable');
            const preparation = terms[0].terms.preparation;
            // S2 / ruling 3: the first role of a company that runs no owner-built
            // storage is reviewed on the no-storage preparation migration 0195
            // admits: no plan, no generation.
            strict_1.default.deepEqual((await pool.query(`SELECT p.transition_plan_digest IS NOT NULL AS planned,
                      EXISTS (SELECT FROM north_star_internal.module_storage_generations g
                        WHERE (g.tenant_id,g.environment_id,g.preparation_id)=(p.tenant_id,p.environment_id,p.preparation_id)) AS staged
                 FROM platform.release_activation_preparations p
                WHERE (p.tenant_id,p.environment_id,p.preparation_id)=($1,$2,$3)`, [tenantId, environmentId, preparation])).rows, [{ planned: false, staged: false }], 'the first role was not prepared without storage');
            strict_1.default.equal(terms[0].terms.roleHolders, 'Nobody who holds this role now loses anything when this goes live.', 'the reviewer is not told how many holders lose something');
            strict_1.default.match(terms[0].terms.diff, /Adds the staff role “Stock count desk” with exactly these permissions: .*inventory_transaction_create.*inventory_transaction_read.*Nobody holds it until an owner assigns it\./u, 'the reviewer is not shown the exact permissions');
            // SOLE-OWNER-APPROVAL-1: while nobody else could approve it, the
            // seated owner may approve their own role (the invited reviewer holds
            // no eligibility yet); once another person could, they may not.
            const alone = (await f.identity.review({ kind: 'customize', company: null, targets: [preparation] }, ownerIdentity.value));
            strict_1.default.equal(alone.terms.targets[0].ownApproval?.reason, 'sole-owner');
            await (0, staff_other_approver_js_1.anotherApprover)(pool, { tenantId, environmentId });
            // The owner cannot approve their own role, even with approver
            // eligibility (OWNER-SEAT-1: the install step already licensed the
            // owner, so no operator setup is needed here; batch 245).
            await strict_1.default.rejects(f.identity.review({ kind: 'customize', company: null, targets: [preparation] }, ownerIdentity.value), /separate approver/u, 'the owner reviewed their own role');
            // A different person approves with a passkey; the same activation as
            // every Customize change publishes exactly that release.
            const decided = await approve(preparation, owner);
            strict_1.default.notEqual(decided.approver, owner);
            const reviewerBefore = await grantsOf(decided.approver);
            strict_1.default.equal((await f.review.activate(patchId)).status, 'activated');
            const published = await session.active();
            strict_1.default.equal(published.release, terms[0].terms.candidate);
            const desk = (await catalog()).find((role) => role.label === staff_published_assignment_suite_js_1.roleLabel);
            strict_1.default.ok(desk, 'the approved role is not offered');
            strict_1.default.deepEqual(desk.grants.filter(([p]) => p.startsWith(staff_published_assignment_suite_js_1.ns)), [
                [staff_published_assignment_suite_js_1.roleCreate, staff_published_assignment_suite_js_1.roleTransaction],
                [staff_published_assignment_suite_js_1.roleRead, staff_published_assignment_suite_js_1.roleTransaction],
            ], 'the published role differs from the selection');
            strict_1.default.deepEqual(desk.grants.filter(([p]) => !p.startsWith(staff_published_assignment_suite_js_1.ns)).map(([p]) => p), [
                'northstar.runtime:permission.legal-entity-read-scope',
                'northstar.runtime:permission.semantic-operation-boundary',
                'northstar.runtime:permission.semantic-query-boundary',
            ], 'the platform added more than its runtime boundaries');
            // Composing and approving granted neither person anything.
            strict_1.default.deepEqual(await grantsOf(owner), ownerBefore, 'composing a role changed what its author holds');
            strict_1.default.deepEqual(await grantsOf(decided.approver), reviewerBefore, 'approving a role changed what its approver holds');
            // L1: the company now runs an owner-built field, so its release has
            // module storage when the later roles are composed (the normal case).
            // S2: the first role above went live on a release with no storage.
            const fieldForm = new URLSearchParams({
                _csrf: (0, staff_protocol_js_1.csrf)(handle),
                previewBase: (0, staff_preview_client_js_1.field)((await visit(builder)).html, 'previewBase'),
                previewLabel: 'Count note',
            });
            const fieldPreview = await visit(builder, fieldForm);
            strict_1.default.equal(fieldPreview.status, 200, 'no field preview');
            fieldForm.set('previewSave', (0, staff_preview_client_js_1.field)(fieldPreview.html, 'previewSave'));
            const fieldSaved = await visit(builder, fieldForm);
            strict_1.default.equal(fieldSaved.status, 200, 'no saved field');
            fieldForm.delete('previewSave');
            const fieldToken = (0, staff_preview_client_js_1.field)(fieldSaved.html, 'previewReview');
            fieldForm.set('previewReview', fieldToken);
            strict_1.default.match((await visit(builder, fieldForm)).html, /Sent for review/u, 'the storage-bearing field was not sent for review with its storage');
            const fieldPatch = fieldToken.split('.')[0];
            const [fieldTerms] = await termsOf(fieldPatch);
            strict_1.default.ok(fieldTerms?.terms, 'the field was not prepared for review');
            // S1: a storage-bearing staff change is prepared with its storage,
            // never on the no-storage preparation a composed role may use.
            const fieldStorage = (await pool.query(`SELECT p.transition_plan_digest IS NOT NULL AS planned,
                    EXISTS (SELECT FROM north_star_internal.module_storage_generations g
                      WHERE (g.tenant_id,g.environment_id,g.preparation_id)=(p.tenant_id,p.environment_id,p.preparation_id)
                        AND g.state='PREPARED') AS prepared
               FROM platform.release_activation_preparations p
              WHERE (p.tenant_id,p.environment_id,p.preparation_id)=($1,$2,$3)`, [tenantId, environmentId, fieldTerms.preparation])).rows;
            strict_1.default.deepEqual(fieldStorage, [{ planned: true, prepared: true }], 'a storage-bearing change was prepared without storage');
            // S1: the database itself refuses to show a reviewer any other patch
            // kind on a preparation with no plan and no generation. Shape that
            // preparation inside a rolled-back transaction and ask.
            {
                const client = await pool.connect();
                try {
                    await client.query('BEGIN');
                    await client.query("SET LOCAL session_replication_role = 'replica'");
                    await client.query(`UPDATE platform.release_activation_preparations SET transition_plan_digest=NULL
                WHERE (tenant_id,environment_id,preparation_id)=($1,$2,$3)`, [tenantId, environmentId, fieldTerms.preparation]);
                    await client.query(`DELETE FROM north_star_internal.module_storage_generations
                WHERE (tenant_id,environment_id,preparation_id)=($1,$2,$3)`, [tenantId, environmentId, fieldTerms.preparation]);
                    await client.query("SET LOCAL session_replication_role = 'origin'");
                    const unprepared = await client.query(`SELECT north_star_internal.staff_release_terms($1,$2,$3,'customize') AS terms`, [tenantId, environmentId, fieldTerms.preparation]);
                    strict_1.default.equal(unprepared.rows[0].terms, null, 'a storage-bearing change is reviewable without prepared storage');
                }
                finally {
                    await client.query('ROLLBACK');
                    client.release();
                }
            }
            await approve(fieldTerms.preparation, owner);
            strict_1.default.equal((await f.review.activate(fieldPatch)).status, 'activated');
            // A second company, created by the owner's ordinary command.
            const ownerGateway = await (0, staff_document_stock_js_1.staffDocumentGateway)(f, cookie.value);
            const invokeAs = (gateway, operationId, input) => gateway.entry.run({}, (view) => {
                const operation = (0, semantic_operation_gateway_js_1.parsePinnedOperationCatalog)(view.projections.operation.payload).find((op) => op.operationId === operationId);
                strict_1.default.ok(operation, 'missing operation ' + operationId);
                return gateway.operationGateway.invoke(view, {
                    operationId,
                    schemaVersion: semantic_operation_gateway_js_1.SEMANTIC_OPERATION_REQUEST_VERSION,
                    idempotencyKey: (0, node_crypto_1.randomUUID)(),
                    input,
                    confirmationGrant: operation.confirmation === 'humanRequired'
                        ? gateway.operationMediation.issueConfirmationGrant(view, operationId, input)
                        : null,
                }, gateway.operationMediation.issueInvocation(view, 'UI'));
            });
            const second = (0, node_crypto_1.randomUUID)();
            const company = await invokeAs(ownerGateway, staff_published_assignment_suite_js_1.ns + 'operation.legal_entity_create', {
                recordId: second,
                relations: {},
                values: {
                    [staff_published_assignment_suite_js_1.ns + 'field.legal_entity_name']: 'Second company',
                    [staff_published_assignment_suite_js_1.ns + 'field.legal_entity_code']: 'SECOND',
                    [staff_published_assignment_suite_js_1.ns + 'field.legal_entity_is_default']: false,
                    [staff_published_assignment_suite_js_1.ns + 'field.legal_entity_status']: staff_published_assignment_suite_js_1.ns + 'option.legal_entity_status_active',
                },
            });
            strict_1.default.equal(company.outcome, 'succeeded', JSON.stringify(company));
            // Three people share one local address, and the identity service
            // allows 30 requests from one source per 15 minutes. Let that window
            // elapse here, between the review and the assignment, as it would
            // for an office; the limit itself is unchanged.
            const elapse = () => pool.query(`UPDATE platform.staff_attempts SET window_start=window_start-interval '15 minutes'
              WHERE tenant_id=$1 AND environment_id=$2`, [tenantId, environmentId]);
            await elapse();
            // The employee enrolls on a device of their own and signs in.
            await ownerPage.goto(r.identityOrigin + '/staff');
            await ownerPage
                .getByLabel('Staff name', { exact: true })
                .fill('Count clerk');
            await ownerPage
                .getByLabel('Verified recovery contact')
                .fill('attended handoff');
            await ownerPage
                .getByRole('button', { name: 'Invite staff member' })
                .click();
            const link = ownerPage.getByLabel('Enrollment link');
            await link.waitFor();
            const memberToken = (await link.inputValue()).split('#invite=')[1];
            const memberContext = await browser.newContext();
            const memberPage = await memberContext.newPage();
            memberPage.setDefaultTimeout(15000);
            await (0, staff_browser_sign_in_js_1.passkeyDevice)(memberContext, memberPage);
            await (0, staff_browser_sign_in_js_1.enroll)(memberPage, f, memberToken);
            const subject = (await pool.query(`SELECT principal_id::text FROM platform.staff_accounts
              WHERE tenant_id=$1 AND environment_id=$2 AND display_name='Count clerk' AND status='active'`, [tenantId, environmentId])).rows[0].principal_id;
            await (0, staff_browser_sign_in_js_1.signIn)(memberPage, f);
            const memberSession = (await memberContext.cookies(r.erpOrigin)).find((c) => c.name === '__Host-erp-session');
            strict_1.default.ok(memberSession, 'the member has no signed-in ERP session');
            const signedIn = await (0, staff_document_stock_js_1.staffDocumentGateway)(f, memberSession.value);
            const operations = [
                staff_published_assignment_suite_js_1.ns + 'operation.inventory_transaction_create',
                staff_published_assignment_suite_js_1.ns + 'operation.inventory_transaction_update',
                staff_published_assignment_suite_js_1.ns + 'operation.inventory_transaction_archive',
            ];
            const available = (legalEntity) => Promise.all(operations.map((operation) => signedIn.entry.run({}, (view) => {
                strict_1.default.equal(view.principalId, subject);
                return signedIn.operationGateway.previewTaskEligibility(view, [operation], legalEntity);
            })));
            const effective = new Date().toISOString();
            const draft = (recordId, legalEntityId = f.company) => invokeAs(signedIn, operations[0], {
                recordId,
                legalEntityId,
                values: Object.fromEntries(Object.entries({
                    actor_id: 'count clerk',
                    effective_at: effective,
                    recorded_at: effective,
                    reason_code: 'COUNT',
                    reason_narrative: 'Composed role count',
                    source_id: recordId,
                    source_type: 'inventoryTransaction',
                    state: staff_published_assignment_suite_js_1.ns + 'option.inventory_transaction_state_draft',
                    type: staff_published_assignment_suite_js_1.ns + 'option.inventory_transaction_type_adjustment',
                }).map(([name, value]) => [
                    staff_published_assignment_suite_js_1.ns + 'field.inventory_transaction_' + name,
                    value,
                ])),
                relations: {},
            });
            const narrative = (0, storage_js_1.physicalNameFor)('column', staff_published_assignment_suite_js_1.ns + 'field.inventory_transaction_reason_narrative');
            const stored = async () => (await pool.query(`SELECT record_id::text, legal_entity_id::text, revision::text, ${narrative} AS narrative
                 FROM north_star_module.${(0, storage_js_1.physicalNameFor)('table', staff_published_assignment_suite_js_1.roleTransaction)}
                WHERE tenant_id=$1 AND environment_id=$2 AND legal_entity_id IN ($3,$4)
                ORDER BY record_id`, 
            // Activation verification writes its own sample records in
            // other companies; compare the two companies under test.
            [tenantId, environmentId, f.company, second])).rows;
            const assignedRole = async () => (await pool.query(`SELECT role_id::text AS role FROM platform.current_policy_memberships
                WHERE (tenant_id,environment_id,principal_id)=($1,$2,$3)
                  AND staff_company_assignment AND revoked_at IS NULL`, [tenantId, environmentId, subject])).rows.map((row) => row.role);
            const denied = { code: 'SEMANTIC_OPERATION_POLICY_DENIED' };
            const none = ['ineligible', 'ineligible', 'ineligible'];
            // Before the assignment: nothing.
            const baseline = await stored();
            strict_1.default.deepEqual(await available(f.company), none);
            await strict_1.default.rejects(draft((0, node_crypto_1.randomUUID)()), denied);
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
                    // Observe a refusal immediately instead of waiting for a success
                    // that cannot arrive.
                    const outcome = (await ownerPage
                        .getByRole('status')
                        .filter({ hasText: /\S/u })
                        .textContent()) ?? '';
                    strict_1.default.ok(outcome.startsWith('Confirmed. Decision reference '), 'decision confirmation refused: ' + outcome);
                    const proof = outcome
                        .slice('Confirmed. Decision reference '.length)
                        .trim();
                    strict_1.default.deepEqual((await (0, staff_decisions_js_1.runDecisionVerifier)(verifier, r))
                        .filter((row) => 'proof' in row && row.proof === proof)
                        .map((row) => row.status), ['recorded'], 'the verifier did not record the signed decision');
                };
                const fill = async (kind) => {
                    await ownerPage.locator('select[name=kind]').selectOption(kind);
                    await ownerPage.locator('textarea[name=targets]').fill(subject);
                    await ownerPage.locator('input[name=company]').fill(f.company);
                };
                // The owner assigns the published role by the existing passkey flow.
                await decide(async () => {
                    await fill('grant');
                    await ownerPage
                        .getByRole('button', { name: 'Find company staff roles' })
                        .click();
                    await ownerPage
                        .getByRole('button', { name: staff_published_assignment_suite_js_1.roleLabel, exact: true })
                        .click();
                    strict_1.default.deepEqual((await ownerPage.locator('textarea[name=targets]').inputValue()).split('\n'), [subject, desk.version], 'the offered role is not the published version');
                });
                strict_1.default.deepEqual(await assignedRole(), [desk.version]);
                // Exactly the two selected things, in the assigned company only.
                strict_1.default.deepEqual(await available(f.company), ['eligible', 'ineligible', 'ineligible'], 'the assignment did not grant exactly the selection');
                const assigned = (0, node_crypto_1.randomUUID)();
                const created = await draft(assigned);
                strict_1.default.equal(created.outcome, 'succeeded', JSON.stringify(created));
                const afterCreate = [
                    ...baseline,
                    {
                        record_id: assigned,
                        legal_entity_id: f.company,
                        revision: '1',
                        narrative: 'Composed role count',
                    },
                ].sort((a, b) => a.record_id.localeCompare(b.record_id));
                strict_1.default.deepEqual(await stored(), afterCreate);
                const readBack = await signedIn.entry.run({}, (view) => signedIn.queryGateway.invoke(view, {
                    schemaVersion: semantic_query_gateway_js_1.SEMANTIC_QUERY_REQUEST_VERSION,
                    queryId: staff_published_assignment_suite_js_1.ns + 'query.inventory_transaction_get',
                    arguments: {
                        recordId: assigned,
                        [staff_published_assignment_suite_js_1.ns + 'parameter.inventory_transaction_get_legal_entity_scope']: f.company,
                    },
                }));
                strict_1.default.equal(readBack.outcome, 'exact');
                strict_1.default.deepEqual(readBack.records.map((record) => [
                    record.recordId,
                    record.revision,
                ]), [[assigned, 1]]);
                await strict_1.default.rejects(invokeAs(signedIn, operations[1], {
                    recordId: assigned,
                    expectedRevision: 1,
                    patch: {
                        [staff_published_assignment_suite_js_1.ns + 'field.inventory_transaction_reason_narrative']: 'Changed without update',
                    },
                }), denied, 'the employee updated without the unselected permission');
                strict_1.default.deepEqual(await available(second), none, 'the role is usable in another company');
                await strict_1.default.rejects(draft((0, node_crypto_1.randomUUID)(), second), denied, 'the employee wrote in another company');
                strict_1.default.deepEqual(await stored(), afterCreate);
                // Ruling D3 (same-company rule): an author who is a member of one
                // company may compose a role from what they hold there; permissions
                // held in two different companies never combine into one role. The
                // employee now holds create and read in one company only; with an
                // author grant (test-only setup, like the owner's) they may compose
                // a role naming create, and nothing crosses companies.
                const authorRole = (0, node_crypto_1.randomUUID)();
                await pool.query("INSERT INTO platform.current_policy_roles(tenant_id,environment_id,role_id,role_key) VALUES($1,$2,$3,'employee-author')", [tenantId, environmentId, authorRole]);
                await pool.query(`INSERT INTO platform.current_policy_memberships(tenant_id,environment_id,role_id,membership_id,principal_id,legal_entity_id)
              VALUES($1,$2,$3,gen_random_uuid(),$4,NULL)`, [tenantId, environmentId, authorRole, subject]);
                await pool.query(`INSERT INTO platform.current_policy_permission_grants(tenant_id,environment_id,role_id,permission_id,resource_id)
              VALUES($1,$2,$3,'northstar.runtime:permission.customize_author','northstar.runtime:customization.application')`, [tenantId, environmentId, authorRole]);
                const employeeActor = await (0, request_context_js_1.staffRequestEntry)(f.review.runtime, () => ({
                    tenantId,
                    environmentId,
                    digest: (0, staff_protocol_js_2.digest)(memberSession.value),
                    foreground: false,
                })).enter({});
                const review = f.review;
                const employeeDraft = async (roleKey, applicationPermissions) => review.draft({
                    kind: 'saveStaffRole',
                    role: { roleKey, label: roleKey, applicationPermissions },
                }, employeeActor, (await session.active()).generation);
                // Same company: create is held in the assigned company alone.
                const sameCompany = await employeeDraft('count-helper', [staff_published_assignment_suite_js_1.roleCreate]);
                strict_1.default.equal(sameCompany.status, 'drafted', "a permission held in the author's one company was not delegable: " +
                    JSON.stringify(sameCompany));
                // Across companies: update, held in the second company only (a
                // test-only membership standing in for a second assignment), never
                // joins create from the first company in one role.
                const secondRole = (0, node_crypto_1.randomUUID)();
                await pool.query("INSERT INTO platform.current_policy_roles(tenant_id,environment_id,role_id,role_key) VALUES($1,$2,$3,'employee-second-company')", [tenantId, environmentId, secondRole]);
                await pool.query(`INSERT INTO platform.current_policy_permission_grants(tenant_id,environment_id,role_id,permission_id,resource_id)
              VALUES($1,$2,$3,$4,$5)`, [tenantId, environmentId, secondRole, staff_published_assignment_suite_js_1.roleUpdate, staff_published_assignment_suite_js_1.roleTransaction]);
                await pool.query(`INSERT INTO platform.current_policy_memberships(tenant_id,environment_id,role_id,membership_id,principal_id,legal_entity_id)
              VALUES($1,$2,$3,gen_random_uuid(),$4,$5)`, [tenantId, environmentId, secondRole, subject, second]);
                const beforeEmployee = await patches();
                const acrossCompanies = await employeeDraft('count-across', [
                    staff_published_assignment_suite_js_1.roleCreate,
                    staff_published_assignment_suite_js_1.roleUpdate,
                ]);
                strict_1.default.equal(acrossCompanies.status === 'refused' && acrossCompanies.code, 'CUSTOMIZE_ROLE_NOT_DELEGABLE', 'permissions held in two different companies were delegable together');
                strict_1.default.equal(await patches(), beforeEmployee);
                // The second company's own permission is delegable on its own.
                const otherCompany = await employeeDraft('count-update', [
                    staff_published_assignment_suite_js_1.roleUpdate,
                ]);
                strict_1.default.equal(otherCompany.status, 'drafted', "a permission held in the author's other company was not delegable");
                await pool.query(`UPDATE platform.current_policy_memberships SET revoked_at=now()
              WHERE tenant_id=$1 AND environment_id=$2 AND role_id IN ($3,$4)`, [tenantId, environmentId, authorRole, secondRole]);
                // Widening the live role is a new reviewed change. Publishing it
                // gives nobody the wider version: the employee keeps the one held.
                base = (0, staff_preview_client_js_1.field)((await visit(builder)).html, 'previewBase');
                const widened = new URLSearchParams(form([staff_published_assignment_suite_js_1.roleCreate, staff_published_assignment_suite_js_1.roleRead, staff_published_assignment_suite_js_1.roleUpdate]));
                const widenPreview = await visit(builder, widened);
                strict_1.default.equal(widenPreview.status, 200, 'no widening preview');
                // L4: the Builder says first that this changes an existing role.
                strict_1.default.match(widenPreview.html, /This changes the existing role <strong>Stock count desk<\/strong>\.<\/p><p>The role/u, 'the Builder did not say it changes the existing role');
                strict_1.default.match(widenPreview.html, /Added to the current role/u);
                strict_1.default.match(widenPreview.html, /Nobody who holds this role now loses anything\./u);
                widened.set('previewSave', (0, staff_preview_client_js_1.field)(widenPreview.html, 'previewSave'));
                const widenSaved = await visit(builder, widened);
                strict_1.default.equal(widenSaved.status, 200);
                widened.delete('previewSave');
                const widenToken = (0, staff_preview_client_js_1.field)(widenSaved.html, 'previewRoleReview');
                widened.set('previewRoleReview', widenToken);
                const widenSent = await visit(builder, widened);
                strict_1.default.match(widenSent.html, /Sent for review/u);
                const widenPatch = widenToken.split('.')[0];
                const widenTerms = (await pool.query(`SELECT north_star_internal.staff_release_terms(tenant_id,environment_id,preparation_id,'customize') AS terms
                 FROM platform.release_activation_preparations
                WHERE tenant_id=$1 AND environment_id=$2 AND staff_review_patch_id=$3`, [tenantId, environmentId, widenPatch])).rows[0].terms;
                strict_1.default.match(widenTerms.diff, /Changes the staff role “Stock count desk”: adds .*inventory_transaction_update/u);
                strict_1.default.equal(widenTerms.roleHolders, 'Nobody who holds this role now loses anything when this goes live.', 'the reviewer of a widening is not told that nobody loses anything');
                strict_1.default.deepEqual((await catalog()).find((role) => role.label === staff_published_assignment_suite_js_1.roleLabel)?.version, desk.version, 'a widening went live before its review');
                await approve(widenTerms.preparation, owner);
                strict_1.default.equal((await f.review.activate(widenPatch)).status, 'activated');
                const wider = (await catalog()).find((role) => role.label === staff_published_assignment_suite_js_1.roleLabel);
                strict_1.default.ok(wider && wider.version !== desk.version);
                strict_1.default.deepEqual(await assignedRole(), [desk.version], 'publishing a wider role moved its holder to it');
                strict_1.default.deepEqual(await available(f.company), ['eligible', 'ineligible', 'ineligible'], 'publishing a wider role widened an existing assignment');
                // Review fix C1: a second holder, of the wider version, in the
                // second company. Test-only setup standing in for an owner's
                // assignment there; the narrowing below removes only read from this
                // holding, so it must land exactly on the published version.
                // The same role, grants and membership rows the assignment consumer
                // (0118) writes for a published version.
                await pool.query(`INSERT INTO platform.current_policy_roles(tenant_id,environment_id,role_id,role_key,staff_role_version)
             VALUES ($1,$2,$3,$4,true)`, [
                    tenantId,
                    environmentId,
                    wider.version,
                    `staff-business:${wider.role_key}:${wider.version}`,
                ]);
                await pool.query(`INSERT INTO platform.current_policy_permission_grants(tenant_id,environment_id,role_id,permission_id,resource_id)
             SELECT $1,$2,$3,pair->>0,pair->>1 FROM jsonb_array_elements($4::jsonb) pair`, [
                    tenantId,
                    environmentId,
                    wider.version,
                    JSON.stringify(wider.grants),
                ]);
                await pool.query(`INSERT INTO platform.current_policy_memberships
               (tenant_id,environment_id,membership_id,principal_id,role_id,legal_entity_id,staff_company_assignment,staff_assignment_revision,granted_at)
             VALUES ($1,$2,gen_random_uuid(),$3,$4,$5,true,1,now())`, [tenantId, environmentId, subject, wider.version, second]);
                const assignedIn = async (company) => (await pool.query(`SELECT role_id::text AS role FROM platform.current_policy_memberships
                  WHERE (tenant_id,environment_id,principal_id,legal_entity_id)=($1,$2,$3,$4)
                    AND staff_company_assignment AND revoked_at IS NULL`, [tenantId, environmentId, subject, company])).rows.map((row) => row.role);
                // Narrowing ruling: publishing a narrower version narrows the people
                // who hold the role, at go-live, with an audit row per holder. The
                // preview says how many people lose what.
                const readable = () => signedIn.entry.run({}, (view) => signedIn.queryGateway.previewEligibility(view, staff_published_assignment_suite_js_1.ns + 'query.inventory_transaction_get', f.company));
                strict_1.default.equal(await readable(), 'eligible');
                base = (0, staff_preview_client_js_1.field)((await visit(builder)).html, 'previewBase');
                // A mixed change: drops read, keeps create, adds update. The holder
                // (on create + read) keeps only create; update needs an assignment.
                const narrowedRole = new URLSearchParams(form([staff_published_assignment_suite_js_1.roleCreate, staff_published_assignment_suite_js_1.roleUpdate]));
                const narrowPreview = await visit(builder, narrowedRole);
                strict_1.default.equal(narrowPreview.status, 200, 'no narrowing preview');
                // Review fix S1: with a holder who loses something, the preview
                // never says that nobody loses anything.
                strict_1.default.doesNotMatch(narrowPreview.html, /Nobody who holds this role now loses anything/u, 'the preview said nobody loses anything while a holder loses');
                strict_1.default.match(narrowPreview.html, /When this goes live, 1 person who holds this role loses:<\/p><ul><li>[^<]*<code>northstar\.app:permission\.inventory_transaction_read<\/code>: 1 person<\/li><\/ul>/u, 'the preview does not say who loses what');
                narrowedRole.set('previewSave', (0, staff_preview_client_js_1.field)(narrowPreview.html, 'previewSave'));
                const narrowSaved = await visit(builder, narrowedRole);
                narrowedRole.delete('previewSave');
                const narrowToken = (0, staff_preview_client_js_1.field)(narrowSaved.html, 'previewRoleReview');
                narrowedRole.set('previewRoleReview', narrowToken);
                strict_1.default.match((await visit(builder, narrowedRole)).html, /Sent for review/u);
                const narrowPatch = narrowToken.split('.')[0];
                const [narrowTerms] = await termsOf(narrowPatch);
                strict_1.default.match(narrowTerms.terms.diff, /Changes the staff role “Stock count desk”: removes .*inventory_transaction_read.*People who hold it lose what it removes when this goes live/u);
                // Ruling 2: the reviewer is told the number of holders affected.
                strict_1.default.equal(narrowTerms.terms.roleHolders, '1 person who holds this role now loses what this change removes when it goes live.', 'the reviewer is not told how many holders lose something');
                // Nothing changes for the holders before go-live.
                strict_1.default.deepEqual(await assignedIn(f.company), [desk.version]);
                strict_1.default.deepEqual(await assignedIn(second), [wider.version]);
                const ownerBeforeNarrow = await grantsOf(owner);
                const reviewerBeforeNarrow = await grantsOf(decided.approver);
                await approve(narrowTerms.preparation, owner);
                strict_1.default.equal((await f.review.activate(narrowPatch)).status, 'activated');
                // Going live gives the author and the approver nothing.
                strict_1.default.deepEqual(await grantsOf(owner), ownerBeforeNarrow, 'activating a narrower role changed what its author holds');
                strict_1.default.deepEqual(await grantsOf(decided.approver), reviewerBeforeNarrow, 'activating a narrower role changed what its approver holds');
                const narrower = (await catalog()).find((role) => role.label === staff_published_assignment_suite_js_1.roleLabel);
                strict_1.default.ok(narrower);
                strict_1.default.deepEqual(narrower.grants.filter(([p]) => p.startsWith(staff_published_assignment_suite_js_1.ns)), [
                    [staff_published_assignment_suite_js_1.roleCreate, staff_published_assignment_suite_js_1.roleTransaction],
                    [staff_published_assignment_suite_js_1.roleUpdate, staff_published_assignment_suite_js_1.roleTransaction],
                ]);
                const [narrowedTo, ...others] = await assignedIn(f.company);
                strict_1.default.deepEqual(others, []);
                strict_1.default.notEqual(narrowedTo, desk.version, 'publishing a narrower role left its holder on the wider version');
                // Review fix C1: the mixed change's addition (update) is not held.
                strict_1.default.notEqual(narrowedTo, narrower.version, 'a narrowing gave its holder the new version with its additions');
                // A pure narrowing of a holding lands exactly on the catalog version.
                strict_1.default.deepEqual(await assignedIn(second), [narrower.version], 'a pure narrowing did not land its holder on the published version');
                strict_1.default.equal(await readable(), 'ineligible', 'the holder can still read after the narrowing went live');
                strict_1.default.deepEqual(await available(f.company), ['eligible', 'ineligible', 'ineligible'], 'a narrowing gave its holder an added permission');
                strict_1.default.deepEqual((await pool.query(`SELECT principal_id::text, legal_entity_id::text, role_key, from_role_version::text,
                        to_role_version::text, removed
                   FROM north_star_internal.staff_role_narrowings
                  WHERE tenant_id=$1 AND environment_id=$2
                  ORDER BY (legal_entity_id=$3) DESC`, [tenantId, environmentId, f.company])).rows, [
                    {
                        principal_id: subject,
                        legal_entity_id: f.company,
                        role_key: 'stock-count-desk',
                        from_role_version: desk.version,
                        to_role_version: narrowedTo,
                        removed: [[staff_published_assignment_suite_js_1.roleRead, staff_published_assignment_suite_js_1.roleTransaction]],
                    },
                    {
                        principal_id: subject,
                        legal_entity_id: second,
                        role_key: 'stock-count-desk',
                        from_role_version: wider.version,
                        to_role_version: narrower.version,
                        removed: [[staff_published_assignment_suite_js_1.roleRead, staff_published_assignment_suite_js_1.roleTransaction]],
                    },
                ], 'the narrowing left no audit row for its holder');
                // End the test-only second-company holding before the revocation.
                await pool.query(`UPDATE platform.current_policy_memberships SET revoked_at=now()
              WHERE (tenant_id,environment_id,principal_id,legal_entity_id)=($1,$2,$3,$4)
                AND staff_company_assignment AND revoked_at IS NULL`, [tenantId, environmentId, subject, second]);
                // After the verified revocation the employee can do nothing.
                await elapse();
                await decide(() => fill('revoke'));
                strict_1.default.deepEqual(await assignedRole(), [], 'the revoked assignment is still held');
                strict_1.default.deepEqual(await available(f.company), none, 'the employee kept access after revocation');
                await strict_1.default.rejects(draft((0, node_crypto_1.randomUUID)()), denied, 'the employee wrote after revocation');
                strict_1.default.deepEqual(await stored(), afterCreate);
            }
            finally {
                await verifier.end();
            }
            // L5 (ruling): a role the AI drafter saved for the signed-in owner is
            // reopened in the Builder and sent for independent review like any
            // draft, through the same fresh confirmation and delegation check.
            const aiChange = {
                kind: 'saveStaffRole',
                role: {
                    roleKey: 'count-review',
                    label: 'Count review',
                    applicationPermissions: [staff_published_assignment_suite_js_1.roleRead],
                },
            };
            const aiDrafted = await f.review.draftByAi(aiChange, session.actor);
            strict_1.default.equal(aiDrafted.status, 'drafted', JSON.stringify(aiDrafted));
            const aiPatch = aiDrafted.patchId;
            const reopened = await visit(builder);
            strict_1.default.match(reopened.html, /<summary>Saved staff role<\/summary>/u);
            strict_1.default.ok(reopened.html.includes('name="previewLabel" maxlength="80" required value="Count review"') &&
                reopened.html.includes(`name="previewRolePermission" value="${staff_published_assignment_suite_js_1.roleRead}" checked`), 'the AI-drafted role does not reopen in the Builder');
            const aiForm = new URLSearchParams({
                _csrf: (0, staff_protocol_js_1.csrf)(handle),
                previewBase: (0, staff_preview_client_js_1.field)(reopened.html, 'previewBase'),
                previewLabel: 'Count review',
                previewRolePermission: staff_published_assignment_suite_js_1.roleRead,
            });
            const aiPreview = await visit(builder, aiForm);
            strict_1.default.equal(aiPreview.status, 200, 'no preview of the AI role');
            aiForm.set('previewSave', (0, staff_preview_client_js_1.field)(aiPreview.html, 'previewSave'));
            const aiSaved = await visit(builder, aiForm);
            aiForm.delete('previewSave');
            const aiToken = (0, staff_preview_client_js_1.field)(aiSaved.html, 'previewRoleReview');
            strict_1.default.equal(aiToken.split('.')[0], aiPatch, 'the AI draft was copied');
            aiForm.set('previewRoleReview', aiToken);
            strict_1.default.match((await visit(builder, aiForm)).html, /Sent for review/u);
            const [aiTerms] = await termsOf(aiPatch);
            strict_1.default.match(aiTerms?.terms?.diff ?? '', /Adds the staff role “Count review” with exactly these permissions: .*inventory_transaction_read/u, 'the AI-drafted role was not sent for review');
            await approve(aiTerms.preparation, owner);
            strict_1.default.equal((await f.review.activate(aiPatch)).status, 'activated');
            strict_1.default.ok((await catalog()).some((role) => role.label === 'Count review'));
            // C1(a): the author must still hold every permission when the role is
            // sent for review. Save one, lose a permission, then submit.
            const revokeArchive = (revoked) => pool.query(`UPDATE platform.current_policy_permission_grants g SET revoked_at=${revoked ? 'now()' : 'NULL'}
               FROM platform.current_policy_roles r
              WHERE (g.tenant_id,g.environment_id,g.role_id)=(r.tenant_id,r.environment_id,r.role_id)
                AND r.tenant_id=$1 AND r.environment_id=$2 AND r.role_key='staff-owner'
                AND g.permission_id=$3`, [tenantId, environmentId, staff_published_assignment_suite_js_1.roleArchive]);
            const archiveBase = (0, staff_preview_client_js_1.field)((await visit(builder)).html, 'previewBase');
            const archiveForm = new URLSearchParams({
                _csrf: (0, staff_protocol_js_1.csrf)(handle),
                previewBase: archiveBase,
                previewLabel: 'Archive clerk',
                previewRolePermission: staff_published_assignment_suite_js_1.roleArchive,
            });
            const archivePreview = await visit(builder, archiveForm);
            strict_1.default.equal(archivePreview.status, 200, 'no archive role preview');
            archiveForm.set('previewSave', (0, staff_preview_client_js_1.field)(archivePreview.html, 'previewSave'));
            const archiveSaved = await visit(builder, archiveForm);
            const archivePatch = (0, staff_preview_client_js_1.field)(archiveSaved.html, 'previewRoleReview').split('.')[0];
            const generationNow = (await session.active()).generation;
            await revokeArchive(true);
            await strict_1.default.rejects(f.review.prepare(archivePatch, session.actor, generationNow), { code: 'CUSTOMIZE_ROLE_NOT_DELEGABLE' }, 'a role was sent for review with a permission its author lost');
            strict_1.default.deepEqual(await termsOf(archivePatch), [], 'a refused role left a review preparation');
            // L2: a role already sent for review stops being reviewable (and
            // approvable) once its author no longer holds one of its permissions.
            await revokeArchive(false);
            await f.review.prepare(archivePatch, session.actor, generationNow);
            const [archiveTerms] = await termsOf(archivePatch);
            strict_1.default.ok(archiveTerms?.terms, 'the archive role was not prepared');
            await revokeArchive(true);
            strict_1.default.equal((await termsOf(archivePatch))[0]?.terms, null, 'a role whose author lost a permission stayed reviewable');
            // An author can only put permissions they hold into a role.
            const narrowed = await visit(builder);
            strict_1.default.ok(!narrowed.html.includes(`value="${staff_published_assignment_suite_js_1.roleArchive}"`), 'a permission the author lost is still offered');
            const kept = await patches();
            const refusedRole = await visit(builder, new URLSearchParams({
                _csrf: (0, staff_protocol_js_1.csrf)(handle),
                previewBase: (0, staff_preview_client_js_1.field)(narrowed.html, 'previewBase'),
                previewLabel: 'Archive desk',
                previewRolePermission: staff_published_assignment_suite_js_1.roleArchive,
            }));
            strict_1.default.equal(refusedRole.status, 422);
            // C1(b): the single draft-time check runs under the release lock.
            const direct = await f.review.draft({
                kind: 'saveStaffRole',
                role: {
                    roleKey: 'archive-desk',
                    label: 'Archive desk',
                    applicationPermissions: [staff_published_assignment_suite_js_1.roleArchive],
                },
            }, session.actor, (await session.active()).generation);
            strict_1.default.equal(direct.status, 'refused', 'a role was saved with a permission its author lost');
            strict_1.default.equal(direct.status === 'refused' && direct.code, 'CUSTOMIZE_ROLE_NOT_DELEGABLE');
            strict_1.default.equal(await patches(), kept);
        }
        finally {
            await browser.close();
        }
    }, { drafts: true });
});
