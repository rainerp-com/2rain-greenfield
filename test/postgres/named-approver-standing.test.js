"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-57 (estimate 651 s)
/**
 * APPROVAL-FORM-2, review finding S1: the owner approves alone only while
 * nobody else stands in the role that approves, whatever version of the role
 * they hold. Two ordinary routes leave a person in the role without the
 * Approve right: the approval is taken off and put back, and the person was
 * given the role before it could approve. On both, the owner's own request
 * waits, the page names the person, and each way out it names works.
 *
 * The owner reads over HTTP on a server that shares the application's own
 * gateways. Disclosed fixtures: as named-approver-lapse.test.ts.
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
const agent_world_js_1 = require("../agent/agent-world.js");
const postgres_js_1 = require("../helpers/postgres.js");
const staff_role_assignment_js_1 = require("../helpers/staff-role-assignment.js");
const quote = `${agent_world_js_1.NS}:entity.custom_quote`;
const nameField = `${agent_world_js_1.NS}:field.custom_quote_name`;
const approve = `${agent_world_js_1.NS}:operation.custom_quote_action_approve`;
const readRight = `${agent_world_js_1.NS}:permission.custom_quote_read`;
const both = [`${agent_world_js_1.NS}:permission.custom_quote_approve_approve`, readRight];
const FORM = /data-record-approval-decide/u;
(0, node_test_1.default)('the owner never approves alone while another person stands in the role that approves', { timeout: 1_200_000 }, async (t) => {
    await (0, postgres_js_1.withEphemeralPostgres)('named-approver-standing', async ({ connection, pool }) => {
        const options = {
            databaseUrl: `postgresql://${String(connection.user)}@${String(connection.host)}:${String(connection.port)}/${String(connection.database)}`,
            tenantSlug: 'named-approver-standing',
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
            const on = {
                kind: 'requireApproval',
                entity: quote,
                action: 'Approve',
            };
            const named = (roleKey) => ({
                ...on,
                approver: { kind: 'role', roleKey },
            });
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
            }, on);
            await publish(role('quote-desk', 'Quote desk', both));
            await publish(named('quote-desk'));
            const demo = (run) => runtime.entry.run({ headers: { cookie: 'northstar-demo-actor=buyer' } }, run);
            const [tenantId, environmentId] = await demo(async (view) => [
                view.tenantId,
                view.environmentId,
            ]);
            await (0, staff_role_assignment_js_1.withStaffOwner)(pool, connection, { tenantId, environmentId }, async ({ erpHandle, account, give, take }) => {
                const ownerEntry = new request_runtime_view_js_1.AuthenticatedRequestRuntimeEntryAdapter((0, request_context_js_1.staffRequestEntry)(runtimePool, () => ({
                    tenantId,
                    environmentId,
                    digest: (0, staff_protocol_js_1.digest)(erpHandle),
                    foreground: true,
                })), new request_runtime_view_service_js_1.PostgresRequestRuntimeViewService(runtimePool), new current_policy_js_1.PostgresCurrentPolicyGateway(runtimePool, []));
                const server = (0, app_server_js_1.createSurfaceRuntimeServer)(ownerEntry, {
                    operationGateway: runtime.operationGateway,
                    operationMediation: runtime.operationMediation,
                    queryGateway: runtime.queryGateway,
                    recordApprovals: runtime.recordApprovals,
                });
                await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
                const base = `http://127.0.0.1:${String(server.address().port)}`;
                try {
                    /** What the owner's record page says about its requests. */
                    const page = async (recordId) => {
                        const url = new URL('/', base);
                        url.searchParams.set('surface', `${agent_world_js_1.NS}:surface.custom_quote_detail`);
                        url.searchParams.set('record', recordId);
                        url.searchParams.set(`${agent_world_js_1.NS}:parameter.custom_quote_get_legal_entity_scope`, agent_world_js_1.COMPANY);
                        const html = await (await fetch(url)).text();
                        const requests = /<h3>Approval requests<\/h3><ul>([\s\S]*?)<\/ul>/u.exec(html)?.[1];
                        strict_1.default.ok(requests, html.slice(0, 2_000));
                        return requests;
                    };
                    const at = async (recordId) => (await world.read('custom_quote', recordId)).revision;
                    /** A new quote whose move the owner, or a colleague, asks for. */
                    const asked = async (by = 'owner') => {
                        const recordId = (0, node_crypto_1.randomUUID)();
                        await world.invoke('custom_quote_create', {
                            recordId,
                            legalEntityId: agent_world_js_1.COMPANY,
                            values: { [nameField]: 'Q' },
                        }, { actor: 'buyer' });
                        const expectedRevision = await at(recordId);
                        const ask = (view) => runtime.recordApprovals.submit(view, approve, { recordId, expectedRevision }, agent_world_js_1.COMPANY);
                        const approvalId = by === 'owner'
                            ? await ownerEntry.run({}, ask)
                            : await demo(ask);
                        return { recordId, approvalId };
                    };
                    const ownerDecides = ({ approvalId }) => ownerEntry.run({}, (view) => runtime.recordApprovals.decide(view, approvalId, 'APPROVED', 'reviewed'));
                    const approvals = new move_approval_service_js_1.PostgresMoveApprovalService(runtimePool);
                    const decides = (principalId, { recordId, approvalId }) => demo(async (view) => approvals.decide(view, await new request_context_js_2.AuthenticatedRequestEntryAdapter(async () => ({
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
                    const runs = async ({ recordId }) => world
                        .invoke('custom_quote_action_approve', { recordId, expectedRevision: await at(recordId) }, { actor: 'buyer' })
                        .then((result) => String(result.outcome), (error) => String(error.code ?? error));
                    const basis = async ({ approvalId }) => (await pool.query('SELECT decided_as FROM platform.record_move_approvals WHERE approval_id=$1', [approvalId])).rows[0].decided_as;
                    /** Nobody but the owner has the right, yet the owner waits. */
                    const waitsFor = async (request, person, label, route) => {
                        const shown = await page(request.recordId);
                        strict_1.default.doesNotMatch(shown, FORM, `${route}: the owner is offered the decision while ${person} stands in the role`);
                        strict_1.default.notEqual(await ownerDecides(request), 'decided', `${route}: the owner approved alone while ${person} stands in the role`);
                        strict_1.default.match(shown, new RegExp(`Nobody can approve this now: ${person} holds “${label}” from before it could approve this\\. Give it to them again\\. Or name another role as the approver in Customize\\.`, 'u'), `${route}: the page does not say who must be given the role again`);
                    };
                    const lea = await account('Lea Lead');
                    const ana = await account('Ana Admin');
                    // Route 1: off, then on again with the same name. Lea never
                    // left the role; going live without the approval took the
                    // right out of the version she holds.
                    await give(lea, 'Quote desk');
                    const before = await asked();
                    strict_1.default.match(await page(before.recordId), /Waiting for Lea Lead to decide\./u);
                    await publish({ ...on, required: false });
                    await publish(named('quote-desk'));
                    const own = await asked();
                    await waitsFor(own, 'Lea Lead', 'Quote desk', 'off and on');
                    // A colleague's request is not the owner's to decide either.
                    await waitsFor(await asked('buyer'), 'Lea Lead', 'Quote desk', 'off and on, asked by a colleague');
                    // Way out: the role is given again.
                    await give(lea, 'Quote desk');
                    strict_1.default.match(await page(own.recordId), /Waiting for Lea Lead to decide\./u);
                    strict_1.default.equal(await decides(lea, own), 'decided');
                    strict_1.default.equal(await runs(own), 'succeeded');
                    await take(lea);
                    // Route 2: Ana was given the role before it could approve.
                    await publish(role('quote-lead', 'Quote lead', [readRight]));
                    await give(ana, 'Quote lead');
                    await publish(role('quote-lead', 'Quote lead', both));
                    await publish(named('quote-lead'));
                    const second = await asked();
                    await waitsFor(second, 'Ana Admin', 'Quote lead', 'given early');
                    // Somebody invited who never signed in is no second person
                    // yet. The owner's unused approval ends when they are one.
                    const status = (to) => pool.query('UPDATE platform.staff_accounts SET status=$2 WHERE principal_id=$1', [ana, to]);
                    await status('pending');
                    strict_1.default.equal(await ownerDecides(second), 'decided');
                    strict_1.default.equal(await basis(second), 'sole-owner');
                    await status('active');
                    strict_1.default.match(await page(second.recordId), /This approval no longer counts: someone else is in the role that approves now, so the owner alone is not enough\. Nobody can approve this now: Ana Admin holds/u, 'the page does not say that somebody in the role ended the approval');
                    strict_1.default.equal(await runs(second), 'MODULE_MOVE_APPROVAL_REQUIRED', 'the owner’s own approval was used while Ana Admin stands in the role');
                    // Way out: another role is named. Nobody else is in it, so
                    // the owner is the only person again and may approve alone.
                    await publish(named('quote-desk'));
                    const alone = await asked();
                    strict_1.default.match(await page(alone.recordId), FORM);
                    strict_1.default.equal(await ownerDecides(alone), 'decided');
                    strict_1.default.equal(await basis(alone), 'sole-owner');
                    strict_1.default.equal(await runs(alone), 'succeeded');
                    const { rows } = await pool.query(`SELECT ((SELECT sum(pg_database_size(oid)) FROM pg_database)
                     + (SELECT sum(size) FROM pg_ls_waldir()))::bigint / 1048576 AS mb`);
                    t.diagnostic('databases and write-ahead log, MB: ' + rows[0].mb);
                }
                finally {
                    await new Promise((resolve) => server.close(resolve));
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
