"use strict";
var __importDefault = (this && this.__importDefault) || function (mod) {
    return (mod && mod.__esModule) ? mod : { "default": mod };
};
Object.defineProperty(exports, "__esModule", { value: true });
// postgres-suite: postgres-171 (estimate 455 s)
/**
 * MOVE-KIND-1 on PostgreSQL, part 2 of 2 (part 1: move-kind): once the owner
 * has marked Withdraw as cancelling the record (the same reviewed change as
 * part 1), an approved Withdraw always releases the hold although Revive
 * leads back to Parts used, a declined Withdraw never does, and a declined
 * Start (on toward Parts used) still releases. The world:
 * test/helpers/move-kind-world.ts.
 *
 * Claims with an expected-red control (test/evidence/MOVE-KIND-1.
 * expected-red.json): a cancelling move releases the hold; a declined
 * request for it keeps the hold.
 */
const strict_1 = __importDefault(require("node:assert/strict"));
const node_test_1 = __importDefault(require("node:test"));
const move_kind_world_js_1 = require("../helpers/move-kind-world.js");
(0, node_test_1.default)('MOVE-KIND-1: a move the owner marks as cancelling always releases the hold, and a declined request for it never does', { timeout: 1_500_000 }, async (t) => {
    await (0, move_kind_world_js_1.withMoveKindWorld)('move-kind-marked', t, async (h) => {
        const { w, requestAndDecide, move, holds, released, withdrawer, starter, order, } = h;
        // The same reviewed change as part 1, before any case here.
        const drafted = await w.ship(move_kind_world_js_1.MARK_WITHDRAW);
        strict_1.default.equal(drafted.status, 'drafted');
        const kept = await order('MK-3', '3');
        await t.test('marked: a declined Withdraw keeps the hold while the record waits at Requested', async () => {
            strict_1.default.equal(await move(kept.recordId, 'submit'), 'succeeded');
            strict_1.default.deepEqual(await holds(kept.recordId), ['3']);
            strict_1.default.equal(await requestAndDecide(withdrawer, kept.recordId, move_kind_world_js_1.WITHDRAW, 'DECLINED'), 'decided');
            strict_1.default.deepEqual(await holds(kept.recordId), ['3']);
            strict_1.default.deepEqual(await released(kept.recordId), []);
        });
        const job = await order('MK-5', '3');
        await t.test('marked: an approved Withdraw releases although Revive leads back to Parts used, and only Revive holds again', async () => {
            strict_1.default.equal(await move(job.recordId, 'submit'), 'succeeded');
            strict_1.default.deepEqual(await holds(job.recordId), ['3']);
            strict_1.default.equal(await requestAndDecide(withdrawer, job.recordId, move_kind_world_js_1.WITHDRAW, 'APPROVED'), 'decided');
            strict_1.default.equal(await move(job.recordId, 'withdraw'), 'succeeded');
            strict_1.default.deepEqual(await holds(job.recordId), []);
            strict_1.default.deepEqual(await released(job.recordId), [
                'Released when the record moved',
            ]);
            strict_1.default.equal(await move(job.recordId, 'revive'), 'succeeded');
            strict_1.default.deepEqual(await holds(job.recordId), ['3']);
        });
        const other = await order('MK-4', '2');
        await t.test('a declined Start (on toward Parts used) still releases at Requested', async () => {
            strict_1.default.equal(await move(other.recordId, 'submit'), 'succeeded');
            strict_1.default.deepEqual(await holds(other.recordId), ['2']);
            strict_1.default.equal(await requestAndDecide(starter, other.recordId, move_kind_world_js_1.START, 'DECLINED'), 'decided');
            strict_1.default.deepEqual(await holds(other.recordId), []);
            strict_1.default.deepEqual(await released(other.recordId), [
                'Released when the approval was declined',
            ]);
        });
    });
});
