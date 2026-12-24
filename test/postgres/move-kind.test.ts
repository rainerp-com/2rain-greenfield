// postgres-suite: postgres-201 (estimate 220 s)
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
import assert from 'node:assert/strict';
import test from 'node:test';

import {
  MARK_WITHDRAW,
  WITHDRAW,
  withMoveKindWorld,
} from '../helpers/move-kind-world.js';

test(
  'MOVE-KIND-1: before and across the reviewed change that marks Withdraw as cancelling',
  { timeout: 1_500_000 },
  async (t) => {
    await withMoveKindWorld('move-kind', t, async (h) => {
      const {
        w,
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
        order,
      } = h;
      // Before the owner says what Withdraw means: it is an ordinary
      // move. Its step leads on (Revive) to Parts used, so a declined
      // Withdraw at Requested released the hold (the boundary
      // APPROVAL-COMPOSES-1 left open), and an approved Withdraw kept it.
      const before = await order('MK-1', '4');
      const flight = await order('MK-2', '5');
      await t.test(
        'unmarked: a declined Withdraw releases and an approved Withdraw keeps the hold',
        async () => {
          assert.equal(await move(before.recordId, 'submit'), 'succeeded');
          assert.deepEqual(await holds(before.recordId), ['4']);
          assert.equal(
            await requestAndDecide(
              withdrawer,
              before.recordId,
              WITHDRAW,
              'DECLINED',
            ),
            'decided',
          );
          assert.deepEqual(await holds(before.recordId), []);
          assert.deepEqual(await released(before.recordId), [
            'Released when the approval was declined',
          ]);
          assert.equal(await move(flight.recordId, 'submit'), 'succeeded');
          assert.equal(
            await requestAndDecide(
              withdrawer,
              flight.recordId,
              WITHDRAW,
              'APPROVED',
            ),
            'decided',
          );
          assert.equal(await move(flight.recordId, 'withdraw'), 'succeeded');
          assert.deepEqual(await holds(flight.recordId), ['5']);
        },
      );

      // Review: a Withdraw request made before the publish and decided
      // after it reads the release current at the decision.
      const pending = await order('MK-6', '6');
      let pendingApproval = '';
      await t.test(
        'the owner marks Withdraw as cancelling the record through a reviewed change',
        async () => {
          assert.equal(await move(pending.recordId, 'submit'), 'succeeded');
          assert.deepEqual(await holds(pending.recordId), ['6']);
          const expectedRevision = await revision(pending.recordId);
          pendingApproval = await view(async (v) =>
            approvals.request(v, await contextFor(managerId), {
              operationId: WITHDRAW,
              recordId: pending.recordId,
              expectedRevision,
            }),
          );
          const drafted = await w.ship(MARK_WITHDRAW);
          assert.equal(drafted.status, 'drafted');
          // A record already in flight keeps what it holds until its
          // next move; Revive (a declared hold move) tops up nothing.
          assert.deepEqual(await holds(flight.recordId), ['5']);
          assert.equal(await move(flight.recordId, 'revive'), 'succeeded');
          assert.deepEqual(await holds(flight.recordId), ['5']);
        },
      );

      await t.test(
        'a Withdraw request pending across the publish, declined after it, keeps the hold',
        async () => {
          assert.ok(pendingApproval);
          assert.equal(
            await view(async (v) =>
              approvals.decide(v, await contextFor(withdrawer), {
                operationId: WITHDRAW,
                recordId: pending.recordId,
                approvalId: pendingApproval,
                decision: 'DECLINED',
              }),
            ),
            'decided',
          );
          assert.deepEqual(await holds(pending.recordId), ['6']);
          assert.deepEqual(await released(pending.recordId), []);
        },
      );
    });
  },
);
