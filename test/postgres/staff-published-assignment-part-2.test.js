"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-431 (estimate 180 s)
/**
 * CI-SPEED-1: part 2 of 3 of staff-published-assignment.test.ts, split by top-level
 * test with no test changed; the shared world is ../helpers/staff-published-assignment-suite.ts.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_crypto_1 = require("node:crypto");
const node_test_1 = __importDefault(require("node:test"));
const staff_browser_sign_in_js_1 = require("../helpers/staff-browser-sign-in.js");
const pg_1 = __importDefault(require("pg"));
const staff_decisions_js_1 = require("../../apps/api/src/staff-decisions.js");
const storage_js_1 = require("../../packages/compiler/src/storage.js");
const staff_browser_fixture_js_1 = require("../helpers/staff-browser-fixture.js");
const staff_document_stock_js_1 = require("../helpers/staff-document-stock.js");
const semantic_query_gateway_js_1 = require("../../packages/runtime/src/semantic-query-gateway.js");
const semantic_operation_gateway_js_1 = require("../../packages/runtime/src/semantic-operation-gateway.js");
const staff_published_assignment_suite_js_1 = require("../helpers/staff-published-assignment-suite.js");
(0, node_test_1.default)('a role proposed from selected permissions is assigned and revoked through the signed-in workflow', async () => {
    const installed = await (0, staff_published_assignment_suite_js_1.proposedRoleRelease)();
    await (0, staff_browser_fixture_js_1.withStaffBrowser)(async (f) => {
        const { realm: r, pool } = f;
        const { tenantId, environmentId } = r;
        const browser = await (0, staff_browser_sign_in_js_1.launchStaffBrowser)(f);
        try {
            const { page: ownerPage } = await (0, staff_browser_sign_in_js_1.ownerPageFor)(browser, f);
            const transaction = staff_published_assignment_suite_js_1.ns + 'entity.inventory_transaction';
            const createPair = [
                staff_published_assignment_suite_js_1.ns + 'permission.inventory_transaction_create',
                transaction,
            ];
            const updatePair = [
                staff_published_assignment_suite_js_1.ns + 'permission.inventory_transaction_update',
                transaction,
            ];
            // The released catalog versions the proposed role from the
            // installed definition, with exactly the selected application pairs.
            const catalog = (await pool.query(`SELECT role_key, label, version::text, grants
               FROM north_star_internal.staff_role_catalog($1,$2) ORDER BY role_key`, [tenantId, environmentId])).rows;
            strict_1.default.deepEqual(catalog.map((row) => row.role_key), installed.proposal.staffRoles.map((role) => role.roleKey));
            const desk = catalog.find((row) => row.role_key === staff_published_assignment_suite_js_1.selectedRole.roleKey);
            strict_1.default.ok(desk);
            strict_1.default.equal(desk.label, staff_published_assignment_suite_js_1.selectedRole.label);
            strict_1.default.deepEqual(desk.grants.filter(([p]) => p.startsWith(staff_published_assignment_suite_js_1.ns)), [...staff_published_assignment_suite_js_1.selectedRole.permissionIds]
                .sort()
                .map((permission) => [permission, transaction]), 'the catalog role differs from the selection');
            // The platform adds only its own runtime boundaries, never staff
            // management, to a role that does not ask for it.
            strict_1.default.deepEqual(desk.grants
                .filter(([p]) => !p.startsWith(staff_published_assignment_suite_js_1.ns))
                .map(([p]) => p)
                .sort(), [
                'northstar.runtime:permission.legal-entity-read-scope',
                'northstar.runtime:permission.semantic-operation-boundary',
                'northstar.runtime:permission.semantic-query-boundary',
            ]);
            const admin = catalog.find((row) => row.role_key === 'admin');
            strict_1.default.ok(admin);
            strict_1.default.equal(admin.grants.filter(([p, res]) => p === updatePair[0] && res === updatePair[1]).length, 1, 'the unselected permission must exist on the same resource');
            // A member enrolls on a device of their own.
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
            const member = (await pool.query(`SELECT principal_id::text FROM platform.staff_accounts
              WHERE tenant_id=$1 AND environment_id=$2 AND display_name='Count clerk' AND status='active'`, [tenantId, environmentId])).rows;
            strict_1.default.equal(member.length, 1);
            const subject = member[0].principal_id;
            const holds = async (pair) => (await pool.query(`SELECT m.legal_entity_id::text AS company FROM platform.current_policy_memberships m
                 JOIN platform.current_policy_roles role USING (tenant_id,environment_id,role_id)
                 JOIN platform.current_policy_permission_grants g USING (tenant_id,environment_id,role_id)
                WHERE (m.tenant_id,m.environment_id,m.principal_id)=($1,$2,$3)
                  AND m.revoked_at IS NULL AND role.revoked_at IS NULL AND g.revoked_at IS NULL
                  AND (g.permission_id,g.resource_id)=($4,$5)`, [tenantId, environmentId, subject, ...pair])).rows.map(({ company }) => company);
            const assignedRole = async () => (await pool.query(`SELECT role_id::text AS role FROM platform.current_policy_memberships
                WHERE (tenant_id,environment_id,principal_id,legal_entity_id)=($1,$2,$3,$4)
                  AND staff_company_assignment AND revoked_at IS NULL`, [tenantId, environmentId, subject, f.company])).rows.map((row) => row.role);
            // OWNER-SEAT-1: no operator setup; the install step licensed the owner.
            // The member's own signed-in ERP session.
            await (0, staff_browser_sign_in_js_1.signIn)(memberPage, f);
            const memberSession = (await memberContext.cookies(r.erpOrigin)).find((c) => c.name === '__Host-erp-session');
            strict_1.default.ok(memberSession, 'the member has no signed-in ERP session');
            const signedIn = await (0, staff_document_stock_js_1.staffDocumentGateway)(f, memberSession.value);
            const operations = [
                staff_published_assignment_suite_js_1.ns + 'operation.inventory_transaction_create',
                staff_published_assignment_suite_js_1.ns + 'operation.inventory_transaction_update',
                staff_published_assignment_suite_js_1.ns + 'operation.inventory_transaction_archive',
            ];
            const available = () => Promise.all(operations.map((operation) => signedIn.entry.run({}, (view) => {
                strict_1.default.equal(view.principalId, subject);
                return signedIn.operationGateway.previewTaskEligibility(view, [operation], f.company);
            })));
            const write = (operationId, input) => signedIn.entry.run({}, (view) => {
                strict_1.default.equal(view.principalId, subject);
                const operation = (0, semantic_operation_gateway_js_1.parsePinnedOperationCatalog)(view.projections.operation.payload).find((op) => op.operationId === operationId);
                strict_1.default.ok(operation, 'missing operation ' + operationId);
                return signedIn.operationGateway.invoke(view, {
                    operationId,
                    schemaVersion: semantic_operation_gateway_js_1.SEMANTIC_OPERATION_REQUEST_VERSION,
                    idempotencyKey: (0, node_crypto_1.randomUUID)(),
                    input,
                    confirmationGrant: operation.confirmation === 'humanRequired'
                        ? signedIn.operationMediation.issueConfirmationGrant(view, operationId, input)
                        : null,
                }, signedIn.operationMediation.issueInvocation(view, 'UI'));
            });
            const effective = new Date().toISOString();
            const draft = (recordId) => write(operations[0], {
                recordId,
                legalEntityId: f.company,
                values: Object.fromEntries(Object.entries({
                    actor_id: 'count clerk',
                    effective_at: effective,
                    recorded_at: effective,
                    reason_code: 'COUNT',
                    reason_narrative: 'Selected role count',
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
            const narrativeColumn = (0, storage_js_1.physicalNameFor)('column', staff_published_assignment_suite_js_1.ns + 'field.inventory_transaction_reason_narrative');
            const stored = async () => (await pool.query(`SELECT record_id::text, revision::text, ${narrativeColumn} AS narrative
                 FROM north_star_module.${(0, storage_js_1.physicalNameFor)('table', transaction)}
                WHERE tenant_id=$1 AND environment_id=$2 ORDER BY record_id`, [tenantId, environmentId])).rows;
            const denied = { code: 'SEMANTIC_OPERATION_POLICY_DENIED' };
            // Before the grant: nothing is available and a new draft is refused.
            const baseline = await stored();
            strict_1.default.deepEqual(await available(), [
                'ineligible',
                'ineligible',
                'ineligible',
            ]);
            await strict_1.default.rejects(draft((0, node_crypto_1.randomUUID)()), denied);
            strict_1.default.deepEqual(await stored(), baseline);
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
                    const proof = (await confirmed.textContent())
                        .split('Decision reference ')[1]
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
                await decide(async () => {
                    await fill('grant');
                    await ownerPage
                        .getByRole('button', { name: 'Find company staff roles' })
                        .click();
                    await ownerPage
                        .getByRole('button', { name: staff_published_assignment_suite_js_1.selectedRole.label, exact: true })
                        .click();
                    strict_1.default.deepEqual((await ownerPage.locator('textarea[name=targets]').inputValue()).split('\n'), [subject, desk.version], 'the offered role is not the proposed version');
                });
                strict_1.default.deepEqual(await assignedRole(), [desk.version]);
                strict_1.default.deepEqual(await holds(createPair), [f.company]);
                strict_1.default.deepEqual(await holds(updatePair), [], 'the unselected permission was granted');
                // Positive: the selected create and read, by the member's session.
                strict_1.default.deepEqual(await available(), ['eligible', 'ineligible', 'ineligible'], 'the assignment did not grant exactly the selection');
                const assigned = (0, node_crypto_1.randomUUID)();
                const created = await draft(assigned);
                strict_1.default.equal(created.outcome, 'succeeded', JSON.stringify(created));
                const afterCreate = [
                    ...baseline,
                    {
                        record_id: assigned,
                        revision: '1',
                        narrative: 'Selected role count',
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
                // Negative: the unselected update of that same draft is refused
                // by policy and changes nothing.
                await strict_1.default.rejects(write(operations[1], {
                    recordId: assigned,
                    expectedRevision: 1,
                    patch: {
                        [staff_published_assignment_suite_js_1.ns + 'field.inventory_transaction_reason_narrative']: 'Changed without update',
                    },
                }), denied, 'the member updated without the unselected permission');
                strict_1.default.deepEqual(await stored(), afterCreate);
                // After the verified revocation the selection is gone again.
                await decide(() => fill('revoke'));
                strict_1.default.deepEqual(await assignedRole(), []);
                strict_1.default.deepEqual(await holds(createPair), []);
                strict_1.default.deepEqual(await available(), [
                    'ineligible',
                    'ineligible',
                    'ineligible',
                ]);
                await strict_1.default.rejects(draft((0, node_crypto_1.randomUUID)()), denied);
                strict_1.default.deepEqual(await stored(), afterCreate);
            }
            finally {
                await verifier.end();
            }
        }
        finally {
            await browser.close();
        }
    }, {
        drafts: true,
        initial: { authored: installed.authored, compiled: installed.compiled },
    });
});
