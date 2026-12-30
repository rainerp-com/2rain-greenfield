"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
exports.MARK_WITHDRAW = exports.outcome = exports.RELEASED = exports.ACTIVE = exports.WITHDRAW_DECIDER = exports.START_DECIDER = exports.INVOICE = exports.CANCEL = exports.REVIVE = exports.WITHDRAW = exports.START = exports.SUBMIT = exports.PARTS_USED = exports.rf = exports.RESERVATION = exports.state = exports.op = exports.NS = void 0;
exports.withMoveKindWorld = withMoveKindWorld;
/**
 * MOVE-KIND-1's PostgreSQL world, shared by the two move-kind files (split by
 * CANCEL-EFFECTS-1 for the shard time limit; same cases): a repair order (a
 * test case only, rule 17) whose Start and Withdraw moves need a staff
 * approval; Submit, Parts used and Revive hold; Cancel and Invoice release.
 * Withdraw starts with no declared meaning.
 */
const node_crypto_1 = require("node:crypto");
const pg_1 = __importDefault(require("pg"));
const move_approval_service_js_1 = require("../../packages/postgres-provider/src/move-approval-service.js");
const request_context_js_1 = require("../../packages/runtime/src/request-context.js");
const agent_world_js_1 = require("../agent/agent-world.js");
const line_stock_fixture_js_1 = require("./line-stock-fixture.js");
const line_stock_world_js_1 = require("./line-stock-world.js");
const postgres_js_1 = require("./postgres.js");
exports.NS = 'northstar.app';
const op = (local) => `${exports.NS}:operation.custom_${local}`;
exports.op = op;
const state = (local) => `${exports.NS}:state.custom_repair_order_${local}`;
exports.state = state;
exports.RESERVATION = `${exports.NS}:entity.reservation`;
const rf = (name) => `${exports.NS}:field.reservation_${name}`;
exports.rf = rf;
exports.PARTS_USED = (0, exports.op)('repair_order_action_parts_used');
exports.SUBMIT = (0, exports.op)('repair_order_action_submit');
exports.START = (0, exports.op)('repair_order_action_start');
exports.WITHDRAW = (0, exports.op)('repair_order_action_withdraw');
exports.REVIVE = (0, exports.op)('repair_order_action_revive');
exports.CANCEL = (0, exports.op)('repair_order_action_cancel');
exports.INVOICE = (0, exports.op)('repair_order_action_invoice');
exports.START_DECIDER = `${exports.NS}:permission.custom_repair_order_approve_start`;
exports.WITHDRAW_DECIDER = `${exports.NS}:permission.custom_repair_order_approve_withdraw`;
exports.ACTIVE = `${exports.NS}:option.reservation_state_active`;
exports.RELEASED = `${exports.NS}:option.reservation_state_released`;
const outcome = async (run) => {
    try {
        const r = (await run());
        return r.outcome === 'succeeded'
            ? 'succeeded'
            : `${String(r.error?.code ?? r.outcome)}: ${String(r.error?.message ?? '')}`;
    }
    catch (error) {
        const e = error;
        return `${String(e.code)}: ${String(e.message)}`;
    }
};
exports.outcome = outcome;
/** Builds the world, runs `body` with its helpers, and tears it down. */
async function withMoveKindWorld(name, _t, body) {
    await (0, postgres_js_1.withEphemeralPostgres)(name, async ({ connection, pool }) => {
        const w = await (0, line_stock_world_js_1.prepareLineStockWorld)(connection, pool, name, {
            before: [
                {
                    kind: 'extendLifecycle',
                    entity: (0, line_stock_fixture_js_1.ent)('repair_order'),
                    states: [
                        { label: 'Requested', role: 'inProgress' },
                        { label: 'Withdrawn', role: 'blocked' },
                    ],
                    transitions: [
                        { label: 'Submit', from: 'Open', to: 'Requested' },
                        { label: 'Start', from: 'Requested', to: 'Parts used' },
                        { label: 'Withdraw', from: 'Requested', to: 'Withdrawn' },
                        { label: 'Revive', from: 'Withdrawn', to: 'Parts used' },
                    ],
                },
                {
                    kind: 'requireApproval',
                    entity: (0, line_stock_fixture_js_1.ent)('repair_order'),
                    action: 'Start',
                },
                {
                    kind: 'requireApproval',
                    entity: (0, line_stock_fixture_js_1.ent)('repair_order'),
                    action: 'Withdraw',
                },
            ],
            hold: {
                on: [exports.PARTS_USED, exports.SUBMIT, exports.REVIVE],
                releaseOn: [exports.CANCEL, exports.INVOICE],
            },
            member: {
                take: { when: 'button', inStates: [(0, exports.state)('parts_used')] },
                beforeApproval: {
                    take: [(0, exports.state)('parts_used')],
                    hold: [exports.PARTS_USED, exports.SUBMIT],
                },
            },
        });
        const runtimePool = new pg_1.default.Pool({
            ...connection,
            max: 4,
            user: 'north_star_runtime',
        });
        try {
            const view = (run) => w.app.runtime.entry.run(line_stock_world_js_1.MANAGER, run);
            const [tenantId, environmentId, managerId] = await view(async (v) => [
                v.tenantId,
                v.environmentId,
                v.principalId,
            ]);
            const contextFor = (principalId) => new request_context_js_1.AuthenticatedRequestEntryAdapter(async () => ({
                tenantId,
                environmentId,
                principalId,
            })).enter({});
            /** A principal holding one decider grant in this company. */
            const decider = async (permission) => {
                const principalId = (0, node_crypto_1.randomUUID)();
                const roleId = (0, node_crypto_1.randomUUID)();
                await pool.query(`INSERT INTO platform.current_policy_roles (tenant_id, environment_id, role_id, role_key)
           VALUES ($1, $2, $3, $4)`, [tenantId, environmentId, roleId, `mk-${roleId.slice(0, 8)}`]);
                await pool.query(`INSERT INTO platform.current_policy_permission_grants (tenant_id, environment_id, role_id, permission_id, resource_id)
           VALUES ($1, $2, $3, $4, $5)`, [tenantId, environmentId, roleId, permission, (0, line_stock_fixture_js_1.ent)('repair_order')]);
                await pool.query(`INSERT INTO platform.current_policy_memberships (tenant_id, environment_id, membership_id, principal_id, role_id, legal_entity_id)
           VALUES ($1, $2, $3, $4, $5, $6)`, [
                    tenantId,
                    environmentId,
                    (0, node_crypto_1.randomUUID)(),
                    principalId,
                    roleId,
                    agent_world_js_1.COMPANY,
                ]);
                return principalId;
            };
            const approvals = new move_approval_service_js_1.PostgresMoveApprovalService(runtimePool);
            const revision = async (recordId) => (await w.world.read('custom_repair_order', recordId)).revision;
            /** Request `operationId` on the record and decide it. */
            const requestAndDecide = async (principalId, recordId, operationId, decision) => {
                const expectedRevision = await revision(recordId);
                const approvalId = await view(async (v) => approvals.request(v, await contextFor(managerId), {
                    operationId,
                    recordId,
                    expectedRevision,
                }));
                return view(async (v) => approvals.decide(v, await contextFor(principalId), {
                    operationId,
                    recordId,
                    approvalId,
                    decision,
                }));
            };
            const move = async (recordId, local) => (0, exports.outcome)(async () => w.world.invoke(`custom_repair_order_action_${local}`, {
                recordId,
                expectedRevision: await revision(recordId),
            }));
            const rowsOf = async (recordId, stateId) => (await pool.query(`SELECT trim_scale(${w.column(exports.RESERVATION, (0, exports.rf)('quantity'))})::text AS quantity,
                    ${w.column(exports.RESERVATION, (0, exports.rf)('reason'))} AS reason
               FROM ${w.table(exports.RESERVATION)}
              WHERE ${w.column(exports.RESERVATION, (0, exports.rf)('held_for_record'))} = $1
                AND ${w.column(exports.RESERVATION, (0, exports.rf)('state'))} = $2
              ORDER BY ${w.column(exports.RESERVATION, (0, exports.rf)('number'))}`, [recordId, stateId])).rows;
            const holds = async (recordId) => (await rowsOf(recordId, exports.ACTIVE)).map((r) => r.quantity);
            const released = async (recordId) => (await rowsOf(recordId, exports.RELEASED)).map((r) => r.reason);
            const withdrawer = await decider(exports.WITHDRAW_DECIDER);
            const starter = await decider(exports.START_DECIDER);
            const order = async (sku, qty) => {
                const item = await w.stockItem(sku, '10');
                return w.order(`JOB-${sku}`, [{ description: 'Hose', qty, item }]);
            };
            await body({
                w,
                pool,
                view,
                approvals,
                contextFor,
                managerId,
                revision,
                requestAndDecide,
                move,
                holds,
                released,
                withdrawer,
                starter,
                order,
            });
        }
        finally {
            await runtimePool.end();
            await w.close();
        }
    }, postgres_js_1.LINEAGE_INSTALL_VOLUME);
}
/** The owner's reviewed change that marks Withdraw as cancelling the record. */
exports.MARK_WITHDRAW = {
    kind: 'extendLifecycle',
    entity: (0, line_stock_fixture_js_1.ent)('repair_order'),
    states: [],
    transitions: [],
    meanings: [{ action: 'Withdraw', cancels: true }],
};
