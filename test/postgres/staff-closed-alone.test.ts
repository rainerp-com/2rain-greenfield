// postgres-suite: postgres-873 (estimate 150 s)
/**
 * READ-CHANGE-MUST: a part of a change that waits for a review of its own is
 * closed in the real sign-in when it comes alone, as it is in a set: also of the
 * one kind that is open there with nothing opened. Sent as a page would send it,
 * and answered by the worker before anything is prepared.
 */
import assert from 'node:assert/strict';
import test from 'node:test';

import { recordStaffKinds } from '../../apps/api/src/staff-open-kinds.js';
import { digest } from '../../apps/api/src/staff-protocol.js';
import { staffRequestEntry } from '../../packages/postgres-provider/src/request-context.js';
import { readVerifiedServing } from '../../packages/postgres-provider/src/serving-gateways.js';
import { withStaffBrowser } from '../helpers/staff-browser-fixture.js';
import { ownerSession } from '../helpers/staff-preview-client.js';

const ZORBLE = 'northstar.app:entity.custom_zorble';

test('what is closed in the real sign-in is closed alone', async (t) => {
  await withStaffBrowser(
    async (f) => {
      const review = f.review!;
      const { pool, realm } = f;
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
        return {
          pointerId: live.pointerId,
          releaseId: live.releaseId,
          fence: live.fence,
        };
      };
      const send = async (change: unknown) => {
        const drafted = await review.drafting.draftStaffPreview(
          change,
          owner,
          await base(),
        );
        assert.equal(drafted.status, 'drafted', JSON.stringify(drafted));
        const patch = (drafted as { patchId: string }).patchId;
        await review.drafting.requestStaffReview(patch, owner, await base());
        const [outcome] = await review.prepareRequested();
        return { patch, outcome };
      };
      const open = (opened: boolean) =>
        recordStaffKinds(pool, realm, opened, {
          kinds: ['addRecordType'],
          ruling: 'a test opens a type to stand on',
        });
      await open(true);
      const made = await send({
        kind: 'addRecordType',
        label: 'Zorble',
        companyOwnership: 'entityOwned',
        fields: [{ label: 'Name', type: 'text', required: true }],
      });
      assert.equal(made.outcome?.status, 'PREPARED', JSON.stringify(made));
      const { rows } = await pool.query<{ id: string }>(
        `SELECT preparation_id AS id FROM platform.release_activation_preparations
          WHERE staff_review_patch_id = $1`,
        [made.patch],
      );
      await review.approve(rows[0]!.id as never, owner.principalId);
      await review.activations();
      await open(false);

      const box = (label: string, more: object = {}) => ({
        kind: 'addField',
        entity: ZORBLE,
        field: { label, type: 'text', ...more },
      });
      const MUST = { required: true, olderRecords: 'whenEdited' };
      for (const [name, change] of [
        ['alone', box('Colour', MUST)],
        [
          'in a set',
          { kind: 'changeSet', patches: [box('Shade', MUST), box('Word')] },
        ],
      ] as const)
        await t.test(name, async () => {
          const { outcome } = await send(change);
          assert.equal(
            (outcome as { code?: string } | undefined)?.code,
            'KIND_NOT_ADMITTED',
            `a part that is closed went through: ${JSON.stringify(outcome)}`,
          );
        });
      await t.test('a plain box goes on as before', async () => {
        const { outcome } = await send(box('Plain'));
        assert.equal(outcome?.status, 'PREPARED', JSON.stringify(outcome));
      });
    },
    { drafts: true },
  );
});
