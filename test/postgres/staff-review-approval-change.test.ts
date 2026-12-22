// postgres-suite: postgres-189 (estimate 150 s)
import assert from 'node:assert/strict';
import { randomBytes, randomUUID } from 'node:crypto';
import test from 'node:test';
import { digest } from '../../apps/api/src/staff-protocol.js';
import type { DraftOutcome } from '../../packages/postgres-provider/src/customization-service.js';
import { staffRequestEntry } from '../../packages/postgres-provider/src/request-context.js';
import { readVerifiedServing } from '../../packages/postgres-provider/src/serving-gateways.js';
import { withStaffBrowser } from '../helpers/staff-browser-fixture.js';
import { anotherApprover } from '../helpers/staff-other-approver.js';
import { ownerSession, sessionFor } from '../helpers/staff-preview-client.js';

const ns = 'northstar.app:';
const draftRecord = ns + 'entity.bookkeeping_draft';
const approveRight = ns + 'permission.bookkeeping_draft_approve_mark_ready';
const on = {
  kind: 'requireApproval',
  entity: draftRecord,
  action: 'Mark ready',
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
        { patch, preparation }: { patch: string; preparation: string | undefined },
        change: unknown,
      ) =>
        termsIf(
          preparation!,
          `UPDATE platform.customization_patches SET payload=convert_to($2::jsonb::text,'UTF8') WHERE patch_id=$1`,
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
              WHERE machine->'entity'->>'targetId'=$4 AND move->>'label'='Mark ready'`,
            [
              tenantId,
              environmentId,
              (await base(owner)).releaseId,
              draftRecord,
            ],
          )
        ).rows[0]!.approval;
      const withdraw = async (patch: string, actor = owner) =>
        assert.equal(
          await review.drafting.withdrawStaffReview(patch, actor),
          true,
        );

      // Another person who may write designs but holds no owner seat. No
      // staff path gives that today; the rule must hold if one ever does.
      const writerId = randomUUID();
      const writerRole = randomUUID();
      await pool.query(
        "INSERT INTO platform.staff_accounts(tenant_id,environment_id,principal_id,user_handle,display_name,recovery_contact,status) VALUES($1,$2,$3,$4,'Design writer','attended','active')",
        [tenantId, environmentId, writerId, randomBytes(32)],
      );
      await pool.query(
        `INSERT INTO platform.current_policy_roles(tenant_id,environment_id,role_id,role_key) VALUES($1,$2,$3,$4)`,
        [tenantId, environmentId, writerRole, 'design-writer-' + writerRole],
      );
      await pool.query(
        `INSERT INTO platform.current_policy_permission_grants(tenant_id,environment_id,role_id,permission_id,resource_id)
         VALUES($1,$2,$3,'northstar.runtime:permission.customize_author','northstar.runtime:customization.application')`,
        [tenantId, environmentId, writerRole],
      );
      await pool.query(
        `INSERT INTO platform.current_policy_memberships(tenant_id,environment_id,role_id,membership_id,principal_id)
         VALUES($1,$2,$3,gen_random_uuid(),$4)`,
        [tenantId, environmentId, writerRole, writerId],
      );
      const writer = await enter(await sessionFor(f, writerId));

      // Refused by the worker: a change the form would not have built. Values
      // the asker enters are told to no reviewer.
      const fields = [ns + 'field.bookkeeping_draft_memo'];
      const collecting = await reviewed({ ...on, argumentFields: fields });
      assert.deepEqual(
        [collecting.outcome?.code, collecting.preparation],
        ['KIND_NOT_ADMITTED', undefined],
        'an approval that also collects values was prepared for review',
      );

      // On, by a permitted author who is no owner: it only limits people.
      const theirs = await reviewed(on, writer);
      assert.equal(theirs.outcome?.status, 'PREPARED', 'the approval change');
      assert.ok(await terms(theirs.preparation!), 'on needs no owner seat');
      await withdraw(theirs.patch, writer);

      // On, by the owner: no storage, and the reviewer reads the sentence.
      const put = await reviewed({ ...on, requesterMayDecide: true });
      assert.equal(
        put.outcome?.status,
        'PREPARED',
        JSON.stringify(put.outcome),
      );
      assert.match(
        (await terms(put.preparation!))!.diff,
        /"Mark ready": now needs an approval, decided by anyone who may "Approve Mark ready"/u,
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
        {},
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
      assert.equal(again.status, 'refused', 'a live approval was loosened');

      // The role that decides: composed with the new right, then named.
      await goLive(
        await reviewed({
          kind: 'saveStaffRole',
          role: {
            roleKey: 'ledger-desk',
            label: 'Ledger desk',
            applicationPermissions: [
              approveRight,
              ns + 'permission.bookkeeping_draft_read',
            ],
          },
        }),
      );
      const naming = { ...named('ledger-desk'), requesterMayDecide: true };
      const unowned = await reviewed(naming, writer);
      assert.equal(unowned.outcome?.status, 'PREPARED');
      assert.equal(
        await terms(unowned.preparation!),
        null,
        'an approver named by someone who is no owner is reviewable',
      );
      await withdraw(unowned.patch, writer);
      const name = await reviewed({ ...naming });
      // The same bytes on the same release are the writer's saved change.
      assert.equal(
        name.outcome?.status,
        'PREPARED',
        JSON.stringify(name.outcome),
      );
      assert.match(
        (await terms(name.preparation!))!.diff,
        /the staff role "Ledger desk"/u,
      );
      await goLive(name);
      assert.deepEqual((await liveApproval())?.approver, {
        kind: 'role',
        roleKey: 'ledger-desk',
      });

      // Off: shown while its author holds the owner seat, and not after.
      const take = await reviewed(off);
      assert.equal(take.outcome?.status, 'PREPARED');
      assert.match(
        (await terms(take.preparation!))!.diff,
        /"Mark ready": no longer needs an approval/u,
      );
      assert.equal(
        await termsIf(
          take.preparation!,
          `UPDATE platform.current_policy_memberships m SET revoked_at=clock_timestamp()
             FROM platform.current_policy_roles r
            WHERE (r.tenant_id,r.environment_id,r.role_id)=(m.tenant_id,m.environment_id,m.role_id)
              AND r.role_key='staff-owner' AND m.principal_id=$1 AND m.revoked_at IS NULL`,
          [owner.principalId],
        ),
        null,
        'a change taking an approval off is reviewable after its author lost the owner seat',
      );
      await goLive(take);
      assert.equal(await liveApproval(), null, 'the move still needs approval');
    },
    { drafts: true },
  );
});
