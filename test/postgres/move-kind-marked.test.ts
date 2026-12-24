// postgres-suite: postgres-204 (estimate 220 s)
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
import assert from 'node:assert/strict';
import test from 'node:test';

import {
  MARK_WITHDRAW,
  START,
  WITHDRAW,
  withMoveKindWorld,
} from '../helpers/move-kind-world.js';

test(
  'MOVE-KIND-1: a move the owner marks as cancelling always releases the hold, and a declined request for it never does',
  { timeout: 1_500_000 },
  async (t) => {
    await withMoveKindWorld('move-kind-marked', t, async (h) => {
      const {
        w,
        requestAndDecide,
        move,
        holds,
        released,
        withdrawer,
        starter,
        order,
      } = h;
      // The same reviewed change as part 1, before any case here.
      const drafted = await w.ship(MARK_WITHDRAW);
      assert.equal(drafted.status, 'drafted');
      const kept = await order('MK-3', '3');
      await t.test(
        'marked: a declined Withdraw keeps the hold while the record waits at Requested',
        async () => {
          assert.equal(await move(kept.recordId, 'submit'), 'succeeded');
          assert.deepEqual(await holds(kept.recordId), ['3']);
          assert.equal(
            await requestAndDecide(
              withdrawer,
              kept.recordId,
              WITHDRAW,
              'DECLINED',
            ),
            'decided',
          );
          assert.deepEqual(await holds(kept.recordId), ['3']);
          assert.deepEqual(await released(kept.recordId), []);
        },
      );

      const job = await order('MK-5', '3');
      await t.test(
        'marked: an approved Withdraw releases although Revive leads back to Parts used, and only Revive holds again',
        async () => {
          assert.equal(await move(job.recordId, 'submit'), 'succeeded');
          assert.deepEqual(await holds(job.recordId), ['3']);
          assert.equal(
            await requestAndDecide(
              withdrawer,
              job.recordId,
              WITHDRAW,
              'APPROVED',
            ),
            'decided',
          );
          assert.equal(await move(job.recordId, 'withdraw'), 'succeeded');
          assert.deepEqual(await holds(job.recordId), []);
          assert.deepEqual(await released(job.recordId), [
            'Released when the record moved',
          ]);
          assert.equal(await move(job.recordId, 'revive'), 'succeeded');
          assert.deepEqual(await holds(job.recordId), ['3']);
        },
      );

      const other = await order('MK-4', '2');
      await t.test(
        'a declined Start (on toward Parts used) still releases at Requested',
        async () => {
          assert.equal(await move(other.recordId, 'submit'), 'succeeded');
          assert.deepEqual(await holds(other.recordId), ['2']);
          assert.equal(
            await requestAndDecide(starter, other.recordId, START, 'DECLINED'),
            'decided',
          );
          assert.deepEqual(await holds(other.recordId), []);
          assert.deepEqual(await released(other.recordId), [
            'Released when the approval was declined',
          ]);
        },
      );
    });
  },
);
