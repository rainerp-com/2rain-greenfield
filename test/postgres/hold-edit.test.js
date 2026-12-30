"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-136 (estimate 488 s)
/**
 * HOLD-EDIT-1 on PostgreSQL: an owner changes, through an ordinary reviewed
 * Customize change, how an existing record type holds stock. Publishing
 * moves no stock: a record keeps what it holds until its next move, and
 * that move follows the new rule; a request waiting for an approval across
 * the publish follows the rule in force when it is decided: approvals are
 * bound to the release, so one asked for or given before the publish no
 * longer lets the move run, and the move approved again follows the new
 * rule.
 *
 * The world: a repair order (a test case only, rule 17): Open -> Submit ->
 * Requested -> Start (needs an approval) -> Parts used, where Take works;
 * the Parts used move from Open also reaches it; Done (needs an approval)
 * -> Done. Before the change Parts used and Start hold, Cancel and Invoice
 * release, Submit and Done leave held stock as it is. The change: Submit
 * holds and Done releases. A second change, Start leaving held stock, is
 * then refused (review H2): the record still at Requested would reach Parts
 * used with nothing held, and the published binding remembers it may stand
 * there.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_crypto_1 = require("node:crypto");
const node_test_1 = __importDefault(require("node:test"));
const pg_1 = __importDefault(require("pg"));
const move_approval_service_js_1 = require("../../packages/postgres-provider/src/move-approval-service.js");
const request_context_js_1 = require("../../packages/runtime/src/request-context.js");
const agent_world_js_1 = require("../agent/agent-world.js");
const line_stock_fixture_js_1 = require("../helpers/line-stock-fixture.js");
const line_stock_world_js_1 = require("../helpers/line-stock-world.js");
const postgres_js_1 = require("../helpers/postgres.js");
const NS = 'northstar.app';
const op = (local) => `${NS}:operation.custom_${local}`;
const state = (local) => `${NS}:state.custom_repair_order_${local}`;
const RESERVATION = `${NS}:entity.reservation`;
const rf = (name) => `${NS}:field.reservation_${name}`;
const PARTS_USED = op('repair_order_action_parts_used');
const START = op('repair_order_action_start');
const DONE = op('repair_order_action_done');
const CANCEL = op('repair_order_action_cancel');
const INVOICE = op('repair_order_action_invoice');
const START_DECIDER = `${NS}:permission.custom_repair_order_approve_start`;
const DONE_DECIDER = `${NS}:permission.custom_repair_order_approve_done`;
const ACTIVE = `${NS}:option.reservation_state_active`;
const RELEASED = `${NS}:option.reservation_state_released`;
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
(0, node_test_1.default)("HOLD-EDIT-1: publishing a changed hold moves no stock; each record's next move, and a pending approval, follow the new rule", { timeout: 1_500_000 }, async (t) => {
    await (0, postgres_js_1.withEphemeralPostgres)('hold-edit', async ({ connection, pool }) => {
        const w = await (0, line_stock_world_js_1.prepareLineStockWorld)(connection, pool, 'hold-edit', {
            before: [
                {
                    kind: 'extendLifecycle',
                    entity: (0, line_stock_fixture_js_1.ent)('repair_order'),
                    states: [{ label: 'Requested', role: 'inProgress' }],
                    transitions: [
                        { label: 'Submit', from: 'Open', to: 'Requested' },
                        { label: 'Start', from: 'Requested', to: 'Parts used' },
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
                    action: 'Done',
                },
            ],
            hold: { on: [PARTS_USED, START], releaseOn: [CANCEL, INVOICE] },
            member: {
                take: { when: 'button', inStates: [state('parts_used')] },
                beforeApproval: {
                    take: [state('parts_used')],
                    hold: [PARTS_USED],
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
               VALUES ($1, $2, $3, $4)`, [tenantId, environmentId, roleId, `he-${roleId.slice(0, 8)}`]);
                await pool.query(`INSERT INTO platform.current_policy_permission_grants (tenant_id, environment_id, role_id, permission_id, resource_id)
               VALUES ($1, $2, $3, $4, $5)`, [
                    tenantId,
                    environmentId,
                    roleId,
                    permission,
                    (0, line_stock_fixture_js_1.ent)('repair_order'),
                ]);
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
            const move = async (recordId, local) => outcome(async () => w.world.invoke(`custom_repair_order_action_${local}`, {
                recordId,
                expectedRevision: await revision(recordId),
            }));
            const rowsOf = async (recordId, stateId) => (await pool.query(`SELECT trim_scale(${w.column(RESERVATION, rf('quantity'))})::text AS quantity,
                        ${w.column(RESERVATION, rf('reason'))} AS reason
                   FROM ${w.table(RESERVATION)}
                  WHERE ${w.column(RESERVATION, rf('held_for_record'))} = $1
                    AND ${w.column(RESERVATION, rf('state'))} = $2
                  ORDER BY ${w.column(RESERVATION, rf('number'))}`, [recordId, stateId])).rows;
            const holds = async (recordId) => (await rowsOf(recordId, ACTIVE)).map((r) => r.quantity);
            const released = async (recordId) => (await rowsOf(recordId, RELEASED)).map((r) => r.reason);
            const starter = await decider(START_DECIDER);
            const doner = await decider(DONE_DECIDER);
            const order = async (sku, qty) => {
                const item = await w.stockItem(sku, '10');
                return w.order(`JOB-${sku}`, [{ description: 'Hose', qty, item }]);
            };
            /** Request `operationId` on the record (before a decision). */
            const request = async (recordId, operationId) => {
                const expectedRevision = await revision(recordId);
                return view(async (v) => approvals.request(v, await contextFor(managerId), {
                    operationId,
                    recordId,
                    expectedRevision,
                }));
            };
            const decide = async (principalId, recordId, operationId, approvalId) => view(async (v) => approvals.decide(v, await contextFor(principalId), {
                operationId,
                recordId,
                approvalId,
                decision: 'APPROVED',
            }));
            // Before the change: Submit leaves held stock as it is (so a
            // record at Requested holds nothing), Done leaves it as it is.
            const waiting = await order('HE-1', '3');
            const held = await order('HE-2', '4');
            const pending = await order('HE-3', '6');
            const finished = await order('HE-4', '2');
            const early = await order('HE-6', '1');
            let pendingApproval = '';
            await t.test('before the change: the old rule', async () => {
                strict_1.default.equal(await move(waiting.recordId, 'submit'), 'succeeded');
                strict_1.default.deepEqual(await holds(waiting.recordId), []);
                strict_1.default.equal(await move(held.recordId, 'parts_used'), 'succeeded');
                strict_1.default.deepEqual(await holds(held.recordId), ['4']);
                strict_1.default.equal(await move(pending.recordId, 'parts_used'), 'succeeded');
                strict_1.default.deepEqual(await holds(pending.recordId), ['6']);
                // A Done request waits across the publish.
                pendingApproval = await request(pending.recordId, DONE);
                // Done kept the hold under the old rule.
                strict_1.default.equal(await move(finished.recordId, 'parts_used'), 'succeeded');
                const approval = await request(finished.recordId, DONE);
                strict_1.default.equal(await decide(doner, finished.recordId, DONE, approval), 'decided');
                strict_1.default.equal(await move(finished.recordId, 'done'), 'succeeded');
                strict_1.default.deepEqual(await holds(finished.recordId), ['2']);
                // Done approved before the publish, not yet moved.
                strict_1.default.equal(await move(early.recordId, 'parts_used'), 'succeeded');
                const given = await request(early.recordId, DONE);
                strict_1.default.equal(await decide(doner, early.recordId, DONE, given), 'decided');
                strict_1.default.deepEqual(await holds(early.recordId), ['1']);
            });
            await t.test('publishing the change holds and releases nothing', async () => {
                const drafted = await w.ship({
                    kind: 'extendLifecycle',
                    entity: (0, line_stock_fixture_js_1.ent)('repair_order'),
                    states: [],
                    transitions: [],
                    stock: {
                        lines: (0, line_stock_fixture_js_1.rel)('repair_order_lines_parent'),
                        moves: [
                            { action: 'Submit', does: 'holds' },
                            { action: 'Done', does: 'releases' },
                        ],
                        beforeApproval: {
                            take: ['Parts used'],
                            hold: ['Parts used', 'Submit'],
                        },
                    },
                });
                strict_1.default.equal(drafted.status, 'drafted');
                // Submit now holds, but the record that passed it before the
                // change still holds nothing; Done now releases, but the
                // record already at Done still holds.
                strict_1.default.deepEqual(await holds(waiting.recordId), []);
                strict_1.default.deepEqual(await holds(held.recordId), ['4']);
                strict_1.default.deepEqual(await holds(pending.recordId), ['6']);
                strict_1.default.deepEqual(await holds(finished.recordId), ['2']);
                strict_1.default.deepEqual(await holds(early.recordId), ['1']);
                for (const r of [waiting, held, pending, finished, early])
                    strict_1.default.deepEqual(await released(r.recordId), []);
            });
            await t.test('review H2: a second publish that would let the record still at Requested take with nothing held is refused, naming it', async () => {
                // After the first publish Submit holds, so a new record
                // reaches Requested holding; the record that passed Submit
                // before it still stands there holding nothing, and the
                // published binding remembers that.
                const refused = await w.opened.service.draft({
                    kind: 'extendLifecycle',
                    entity: (0, line_stock_fixture_js_1.ent)('repair_order'),
                    states: [],
                    transitions: [],
                    stock: {
                        lines: (0, line_stock_fixture_js_1.rel)('repair_order_lines_parent'),
                        moves: [{ action: 'Start', does: 'leaves' }],
                    },
                }, 'visualBuilder');
                strict_1.default.notEqual(refused.status, 'drafted');
                strict_1.default.match(JSON.stringify(refused), /A Repair order already at Requested may hold nothing there under the rule in force today or an earlier one/u);
                strict_1.default.deepEqual(await holds(waiting.recordId), []);
            });
            await t.test("each record's next move follows the new rule", async () => {
                // A new record: Submit holds now.
                const fresh = await order('HE-5', '5');
                strict_1.default.equal(await move(fresh.recordId, 'submit'), 'succeeded');
                strict_1.default.deepEqual(await holds(fresh.recordId), ['5']);
                // The record waiting at Requested holds at Start, as before.
                const approval = await request(waiting.recordId, START);
                strict_1.default.equal(await decide(starter, waiting.recordId, START, approval), 'decided');
                strict_1.default.equal(await move(waiting.recordId, 'start'), 'succeeded');
                strict_1.default.deepEqual(await holds(waiting.recordId), ['3']);
                // Done releases now.
                const done = await request(held.recordId, DONE);
                strict_1.default.equal(await decide(doner, held.recordId, DONE, done), 'decided');
                strict_1.default.equal(await move(held.recordId, 'done'), 'succeeded');
                strict_1.default.deepEqual(await holds(held.recordId), []);
                strict_1.default.deepEqual(await released(held.recordId), [
                    'Released when the record moved',
                ]);
                // The record that reached Done before the change keeps its
                // hold until its next move (Invoice releases, as before).
                strict_1.default.equal(await move(finished.recordId, 'invoice'), 'succeeded');
                strict_1.default.deepEqual(await holds(finished.recordId), []);
            });
            await t.test('an approval asked for or given before the publish does not carry over: the move is approved again and follows the new rule', async () => {
                strict_1.default.ok(pendingApproval);
                // A request made before the publish and approved after it is
                // stale (approvals are bound to the release): nothing moves.
                strict_1.default.equal(await decide(doner, pending.recordId, DONE, pendingApproval), 'stale');
                strict_1.default.deepEqual(await holds(pending.recordId), ['6']);
                // An approval given before the publish no longer lets Done run.
                strict_1.default.notEqual(await move(early.recordId, 'done'), 'succeeded');
                strict_1.default.deepEqual(await holds(early.recordId), ['1']);
                // Asked and approved again, Done runs under the new rule.
                for (const [r, qty] of [
                    [pending, '6'],
                    [early, '1'],
                ]) {
                    const again = await request(r.recordId, DONE);
                    strict_1.default.equal(await decide(doner, r.recordId, DONE, again), 'decided');
                    strict_1.default.deepEqual(await holds(r.recordId), [qty]);
                    strict_1.default.equal(await move(r.recordId, 'done'), 'succeeded');
                    strict_1.default.deepEqual(await holds(r.recordId), []);
                    strict_1.default.deepEqual(await released(r.recordId), [
                        'Released when the record moved',
                    ]);
                }
            });
        }
        finally {
            await runtimePool.end();
            await w.close();
        }
    }, postgres_js_1.LINEAGE_INSTALL_VOLUME);
});
