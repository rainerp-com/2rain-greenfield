"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-129 (estimate 501 s)
/**
 * MOVE-KIND-1 on PostgreSQL, part 1 of 2 (part 2: move-kind-marked): an
 * owner says, through an ordinary reviewed Customize change, that an
 * existing lifecycle move cancels the record. Before that, Withdraw is an
 * ordinary move; a record already in flight keeps what it holds until its
 * next move; a request pending across the publish, declined after it, keeps
 * the hold. The world: test/helpers/move-kind-world.ts.
 *
 * Claims with an expected-red control (test/evidence/MOVE-KIND-1.
 * expected-red.json): a declined request for a cancelling move keeps the hold.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importDefault(require("node:test"));
const move_kind_world_js_1 = require("../helpers/move-kind-world.js");
(0, node_test_1.default)('MOVE-KIND-1: before and across the reviewed change that marks Withdraw as cancelling', { timeout: 1_500_000 }, async (t) => {
    await (0, move_kind_world_js_1.withMoveKindWorld)('move-kind', t, async (h) => {
        const { w, view, approvals, contextFor, managerId, revision, requestAndDecide, move, holds, released, withdrawer, order, } = h;
        // Before the owner says what Withdraw means: it is an ordinary
        // move. Its step leads on (Revive) to Parts used, so a declined
        // Withdraw at Requested released the hold (the boundary
        // APPROVAL-COMPOSES-1 left open), and an approved Withdraw kept it.
        const before = await order('MK-1', '4');
        const flight = await order('MK-2', '5');
        await t.test('unmarked: a declined Withdraw releases and an approved Withdraw keeps the hold', async () => {
            strict_1.default.equal(await move(before.recordId, 'submit'), 'succeeded');
            strict_1.default.deepEqual(await holds(before.recordId), ['4']);
            strict_1.default.equal(await requestAndDecide(withdrawer, before.recordId, move_kind_world_js_1.WITHDRAW, 'DECLINED'), 'decided');
            strict_1.default.deepEqual(await holds(before.recordId), []);
            strict_1.default.deepEqual(await released(before.recordId), [
                'Released when the approval was declined',
            ]);
            strict_1.default.equal(await move(flight.recordId, 'submit'), 'succeeded');
            strict_1.default.equal(await requestAndDecide(withdrawer, flight.recordId, move_kind_world_js_1.WITHDRAW, 'APPROVED'), 'decided');
            strict_1.default.equal(await move(flight.recordId, 'withdraw'), 'succeeded');
            strict_1.default.deepEqual(await holds(flight.recordId), ['5']);
        });
        // Review: a Withdraw request made before the publish and decided
        // after it reads the release current at the decision.
        const pending = await order('MK-6', '6');
        let pendingApproval = '';
        await t.test('the owner marks Withdraw as cancelling the record through a reviewed change', async () => {
            strict_1.default.equal(await move(pending.recordId, 'submit'), 'succeeded');
            strict_1.default.deepEqual(await holds(pending.recordId), ['6']);
            const expectedRevision = await revision(pending.recordId);
            pendingApproval = await view(async (v) => approvals.request(v, await contextFor(managerId), {
                operationId: move_kind_world_js_1.WITHDRAW,
                recordId: pending.recordId,
                expectedRevision,
            }));
            const drafted = await w.ship(move_kind_world_js_1.MARK_WITHDRAW);
            strict_1.default.equal(drafted.status, 'drafted');
            // A record already in flight keeps what it holds until its
            // next move; Revive (a declared hold move) tops up nothing.
            strict_1.default.deepEqual(await holds(flight.recordId), ['5']);
            strict_1.default.equal(await move(flight.recordId, 'revive'), 'succeeded');
            strict_1.default.deepEqual(await holds(flight.recordId), ['5']);
        });
        await t.test('a Withdraw request pending across the publish, declined after it, keeps the hold', async () => {
            strict_1.default.ok(pendingApproval);
            strict_1.default.equal(await view(async (v) => approvals.decide(v, await contextFor(withdrawer), {
                operationId: move_kind_world_js_1.WITHDRAW,
                recordId: pending.recordId,
                approvalId: pendingApproval,
                decision: 'DECLINED',
            })), 'decided');
            strict_1.default.deepEqual(await holds(pending.recordId), ['6']);
            strict_1.default.deepEqual(await released(pending.recordId), []);
        });
    });
});
