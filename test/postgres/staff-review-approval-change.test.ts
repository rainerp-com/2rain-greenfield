// postgres-suite: postgres-179 (estimate 443 s)
import '../helpers/use-orders-design.js';
import assert from 'node:assert/strict';
import test from 'node:test';
import { digest } from '../../apps/api/src/staff-protocol.js';
import type { DraftOutcome } from '../../packages/postgres-provider/src/customization-service.js';
import { staffRequestEntry } from '../../packages/postgres-provider/src/request-context.js';
import { readVerifiedServing } from '../../packages/postgres-provider/src/serving-gateways.js';
import { withStaffBrowser } from '../helpers/staff-browser-fixture.js';
import { anotherApprover } from '../helpers/staff-other-approver.js';
import { ownerSession } from '../helpers/staff-preview-client.js';

const ns = 'northstar.app:';
const orders = ns + 'entity.purchase_order';
const approveRight = ns + 'permission.purchase_order_approve_release_order';
const on = {
  kind: 'requireApproval',
  entity: orders,
  action: 'Release order',
};
const named = (roleKey: string) => ({
  ...on,
  approver: { kind: 'role', roleKey },
});
const off = { ...on, required: false };
const NOTE = {
  kind: 'addField',
  entity: ns + 'entity.location',
  field: { type: 'text', label: 'Dock note' },
  screens: 'record',
};

