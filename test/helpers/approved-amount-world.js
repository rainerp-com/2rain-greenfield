"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.withApprovedAmounts = withApprovedAmounts;
/**
 * APPROVED-AMOUNT-1: the company of approved-amount-design.ts, running, with a
 * manager who writes and presses, a lead (Lea) and the owner (Olive) who approve,
 * and Ivo, who may change an estimate and may not read one.
 *
 * Disclosed fixture setup: as approve-by-amount-world.ts: staff accounts are
 * rows; people get their roles by the owner's signed decision.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_crypto_1 = require("node:crypto");
const pg_1 = __importDefault(require("pg"));
const composition_root_js_1 = require("../../apps/api/src/composition-root.js");
const staff_protocol_js_1 = require("../../apps/api/src/staff-protocol.js");
const storage_js_1 = require("../../packages/compiler/src/storage.js");
const current_policy_js_1 = require("../../packages/postgres-provider/src/current-policy.js");
const request_context_js_1 = require("../../packages/postgres-provider/src/request-context.js");
const request_runtime_view_service_js_1 = require("../../packages/postgres-provider/src/request-runtime-view-service.js");
const request_context_js_2 = require("../../packages/runtime/src/request-context.js");
const request_runtime_view_js_1 = require("../../packages/runtime/src/request-runtime-view.js");
const semantic_operation_gateway_js_1 = require("../../packages/runtime/src/semantic-operation-gateway.js");
const agent_world_js_1 = require("../agent/agent-world.js");
const approved_amount_design_js_1 = require("./approved-amount-design.js");
const postgres_js_1 = require("./postgres.js");
const staff_role_assignment_js_1 = require("./staff-role-assignment.js");
const LOCATION = '71000000-0000-4000-8000-000000000021';
async function withApprovedAmounts(name, work, changes) {
    await (0, postgres_js_1.withEphemeralPostgres)(name, async ({ connection, pool }) => {
        const app = await (0, composition_root_js_1.startComposedApplication)({
            compiledApplication: (0, approved_amount_design_js_1.approvedAmountRelease)(changes),
            databaseUrl: `postgresql://${String(connection.user)}@${String(connection.host)}:${String(connection.port)}/${String(connection.database)}`,
            tenantSlug: name,
            port: 0,
        });
        const runtimePool = new pg_1.default.Pool({
            ...connection,
            max: 6,
            user: 'north_star_runtime',
        });
        try {
            const { runtime } = app;
            const world = (0, agent_world_js_1.worldOver)(runtime, String(connection.database));
            const manager = (run) => runtime.entry.run({ headers: { cookie: 'northstar-demo-actor=manager' } }, run);
            const invoke = (who, local, input, door = 'UI') => who((view) => {
                const operationId = `${agent_world_js_1.NS}:operation.${local}`;
                const definition = (0, semantic_operation_gateway_js_1.parsePinnedOperationCatalog)(view.projections.operation.payload).find((one) => one.operationId === operationId);
                strict_1.default.ok(definition, `no operation ${operationId}`);
                return runtime.operationGateway.invoke(view, {
                    schemaVersion: semantic_operation_gateway_js_1.SEMANTIC_OPERATION_REQUEST_VERSION,
                    operationId,
                    input,
                    idempotencyKey: (0, node_crypto_1.randomUUID)(),
                    confirmationGrant: definition.confirmation === 'humanRequired'
                        ? runtime.operationMediation.issueConfirmationGrant(view, operationId, input)
                        : null,
                }, runtime.operationMediation.issueInvocation(view, door, agent_world_js_1.COMPANY));
            }).then((result) => String(result.outcome), (error) => `${String(error.code)}: ${error instanceof Error ? error.message : String(error)}`);
            const revision = async (of, id) => (await world.read(of, id)).revision;
            const named = (of, values) => Object.fromEntries(Object.entries(values).map(([local, value]) => [
                (0, approved_amount_design_js_1.field)(`${of}_${local}`),
                value,
            ]));
            const ask = (operation, input) => manager((view) => runtime.recordApprovals.submit(view, `${agent_world_js_1.NS}:operation.${operation}`, input, agent_world_js_1.COMPANY));
            const decide = (who, approvalId) => who((view) => runtime.recordApprovals.decide(view, approvalId, 'APPROVED', 'I checked it'));
            const press = async (operation, of, id, values, who = manager) => invoke(who, operation, {
                recordId: id,
                expectedRevision: await revision(of, id),
                ...(values ? { arguments: named(of, values) } : {}),
            });
            const [tenantId, environmentId] = await manager(async (view) => [
                view.tenantId,
                view.environmentId,
            ]);
            await (0, staff_role_assignment_js_1.withStaffOwner)(pool, connection, { tenantId: tenantId, environmentId: environmentId }, async ({ erpHandle, account, give }) => {
                const views = new request_runtime_view_service_js_1.PostgresRequestRuntimeViewService(runtimePool);
                const policy = new current_policy_js_1.PostgresCurrentPolicyGateway(runtimePool, []);
                const ownerEntry = new request_runtime_view_js_1.AuthenticatedRequestRuntimeEntryAdapter((0, request_context_js_1.staffRequestEntry)(runtimePool, () => ({
                    tenantId: tenantId,
                    environmentId: environmentId,
                    digest: (0, staff_protocol_js_1.digest)(erpHandle),
                    foreground: true,
                })), views, policy);
                const lea = await account('Lea Lead');
                await give(lea, 'Lead');
                const leaEntry = new request_runtime_view_js_1.AuthenticatedRequestRuntimeEntryAdapter(new request_context_js_2.AuthenticatedRequestEntryAdapter(async () => ({
                    tenantId: tenantId,
                    environmentId: environmentId,
                    principalId: lea,
                })), views, policy);
                const asLea = (run) => leaEntry.run({}, run);
                await work({
                    app,
                    pool,
                    runtimePool,
                    world,
                    manager,
                    lea: asLea,
                    owner: (run) => ownerEntry.run({}, run),
                    async make(of, values, links = {}) {
                        const recordId = (0, node_crypto_1.randomUUID)();
                        const made = await invoke(manager, `${of}_create`, {
                            recordId,
                            legalEntityId: agent_world_js_1.COMPANY,
                            values: named(of, values),
                            relations: Object.fromEntries(Object.entries(links).map(([local, target]) => [
                                (0, approved_amount_design_js_1.relation)(`${of}_${local}`),
                                target,
                            ])),
                        });
                        strict_1.default.equal(made, 'succeeded');
                        return recordId;
                    },
                    at: async (of, id, local) => (await world.read(of, id)).values[(0, approved_amount_design_js_1.field)(`${of}_${local}`)],
                    edit: async (of, id, patch, door) => invoke(manager, `${of}_update`, {
                        recordId: id,
                        expectedRevision: await revision(of, id),
                        patch: named(of, patch),
                    }, door),
                    press,
                    confirm: (local, id) => manager(async (view) => {
                        const operationId = `${agent_world_js_1.NS}:operation.${local}`;
                        const by = () => runtime.operationMediation.issueInvocation(view, 'UI', agent_world_js_1.COMPANY);
                        const reviewed = await runtime.operationGateway.prepareMoveReview(view, by(), operationId, id, agent_world_js_1.COMPANY);
                        strict_1.default.ok(reviewed.input, JSON.stringify(reviewed.review));
                        return runtime.operationGateway.invoke(view, {
                            schemaVersion: semantic_operation_gateway_js_1.SEMANTIC_OPERATION_REQUEST_VERSION,
                            operationId,
                            input: reviewed.input,
                            idempotencyKey: (0, node_crypto_1.randomUUID)(),
                            confirmationGrant: reviewed.grant ?? null,
                        }, by());
                    }).then(({ outcome }) => outcome),
                    ask,
                    decide,
                    async approve(operation, of, id) {
                        const asked = await ask(operation, {
                            recordId: id,
                            expectedRevision: await revision(of, id),
                        });
                        strict_1.default.equal(await decide(asLea, asked), 'decided');
                        strict_1.default.equal(await press(operation, of, id), 'succeeded');
                    },
                    async before(of, id, local, value) {
                        const written = await pool.query(`UPDATE north_star_module.${(0, storage_js_1.physicalNameFor)('table', (0, approved_amount_design_js_1.entity)(of))}
                      SET ${(0, storage_js_1.physicalNameFor)('column', (0, approved_amount_design_js_1.field)(`${of}_${local}`))} = $2
                    WHERE record_id = $1`, [id, value]);
                        strict_1.default.equal(written.rowCount, 1);
                    },
                    async receive(order, line, item, quantity) {
                        const receipt = await world.create('goods_receipt', {
                            state: `${agent_world_js_1.NS}:option.goods_receipt_state_draft`,
                            kind: `${agent_world_js_1.NS}:option.goods_receipt_kind_initial`,
                            effective_at: new Date().toISOString(),
                            location_id: LOCATION,
                            reason_code: 'RECEIVE',
                            reason_narrative: 'Part of it',
                        }, { order });
                        await world.create('goods_receipt_line', {
                            line_number: '1',
                            item_id: item,
                            quantity,
                            unit_id: 'EA',
                            cost_status: `${agent_world_js_1.NS}:option.goods_receipt_line_cost_status_absent`,
                            unit_cost: null,
                            currency: null,
                            reversal_of_movement_id: null,
                        }, { receipt: receipt.recordId, order_line: line });
                        strict_1.default.equal(await press('goods_receipt_post', 'goods_receipt', receipt.recordId), 'succeeded');
                    },
                    closeRest: async (line) => invoke(manager, 'purchase_order_line_amend', {
                        recordId: line,
                        expectedRevision: await revision('purchase_order_line', line),
                        arguments: { reason: 'The rest is not coming' },
                    }),
                    history: (of, id) => manager((view) => runtime.recordApprovals.history(view, {
                        entityId: (0, approved_amount_design_js_1.entity)(of),
                        recordId: id,
                        companyId: agent_world_js_1.COMPANY,
                    })),
                    async waiting(id) {
                        const { rows } = await pool.query(`SELECT approval_id::text AS id, approver_role_key AS role
                     FROM platform.record_move_approvals
                    WHERE record_id = $1 AND status = 'PENDING'`, [id]);
                        strict_1.default.equal(rows.length, 1);
                        return rows[0];
                    },
                });
            });
        }
        finally {
            await runtimePool.end();
            await app.close();
        }
    }, postgres_js_1.LINEAGE_INSTALL_VOLUME);
}
