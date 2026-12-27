// postgres-suite: postgres-549 (estimate 240 s)
/**
 * WRITTEN-AT-APPLY-1, the migration, where people signed: what an approval
 * named before it is taken from the change as it stands, and only if that is
 * what they signed.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import { digest } from '../../apps/api/src/staff-protocol.js';
import { migrate } from '../../packages/postgres-provider/src/composed-application-runtime.js';
import { staffRequestEntry } from '../../packages/postgres-provider/src/request-context.js';
import { readVerifiedServing } from '../../packages/postgres-provider/src/serving-gateways.js';
import { beforeApprovedChanges } from '../helpers/before-approved-changes.js';
import { withStaffBrowser } from '../helpers/staff-browser-fixture.js';
import { ownerSession } from '../helpers/staff-preview-client.js';

const field = (label: string): unknown => ({
  kind: 'addField',
  entity: 'northstar.app:entity.location',
  field: { type: 'text', label },
  screens: 'record',
});

test('a change people signed before the migration goes on when it is what they signed, and waits when it is not', async () => {
  await withStaffBrowser(
    async (f) => {
      const review = f.review;
      assert.ok(review);
      const { tenantId, environmentId } = f.realm;
      const handle = await ownerSession(f);
      const owner = await staffRequestEntry(review.runtime, () => ({
        tenantId,
        environmentId,
        digest: digest(handle),
        foreground: false,
      })).enter({});
      const live = async () => {
        const serving = await readVerifiedServing(review.runtime, owner);
        assert.ok(serving);
        const { pointerId, releaseId, fence } = serving;
        return { pointerId, releaseId, fence };
      };
      const save = async (label: string) =>
        review.drafting.draftStaffPreview(field(label), owner, await live());
      const published: string[] = [];
      for (const label of ['Dock note', 'Yard note']) {
        const saved = await save(label);
        assert.ok(saved.status === 'drafted', JSON.stringify(saved));
        await review.drafting.requestStaffReview(
          saved.patchId,
          owner,
          await live(),
        );
        assert.deepEqual(
          (await review.prepareRequested()).map(({ status }) => status),
          ['PREPARED'],
        );
        const { rows } = await f.pool.query<{ preparation_id: string }>(
          'SELECT preparation_id FROM platform.staff_customize_review_requests WHERE patch_id=$1',
          [saved.patchId],
        );
        await review.approve(
          rows[0]!.preparation_id as never,
          owner.principalId,
        );
        assert.deepEqual(
          (await review.activations()).map(({ status }) => status),
          ['SWAPPED_VERIFIED'],
        );
        published.push(saved.patchId);
      }
      const approvals = async () =>
        (
          await f.pool.query<{
            patch: string;
            named: string[] | null;
            waits: boolean;
          }>(
            `SELECT p.staff_review_patch_id::text AS patch, a.customization_reconciliation_required AS waits,
                    CASE WHEN a.approved_changes IS NOT NULL THEN
                      array(SELECT jsonb_array_elements(a.approved_changes)->>'patch') END AS named
               FROM platform.release_approvals a
               JOIN platform.release_activation_preparations p USING (tenant_id, environment_id, preparation_id)
              WHERE p.staff_review_patch_id IS NOT NULL ORDER BY a.decided_at`,
          )
        ).rows;
      const named = published.map((patch) => ({
        patch,
        named: [patch],
        waits: false,
      }));
      assert.deepEqual(await approvals(), named);

      // As the migration finds them: the terms people signed say the same.
      await beforeApprovedChanges(f.pool);
      await migrate(f.pool, 'db/migrations');
      assert.deepEqual(await approvals(), named);
      const saved = await save('Gate note');
      assert.equal(saved.status, 'drafted', JSON.stringify(saved));

      // A change altered with its digest before the migration ran: what they
      // signed says otherwise, so it is not taken over.
      await beforeApprovedChanges(f.pool);
      const client = await f.pool.connect();
      try {
        await client.query('BEGIN');
        await client.query("SET LOCAL session_replication_role = 'replica'");
        const { rowCount } = await client.query(
          `UPDATE platform.customization_patches p SET payload = c.bytes, payload_digest = encode(sha256(c.bytes),'hex')
             FROM (SELECT convert_to(replace(convert_from(payload,'UTF8'),'Dock note','Date note'),'UTF8') AS bytes
                     FROM platform.customization_patches WHERE patch_id = $1) c
            WHERE p.patch_id = $1`,
          [published[0]],
        );
        assert.equal(rowCount, 1);
        await client.query('COMMIT');
      } finally {
        client.release();
      }
      await migrate(f.pool, 'db/migrations');
      assert.deepEqual(
        await approvals(),
        [{ patch: published[0], named: null, waits: true }, named[1]],
        'an altered change was taken for the one people signed',
      );
      await assert.rejects(save('Shed note'), /requires reconciliation/u);
    },
    { drafts: true },
  );
});