// APPROVAL-FORM-2, slice 1: the approval of a move goes through staff review.
// Real request, worker and decision functions on their own logins: an owner
// puts an approval on, names the role that decides and takes it off, each
// live after another person's decision. Around it, what must not get through.
test('an approval of a move is reviewed in its exact shape, and only an owner’s change takes it off', async () => {
  await withStaffBrowser(
    async (f) => {
      const review = f.review!;
      const { pool, realm } = f;
      const { tenantId, environmentId } = realm;
      const enter = (handle: string) =>
        staffRequestEntry(review.runtime, () => ({
          tenantId,
          environmentId,
          digest: digest(handle),
          foreground: false,
        })).enter({});
      const owner = await enter(await ownerSession(f));
      type Actor = typeof owner;
      const base = async (actor: Actor) => {
        const live = await readVerifiedServing(review.runtime, actor);
        assert.ok(live);
        return {
          pointerId: live.pointerId,
          releaseId: live.releaseId,
          fence: live.fence,
        };
      };
      const drafted = async (change: unknown, actor = owner) => {
        const outcome = await review.drafting.draftStaffPreview(
          change,
          actor,
          await base(actor),
        );
        assert.equal(outcome.status, 'drafted', JSON.stringify(outcome));
        return (outcome as Extract<DraftOutcome, { status: 'drafted' }>)
          .patchId;
      };
      /** Draft, ask for the review, one worker pass: what became of it. */
      const reviewed = async (change: unknown, actor = owner) => {
        const patch = await drafted(change, actor);
        await review.drafting.requestStaffReview(
          patch,
          actor,
          await base(actor),
        );
        const [outcome] = await review.prepareRequested();
        const { rows } = await pool.query<{ preparation_id: string }>(
          `SELECT preparation_id FROM platform.release_activation_preparations
            WHERE staff_review_patch_id=$1`,
          [patch],
        );
        return { patch, outcome, preparation: rows[0]?.preparation_id };
      };
      type Terms = { diff: string; candidate: string } | null;
      const terms = async (
        preparation: string,
        client: Pick<typeof pool, 'query'> = pool,
      ) =>
        (
          await client.query<{ terms: Terms }>(
            `SELECT north_star_internal.staff_release_terms($1,$2,$3,'customize') AS terms`,
            [tenantId, environmentId, preparation],
          )
        ).rows[0]!.terms;
      /** What a reviewer would be shown were the stored rows different. */
      const termsIf = async (
        preparation: string,
        sql: string,
        values: readonly unknown[],
      ) => {
        const client = await pool.connect();
        try {
          await client.query('BEGIN');
          await client.query("SET LOCAL session_replication_role = 'replica'");
          const { rowCount } = await client.query(sql, [...values]);
          assert.ok(rowCount, 'the altered row was not found');
          await client.query("SET LOCAL session_replication_role = 'origin'");
          return await terms(preparation, client);
        } finally {
          await client.query('ROLLBACK');
          client.release();
        }
      };
      const termsForChange = (
        {
          patch,
          preparation,
        }: { patch: string; preparation: string | undefined },
        change: unknown,
      ) =>
        termsIf(
          preparation!,
          `UPDATE platform.customization_patches k SET payload=c.bytes, patch_kind=$2::jsonb->>'kind', payload_digest=encode(sha256(c.bytes),'hex')
             FROM (SELECT convert_to($2::jsonb::text,'UTF8') AS bytes) c WHERE k.patch_id=$1`,
          [patch, JSON.stringify(change)],
        );
      const goLive = async (
        done: { patch: string; preparation: string | undefined },
        author = owner,
      ) => {
        const { candidate } = (await terms(done.preparation!))!;
        await review.approve(done.preparation as never, author.principalId);
        const outcomes = await review.activations();
        assert.equal(
          (await base(owner)).releaseId,
          candidate,
          'the approved change is not live: ' + JSON.stringify(outcomes),
        );
      };
      const liveApproval = async () =>
        (
          await pool.query<{ approval: Record<string, unknown> | null }>(
            `SELECT move->'approval' AS approval
               FROM jsonb_array_elements(platform.document_app($1,$2,$3)->'stateMachines') machine
              CROSS JOIN LATERAL jsonb_array_elements(machine->'transitions') move
              WHERE machine->'entity'->>'targetId'=$4 AND move->>'label'='Release order'`,
            [tenantId, environmentId, (await base(owner)).releaseId, orders],
          )
        ).rows[0]!.approval;
      /** What a reviewer is shown once the author holds no owner seat. */
      const termsUnseated = (preparation: string) =>
        termsIf(
          preparation,
          `UPDATE platform.current_policy_memberships m SET revoked_at=clock_timestamp()
             FROM platform.current_policy_roles r
            WHERE (r.tenant_id,r.environment_id,r.role_id)=(m.tenant_id,m.environment_id,m.role_id)
              AND r.role_key='staff-owner' AND m.principal_id=$1 AND m.revoked_at IS NULL`,
          [owner.principalId],
        );

      // Refused by the worker: a change the form would not have built. Values
      // the asker enters are told to no reviewer.
      const fields = [ns + 'field.purchase_order_supplier_reference'];
      const collecting = await reviewed({ ...on, argumentFields: fields });
      assert.deepEqual(
        [collecting.outcome?.code, collecting.preparation],
        ['KIND_NOT_ADMITTED', undefined],
        'an approval that also collects values was prepared for review',
      );

      // On, by the owner: no storage, and the reviewer reads the sentence.
      const put = await reviewed({ ...on, requesterMayDecide: true });
      assert.equal(
        put.outcome?.status,
        'PREPARED',
        JSON.stringify(put.outcome),
      );
      assert.match(
        (await terms(put.preparation!))!.diff,
        /"Release order": now needs an approval, decided by anyone who may "purchase order approve release order"/u,
      );
      const { rows: stored } = await pool.query(
        `SELECT p.transition_plan_digest IS NULL AS unplanned, NOT EXISTS (
            SELECT FROM north_star_internal.module_storage_generations g WHERE g.preparation_id=p.preparation_id) AS unstaged
           FROM platform.release_activation_preparations p WHERE p.preparation_id=$1`,
        [put.preparation],
      );
      assert.deepEqual(stored, [{ unplanned: true, unstaged: true }]);

      // The database asks again, whatever the worker let through.
      for (const other of [
        NOTE,
        { kind: 'declarePermissionLimit' },
        { kind: 'changeSet', patches: [on] },
      ])
        assert.equal(
          await termsForChange(put, other),
          null,
          'a change without storage that is not on the list is reviewable: ' +
            JSON.stringify(other),
        );
      for (const extra of [
        { ...on, argumentFields: fields },
        { ...on, whileIn: ['Draft'] },
        { kind: on.kind, entity: on.entity, changes: true, whileIn: ['Draft'] },
        { ...on, action: null },
      ])
        assert.equal(
          await termsForChange(put, extra),
          null,
          'an approval with more than the reviewer is told is reviewable: ' +
            JSON.stringify(extra),
        );
      assert.ok(await termsForChange(put, on), 'the exact shape is reviewable');

      // Putting it on only limits people, so it asks for no owner seat.
      assert.ok(await termsUnseated(put.preparation!), 'on needs an owner');

      // The two-person rule. Alone, the owner may approve their own design as
      // any other; beside a second approver they may not, and that one may.
      const own = () =>
        pool.query<{ item: { ownApproval?: { reason: string } } }>(
          `SELECT north_star_internal.staff_release_target($1,$2,$3,NULL,'customize','approve',$4) AS item`,
          [tenantId, environmentId, owner.principalId, put.preparation],
        );
      assert.equal(
        (await own()).rows[0]!.item.ownApproval?.reason,
        'sole-owner',
      );
      await anotherApprover(pool, { tenantId, environmentId });
      await assert.rejects(
        own(),
        /separate approver/u,
        'the author may approve their own approval change beside a second approver',
      );
      await goLive(put);
      const approval = await liveApproval();
      assert.equal(approval?.requesterMayDecide, true);
      assert.equal(approval?.approver, undefined);

      // A change the engine itself refuses never becomes a draft.
      const again = await review.drafting.draftStaffPreview(
        on,
        owner,
        await base(owner),
      );
      assert.notEqual(again.status, 'drafted', 'a live approval was loosened');

      // The role that decides: composed with the new right, then named.
      await goLive(
        await reviewed({
          kind: 'saveStaffRole',
          role: {
            roleKey: 'order-desk',
            label: 'Order desk',
            applicationPermissions: [
              approveRight,
              ns + 'permission.purchase_order_read',
            ],
          },
        }),
      );
      const naming = { ...named('order-desk'), requesterMayDecide: true };
      const name = await reviewed(naming);
      assert.equal(
        name.outcome?.status,
        'PREPARED',
        JSON.stringify(name.outcome),
      );
      assert.match(
        (await terms(name.preparation!))!.diff,
        /the staff role "Order desk"/u,
      );
      assert.equal(
        await termsUnseated(name.preparation!),
        null,
        'a change naming an approver is reviewable after its author lost the owner seat',
      );
      await goLive(name);
      assert.deepEqual((await liveApproval())?.approver, {
        kind: 'role',
        roleKey: 'order-desk',
      });

      // Off: shown while its author holds the owner seat, and not after.
      const take = await reviewed(off);
      assert.equal(take.outcome?.status, 'PREPARED');
      assert.match(
        (await terms(take.preparation!))!.diff,
        /"Release order": no longer needs an approval/u,
      );
      assert.equal(
        await termsUnseated(take.preparation!),
        null,
        'a change taking an approval off is reviewable after its author lost the owner seat',
      );
      await goLive(take);
      assert.equal(await liveApproval(), null, 'the move still needs approval');
    },
    { drafts: true },
  );
});
