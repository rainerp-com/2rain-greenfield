// postgres-suite: postgres-commercial
import assert from 'node:assert/strict';
import test from 'node:test';
import { csrf, digest } from '../../apps/api/src/staff-protocol.js';
import { itemFlowsOf } from '../../packages/canonical-model/src/item-flow.js';
import { staffRequestEntry } from '../../packages/postgres-provider/src/request-context.js';
import { readVerifiedServing } from '../../packages/postgres-provider/src/serving-gateways.js';
import { withStaffBrowser } from '../helpers/staff-browser-fixture.js';
import {
  grantPreview,
  previewPaths,
} from '../helpers/staff-builder-preview.js';
import {
  ownerSession,
  transport,
  field,
} from '../helpers/staff-preview-client.js';

test('an owner publishes independent supply and demand plans through signed-in decisions', async () => {
  await withStaffBrowser(
    async (f) => {
      const { pool, review, realm } = f;
      assert.ok(review);
      const handle = await ownerSession(f);
      await grantPreview(f);
      const visit = transport(f, handle);
      const { builder } = previewPaths(f);
      const { tenantId, environmentId } = realm;
      const actor = await staffRequestEntry(review.runtime, () => ({
        tenantId,
        environmentId,
        digest: digest(handle),
        foreground: false,
      })).enter({});
      const active = async () => {
        const serving = await readVerifiedServing(review.runtime, actor);
        assert.ok(serving);
        const revision = await pool.query(
          `SELECT convert_from(v.desired_state,'UTF8')::jsonb AS definition
       FROM platform.tenant_releases r
       JOIN platform.app_package_revisions v ON (v.tenant_id,v.revision_id)=(r.tenant_id,r.app_package_revision_id)
       WHERE r.tenant_id=$1 AND r.environment_id=$2 AND r.release_id=$3`,
          [tenantId, environmentId, serving.releaseId],
        );
        assert.equal(revision.rowCount, 1);
        return {
          release: serving.releaseId,
          flows: itemFlowsOf(revision.rows[0].definition),
        };
      };
      const first = await active();
      assert.deepEqual(first.flows, []);
      const expected = [];
      for (const [direction, label, local, item, quantity] of [
        [
          'supply',
          'Incoming requests',
          'custom_incoming_requests',
          'Material',
          'Expected',
        ],
        [
          'demand',
          'Outgoing requests',
          'custom_outgoing_requests',
          'Product',
          'Requested',
        ],
      ] as const) {
        const before = await active();
        const opened = await visit(builder);
        const form = new URLSearchParams({
          _csrf: csrf(handle),
          previewBase: field(opened.html, 'previewBase'),
          previewLabel: label,
          previewLink: 'northstar.app:entity.item',
          previewLinkLabel: item,
          previewLines: 'Entries',
          previewValue: quantity,
          previewType: 'number',
        });
        const available = await visit(builder, form);
        assert.equal(available.status, 200);
        assert.ok(
          available.html.includes('value="' + direction + '"'),
          'planning direction missing from the form',
        );
        form.set('previewStock', direction);
        const proposal = await visit(builder, form);
        assert.equal(
          proposal.status,
          200,
          'no planning preview for ' + direction,
        );
        assert.ok(proposal.html.includes('while this record is Open'));
        form.set('previewSave', field(proposal.html, 'previewSave'));
        const switched = async (step: string) => {
          const changed = new URLSearchParams(form);
          changed.set(
            'previewStock',
            direction === 'supply' ? 'demand' : 'supply',
          );
          assert.equal(
            (await visit(builder, changed)).status,
            409,
            step + ' silently reversed the stock plan',
          );
        };
        await switched('save');
        const saved = await visit(builder, form);
        assert.equal(saved.status, 200, 'could not save ' + direction);
        form.delete('previewSave');
        const token = field(saved.html, 'previewReview');
        form.set('previewReview', token);
        await switched('submit');
        const sent = await visit(builder, form);
        assert.equal(sent.status, 200, 'could not submit ' + direction);
        assert.match(sent.html, /Sent for review/u);
        assert.deepEqual(
          await active(),
          before,
          'submission changed live stock planning',
        );
        const patchId = token.split('.')[0]!;
        const pending = await pool.query(
          `SELECT north_star_internal.staff_release_terms(tenant_id,environment_id,preparation_id,'customize') AS terms
       FROM platform.release_activation_preparations
       WHERE tenant_id=$1 AND environment_id=$2 AND staff_review_patch_id=$3`,
          [tenantId, environmentId, patchId],
        );
        assert.equal(pending.rowCount, 1);
        const terms = pending.rows[0].terms;
        assert.equal(terms.patches.length, 1);
        assert.equal(
          terms.patches[0].change.patches.at(-1).direction,
          direction,
        );
        const decision = await review.approve(
          terms.preparation,
          actor.principalId,
        );
        assert.notEqual(decision.approver, actor.principalId);
        assert.equal((await review.activate(patchId)).status, 'activated');
        const current = await active();
        assert.equal(current.release, terms.candidate);
        expected.push({
          direction,
          item:
            'northstar.app:relation.' + local + '_lines_' + item.toLowerCase(),
          quantity:
            'northstar.app:field.' + local + '_lines_' + quantity.toLowerCase(),
          states: ['northstar.app:state.' + local + '_open'],
        });
        assert.deepEqual(
          current.flows
            .map((flow) => ({
              direction: flow.direction,
              item: flow.itemRelationId,
              quantity: flow.quantityFieldId,
              states: flow.states,
            }))
            .sort((a, b) => b.direction.localeCompare(a.direction)),
          expected,
          'the live release lost a planning choice',
        );
      }
    },
    { drafts: true },
  );
});
