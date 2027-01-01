// postgres-suite: postgres-966 (estimate 120 s)
/** READ-CHANGE-MUST: a single added box with "older records may lack it", sent for review in the real sign-in with nothing opened. */
import assert from 'node:assert/strict';
import test from 'node:test';
import { recordStaffKinds } from '../../apps/api/src/staff-open-kinds.js';
import { digest } from '../../apps/api/src/staff-protocol.js';
import { staffRequestEntry } from '../../packages/postgres-provider/src/request-context.js';
import { readVerifiedServing } from '../../packages/postgres-provider/src/serving-gateways.js';
import { withStaffBrowser } from '../helpers/staff-browser-fixture.js';
import { ownerSession } from '../helpers/staff-preview-client.js';

const ZORBLE = 'northstar.app:entity.custom_zorble';
test(
  'the word is closed in the real sign-in',
  { timeout: 900_000 },
  async (t) => {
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
        const live = async (patch: string) => {
          const { rows } = await pool.query(
            `SELECT preparation_id AS id FROM platform.release_activation_preparations WHERE staff_review_patch_id=$1`,
            [patch],
          );
          await review.approve(rows[0]!.id as never, owner.principalId);
          return review.activations();
        };
        const open = (opened: boolean) =>
          recordStaffKinds(pool, realm, opened, {
            kinds: ['addRecordType'],
            ruling: 'test ruling: a type to stand on',
          });
        await open(true);
        const made = await send({
          kind: 'changeSet',
          patches: [
            {
              kind: 'addRecordType',
              label: 'Zorble',
              companyOwnership: 'entityOwned',
              fields: [{ label: 'Name', type: 'text', required: true }],
            },
            {
              kind: 'addRecordType',
              label: 'Shelf',
              companyOwnership: 'entityOwned',
              fields: [{ label: 'Name', type: 'text', required: true }],
            },
          ],
        });
        assert.equal(made.outcome?.status, 'PREPARED', JSON.stringify(made));
        await live(made.patch);
        await open(false);
        const box = {
          kind: 'addField',
          entity: ZORBLE,
          field: {
            label: 'Colour',
            type: 'text',
            required: true,
            olderRecords: 'whenEdited',
          },
        };
        await t.test('alone', async () => {
          const alone = await send(box);
          console.log('# ALONE', JSON.stringify(alone.outcome));
          if (alone.outcome?.status === 'PREPARED') {
            console.log(
              '# GO-LIVE',
              JSON.stringify(await live(alone.patch)).slice(0, 300),
            );
            const { rows } = await pool.query(
              `SELECT one->>'fieldId' f, one->>'olderMayLack' m FROM platform.active_release_pointers p JOIN platform.tenant_releases r USING (tenant_id, environment_id, release_id) JOIN platform.app_package_revisions v ON (v.tenant_id, v.revision_id)=(r.tenant_id, r.app_package_revision_id) CROSS JOIN LATERAL jsonb_array_elements(convert_from(v.desired_state,'UTF8')::jsonb->'fields') one WHERE one ? 'olderMayLack'`,
            );
            console.log('# LIVE MARKS', JSON.stringify(rows));
          }
          assert.equal(
            (alone.outcome as { code?: string } | undefined)?.code,
            'KIND_NOT_ADMITTED',
            'a part that is closed went through both walls',
          );
        });
        await t.test('in a set', async () => {
          const set = await send({
            kind: 'changeSet',
            patches: [
              { ...box, field: { ...box.field, label: 'Shade' } },
              { ...box, field: { label: 'Word', type: 'text' } },
            ],
          });
          console.log('# SET', JSON.stringify(set.outcome));
          assert.equal(
            (set.outcome as { code?: string } | undefined)?.code,
            'KIND_NOT_ADMITTED',
          );
        });
      },
      { drafts: true },
    );
  },
);
