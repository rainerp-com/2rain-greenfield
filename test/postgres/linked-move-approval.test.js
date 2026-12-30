"use strict";
var __createBinding = (this && this.__createBinding) || (Object.create ? (function(o, m, k, k2) {
    if (k2 === undefined) k2 = k;
    var desc = Object.getOwnPropertyDescriptor(m, k);
    if (!desc || ("get" in desc ? !m.__esModule : desc.writable || desc.configurable)) {
      desc = { enumerable: true, get: function() { return m[k]; } };
    }
    Object.defineProperty(o, k2, desc);
}) : (function(o, m, k, k2) {
    if (k2 === undefined) k2 = k;
    o[k2] = m[k];
}));
var __setModuleDefault = (this && this.__setModuleDefault) || (Object.create ? (function(o, v) {
    Object.defineProperty(o, "default", { enumerable: true, value: v });
}) : function(o, v) {
    o["default"] = v;
});
var __importStar = (this && this.__importStar) || (function () {
    var ownKeys = function(o) {
        ownKeys = Object.getOwnPropertyNames || function (o) {
            var ar = [];
            for (var k in o) if (Object.prototype.hasOwnProperty.call(o, k)) ar[ar.length] = k;
            return ar;
        };
        return ownKeys(o);
    };
    return function (mod) {
        if (mod && mod.__esModule) return mod;
        var result = {};
        if (mod != null) for (var k = ownKeys(mod), i = 0; i < k.length; i++) if (k[i] !== "default") __createBinding(result, mod, k[i]);
        __setModuleDefault(result, mod);
        return result;
    };
})();
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-124 (estimate 514 s)
/**
 * LINKED-STEP-MOVE-2: completing a Delivery also does Send out on the Visit
 * it links to, where Send out needs its own approval. The decision must cover
 * the Visit exactly as it is, it is used up in the Delivery's transaction,
 * and without it neither record moves.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_crypto_1 = require("node:crypto");
const node_test_1 = __importStar(require("node:test"));
const pg_1 = __importDefault(require("pg"));
const unbound_permission_acknowledgement_js_1 = require("../../apps/web/scripts/unbound-permission-acknowledgement.js");
const customize_screen_js_1 = require("../../apps/web/src/customize-screen.js");
const surface_runtime_js_1 = require("../../apps/web/src/surface-runtime.js");
const customization_service_js_1 = require("../../packages/postgres-provider/src/customization-service.js");
const inventory_posting_capability_executor_js_1 = require("../../packages/postgres-provider/src/inventory-posting-capability-executor.js");
const inventory_provider_error_mappings_js_1 = require("../../packages/postgres-provider/src/inventory-provider-error-mappings.js");
const inventory_write_invariants_js_1 = require("../../packages/postgres-provider/src/inventory-write-invariants.js");
const move_approval_service_js_1 = require("../../packages/postgres-provider/src/move-approval-service.js");
const receiving_capability_executor_js_1 = require("../../packages/postgres-provider/src/receiving-capability-executor.js");
const request_context_js_1 = require("../../packages/runtime/src/request-context.js");
const semantic_operation_gateway_js_1 = require("../../packages/runtime/src/semantic-operation-gateway.js");
const agent_world_js_1 = require("../agent/agent-world.js");
const booking_slot_ui_world_js_1 = require("../helpers/booking-slot-ui-world.js");
const customization_fixture_js_1 = require("../helpers/customization-fixture.js");
const linked_move_fixture_js_1 = require("../helpers/linked-move-fixture.js");
const linked_step_fixture_js_1 = require("../helpers/linked-step-fixture.js");
const postgres_js_1 = require("../helpers/postgres.js");
const RESERVED = `${agent_world_js_1.NS}:state.custom_visit_reserved`;
const OUT = `${agent_world_js_1.NS}:state.custom_visit_out`;
const VISIT_STATE = `${agent_world_js_1.NS}:derived_state_field.machine.custom_visit`;
const DELIVERY_STATE = `${agent_world_js_1.NS}:derived_state_field.machine.custom_delivery`;
async function openWorld() {
    const { world } = await (0, booking_slot_ui_world_js_1.visitWorld)('linked-approval', (0, linked_move_fixture_js_1.linkedMoveApprovalRelease)());
    const admin = new pg_1.default.Pool({ connectionString: world.databaseUrl });
    admin.on('error', () => undefined);
    const runtimeUrl = new URL(world.databaseUrl);
    runtimeUrl.username = 'north_star_runtime';
    const runtimePool = new pg_1.default.Pool({ connectionString: runtimeUrl.toString() });
    runtimePool.on('error', () => undefined);
    const approvals = new move_approval_service_js_1.PostgresMoveApprovalService(runtimePool);
    const [tenantId, environmentId, managerId] = await world.runtime.entry.run(booking_slot_ui_world_js_1.manager, async (v) => [v.tenantId, v.environmentId, v.principalId]);
    // A second person holding only the right to approve Send out.
    const deciderId = (0, node_crypto_1.randomUUID)();
    const roleId = (0, node_crypto_1.randomUUID)();
    const permission = (await admin.query(`SELECT DISTINCT permission_id FROM platform.current_policy_permission_grants
        WHERE permission_id LIKE '%custom_visit%send_out%' AND permission_id <> $1`, [`${agent_world_js_1.NS}:permission.custom_visit_action_send_out`])).rows;
    strict_1.default.equal(permission.length, 1, JSON.stringify(permission));
    await admin.query(`INSERT INTO platform.current_policy_roles (tenant_id, environment_id, role_id, role_key)
     VALUES ($1,$2,$3,$4)`, [tenantId, environmentId, roleId, `la-${roleId.slice(0, 8)}`]);
    await admin.query(`INSERT INTO platform.current_policy_permission_grants (tenant_id, environment_id, role_id, permission_id, resource_id)
     VALUES ($1,$2,$3,$4,$5)`, [tenantId, environmentId, roleId, permission[0].permission_id, linked_move_fixture_js_1.visitId]);
    await admin.query(`INSERT INTO platform.current_policy_memberships (tenant_id, environment_id, membership_id, principal_id, role_id, legal_entity_id)
     VALUES ($1,$2,$3,$4,$5,$6)`, [tenantId, environmentId, (0, node_crypto_1.randomUUID)(), deciderId, roleId, agent_world_js_1.COMPANY]);
    const contextFor = (principalId) => new request_context_js_1.AuthenticatedRequestEntryAdapter(async () => ({
        tenantId,
        environmentId,
        principalId,
    })).enter({});
    /** The manager asks for Send out on the visit as it is; the other approves. */
    const approve = async (recordId) => {
        const expectedRevision = (await world.read('custom_visit', recordId))
            .revision;
        return world.runtime.entry.run(booking_slot_ui_world_js_1.manager, async (v) => {
            const approvalId = await approvals.request(v, await contextFor(managerId), { operationId: linked_move_fixture_js_1.sendOutOp, recordId, expectedRevision });
            strict_1.default.equal(await approvals.decide(v, await contextFor(deciderId), {
                operationId: linked_move_fixture_js_1.sendOutOp,
                recordId,
                approvalId,
                decision: 'APPROVED',
            }), 'decided');
            return approvalId;
        });
    };
    const status = async (approvalId) => (await admin.query('SELECT status FROM platform.record_move_approvals WHERE approval_id=$1', [approvalId])).rows[0]?.status;
    const visit = async (name, note = 'Gate 1') => (await world.create('custom_visit', {
        name,
        ...(note === null ? {} : { driver_note: note }),
    })).recordId;
    const delivery = async (name, visitRecord) => (await world.create('custom_delivery', { name }, { visit: visitRecord }))
        .recordId;
    const review = (recordId) => world.runtime.entry.run(booking_slot_ui_world_js_1.manager, (view) => world.runtime.operationGateway.prepareMoveReview(view, world.runtime.operationMediation.issueInvocation(view, 'UI'), linked_step_fixture_js_1.completeOp, recordId, agent_world_js_1.COMPANY));
    /** Confirms; a refusal comes back as a value, so the records are read first. */
    const confirm = async (prepared) => {
        try {
            await world.runtime.entry.run(booking_slot_ui_world_js_1.manager, (view) => world.runtime.operationGateway.invoke(view, {
                schemaVersion: semantic_operation_gateway_js_1.SEMANTIC_OPERATION_REQUEST_VERSION,
                operationId: linked_step_fixture_js_1.completeOp,
                input: prepared.input ?? null,
                idempotencyKey: (0, node_crypto_1.randomUUID)(),
                confirmationGrant: prepared.grant ?? null,
            }, world.runtime.operationMediation.issueInvocation(view, 'UI')));
            return 'done';
        }
        catch (error) {
            const { code, details } = error;
            return `${String(code)}:${String(details?.reason)}`;
        }
    };
    const states = async (deliveryRecord, visitRecord) => [
        String((await world.read('custom_delivery', deliveryRecord)).values[DELIVERY_STATE])
            .split('_')
            .at(-1),
        String((await world.read('custom_visit', visitRecord)).values[VISIT_STATE]),
    ];
    return {
        world,
        admin,
        runtimePool,
        approve,
        status,
        visit,
        delivery,
        review,
        confirm,
        states,
    };
}
let shared;
const opened = () => (shared ??= openWorld());
(0, node_test_1.after)(async () => {
    if (!shared)
        return;
    const w = await shared;
    await w.runtimePool.end();
    await w.admin.end();
    await w.world.close().catch(() => undefined);
});
const outcomeOf = (prepared) => prepared.review.moveLines?.[0]?.outcome;
const refused = (reason) => `MODULE_LINKED_STEP_REFUSED:${reason}`;
const UNMOVED = ['open', RESERVED];
(0, node_test_1.default)('A1: with no approval the review says so and gives no button; approved, one confirmation moves both and uses the approval up once', async () => {
    const w = await opened();
    const visit = await w.visit('A1');
    const delivery = await w.delivery('D-A1', visit);
    const without = await w.review(delivery);
    strict_1.default.equal(outcomeOf(without), 'needsApproval');
    strict_1.default.equal(without.grant, undefined);
    strict_1.default.equal(without.review.linkedSteps, undefined);
    const approval = await w.approve(visit);
    // Reviewing, even twice, uses nothing up.
    strict_1.default.equal(outcomeOf(await w.review(delivery)), 'move');
    const prepared = await w.review(delivery);
    strict_1.default.equal(outcomeOf(prepared), 'move');
    strict_1.default.equal(await w.status(approval), 'APPROVED');
    strict_1.default.equal(await w.confirm(prepared), 'done');
    strict_1.default.deepEqual(await w.states(delivery, visit), ['completed', OUT]);
    strict_1.default.equal(await w.status(approval), 'CONSUMED');
});
(0, node_test_1.default)('A2: the approval used up after the review -> neither record moves', async () => {
    const w = await opened();
    const visit = await w.visit('A2');
    const delivery = await w.delivery('D-A2', visit);
    const approval = await w.approve(visit);
    const prepared = await w.review(delivery);
    strict_1.default.equal(outcomeOf(prepared), 'move');
    await w.admin.query(`UPDATE platform.record_move_approvals
        SET status='CONSUMED', consumed_at=now(), consumed_xact=pg_current_xact_id()
      WHERE approval_id=$1`, [approval]);
    const outcome = await w.confirm(prepared);
    strict_1.default.deepEqual(await w.states(delivery, visit), UNMOVED, 'a record moved without the approval');
    strict_1.default.equal(outcome, refused('needsApproval'));
});
(0, node_test_1.default)('A3: an approval of an older version of the visit does not count', async () => {
    const w = await opened();
    const visit = await w.visit('A3');
    const delivery = await w.delivery('D-A3', visit);
    await w.approve(visit);
    strict_1.default.equal(outcomeOf(await w.review(delivery)), 'move');
    const row = await w.world.read('custom_visit', visit);
    await w.world.invoke('custom_visit_update', {
        recordId: visit,
        expectedRevision: row.revision,
        patch: { [`${agent_world_js_1.NS}:field.custom_visit_driver_note`]: 'Gate 9' },
    });
    const prepared = await w.review(delivery);
    // Were it offered, confirming must still move nothing.
    await w.confirm(prepared);
    strict_1.default.deepEqual(await w.states(delivery, visit), UNMOVED, 'moved on an approval of an older version');
    strict_1.default.equal(outcomeOf(prepared), 'needsApproval');
    strict_1.default.equal(prepared.grant, undefined);
});
(0, node_test_1.default)("A4: the visit's own rule refuses after its approval was taken -> neither record moves and the approval is kept", async () => {
    const w = await opened();
    const visit = await w.visit('A4', null);
    const delivery = await w.delivery('D-A4', visit);
    const approval = await w.approve(visit);
    const prepared = await w.review(delivery);
    strict_1.default.equal(outcomeOf(prepared), 'move');
    const outcome = await w.confirm(prepared);
    strict_1.default.deepEqual(await w.states(delivery, visit), UNMOVED, 'one half was done');
    strict_1.default.equal(await w.status(approval), 'APPROVED');
    strict_1.default.equal(outcome, refused('rule'));
});
(0, node_test_1.default)('A5: the delivery linked to another approved visit after the review -> neither visit moves', async () => {
    const w = await opened();
    const reviewed = await w.visit('A5');
    const other = await w.visit('A5-other');
    const delivery = await w.delivery('D-A5', reviewed);
    await w.approve(reviewed);
    await w.approve(other);
    const prepared = await w.review(delivery);
    strict_1.default.equal(outcomeOf(prepared), 'move');
    // The link alone, at the same delivery revision: only the comparison with
    // the reviewed record can notice.
    const { rows } = await w.admin.query(`SELECT table_name AS t, column_name AS c FROM information_schema.columns
      WHERE table_schema='north_star_module' AND data_type='uuid'
        AND table_name IN (SELECT table_name FROM information_schema.columns
                            WHERE table_schema='north_star_module' AND column_name='record_id')`);
    let changed = 0;
    for (const { t, c } of rows)
        changed +=
            (await w.admin.query(`UPDATE north_star_module."${t}" SET "${c}"=$1 WHERE record_id=$2 AND "${c}"=$3`, [other, delivery, reviewed])).rowCount ?? 0;
    strict_1.default.equal(changed, 1, `the link of ${linked_move_fixture_js_1.deliveryId} was not found`);
    const outcome = await w.confirm(prepared);
    strict_1.default.deepEqual([await w.states(delivery, reviewed), (await w.states(delivery, other))[1]], [UNMOVED, RESERVED], 'a visit nobody reviewed was moved');
    strict_1.default.equal(outcome, refused('stale'));
});
(0, node_test_1.default)('A6: on the delivery page, Complete says the visit needs an approval; approved, the page shows the visit move and one confirmation moves both', async () => {
    const w = await opened();
    const visit = await w.visit('A6');
    const delivery = await w.delivery('D-A6', visit);
    const url = `/?surface=${encodeURIComponent(`${agent_world_js_1.NS}:surface.custom_delivery_detail`)}&record=${delivery}&${encodeURIComponent(`${agent_world_js_1.NS}:parameter.custom_delivery_get_legal_entity_scope`)}=${agent_world_js_1.COMPANY}`;
    const gateways = {
        queryGateway: w.world.runtime.queryGateway,
        operationGateway: w.world.runtime.operationGateway,
        operationMediation: w.world.runtime.operationMediation,
    };
    const hidden = (html) => Object.fromEntries(Array.from(html.matchAll(/<input type="hidden" name="([^"]+)" value="([^"]*)">/gu), (m) => [m[1], m[2].replaceAll('&quot;', '"')]));
    const press = (fields) => w.world.runtime.entry.run(booking_slot_ui_world_js_1.manager, (view) => (0, surface_runtime_js_1.submitSurfaceRuntimeIntent)(view, url, fields, gateways));
    const pressComplete = async () => {
        const page = await w.world.runtime.entry.run(booking_slot_ui_world_js_1.manager, (view) => (0, surface_runtime_js_1.renderSurfaceRuntimeWithData)(view, url, gateways));
        const form = Array.from(page.html.matchAll(/<form\b[^>]*>([\s\S]*?)<\/form>/gu), (m) => m[1]).find((f) => />\s*Complete\s*<\/button>/u.test(f));
        strict_1.default.ok(form, 'the delivery page offers Complete');
        const fields = hidden(form);
        const button = /<button[^>]*\bname="([^"]+)"[^>]*\bvalue="([^"]*)"[^>]*>\s*Complete\s*<\/button>/u.exec(form);
        if (button)
            fields[button[1]] = button[2];
        return press(fields);
    };
    const without = await pressComplete();
    strict_1.default.equal(without.statusCode, 422, without.html);
    strict_1.default.match(without.html, /Visit A6 needs an approval before Send out, and none covers it as it is now\./u);
    strict_1.default.ok(!without.html.includes('name="confirmationGrant"'));
    await w.approve(visit);
    const shown = await pressComplete();
    strict_1.default.equal(shown.statusCode, 200, shown.html);
    strict_1.default.match(shown.html, /This will also move Visit A6 from Reserved to Out \(Send out\)/u);
    strict_1.default.deepEqual(await w.states(delivery, visit), UNMOVED);
    const done = await press(hidden(shown.html));
    strict_1.default.ok(done.statusCode < 400, done.html);
    strict_1.default.deepEqual(await w.states(delivery, visit), ['completed', OUT]);
});
(0, node_test_1.default)('A7: an exchanged linked step is said in words on the draft page, on the Approved page and in the text stored for Decisions', async () => {
    await (0, postgres_js_1.withEphemeralPostgres)('linked-exchange', async ({ connection, pool }) => {
        const databaseUrl = `postgresql://${String(connection.user)}@${String(connection.host)}:${String(connection.port)}/${String(connection.database)}`;
        const tenantSlug = 'linked-exchange';
        const runtime = await (0, customization_fixture_js_1.startRuntime)(databaseUrl, tenantSlug);
        const opened = await (0, customization_service_js_1.openCustomizationService)({
            acknowledgement: (0, unbound_permission_acknowledgement_js_1.readUnboundPermissionAcknowledgementFor)(customization_fixture_js_1.authoredPath, 'northstar.app:package.application'),
            capabilityOperationExecutorFactories: [
                inventory_posting_capability_executor_js_1.INVENTORY_POSTING_CAPABILITY_EXECUTOR_FACTORY,
                receiving_capability_executor_js_1.RECEIVING_CAPABILITY_EXECUTOR_FACTORY,
            ],
            compiledApplication: customization_fixture_js_1.compiledApplication,
            databaseUrl,
            firstPartyAuthored: customization_fixture_js_1.firstPartyAuthored,
            localDemoIdentity: true,
            migrationsDirectory: customization_fixture_js_1.migrationsDirectory,
            providerErrorMappings: inventory_provider_error_mappings_js_1.INVENTORY_PROVIDER_ERROR_MAPPINGS,
            writeInvariants: inventory_write_invariants_js_1.INVENTORY_WRITE_INVARIANTS,
            tenantSlug,
        });
        try {
            const { service } = opened;
            const type = (label) => ({
                kind: 'addRecordType',
                label,
                companyOwnership: 'entityOwned',
                fields: [{ label: 'Name', type: 'text' }],
            });
            const doing = (action) => ({
                kind: 'addLinkedStep',
                entity: linked_move_fixture_js_1.deliveryId,
                action: 'Complete',
                link: linked_move_fixture_js_1.deliveryVisit,
                operation: `${agent_world_js_1.NS}:operation.custom_visit_action_${action}`,
            });
            const live = await service.draft({
                kind: 'changeSet',
                patches: [
                    type('Visit'),
                    type('Delivery'),
                    {
                        kind: 'addLink',
                        entity: linked_move_fixture_js_1.deliveryId,
                        label: 'Visit',
                        target: linked_move_fixture_js_1.visitId,
                    },
                    {
                        kind: 'declareLifecycle',
                        entity: linked_move_fixture_js_1.visitId,
                        initial: 'Reserved',
                        states: [
                            { label: 'Reserved' },
                            { label: 'Out' },
                            { label: 'Cancelled' },
                        ],
                        transitions: [
                            { from: 'Reserved', to: 'Out', label: 'Send out' },
                            {
                                from: 'Reserved',
                                to: 'Cancelled',
                                label: 'Cancel visit',
                                cancels: true,
                            },
                        ],
                    },
                    {
                        kind: 'declareLifecycle',
                        entity: linked_move_fixture_js_1.deliveryId,
                        initial: 'Open',
                        states: [{ label: 'Open' }, { label: 'Completed' }],
                        transitions: [
                            { from: 'Open', to: 'Completed', label: 'Complete' },
                        ],
                    },
                    doing('send_out'),
                ],
            }, 'declarativeEditor');
            strict_1.default.equal(live.status, 'drafted', JSON.stringify(live));
            if (live.status !== 'drafted')
                return;
            await service.approve(live.patchId);
            await service.activate(live.patchId);
            // The exchange the review names, in one set.
            const drafted = await service.draft({
                kind: 'changeSet',
                patches: [
                    {
                        kind: 'addLinkedStep',
                        entity: linked_move_fixture_js_1.deliveryId,
                        action: 'Complete',
                        remove: true,
                    },
                    doing('cancel_visit'),
                ],
            }, 'declarativeEditor');
            strict_1.default.equal(drafted.status, 'drafted', JSON.stringify(drafted));
            if (drafted.status !== 'drafted')
                return;
            const says = (where, text) => {
                strict_1.default.doesNotMatch(text, /No change a person would see/u, where);
                for (const words of [
                    /does another linked step from now on: “Cancel visit” on the Visit/u,
                    /It no longer does “Send out” on the Visit/u,
                    /from Reserved to Cancelled \(Cancel visit\)/u,
                ])
                    strict_1.default.match(text, words, where);
            };
            says('the drafted text', drafted.renderedDiff);
            strict_1.default.equal(drafted.changeSet?.members[0]?.title, 'Takes off a linked step between records');
            const approved = await (0, customize_screen_js_1.renderCustomizeScreen)(service, 'http://local/?customize', { action: 'approve', patchId: drafted.patchId });
            strict_1.default.match(approved.html, /not live yet/u);
            says('the Approved page', approved.html);
            const { rows } = await pool.query(`SELECT p.reviewed_diff FROM platform.release_activation_preparations p
            WHERE p.target_release_id=$1 AND p.reviewed_diff IS NOT NULL`, [drafted.releaseId]);
            strict_1.default.equal(rows.length, 1);
            says('the text stored for Decisions', rows[0].reviewed_diff);
        }
        finally {
            await opened.close();
            await runtime.close();
        }
    }, postgres_js_1.LINEAGE_INSTALL_VOLUME);
});
