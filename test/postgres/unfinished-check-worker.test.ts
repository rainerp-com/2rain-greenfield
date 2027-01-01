// postgres-suite: postgres-885 (estimate 120 s)
/**
 * PUBLISH-CLEAN-1 in the real sign-in: the check of a requested review is cut
 * off in its clean-up, and the next pass of the staff worker archives what it
 * left live before it does anything for that request.
 */
import assert from 'node:assert/strict';
import test from 'node:test';
import { digest } from '../../apps/api/src/staff-protocol.js';
import { staffRequestEntry } from '../../packages/postgres-provider/src/request-context.js';
import { readVerifiedServing } from '../../packages/postgres-provider/src/serving-gateways.js';
import { verificationCleanupFault } from '../../packages/postgres-provider/src/verification-cleanup-order.js';
import { withStaffBrowser } from '../helpers/staff-browser-fixture.js';
import { ownerSession } from '../helpers/staff-preview-client.js';
import { liveSince, now } from '../helpers/verification-retry.js';

test('the staff worker archives the trial records of a check that was cut off, at its next pass', async (t) => {
  await withStaffBrowser(
    async (f) => {
      const { pool, realm, review } = f;
      assert.ok(review);
      const handle = await ownerSession(f);
      const owner = await staffRequestEntry(review.runtime, () => ({
        tenantId: realm.tenantId,
        environmentId: realm.environmentId,
        digest: digest(handle),
        foreground: false,
      })).enter({});
      const base = async () => {
        const live = await readVerifiedServing(review.runtime, owner);
        assert.ok(live);
        const { pointerId, releaseId, fence } = live;
        return { pointerId, releaseId, fence };
      };
      const drafted = await review.drafting.draftStaffPreview(
        {
          kind: 'saveStaffRole',
          role: {
            roleKey: 'kiln-hand',
            label: 'Kiln hand',
            applicationPermissions: [
              'northstar.app:permission.inventory_transaction_read',
            ],
          },
        },
        owner,
        await base(),
      );
      assert.equal(drafted.status, 'drafted', JSON.stringify(drafted));
      const { patchId } = drafted as { patchId: string };
      await review.drafting.requestStaffReview(patchId, owner, await base());
      const status = async () =>
        (
          await pool.query<{ status: string }>(
            'SELECT status FROM platform.staff_customize_review_requests WHERE patch_id=$1',
            [patchId],
          )
        ).rows[0]?.status;

      const from = await now(pool);
      await verificationCleanupFault.run(
        (archived) => {
          if (archived >= 5) throw new Error('cut off');
        },
        () => review.activations(),
      );
      const left = await liveSince(pool, from);
      assert.ok(
        left.length > 0,
        'the check that was cut off left nothing live',
      );
      assert.equal(await status(), 'REQUESTED');

      const lines: string[] = [];
      const write = process.stderr.write.bind(process.stderr);
      t.mock.method(process.stderr, 'write', (line: string | Uint8Array) => {
        lines.push(String(line));
        return write(line);
      });
      await review.activations();
      t.mock.restoreAll();
      const told = lines.find((line) =>
        line.startsWith('STAFF_UNFINISHED_CHECK_CLEARED '),
      );
      assert.ok(told, 'the worker did not look for what the check left');
      const cleared = JSON.parse(told.slice(told.indexOf('{'))) as {
        archived: number;
        left: string[];
      };
      assert.deepEqual(cleared.left, []);
      assert.equal(cleared.archived, left.length);
      assert.deepEqual(await liveSince(pool, from), []);
      assert.equal(await status(), 'PREPARED');
    },
    { drafts: true },
  );
});
