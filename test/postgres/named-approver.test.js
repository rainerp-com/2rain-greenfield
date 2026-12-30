"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-197 (estimate 430 s)
/**
 * OWNER-APPROVER-1 (gap G11): the owner names who approves a record's
 * approval step, in Customize, and only that approver decides.
 *
 * Changes are published through the Customize draft-review-publish path (the
 * path the AI drafter and the visual builder share). People join and leave
 * staff roles through the product's own path: the owner's signed staff
 * decision, applied by the verifier (0118), so every role is held in one
 * company. The named approver reads and decides on the record page (its own
 * form, posted over HTTP); a holder of the Approve right outside the role, a
 * holder in another company and an AI employee cannot. With no approver named
 * the asker is refused, owner or not. Where one is named the owner may decide
 * only while no other person holds the Approve right by any route (ADR-0006,
 * 2026-12-21), and the decision records who lost that right. Each silent-harm
 * claim has a case in test/evidence/OWNER-APPROVER-1.expected-red.json.
 *
 * Disclosed fixture setup: the staff accounts and the owner's session are
 * rows (no passkey ceremony), the demo manager and buyer act by cookie and
 * also hold the demo roles, and the AI employee's role is a policy row.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_crypto_1 = require("node:crypto");
const node_test_1 = __importDefault(require("node:test"));
const pg_1 = __importDefault(require("pg"));
const composition_root_js_1 = require("../../apps/api/src/composition-root.js");
const staff_protocol_js_1 = require("../../apps/api/src/staff-protocol.js");
const current_policy_js_1 = require("../../packages/postgres-provider/src/current-policy.js");
const move_approval_service_js_1 = require("../../packages/postgres-provider/src/move-approval-service.js");
const move_approval_js_1 = require("../../packages/postgres-provider/src/move-approval.js");
const request_context_js_1 = require("../../packages/postgres-provider/src/request-context.js");
const request_runtime_view_service_js_1 = require("../../packages/postgres-provider/src/request-runtime-view-service.js");
const record_approvals_js_1 = require("../../packages/runtime/src/record-approvals.js");
const request_context_js_2 = require("../../packages/runtime/src/request-context.js");
const request_runtime_view_js_1 = require("../../packages/runtime/src/request-runtime-view.js");
const semantic_operation_gateway_js_1 = require("../../packages/runtime/src/semantic-operation-gateway.js");
const agent_world_js_1 = require("../agent/agent-world.js");
const postgres_js_1 = require("../helpers/postgres.js");
const staff_role_assignment_js_1 = require("../helpers/staff-role-assignment.js");
const quote = `${agent_world_js_1.NS}:entity.custom_quote`;
const nameField = `${agent_world_js_1.NS}:field.custom_quote_name`;
const approve = `${agent_world_js_1.NS}:operation.custom_quote_action_approve`;
const update = `${agent_world_js_1.NS}:operation.custom_quote_update`;
const approveRight = `${agent_world_js_1.NS}:permission.custom_quote_approve_approve`;
const changesRight = `${agent_world_js_1.NS}:permission.custom_quote_approve_changes`;
const readRight = `${agent_world_js_1.NS}:permission.custom_quote_read`;
const updateRight = `${agent_world_js_1.NS}:permission.custom_quote_update`;
const REQUIRED = 'MODULE_MOVE_APPROVAL_REQUIRED';
(0, node_test_1.default)('the approver the owner names decides on the record page, and no one else', { timeout: 1_200_000 }, async (t) => {
    await (0, postgres_js_1.withEphemeralPostgres)('named-approver', async ({ connection, pool }) => {
        const options = {
            databaseUrl: `postgresql://${String(connection.user)}@${String(connection.host)}:${String(connection.port)}/${String(connection.database)}`,
            tenantSlug: 'named-approver',
        };
        const app = await (0, composition_root_js_1.startComposedApplication)({ ...options, port: 0 });
        const opened = await (0, composition_root_js_1.openCustomizeService)(options);
        const runtimePool = new pg_1.default.Pool({
            ...connection,
            max: 4,
            user: 'north_star_runtime',
        });
        try {
            const { service } = opened;
            const world = (0, agent_world_js_1.worldOver)(app.runtime, String(connection.database));
            /** The owner's Customize path: draft, independent approval, go live. */
            const publish = async (patches) => {
                const drafted = await service.draft((patches.length === 1
                    ? patches[0]
                    : { kind: 'changeSet', patches }), 'visualBuilder');
                strict_1.default.ok(drafted.status === 'drafted', JSON.stringify(drafted));
                await service.approve(drafted.patchId);
                const live = await service.activate(drafted.patchId);
                strict_1.default.equal(live.status, 'activated', JSON.stringify(live));
            };
            const viewAs = (actor, run) => app.runtime.entry.run({ headers: { cookie: `northstar-demo-actor=${actor}` } }, run);
            const [tenantId, environmentId, managerId] = await viewAs('manager', async (view) => [
                view.tenantId,
                view.environmentId,
                view.principalId,
            ]);
            await publish([
                {
                    kind: 'addRecordType',
                    label: 'Quote',
                    companyOwnership: 'entityOwned',
                    fields: [{ label: 'Name', type: 'text' }],
                },
                {
                    kind: 'declareLifecycle',
                    entity: quote,
                    initial: 'Draft',
                    states: [{ label: 'Draft' }, { label: 'Sent' }],
                    transitions: [{ label: 'Approve', from: 'Draft', to: 'Sent' }],
                },
                { kind: 'requireApproval', entity: quote, action: 'Approve' },
                {
                    kind: 'requireApproval',
                    entity: quote,
                    changes: true,
                    whileIn: ['Sent'],
                },
            ]);
            const naming = (roleKey) => {
                const approver = { kind: 'role', roleKey };
                return [
                    {
                        kind: 'requireApproval',
                        entity: quote,
                        action: 'Approve',
                        approver,
                    },
                    {
                        kind: 'requireApproval',
                        entity: quote,
                        changes: true,
                        whileIn: ['Sent'],
                        approver,
                    },
                ];
            };
            const saveRole = (roleKey, label, applicationPermissions) => publish([
                {
                    kind: 'saveStaffRole',
                    role: { roleKey, label, applicationPermissions },
                },
            ]);
            const create = async () => {
                const recordId = (0, node_crypto_1.randomUUID)();
                const created = await world.invoke('custom_quote_create', {
                    recordId,
                    legalEntityId: agent_world_js_1.COMPANY,
                    values: { [nameField]: 'Q' },
                }, { actor: 'buyer' });
                strict_1.default.equal(created.outcome, 'succeeded', JSON.stringify(created));
                return recordId;
            };
            const revision = async (recordId) => (await world.read('custom_quote', recordId)).revision;
            const move = async (recordId, at) => world
                .invoke('custom_quote_action_approve', {
                recordId,
                expectedRevision: at ?? (await revision(recordId)),
            }, { actor: 'buyer' })
                .then((result) => String(result.outcome), (error) => String(error.code ?? error));
            /** The buyer asks, through the gateway the record page's task uses. */
            const ask = async (recordId) => {
                const expectedRevision = await revision(recordId);
                return viewAs('buyer', (view) => app.runtime.recordApprovals.submit(view, approve, {
                    recordId,
                    expectedRevision,
                }));
            };
            const row = async (approvalId) => (await pool.query(`SELECT status, decided_by::text, decided_as, approver_role_key
                   FROM platform.record_move_approvals WHERE approval_id = $1`, [approvalId])).rows[0];
            const audit = async (approvalId) => (await pool.query(`SELECT decision, decided_by::text, decided_as, approver_role_key, departures
                   FROM platform.record_move_approval_decisions
                  WHERE approval_id = $1 ORDER BY recorded_at`, [approvalId])).rows;
            const page = async (actor, recordId) => {
                const url = new URL('/', app.baseUrl);
                url.searchParams.set('surface', `${agent_world_js_1.NS}:surface.custom_quote_detail`);
                url.searchParams.set('record', recordId);
                url.searchParams.set(`${agent_world_js_1.NS}:parameter.custom_quote_get_legal_entity_scope`, agent_world_js_1.COMPANY);
                const response = await fetch(url, {
                    headers: { cookie: `northstar-demo-actor=${actor}` },
                });
                return response.text();
            };
            /** Post the record page's decision form, as the browser would. */
            const press = async (actor, approvalId) => {
                const url = new URL('/?recordApprovals', app.baseUrl);
                const response = await fetch(url, {
                    method: 'POST',
                    headers: {
                        origin: url.origin,
                        cookie: `northstar-demo-actor=${actor}`,
                    },
                    body: new URLSearchParams({
                        approvalId,
                        decision: 'APPROVED',
                        reason: `${actor} reviewed the quote`,
                    }),
                });
                strict_1.default.equal(response.status, 200);
            };
            const formOf = (html, approvalId) => html.includes('data-record-approval-decide') &&
                html.includes(`name="approvalId" value="${approvalId}"`);
            /** The request's own entry in the record page's list. */
            const entryOf = (html, approvalId) => html
                .split('<li>')
                .find((part) => part.includes(`value="${approvalId}"`)) ?? '';
            const approvals = new move_approval_service_js_1.PostgresMoveApprovalService(runtimePool);
            const contextFor = (principalId) => new request_context_js_2.AuthenticatedRequestEntryAdapter(async () => ({
                tenantId,
                environmentId,
                principalId,
            })).enter({});
            /** A person's decision, through the same approval service. */
            const decideAs = (principalId, recordId, approvalId, decision = 'APPROVED') => viewAs('buyer', async (view) => approvals.decide(view, await contextFor(principalId), {
                operationId: approve,
                recordId,
                approvalId,
                decision,
                companyId: agent_world_js_1.COMPANY,
                reason: 'reviewed',
            }));
            await (0, staff_role_assignment_js_1.withStaffOwner)(pool, connection, { tenantId, environmentId }, async ({ owner, erpHandle, account, give, take }) => {
                /** The owner, signed in on the ERP. */
                const ownerEntry = new request_runtime_view_js_1.AuthenticatedRequestRuntimeEntryAdapter((0, request_context_js_1.staffRequestEntry)(runtimePool, () => ({
                    tenantId,
                    environmentId,
                    digest: (0, staff_protocol_js_1.digest)(erpHandle),
                    foreground: true,
                })), new request_runtime_view_service_js_1.PostgresRequestRuntimeViewService(runtimePool), new current_policy_js_1.PostgresCurrentPolicyGateway(runtimePool, []));
                const ownerAsks = async (recordId) => {
                    const expectedRevision = await revision(recordId);
                    return ownerEntry.run({}, (view) => app.runtime.recordApprovals.submit(view, approve, { recordId, expectedRevision }, agent_world_js_1.COMPANY));
                };
                const ownerDecides = (approvalId) => ownerEntry.run({}, (view) => app.runtime.recordApprovals.decide(view, approvalId, 'APPROVED', 'I checked it'));
                /** What the record's history tells the owner about a request. */
                const ownerReads = (recordId, approvalId) => ownerEntry.run({}, async (view) => {
                    const found = (await app.runtime.recordApprovals.history(view, {
                        entityId: quote,
                        recordId,
                        companyId: agent_world_js_1.COMPANY,
                    })).find((request) => request.approvalId === approvalId);
                    strict_1.default.ok(found, 'the owner’s request left the history');
                    return (0, record_approvals_js_1.approvalDeciderSentence)(found);
                });
                await t.test('with no approver named the asker is refused, a sole owner too', async () => {
                    const recordId = await create();
                    const own = await ownerAsks(recordId);
                    strict_1.default.equal(await ownerDecides(own), 'selfRefused', 'OWNER-APPROVER-1 unnamed: a sole owner decided their own request where no approver is named');
                    strict_1.default.equal((await row(own)).status, 'PENDING');
                    strict_1.default.equal(await move(recordId), REQUIRED);
                });
                // A role that could never approve is refused when it is named.
                await saveRole('quote-desk', 'Quote desk', [approveRight]);
                const unable = await service.draft({
                    kind: 'changeSet',
                    patches: naming('quote-desk'),
                }, 'visualBuilder');
                strict_1.default.notEqual(unable.status, 'drafted');
                strict_1.default.match(JSON.stringify(unable), /Quote desk.*may not.*custom_quote_read/u);
                const all = [approveRight, changesRight, readRight, updateRight];
                await saveRole('quote-desk', 'Quote desk', all);
                await publish(naming('quote-desk'));
                const manager = await account('Mo Manager', managerId);
                await give(manager, 'Quote desk');
                const ana = await account('Ana Admin');
                await give(ana, 'Admin');
                const lea = await account('Lea Lead');
                const otherCompany = (0, node_crypto_1.randomUUID)();
                await world.invoke('legal_entity_create', {
                    recordId: otherCompany,
                    values: {
                        [`${agent_world_js_1.NS}:field.legal_entity_code`]: 'BRANCH-B',
                        [`${agent_world_js_1.NS}:field.legal_entity_name`]: 'Second branch',
                        [`${agent_world_js_1.NS}:field.legal_entity_is_default`]: false,
                        [`${agent_world_js_1.NS}:field.legal_entity_status`]: `${agent_world_js_1.NS}:option.legal_entity_status_active`,
                    },
                });
                const bo = await account('Bo Branch');
                await give(bo, 'Quote desk', otherCompany);
                // An AI employee holding the named role in this company.
                const ai = (0, node_crypto_1.randomUUID)();
                await pool.query(`INSERT INTO platform.ai_employee_accounts(tenant_id,environment_id,principal_id,display_name,created_by)
               VALUES($1,$2,$3,'Rae',$4)`, [tenantId, environmentId, ai, owner]);
                await pool.query(`INSERT INTO platform.current_policy_memberships(tenant_id,environment_id,membership_id,principal_id,role_id,legal_entity_id)
               SELECT tenant_id,environment_id,gen_random_uuid(),$3,role_id,legal_entity_id
                 FROM platform.current_policy_memberships
                WHERE (tenant_id,environment_id,principal_id)=($1,$2,$4) AND staff_company_assignment AND revoked_at IS NULL`, [tenantId, environmentId, ai, manager]);
                await t.test('the named person decides on the record page; a holder who is not named cannot', async () => {
                    const recordId = await create();
                    const approvalId = await ask(recordId);
                    strict_1.default.equal((await row(approvalId)).approver_role_key, 'quote-desk', 'the request records the approver named when it was asked');
                    for (const [who, person] of [
                        ['a holder of the Approve right outside the role', ana],
                        ['a holder of the role in another company', bo],
                        ['an AI employee holding the role', ai],
                    ])
                        strict_1.default.equal(await decideAs(person, recordId, approvalId), 'notDecidable', `OWNER-APPROVER-1 not-named: ${who} decided`);
                    await press('buyer', approvalId);
                    strict_1.default.equal((await row(approvalId)).status, 'PENDING', 'a press by a person who is not named decided');
                    const asker = await page('buyer', recordId);
                    strict_1.default.equal(formOf(asker, approvalId), false);
                    strict_1.default.match(asker, /Waiting for Mo Manager to decide\./u, 'OWNER-APPROVER-1 names: the page does not name who can decide');
                    const html = await page('manager', recordId);
                    strict_1.default.ok(formOf(html, approvalId), 'the named approver sees the request and its form on the record page');
                    strict_1.default.match(entryOf(html, approvalId), /<strong>Approve<\/strong>[\s\S]*Requested by/u);
                    await press('manager', approvalId);
                    strict_1.default.deepEqual((await audit(approvalId)).map((entry) => [
                        entry.decision,
                        entry.decided_by,
                        entry.decided_as,
                        entry.approver_role_key,
                        entry.departures,
                    ]), [
                        [
                            'APPROVED',
                            managerId,
                            'named-approver',
                            'quote-desk',
                            null,
                        ],
                    ], 'OWNER-APPROVER-1 audit: an approval left no audit row');
                    // The approval counts only while its decider is still named.
                    await take(manager);
                    const used = await move(recordId);
                    await give(manager, 'Quote desk');
                    strict_1.default.equal(used, REQUIRED, 'OWNER-APPROVER-1 consume: an approval by a person who left the named role was used');
                    strict_1.default.equal(await move(recordId), 'succeeded');
                });
                await t.test('a proposed change is applied only by the named approver, who sees what is proposed', async () => {
                    const sent = await create();
                    await press('manager', await ask(sent));
                    strict_1.default.equal(await move(sent), 'succeeded');
                    const expectedRevision = await revision(sent);
                    const input = {
                        recordId: sent,
                        expectedRevision,
                        patch: { [nameField]: 'Proposed 777' },
                    };
                    const approvalId = await ownerEntry.run({}, (view) => app.runtime.recordApprovals.submit(view, update, input, agent_world_js_1.COMPANY));
                    // The buyer holds the right to approve changes, outside the
                    // role: the write itself refuses them, whatever a page offers.
                    const applied = await viewAs('buyer', (view) => move_approval_js_1.stagedChangeApplication.run({
                        approvalId,
                        operationId: update,
                        recordId: sent,
                        company: agent_world_js_1.COMPANY,
                        reason: null,
                    }, () => app.runtime.operationGateway.invoke(view, {
                        schemaVersion: semantic_operation_gateway_js_1.SEMANTIC_OPERATION_REQUEST_VERSION,
                        operationId: update,
                        input,
                        idempotencyKey: (0, node_crypto_1.randomUUID)(),
                        confirmationGrant: null,
                    }, app.runtime.operationMediation.issueInvocation(view, 'UI')))).then((result) => String(result.outcome), (error) => String(error.code ?? error));
                    strict_1.default.equal(applied, 'MODULE_CHANGE_APPROVAL_NOT_DECIDABLE', 'OWNER-APPROVER-1 change: a person who is not named applied a proposed change');
                    strict_1.default.equal((await row(approvalId)).status, 'PENDING');
                    const shown = entryOf(await page('manager', sent), approvalId);
                    strict_1.default.match(shown, /Proposed 777/u);
                    strict_1.default.match(shown, /<dt>Name<\/dt>/u);
                    strict_1.default.match(shown, /<dt>Requested by<\/dt><dd>Olive Owner<\/dd>/u);
                    await press('manager', approvalId);
                    strict_1.default.equal((await world.read('custom_quote', sent)).values[nameField], 'Proposed 777');
                    strict_1.default.deepEqual((await audit(approvalId)).map((entry) => [
                        entry.decision,
                        entry.decided_as,
                    ]), [['CONSUMED', 'named-approver']], 'OWNER-APPROVER-1 audit: an applied change left no audit row');
                });
                await t.test('after the owner names a staff role instead, an older request is decided only by the approver named now', async () => {
                    const recordId = await create();
                    const older = await ask(recordId);
                    await saveRole('quote-lead', 'Quote lead', all);
                    await publish(naming('quote-lead'));
                    await give(lea, 'Quote lead');
                    strict_1.default.equal(await decideAs(manager, recordId, older, 'DECLINED'), 'notDecidable', 'OWNER-APPROVER-1 changed-approver: the approver named before the change decided an older request');
                    strict_1.default.equal((await row(older)).status, 'PENDING');
                    strict_1.default.equal(await decideAs(lea, recordId, older, 'DECLINED'), 'decided');
                    strict_1.default.deepEqual((await audit(older)).map((entry) => [
                        entry.decision,
                        entry.decided_as,
                        entry.approver_role_key,
                    ]), [['DECLINED', 'named-approver', 'quote-lead']], 'OWNER-APPROVER-1 audit: a decline left no audit row');
                });
                await t.test('the asker never decides their own request while someone else could; the sole owner may', async () => {
                    const recordId = await create();
                    const own = await ownerAsks(recordId);
                    strict_1.default.equal(await ownerDecides(own), 'selfRefused', 'OWNER-APPROVER-1 own-request: the asker decided their own request while the named approver could');
                    strict_1.default.equal(await ownerReads(recordId, own), 'Waiting for Lea Lead to decide.', 'OWNER-APPROVER-1 names: the asker is not told who can decide');
                    // The role is emptied; Ana and the manager still hold the
                    // Approve right by other roles, so the owner still may not.
                    await take(lea);
                    strict_1.default.equal(await ownerDecides(own), 'selfRefused', 'OWNER-APPROVER-1 any-route: the owner decided their own request while another person held the Approve right');
                    const waiting = await create();
                    const buyers = await ask(waiting);
                    strict_1.default.match(await page('buyer', waiting), /Nobody can approve this now: no one in [^<]+ holds “Quote lead”\./u);
                    // Storage refuses a self-decision that states no basis.
                    await strict_1.default.rejects(pool.query(`UPDATE platform.record_move_approvals SET status='APPROVED', decided_by=requested_by, decided_at=clock_timestamp()
                      WHERE approval_id=$1`, [own]), (error) => error.code === '23514' &&
                        error.constraint === 'record_move_approvals_not_own', 'OWNER-APPROVER-1 storage: a self-approval with no basis was stored');
                    // Read as the manager, before the manager leaves every role.
                    const at = await revision(recordId);
                    await take(ana);
                    await take(manager);
                    // The demo roles are not staff roles; the manager leaves them.
                    await pool.query(`UPDATE platform.current_policy_memberships SET revoked_at=clock_timestamp()
                    WHERE (tenant_id,environment_id,principal_id)=($1,$2,$3) AND revoked_at IS NULL`, [tenantId, environmentId, manager]);
                    // The AI employee still holds the right and does not count.
                    strict_1.default.equal(await ownerDecides(own), 'decided', 'the owner, the only person who may approve, could not');
                    const [recorded] = await audit(own);
                    strict_1.default.equal(recorded?.decided_as, 'sole-owner', 'OWNER-APPROVER-1 audit: a sole-owner approval left no audit row');
                    strict_1.default.deepEqual(recorded.departures?.map(({ name }) => name).sort(), ['Ana Admin', 'Lea Lead', 'Mo Manager'], 'OWNER-APPROVER-1 departures: the sole-owner decision does not say who lost the right');
                    strict_1.default.match((await ownerReads(recordId, own)), /^Approved by the person who asked; nobody else checked it\. Lost the right to approve in the last 30 days: .*Lea Lead \(removed from the role by Olive Owner, \d{4}-\d\d-\d\d\)/u);
                    // Not yet used, it stops counting once another person can.
                    await give(ana, 'Admin');
                    strict_1.default.equal(await move(recordId, at), REQUIRED, 'OWNER-APPROVER-1 stands: a sole-owner approval was used after another person could approve');
                    await take(ana);
                    strict_1.default.equal(await move(recordId, at), 'succeeded');
                    // Another person's request, the owner outside the role.
                    strict_1.default.equal(await ownerDecides(buyers), 'decided');
                    strict_1.default.match((await ownerReads(waiting, buyers)), /^Approved by the owner; nobody else could decide it\./u);
                });
            });
        }
        finally {
            await runtimePool.end();
            await opened.close();
            await app.close();
        }
    }, postgres_js_1.LINEAGE_INSTALL_VOLUME);
});
