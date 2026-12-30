"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-164 (estimate 461 s)
/**
 * OWNER-APPROVER-1, fix round 2: what the pages say and offer when an approval
 * no longer counts (B1), and when nobody can decide a waiting request (B2).
 *
 * - An owner left alone replaces a lapsed approval on the record page, and the
 *   audit holds both decisions. An approval that stands never shows a form.
 * - A request nobody can decide says the true reason, and the owner sees it,
 *   without a form, only while the owner may read the record.
 * - With no approver named, all of it stays as it was (0120).
 *
 * People get their roles by the owner's signed staff decision (0118). The
 * owner reads and presses over HTTP on a second server that shares the
 * application's own gateways. Disclosed fixtures: as named-approver.test.ts.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_crypto_1 = require("node:crypto");
const node_test_1 = __importDefault(require("node:test"));
const pg_1 = __importDefault(require("pg"));
const composition_root_js_1 = require("../../apps/api/src/composition-root.js");
const staff_protocol_js_1 = require("../../apps/api/src/staff-protocol.js");
const app_server_js_1 = require("../../apps/web/src/app-server.js");
const current_policy_js_1 = require("../../packages/postgres-provider/src/current-policy.js");
const move_approval_service_js_1 = require("../../packages/postgres-provider/src/move-approval-service.js");
const request_context_js_1 = require("../../packages/postgres-provider/src/request-context.js");
const request_runtime_view_service_js_1 = require("../../packages/postgres-provider/src/request-runtime-view-service.js");
const request_context_js_2 = require("../../packages/runtime/src/request-context.js");
const request_runtime_view_js_1 = require("../../packages/runtime/src/request-runtime-view.js");
const approval_cards_js_1 = require("../helpers/approval-cards.js");
const agent_world_js_1 = require("../agent/agent-world.js");
const postgres_js_1 = require("../helpers/postgres.js");
const staff_role_assignment_js_1 = require("../helpers/staff-role-assignment.js");
const quote = `${agent_world_js_1.NS}:entity.custom_quote`;
const nameField = `${agent_world_js_1.NS}:field.custom_quote_name`;
const approve = `${agent_world_js_1.NS}:operation.custom_quote_action_approve`;
const update = `${agent_world_js_1.NS}:operation.custom_quote_update`;
const readRight = `${agent_world_js_1.NS}:permission.custom_quote_read`;
const all = [
    `${agent_world_js_1.NS}:permission.custom_quote_approve_approve`,
    `${agent_world_js_1.NS}:permission.custom_quote_approve_changes`,
    readRight,
    `${agent_world_js_1.NS}:permission.custom_quote_update`,
];
const REQUIRED = 'MODULE_MOVE_APPROVAL_REQUIRED';
(0, node_test_1.default)('a lapsed approval is replaced on the record page, and a request nobody can decide says why', { timeout: 1_200_000 }, async (t) => {
    await (0, postgres_js_1.withEphemeralPostgres)('named-approver-lapse', async ({ connection, pool }) => {
        const options = {
            databaseUrl: `postgresql://${String(connection.user)}@${String(connection.host)}:${String(connection.port)}/${String(connection.database)}`,
            tenantSlug: 'named-approver-lapse',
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
            const { runtime } = app;
            const world = (0, agent_world_js_1.worldOver)(runtime, String(connection.database));
            const publish = async (...patches) => {
                const drafted = await service.draft((patches.length === 1
                    ? patches[0]
                    : { kind: 'changeSet', patches }), 'visualBuilder');
                strict_1.default.ok(drafted.status === 'drafted', JSON.stringify(drafted));
                await service.approve(drafted.patchId);
                const live = await service.activate(drafted.patchId);
                strict_1.default.equal(live.status, 'activated', JSON.stringify(live));
            };
            const role = (roleKey, label, applicationPermissions) => ({
                kind: 'saveStaffRole',
                role: { roleKey, label, applicationPermissions },
            });
            const move = { kind: 'requireApproval', entity: quote };
            const edits = { ...move, changes: true, whileIn: ['Sent'] };
            const naming = (roleKey) => {
                const approver = { kind: 'role', roleKey };
                return [
                    { ...move, action: 'Approve', approver },
                    { ...edits, approver },
                ];
            };
            await publish({
                kind: 'addRecordType',
                label: 'Quote',
                companyOwnership: 'entityOwned',
                fields: [{ label: 'Name', type: 'text' }],
            }, {
                kind: 'declareLifecycle',
                entity: quote,
                initial: 'Draft',
                states: [{ label: 'Draft' }, { label: 'Sent' }],
                transitions: [{ label: 'Approve', from: 'Draft', to: 'Sent' }],
            }, { ...move, action: 'Approve' }, edits);
            await publish(role('quote-desk', 'Quote desk', all));
            const demo = (actor, run) => runtime.entry.run({ headers: { cookie: `northstar-demo-actor=${actor}` } }, run);
            const [tenantId, environmentId, managerId] = await demo('manager', async (view) => [
                view.tenantId,
                view.environmentId,
                view.principalId,
            ]);
            await (0, staff_role_assignment_js_1.withStaffOwner)(pool, connection, { tenantId, environmentId }, async ({ owner, erpHandle, account, give, take }) => {
                const ownerEntry = new request_runtime_view_js_1.AuthenticatedRequestRuntimeEntryAdapter((0, request_context_js_1.staffRequestEntry)(runtimePool, () => ({
                    tenantId,
                    environmentId,
                    digest: (0, staff_protocol_js_1.digest)(erpHandle),
                    foreground: true,
                })), new request_runtime_view_service_js_1.PostgresRequestRuntimeViewService(runtimePool), new current_policy_js_1.PostgresCurrentPolicyGateway(runtimePool, []));
                const ownerServer = (0, app_server_js_1.createSurfaceRuntimeServer)(ownerEntry, {
                    operationGateway: runtime.operationGateway,
                    operationMediation: runtime.operationMediation,
                    queryGateway: runtime.queryGateway,
                    recordApprovals: runtime.recordApprovals,
                });
                await new Promise((resolve) => ownerServer.listen(0, '127.0.0.1', resolve));
                const ownerBase = `http://127.0.0.1:${String(ownerServer.address().port)}`;
                try {
                    const as = (actor, run) => actor === 'owner'
                        ? ownerEntry.run({}, run)
                        : demo(actor, run);
                    const http = async (actor, query, form) => {
                        const url = new URL('/', actor === 'owner' ? ownerBase : app.baseUrl);
                        for (const [key, value] of Object.entries(query))
                            url.searchParams.set(key, value);
                        const response = await fetch(url, {
                            headers: {
                                origin: url.origin,
                                cookie: `northstar-demo-actor=${actor}`,
                            },
                            ...(form
                                ? { method: 'POST', body: new URLSearchParams(form) }
                                : {}),
                        });
                        const html = await response.text();
                        strict_1.default.equal(response.status, 200, html.slice(0, 2_000));
                        return html;
                    };
                    const listPage = (actor) => as(actor, (view) => (0, approval_cards_js_1.answerCards)(runtime, view));
                    /** The requests a person's record page lists, each its own text. */
                    const entries = async (actor, recordId) => {
                        const html = await http(actor, {
                            surface: `${agent_world_js_1.NS}:surface.custom_quote_detail`,
                            record: recordId,
                            [`${agent_world_js_1.NS}:parameter.custom_quote_get_legal_entity_scope`]: agent_world_js_1.COMPANY,
                        });
                        strict_1.default.ok(html.includes(recordId), 'the record page did not open');
                        return (/<h3>Approval requests<\/h3><ul>([\s\S]*?)<\/ul>/u.exec(html)?.[1] ?? '');
                    };
                    const press = (actor, approvalId) => http(actor, { recordApprovals: '' }, {
                        approvalId,
                        decision: 'APPROVED',
                        reason: `${actor} reviewed the quote`,
                    });
                    const decide = (actor, approvalId) => as(actor, (view) => runtime.recordApprovals.decide(view, approvalId, 'APPROVED', 'reviewed'));
                    const listed = async (actor, approvalId) => (await as(actor, (view) => runtime.recordApprovals.worklist(view))).some((request) => request.approvalId === approvalId);
                    const revision = async (recordId) => (await world.read('custom_quote', recordId)).revision;
                    const create = async () => {
                        const recordId = (0, node_crypto_1.randomUUID)();
                        const created = await world.invoke('custom_quote_create', {
                            recordId,
                            legalEntityId: agent_world_js_1.COMPANY,
                            values: { [nameField]: 'Q' },
                        }, { actor: 'buyer' });
                        strict_1.default.equal(created.outcome, 'succeeded');
                        return recordId;
                    };
                    const ask = async (actor, recordId) => {
                        const expectedRevision = await revision(recordId);
                        return as(actor, (view) => runtime.recordApprovals.submit(view, approve, { recordId, expectedRevision }, agent_world_js_1.COMPANY));
                    };
                    const run = async (recordId, at) => world
                        .invoke('custom_quote_action_approve', { recordId, expectedRevision: at }, { actor: 'buyer' })
                        .then((result) => String(result.outcome), (error) => String(error.code ?? error));
                    const approvals = new move_approval_service_js_1.PostgresMoveApprovalService(runtimePool);
                    /** Someone without a demo sign-in decides, by the same service. */
                    const decideAs = (principalId, recordId, approvalId) => demo('buyer', async (view) => approvals.decide(view, await new request_context_js_2.AuthenticatedRequestEntryAdapter(async () => ({
                        tenantId,
                        environmentId,
                        principalId,
                    })).enter({}), {
                        operationId: approve,
                        recordId,
                        approvalId,
                        decision: 'APPROVED',
                        companyId: agent_world_js_1.COMPANY,
                        reason: 'reviewed',
                    }));
                    const audit = async (approvalId) => (await pool.query(`SELECT decision, decided_by::text, decided_as, departures
                         FROM platform.record_move_approval_decisions
                        WHERE approval_id=$1 ORDER BY recorded_at`, [approvalId])).rows;
                    const FORM = /data-record-approval-decide/u;
                    const mo = await account('Mo Manager', managerId);
                    const lea = await account('Lea Lead');
                    const ana = await account('Ana Admin');
                    await t.test('with no approver named, a lapsed approval is listed, offered and said as before', async () => {
                        const recordId = await create();
                        const approvalId = await ask('owner', recordId);
                        // Waiting: the asker's own page adds nothing.
                        const waiting = await entries('owner', recordId);
                        strict_1.default.match(waiting, />Pending</u);
                        strict_1.default.doesNotMatch(waiting, /data-approval-decider/u);
                        strict_1.default.doesNotMatch(waiting, FORM);
                        await give(lea, 'Quote desk');
                        strict_1.default.equal(await decideAs(lea, recordId, approvalId), 'decided');
                        strict_1.default.equal(await listed('manager', approvalId), false);
                        await take(lea);
                        for (const actor of ['owner', 'manager']) {
                            const lapsed = await entries(actor, recordId);
                            strict_1.default.match(lapsed, />Approved</u);
                            strict_1.default.doesNotMatch(lapsed, /data-approval-decider/u);
                            strict_1.default.doesNotMatch(lapsed, FORM);
                        }
                        // 0120: another holder replaces it from the list; the
                        // asker is neither offered it nor able to.
                        strict_1.default.equal(await listed('owner', approvalId), false);
                        strict_1.default.equal(await decide('owner', approvalId), 'notDecidable');
                        strict_1.default.match(await listPage('manager'), /that approval no longer counts\. Your yes replaces it\.[\s\S]*data-step-ask/u);
                        await press('manager', approvalId);
                        strict_1.default.deepEqual((await audit(approvalId)).map((one) => one.decided_as), ['holder', 'holder']);
                    });
                    await publish(...naming('quote-desk'));
                    const older = await create();
                    await t.test('the only holder of the role asked: the page says so, and the owner sees it without a form', async () => {
                        await give(mo, 'Quote desk');
                        const recordId = await create();
                        const approvalId = await ask('manager', recordId);
                        const said = /Nobody can approve this now: the only person in [^<]+ who holds “Quote desk” is the one who asked\. Give “Quote desk” to someone else\./u;
                        for (const actor of ['manager', 'owner']) {
                            const shown = await entries(actor, recordId);
                            strict_1.default.match(shown, said, `OWNER-APPROVER-1 nobody: the page does not tell the ${actor} why nobody can approve`);
                            strict_1.default.doesNotMatch(shown, FORM);
                            const list = await listPage(actor);
                            strict_1.default.match(list, said);
                            strict_1.default.doesNotMatch(list, /data-step-ask/u);
                        }
                        // Shown is not decided: the owner may not decide it.
                        strict_1.default.equal(await decide('owner', approvalId), 'notDecidable');
                        // A holder outside the role is not shown a waiting request.
                        strict_1.default.equal(await entries('buyer', recordId), '');
                        strict_1.default.equal(await listed('buyer', approvalId), false);
                        // The owner sees it only while the owner may read it.
                        const reading = (revoked) => pool.query(`UPDATE platform.current_policy_permission_grants g SET revoked_at=${revoked}
                           FROM platform.current_policy_memberships m
                          WHERE (m.tenant_id,m.environment_id,m.role_id)=(g.tenant_id,g.environment_id,g.role_id)
                            AND (m.tenant_id,m.environment_id,m.principal_id)=($1,$2,$3) AND g.permission_id=$4`, [tenantId, environmentId, owner, readRight]);
                        strict_1.default.ok((await reading('clock_timestamp()')).rowCount);
                        strict_1.default.equal(await listed('owner', approvalId), false, 'the owner was shown a request on a record the owner may not read');
                        await reading('NULL');
                        strict_1.default.equal(await listed('owner', approvalId), true);
                        // What the sentence says to do works.
                        await give(lea, 'Quote desk');
                        strict_1.default.equal(await listed('owner', approvalId), false);
                        strict_1.default.match(await entries('manager', recordId), /Waiting for Lea Lead to decide\./u);
                        const at = await revision(recordId);
                        await decideAs(lea, recordId, approvalId);
                        strict_1.default.equal(await run(recordId, at), 'succeeded');
                        await decideAs(lea, older, await ask('buyer', older));
                        await take(lea);
                        // The same for a proposed change, which the owner sees.
                        const proposal = {
                            recordId,
                            expectedRevision: await revision(recordId),
                            patch: { [nameField]: 'Proposed 777' },
                        };
                        const changeId = await as('manager', (view) => runtime.recordApprovals.submit(view, update, proposal, agent_world_js_1.COMPANY));
                        const change = await entries('owner', recordId);
                        strict_1.default.match(change, /Proposed 777/u);
                        strict_1.default.match(change, said);
                        strict_1.default.doesNotMatch(change, FORM);
                        strict_1.default.equal(await decide('owner', changeId), 'notDecidable');
                        strict_1.default.equal((await world.read('custom_quote', recordId)).values[nameField], 'Q');
                    });
                    await publish(role('quote-lead', 'Quote lead', [readRight]));
                    await give(ana, 'Quote lead');
                    await publish(role('quote-lead', 'Quote lead', all));
                    await publish(...naming('quote-lead'));
                    await t.test('a holder given the role before it could approve is named; no holder is said only when true', async () => {
                        strict_1.default.match(await entries('buyer', older), /No longer counts<[\s\S]*This approval no longer counts: the application changed after it was given, so it must be asked for again\./u);
                        const recordId = await create();
                        const approvalId = await ask('buyer', recordId);
                        const said = /Nobody can approve this now: Ana Admin holds “Quote lead” from before it could approve this\. Give it to them again\./u;
                        strict_1.default.match(await entries('buyer', recordId), said);
                        const shown = await entries('owner', recordId);
                        strict_1.default.match(shown, said);
                        strict_1.default.doesNotMatch(shown, FORM);
                        strict_1.default.match(await listPage('owner'), said);
                        await give(ana, 'Quote lead');
                        strict_1.default.match(await entries('buyer', recordId), /Waiting for Ana Admin to decide\./u);
                        strict_1.default.equal(await listed('owner', approvalId), false);
                        await take(ana);
                        for (const actor of ['buyer', 'owner'])
                            strict_1.default.match(await entries(actor, recordId), /Nobody can approve this now: no one in [^<]+ holds “Quote lead”\./u);
                    });
                    await t.test('an owner left alone replaces a lapsed approval on the record page, and the move runs', async () => {
                        await give(mo, 'Quote lead');
                        const recordId = await create();
                        const at = await revision(recordId);
                        const approvalId = await ask('owner', recordId);
                        await press('manager', approvalId);
                        // It stands: said as approved, and no one is given a form.
                        for (const actor of [
                            'owner',
                            'manager',
                            'buyer',
                        ]) {
                            const stands = await entries(actor, recordId);
                            strict_1.default.match(stands, />Approved</u, 'a holder outside the role cannot read the decided history');
                            strict_1.default.doesNotMatch(stands, /no longer counts/u);
                            strict_1.default.doesNotMatch(stands, FORM, 'an approval that stands offers a form');
                        }
                        // Mo leaves the role, but still holds the right elsewhere.
                        await take(mo);
                        const stuck = await entries('owner', recordId);
                        strict_1.default.match(stuck, /No longer counts<[\s\S]*This approval no longer counts: Mo Manager may no longer approve it\. Nobody can approve this now: no one in/u);
                        strict_1.default.doesNotMatch(stuck, FORM);
                        // Mo leaves altogether (the demo roles are not staff roles).
                        await pool.query(`UPDATE platform.current_policy_memberships SET revoked_at=clock_timestamp()
                        WHERE (tenant_id,environment_id,principal_id)=($1,$2,$3) AND revoked_at IS NULL`, [tenantId, environmentId, mo]);
                        strict_1.default.equal(await run(recordId, at), REQUIRED);
                        const reader = await entries('buyer', recordId);
                        strict_1.default.match(reader, /Mo Manager may no longer approve it\. Waiting for Olive Owner to replace it\./u);
                        strict_1.default.doesNotMatch(reader, FORM);
                        const offered = await entries('owner', recordId);
                        strict_1.default.match(offered, /This approval no longer counts: Mo Manager may no longer approve it\./u);
                        strict_1.default.match(offered, FORM);
                        strict_1.default.match(offered, />Replace approval</u);
                        strict_1.default.ok(offered.includes(`value="${approvalId}"`));
                        await press('owner', approvalId);
                        const decisions = await audit(approvalId);
                        strict_1.default.deepEqual(decisions.map((one) => [
                            one.decision,
                            one.decided_by,
                            one.decided_as,
                        ]), [
                            ['APPROVED', mo, 'named-approver'],
                            ['APPROVED', owner, 'sole-owner'],
                        ], 'OWNER-APPROVER-1 replace: the owner, the only person who may approve, could not replace a lapsed approval');
                        strict_1.default.ok(decisions[1].departures?.some(({ name }) => name === 'Mo Manager'), 'the replacement does not name Mo as gone');
                        // Another person can approve again: the owner's lapses.
                        await give(ana, 'Quote lead');
                        const again = await entries('owner', recordId);
                        strict_1.default.match(again, /Approved by the person who asked; nobody else checked it\.[\s\S]*This approval no longer counts: someone else holds the right to approve now, so the owner alone is not enough\. Waiting for Ana Admin to replace it\./u);
                        strict_1.default.doesNotMatch(again, FORM);
                        await take(ana);
                        strict_1.default.equal(await run(recordId, at), 'succeeded');
                        strict_1.default.match(await entries('buyer', recordId), />Applied</u);
                    });
                }
                finally {
                    await new Promise((resolve) => ownerServer.close(resolve));
                }
            });
        }
        finally {
            await runtimePool.end();
            await opened.close();
            await app.close();
        }
    }, postgres_js_1.LINEAGE_INSTALL_VOLUME);
});
