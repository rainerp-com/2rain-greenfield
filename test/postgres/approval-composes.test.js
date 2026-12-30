"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-33 (estimate 739 s)
/**
 * APPROVAL-COMPOSES-1 on PostgreSQL: a repair order an owner built in
 * Customize, whose "Parts used" move needs a staff approval, also takes,
 * holds and puts back stock through the same "Lines take stock" change. The
 * approval gates the generic move: the move's own transaction consumes the
 * decision, places the hold and checks "nothing waiting" under the record's
 * row lock. Take works only in the steps the owner chose (Parts used, Done),
 * so an unapproved record never takes, and while a slip waits the record
 * cannot leave those steps. A repair order is a test case only (rule 17).
 *
 * Claims with an expected-red control (test/evidence/APPROVAL-COMPOSES-1.
 * expected-red.json): an unapproved record cannot take stock; a replayed
 * approved move holds once; a revoked approver's decision moves and holds
 * nothing; the record cannot leave the take steps while a slip waits.
 * Review fixes: a rejected record (a move out of the take steps that does
 * not hold) releases its hold in the move's own transaction; Put back waits
 * for the take steps too. The owner allowed one hold before the approval,
 * by name (Submit), so the rejected record has something to release.
 *
 * Review round 4 (rules A-C): the owner declares every move that holds
 * (Parts used, Submit, Resubmit) and every move that releases (Cancel,
 * Invoice, Reopen, Reject); nothing else does, except a declined approval,
 * which releases the record's live hold at its waiting step, and the
 * approved move after it, which holds again only for that record.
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
const DECIDER = `${NS}:permission.custom_repair_order_approve_parts_used`;
const START_DECIDER = `${NS}:permission.custom_repair_order_approve_start`;
const PARTS_USED = op('repair_order_action_parts_used');
const START = op('repair_order_action_start');
const PUT_BACK = 'custom_repair_order_lines_stock_draft_put_back';
const RETURN = op('repair_order_lines_stock_return_put_back');
const SUBMIT = op('repair_order_action_submit');
const RESUBMIT = op('repair_order_action_resubmit');
const FINISH = op('repair_order_action_finish');
const FINISH_DECIDER = `${NS}:permission.custom_repair_order_approve_finish`;
const REQUIRED = 'MODULE_MOVE_APPROVAL_REQUIRED';
const CANCEL = op('repair_order_action_cancel');
const INVOICE = op('repair_order_action_invoice');
const REOPEN = op('repair_order_action_reopen');
const REJECT = op('repair_order_action_reject');
const CANCEL_REQUEST = op('repair_order_action_cancel_request');
const RESTORE = op('repair_order_action_restore');
const CANCEL_DECIDER = `${NS}:permission.custom_repair_order_approve_cancel_request`;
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
(0, node_test_1.default)('APPROVAL-COMPOSES-1: an owner-built record with a staff approval takes, holds and puts back stock only after the approval', { timeout: 1_500_000 }, async (t) => {
    await (0, postgres_js_1.withEphemeralPostgres)('approval-composes', async ({ connection, pool }) => {
        const w = await (0, line_stock_world_js_1.prepareLineStockWorld)(connection, pool, 'approval-composes', {
            before: [
                {
                    kind: 'extendLifecycle',
                    entity: (0, line_stock_fixture_js_1.ent)('repair_order'),
                    states: [
                        { label: 'Requested', role: 'inProgress' },
                        { label: 'Rejected', role: 'blocked' },
                        { label: 'Checked', role: 'inProgress' },
                        { label: 'Stopped', role: 'blocked' },
                    ],
                    transitions: [
                        { label: 'Submit', from: 'Open', to: 'Requested' },
                        { label: 'Reject', from: 'Requested', to: 'Rejected' },
                        { label: 'Start', from: 'Requested', to: 'Parts used' },
                        // Review round 4 (rule B(i)): Reject releases, so the way
                        // back into the take steps through Resubmit and Start must
                        // pass a hold after it; the owner declares Resubmit as a
                        // hold move and names it before the approval (rule B(ii)).
                        { label: 'Resubmit', from: 'Rejected', to: 'Requested' },
                        // Ruling 3: a step past the approval that is not a take
                        // step, left by a move that needs a second approval.
                        { label: 'Check', from: 'Parts used', to: 'Checked' },
                        { label: 'Finish', from: 'Checked', to: 'Done' },
                        // Review round 5 ruling 3: a release that needs its own
                        // approval, into a step with a way back (Restore).
                        {
                            label: 'Cancel request',
                            from: 'Requested',
                            to: 'Stopped',
                        },
                        { label: 'Restore', from: 'Stopped', to: 'Requested' },
                    ],
                },
                // TAKEN-LINE-1: a line's own step, which changes no quantity.
                {
                    kind: 'declareLifecycle',
                    entity: (0, line_stock_fixture_js_1.ent)('repair_order_lines'),
                    initial: 'To check',
                    states: [
                        { label: 'To check' },
                        { label: 'Looked at', role: 'success' },
                    ],
                    transitions: [
                        { label: 'Look at', from: 'To check', to: 'Looked at' },
                    ],
                },
                {
                    kind: 'requireApproval',
                    entity: (0, line_stock_fixture_js_1.ent)('repair_order'),
                    action: 'Parts used',
                },
                {
                    kind: 'requireApproval',
                    entity: (0, line_stock_fixture_js_1.ent)('repair_order'),
                    action: 'Start',
                },
                {
                    kind: 'requireApproval',
                    entity: (0, line_stock_fixture_js_1.ent)('repair_order'),
                    action: 'Finish',
                },
                {
                    kind: 'requireApproval',
                    entity: (0, line_stock_fixture_js_1.ent)('repair_order'),
                    action: 'Cancel request',
                },
            ],
            hold: {
                on: [PARTS_USED, SUBMIT, RESUBMIT, RESTORE],
                releaseOn: [CANCEL, INVOICE, REOPEN, REJECT, CANCEL_REQUEST],
            },
            member: {
                take: {
                    when: 'button',
                    inStates: [state('parts_used'), state('done')],
                },
                beforeApproval: { hold: [SUBMIT, RESUBMIT] },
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
            /** A principal holding the decider grant in this company. */
            const decider = async (principalId = (0, node_crypto_1.randomUUID)(), permission = DECIDER) => {
                const roleId = (0, node_crypto_1.randomUUID)();
                await pool.query(`INSERT INTO platform.current_policy_roles (tenant_id, environment_id, role_id, role_key)
               VALUES ($1, $2, $3, $4)`, [tenantId, environmentId, roleId, `ac-${roleId.slice(0, 8)}`]);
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
                return { principalId, roleId };
            };
            const approvals = new move_approval_service_js_1.PostgresMoveApprovalService(runtimePool);
            const request = (recordId, revision, operationId = PARTS_USED) => view(async (v) => approvals.request(v, await contextFor(managerId), {
                operationId,
                recordId,
                expectedRevision: revision,
            }));
            const decide = (principalId, recordId, approvalId, decision = 'APPROVED', operationId = PARTS_USED) => view(async (v) => approvals.decide(v, await contextFor(principalId), {
                operationId,
                recordId,
                approvalId,
                decision,
            }));
            const move = (recordId, local, revision, idempotencyKey) => outcome(() => w.world.invoke(`custom_repair_order_action_${local}`, { recordId, expectedRevision: revision }, idempotencyKey ? { idempotencyKey } : {}));
            const holds = async (recordId) => (await pool.query(`SELECT trim_scale(${w.column(RESERVATION, rf('quantity'))})::text AS quantity,
                        ${w.column(RESERVATION, rf('state'))} AS state
                   FROM ${w.table(RESERVATION)}
                  WHERE ${w.column(RESERVATION, rf('held_for_record'))} = $1
                    AND ${w.column(RESERVATION, rf('state'))} = $2`, [recordId, `${NS}:option.reservation_state_active`])).rows.map((r) => r.quantity);
            const revision = async (recordId) => (await w.world.read('custom_repair_order', recordId)).revision;
            /** The released holds of one record: reason and transition rows. */
            const released = async (recordId) => Promise.all((await pool.query(`SELECT record_id::text AS id,
                          ${w.column(RESERVATION, rf('reason'))} AS reason
                     FROM ${w.table(RESERVATION)}
                    WHERE ${w.column(RESERVATION, rf('held_for_record'))} = $1
                      AND ${w.column(RESERVATION, rf('state'))} = $2
                    ORDER BY ${w.column(RESERVATION, rf('number'))}`, [recordId, `${NS}:option.reservation_state_released`])).rows.map(async (r) => ({
                reason: r.reason,
                transitions: (await pool.query(`SELECT from_state, to_state FROM platform.record_creation_occurrences
                      WHERE record_id = $1 AND kind = 'transitioned'
                      ORDER BY occurrence_id`, [r.id])).rows.map((t) => [t.from_state, t.to_state]),
            })));
            const ACTIVE_TO_RELEASED = [
                `${NS}:option.reservation_state_active`,
                `${NS}:option.reservation_state_released`,
            ];
            strict_1.default.equal(await w.onHand(), 10);
            const job = await w.order('JOB-1', [
                { description: 'Hose', qty: '6', item: w.item },
            ]);
            await t.test('an unapproved record cannot take stock, and its approved move neither moves nor holds without a decision', async () => {
                strict_1.default.match(await outcome(() => w.take(job.recordId)), /LINE_STOCK_DRAFT_REFUSED: Parts can be taken only while the Repair order is Parts used or Done\./u);
                strict_1.default.deepEqual(await w.slips(job.recordId), []);
                strict_1.default.match(await move(job.recordId, 'parts_used', 1), new RegExp(`^${REQUIRED}`, 'u'));
                strict_1.default.deepEqual(await holds(job.recordId), []);
                strict_1.default.equal(await w.onHand(), 10);
            });
            await t.test('with a decision the move holds once, and a replay of the same move holds nothing more', async () => {
                const { principalId } = await decider();
                const approval = await request(job.recordId, 1);
                strict_1.default.equal(await decide(principalId, job.recordId, approval), 'decided');
                const key = (0, node_crypto_1.randomUUID)();
                strict_1.default.equal(await move(job.recordId, 'parts_used', 1, key), 'succeeded');
                strict_1.default.deepEqual(await holds(job.recordId), ['6']);
                // The same request again is answered from its receipt.
                strict_1.default.equal(await move(job.recordId, 'parts_used', 1, key), 'succeeded');
                strict_1.default.deepEqual(await holds(job.recordId), ['6']);
                strict_1.default.equal(await revision(job.recordId), 2);
            });
            await t.test('after the approval Take prepares a slip; while it waits the record cannot leave the take steps', async () => {
                w.succeeded(await w.take(job.recordId));
                const [slip] = await w.slips(job.recordId);
                strict_1.default.ok(slip);
                // The hold lasts until the slip is posted: preparing relieves
                // nothing (CUSTOM-RESERVATION-SOURCE-1 ruling).
                strict_1.default.deepEqual(await holds(job.recordId), ['6']);
                // Done is a take step: allowed while the slip waits.
                strict_1.default.equal(await move(job.recordId, 'done', 2), 'succeeded');
                // Invoice leaves the take steps: refused while the slip waits.
                strict_1.default.match(await move(job.recordId, 'invoice', 3), /LINE_STOCK_SLIP_WAITING: Parts slip .+ is waiting\. Take or discard it before this move\./u);
                w.succeeded(await w.post(await w.review(slip.id)));
                strict_1.default.equal(await w.onHand(), 4);
                // The posting relieved the hold by what it took.
                strict_1.default.deepEqual(await holds(job.recordId), []);
                // Ruling (b): Done still holds, so what is put back is held
                // for the record again, and Put back says so.
                const putBack = (await w.world.invoke(PUT_BACK, {
                    recordId: slip.id,
                }));
                const back = w.succeeded(putBack);
                strict_1.default.equal(putBack.capabilityResult?.holdNotice, `When ${slip.name} is put back, the parts that come back are held for this record again while it still needs them.`);
                strict_1.default.deepEqual(await holds(job.recordId), []);
                w.succeeded(await w.post(await w.review(back.recordId, RETURN), RETURN));
                strict_1.default.equal(await w.onHand(), 10);
                strict_1.default.deepEqual(await holds(job.recordId), ['6']);
                // Nobody else can use them: Take again, post, relieved again.
                w.succeeded(await w.take(job.recordId));
                const again = (await w.slips(job.recordId)).find((s) => s.id !== slip.id);
                w.succeeded(await w.post(await w.review(again.id)));
                strict_1.default.equal(await w.onHand(), 4);
                strict_1.default.deepEqual(await holds(job.recordId), []);
                strict_1.default.equal(await move(job.recordId, 'invoice', 3), 'succeeded');
                // Put back returns stock, so it waits for the take steps too.
                strict_1.default.match(await outcome(() => w.world.invoke(PUT_BACK, { recordId: again.id })), /LINE_STOCK_DRAFT_REFUSED: Parts can be put back only while the Repair order is Parts used or Done\./u);
                strict_1.default.equal(await w.onHand(), 4);
            });
            await t.test("a revoked approver's decision moves nothing and holds nothing", async () => {
                const second = await w.order('JOB-2', [
                    { description: 'Valve', qty: '2', item: w.item },
                ]);
                const before = await w.onHand();
                const revoked = await decider();
                const approval = await request(second.recordId, 1);
                strict_1.default.equal(await decide(revoked.principalId, second.recordId, approval), 'decided');
                await pool.query(`UPDATE platform.current_policy_permission_grants SET revoked_at = clock_timestamp()
                  WHERE role_id = $1`, [revoked.roleId]);
                strict_1.default.match(await move(second.recordId, 'parts_used', 1), new RegExp(`^${REQUIRED}`, 'u'));
                strict_1.default.deepEqual(await holds(second.recordId), []);
                strict_1.default.match(await outcome(() => w.take(second.recordId)), /LINE_STOCK_DRAFT_REFUSED/u);
                strict_1.default.equal(await w.onHand(), before);
            });
            await t.test('a rejected record releases its hold in the Reject move itself', async () => {
                const rejected = await w.order('JOB-R', [
                    { description: 'Belt', qty: '3', item: w.item },
                ]);
                const before = await w.onHand();
                // Submit holds before the approval: the owner allowed it by name.
                strict_1.default.equal(await move(rejected.recordId, 'submit', 1), 'succeeded');
                strict_1.default.deepEqual(await holds(rejected.recordId), ['3']);
                // Requested is not a take step: the hold cannot be used up here.
                strict_1.default.match(await outcome(() => w.take(rejected.recordId)), /LINE_STOCK_DRAFT_REFUSED: Parts can be taken only while the Repair order is Parts used or Done\./u);
                strict_1.default.equal(await move(rejected.recordId, 'reject', 2), 'succeeded');
                strict_1.default.deepEqual(await holds(rejected.recordId), []);
                // Exactly one release, with exactly one transition row.
                strict_1.default.deepEqual(await released(rejected.recordId), [
                    {
                        reason: 'Released when the record moved',
                        transitions: [ACTIVE_TO_RELEASED],
                    },
                ]);
                strict_1.default.equal(await revision(rejected.recordId), 3);
                // Rule A: Resubmit holds because the owner declared it (and
                // named it before the approval), once, for what is missing.
                strict_1.default.equal(await move(rejected.recordId, 'resubmit', 3), 'succeeded');
                strict_1.default.deepEqual(await holds(rejected.recordId), ['3']);
                // Rule A: Reject releases because it was declared; it writes
                // one more release with its own transition row.
                strict_1.default.equal(await move(rejected.recordId, 'reject', 4), 'succeeded');
                strict_1.default.deepEqual(await holds(rejected.recordId), []);
                strict_1.default.equal(await w.onHand(), before);
            });
            await t.test('ruling (c): a declined approval releases the hold placed before it, in the decision itself', async () => {
                const declined = await w.order('JOB-D', [
                    { description: 'Strap', qty: '2', item: w.item },
                ]);
                const before = await w.onHand();
                strict_1.default.equal(await move(declined.recordId, 'submit', 1), 'succeeded');
                strict_1.default.deepEqual(await holds(declined.recordId), ['2']);
                const approval = await request(declined.recordId, 2, START);
                const other = await decider(undefined, START_DECIDER);
                strict_1.default.equal(await decide(other.principalId, declined.recordId, approval, 'DECLINED', START), 'decided');
                // Nobody pressed Reject: the decision released the hold. A
                // decision is not a governed write, so it names no transition
                // occurrence (listed in the record as a follow-up).
                strict_1.default.deepEqual(await holds(declined.recordId), []);
                strict_1.default.deepEqual(await released(declined.recordId), [
                    {
                        reason: 'Released when the approval was declined',
                        transitions: [],
                    },
                ]);
                // The record stays where it was, and its Start still needs a
                // decision.
                strict_1.default.equal(await revision(declined.recordId), 2);
                strict_1.default.match(await move(declined.recordId, 'start', 2), new RegExp(`^${REQUIRED}`, 'u'));
                // Ruling 3: approved later, the approved move holds again.
                const again = await request(declined.recordId, 2, START);
                strict_1.default.equal(await decide(other.principalId, declined.recordId, again, 'APPROVED', START), 'decided');
                strict_1.default.equal(await move(declined.recordId, 'start', 2), 'succeeded');
                strict_1.default.deepEqual(await holds(declined.recordId), ['2']);
                // The approved move answered the decline: it cannot hold again
                // on its account later.
                strict_1.default.deepEqual((await released(declined.recordId)).map((r) => r.reason), [
                    'Released when the approval was declined; settled by a later move',
                ]);
                strict_1.default.equal(await w.onHand(), before);
            });
            await t.test('TAKEN-LINE-1: after a declined approval a line’s own step holds nothing, so the approved move holds for every line', async () => {
                const strap = await w.stockItem('STRAP-1', '2');
                const bolt = await w.stockItem('BOLT-1', '3');
                const two = await w.order('JOB-T', [
                    { description: 'Strap', qty: '2', item: strap },
                    { description: 'Bolt', qty: '3', item: bolt },
                ]);
                const held = async () => (await holds(two.recordId)).toSorted();
                strict_1.default.equal(await move(two.recordId, 'submit', 1), 'succeeded');
                strict_1.default.deepEqual(await held(), ['2', '3']);
                const other = await decider(undefined, START_DECIDER);
                const answer = async (decision) => strict_1.default.equal(await decide(other.principalId, two.recordId, await request(two.recordId, 2, START), decision, START), 'decided');
                await answer('DECLINED');
                strict_1.default.deepEqual(await held(), [], 'a declined approval let go of nothing');
                const line = await w.world.read('custom_repair_order_lines', two.lineIds[0]);
                strict_1.default.equal(await outcome(() => w.world.invoke('custom_repair_order_lines_action_look_at', {
                    recordId: two.lineIds[0],
                    expectedRevision: line.revision,
                })), 'succeeded');
                const touched = await held();
                await answer('APPROVED');
                strict_1.default.equal(await move(two.recordId, 'start', 2), 'succeeded');
                strict_1.default.deepEqual([touched, await held()], [[], ['2', '3']], 'one touched line kept the approved move from holding the others');
            });
            await t.test('the requester cannot decide their own request, and a declined decision moves and holds nothing', async () => {
                const own = await w.order('JOB-S', [
                    { description: 'Fuse', qty: '2', item: w.item },
                ]);
                const before = await w.onHand();
                // The requester also holds the decider grant: the SQL authority
                // still refuses (0119 move_approval_decide, 'selfRefused').
                await decider(managerId);
                const approval = await request(own.recordId, 1);
                strict_1.default.equal(await decide(managerId, own.recordId, approval), 'selfRefused');
                const other = await decider();
                strict_1.default.equal(await decide(other.principalId, own.recordId, approval, 'DECLINED'), 'decided');
                strict_1.default.match(await move(own.recordId, 'parts_used', 1), new RegExp(`^${REQUIRED}`, 'u'));
                strict_1.default.deepEqual(await holds(own.recordId), []);
                strict_1.default.match(await outcome(() => w.take(own.recordId)), /LINE_STOCK_DRAFT_REFUSED/u);
                strict_1.default.equal(await w.onHand(), before);
            });
            await t.test('review round 4 item 1 (rules A and C): a fresh record never declined holds nothing at the approved move the owner did not declare', async () => {
                // Lines change only at the start, so the record reaches
                // Requested holding nothing another way: its line names an
                // item that is not stocked when Submit runs (nothing to hold),
                // and the item is made a stocked one at Requested.
                const fresh = await w.order('JOB-F', [
                    { description: 'Labour', qty: '2', item: w.labour },
                ]);
                const before = await w.onHand();
                strict_1.default.equal(await move(fresh.recordId, 'submit', 1), 'succeeded');
                strict_1.default.deepEqual(await holds(fresh.recordId), []);
                const labour = await w.world.read('item', w.labour);
                w.succeeded(await w.world.invoke('item_update', {
                    recordId: w.labour,
                    expectedRevision: labour.revision,
                    patch: {
                        [`${NS}:field.item_inventory_policy`]: `${NS}:option.item_inventory_policy_stocked`,
                    },
                }));
                const other = await decider(undefined, START_DECIDER);
                const approval = await request(fresh.recordId, await revision(fresh.recordId), START);
                strict_1.default.equal(await decide(other.principalId, fresh.recordId, approval, 'APPROVED', START), 'decided');
                strict_1.default.equal(await move(fresh.recordId, 'start', await revision(fresh.recordId)), 'succeeded');
                // Start needs an approval but is not a declared hold move, and
                // no decline released a hold of this record: nothing is held.
                strict_1.default.deepEqual(await holds(fresh.recordId), []);
                strict_1.default.deepEqual(await released(fresh.recordId), []);
                strict_1.default.equal(await w.onHand(), before);
            });
            await t.test('ruling 3: a declined approval past the first approval keeps the hold', async () => {
                const past = await w.order('JOB-P', [
                    { description: 'Clip', qty: '1', item: w.item },
                ]);
                const before = await w.onHand();
                const first = await decider();
                const approval = await request(past.recordId, 1);
                strict_1.default.equal(await decide(first.principalId, past.recordId, approval), 'decided');
                strict_1.default.equal(await move(past.recordId, 'parts_used', 1), 'succeeded');
                strict_1.default.deepEqual(await holds(past.recordId), ['1']);
                // Checked is past the approval and not a take step; the move
                // between two steps that lead on keeps the hold (ruling d).
                strict_1.default.equal(await move(past.recordId, 'check', 2), 'succeeded');
                strict_1.default.deepEqual(await holds(past.recordId), ['1']);
                const finish = await request(past.recordId, 3, FINISH);
                const other = await decider(undefined, FINISH_DECIDER);
                strict_1.default.equal(await decide(other.principalId, past.recordId, finish, 'DECLINED', FINISH), 'decided');
                // The declined Finish is not the approval the hold waited for.
                strict_1.default.deepEqual(await holds(past.recordId), ['1']);
                strict_1.default.deepEqual(await released(past.recordId), []);
                strict_1.default.equal(await w.onHand(), before);
            });
            await t.test('review round 5 ruling 3: a declined Cancel request keeps the hold; approved, it releases, and the declared way back holds again', async () => {
                const item = await w.stockItem('CANCEL-1', '2');
                const kept = await w.order('JOB-C', [
                    { description: 'Seal', qty: '2', item },
                ]);
                strict_1.default.equal(await move(kept.recordId, 'submit', 1), 'succeeded');
                strict_1.default.deepEqual(await holds(kept.recordId), ['2']);
                const cancel = await request(kept.recordId, 2, CANCEL_REQUEST);
                const other = await decider(undefined, CANCEL_DECIDER);
                strict_1.default.equal(await decide(other.principalId, kept.recordId, cancel, 'DECLINED', CANCEL_REQUEST), 'decided');
                // The record carries on at Requested, so it keeps its stock.
                strict_1.default.deepEqual(await holds(kept.recordId), ['2']);
                strict_1.default.deepEqual(await released(kept.recordId), []);
                // Approved, the same move releases; the declared way back holds.
                const again = await request(kept.recordId, 2, CANCEL_REQUEST);
                strict_1.default.equal(await decide(other.principalId, kept.recordId, again, 'APPROVED', CANCEL_REQUEST), 'decided');
                strict_1.default.equal(await move(kept.recordId, 'cancel_request', 2), 'succeeded');
                strict_1.default.deepEqual(await holds(kept.recordId), []);
                strict_1.default.equal(await move(kept.recordId, 'restore', 3), 'succeeded');
                strict_1.default.deepEqual(await holds(kept.recordId), ['2']);
            });
        }
        finally {
            await runtimePool.end();
            await w.close();
        }
    }, postgres_js_1.LINEAGE_INSTALL_VOLUME);
});
