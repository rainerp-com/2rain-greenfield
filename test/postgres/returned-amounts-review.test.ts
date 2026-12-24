// postgres-suite: postgres-283 (estimate 150 s)
/**
 * BATCH-265 (EXT-FIELDS-1, B2) on PostgreSQL, in the real sign-in: a change
 * drafted while its field was new, and sent for review after that field was
 * live in CAD and taken away again, is refused by the staff worker when it
 * prepares the review, before any storage is staged.
 */
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';

import { readVerifiedServing } from '../../packages/postgres-provider/src/serving-gateways.js';
import { OWN_RATE_FIELD } from '../helpers/customer-rate-fixture.js';
import { withStaffBrowser } from '../helpers/staff-browser-fixture.js';
import { planningSession } from '../helpers/staff-planning-session.js';

const rate = (code: string) => ({
  ...OWN_RATE_FIELD,
  field: { ...OWN_RATE_FIELD.field, currency: { kind: 'fixed', code } },
});

test('a review of a field whose amounts were typed in another currency is not prepared', async () => {
  await withStaffBrowser(
    async (f) => {
      const { pool, review, actor: owner } = await planningSession(f);
      const base = async () => {
        const live = await readVerifiedServing(review.runtime, owner);
        assert.ok(live);
        return {
          pointerId: live.pointerId,
          releaseId: live.releaseId,
          fence: live.fence,
        };
      };
      const drafted = async (code: string) => {
        const draft = await review.drafting.draftStaffPreview(
          rate(code),
          owner,
          await base(),
        );
        assert.ok(draft.status === 'drafted', JSON.stringify(draft));
        return draft.patchId;
      };
      const before = await base();
      const usd = await drafted('USD');
      const cad = await drafted('CAD');
      const { preparationId } = await review.prepare(cad, owner, before);
      await review.approve(preparationId as never, owner.principalId);
      await review.activations();
      const live = await base();
      assert.notEqual(live.releaseId, before.releaseId, 'CAD is not live');

      // A signed-in owner cannot go back a version yet (Q13), so what going
      // back leaves is written by hand: the earlier release live again, at the
      // next fence, by a swap that was verified.
      const fence = live.fence + 1;
      const client = await pool.connect();
      try {
        await client.query('BEGIN');
        await client.query("SET LOCAL session_replication_role='replica'");
        const attempt = randomUUID();
        for (const [table, id] of [
          ['release_activation_swap_receipts', 'swap_receipt_id'],
          [
            'release_activation_verification_receipts',
            'verification_receipt_id',
          ],
        ] as const)
          assert.equal(
            (
              await client.query(
                `INSERT INTO platform.${table}
                 SELECT (jsonb_populate_record(row,jsonb_build_object('${id}',gen_random_uuid(),'activation_attempt_id',$1::uuid,'fence',$2::bigint))).*
                   FROM platform.${table} row
                  WHERE pointer_id=$3 AND activated_release_id=$4 AND fence=$5`,
                [
                  attempt,
                  fence,
                  before.pointerId,
                  before.releaseId,
                  before.fence,
                ],
              )
            ).rowCount,
            1,
          );
        await client.query(
          'UPDATE platform.active_release_pointers SET release_id=$1, fence=$2 WHERE pointer_id=$3',
          [before.releaseId, fence, before.pointerId],
        );
        await client.query('COMMIT');
      } finally {
        client.release();
      }
      assert.deepEqual(await base(), { ...before, fence });
      await review.drafting.requestStaffReview(usd, owner, {
        ...before,
        fence,
      });
      assert.deepEqual(
        (await review.prepareRequested()).map((outcome) =>
          outcome.status === 'REFUSED' ? outcome.code : outcome.status,
        ),
        ['STALE'],
        'a review was prepared that brings CAD amounts back as USD',
      );
      assert.equal(
        (
          await pool.query(
            `SELECT FROM platform.staff_customize_review_requests
              WHERE patch_id=$1 AND generation_id IS NOT NULL`,
            [usd],
          )
        ).rowCount,
        0,
        'storage was staged for it',
      );
    },
    { drafts: true },
  );
});
