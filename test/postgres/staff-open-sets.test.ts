// postgres-suite: postgres-302 (estimate 420 s)
import assert from 'node:assert/strict';
import { randomBytes, randomUUID } from 'node:crypto';
import test from 'node:test';
import {
  recordStaffKinds,
  staffKindsRequest,
} from '../../apps/api/src/staff-open-kinds.js';
import { digest } from '../../apps/api/src/staff-protocol.js';
import type { DraftOutcome } from '../../packages/postgres-provider/src/customization-service.js';
import { staffRequestEntry } from '../../packages/postgres-provider/src/request-context.js';
import { readVerifiedServing } from '../../packages/postgres-provider/src/serving-gateways.js';
import { fillMember } from '../helpers/bom-fill-fixture.js';
import { docgenTypes, raiseRepairOrder } from '../helpers/docgen-fixture.js';
import { fillHostPatches } from '../helpers/line-fill-fixture.js';
import { hostChange, lineStockMember } from '../helpers/line-stock-fixture.js';
import { withStaffBrowser } from '../helpers/staff-browser-fixture.js';
import { anotherApprover } from '../helpers/staff-other-approver.js';
import { ownerSession, sessionFor } from '../helpers/staff-preview-client.js';

const ns = 'northstar.app:';
type Member = { kind: string; patches?: Member[] };
const flat = (value: unknown): Member[] =>
  Array.isArray(value)
    ? value.flatMap(flat)
    : ((value as Member).patches ?? [value as Member]).flatMap((member) =>
        member.patches ? flat(member) : [member],
      );
const set = (...parts: unknown[]) => ({
  kind: 'changeSet',
  patches: parts.flatMap(flat),
});
const VAN = { label: 'Van order' };
/** Three sets no ready form writes; each holds a kind with server-made IDs. */
const SETS = {
  'a button that raises a record': set(docgenTypes(), raiseRepairOrder()),
  'lines filled from a pattern': set(
    fillHostPatches(false, {}, []),
    fillMember(),
  ),
  'lines that take stock': set(hostChange(VAN), lineStockMember(VAN)),
};
const NOTE = {
  kind: 'addField',
  entity: ns + 'entity.location',
  field: { type: 'text', label: 'Dock note' },
};
const OFF = {
  kind: 'requireApproval',
  entity: ns + 'entity.purchase_order',
  action: 'Release order',
  required: false,
};

// SIGNIN-KINDS-1 (S2): a set no ready form writes is prepared only when every
// kind in it is open for this customer, and then exactly as it was drafted.
test('a set of opened kinds is prepared as drafted and goes live after a second person’s yes', async () => {
  await withStaffBrowser(
    async (f) => {
      const review = f.review!;
      const { pool, realm } = f;
      const { tenantId, environmentId } = realm;
      const scope = [tenantId, environmentId];
      const enter = (handle: string) =>
        staffRequestEntry(review.runtime, () => ({
          tenantId,
          environmentId,
          digest: digest(handle),
          foreground: false,
        })).enter({});
      const owner = await enter(await ownerSession(f));
      const base = async () => {
        const live = await readVerifiedServing(review.runtime, owner);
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
          await base(),
        );
        assert.equal(outcome.status, 'drafted', JSON.stringify(outcome));
        return outcome as Extract<DraftOutcome, { status: 'drafted' }>;
      };
      const sent = async (patch: string, actor = owner) => {
        await review.drafting.requestStaffReview(patch, actor, await base());
        const [outcome] = await review.prepareRequested();
        return outcome;
      };
      const staged = async (patch: string) =>
        (
          await pool.query<{ generation_id: string | null }>(
            `SELECT generation_id FROM platform.staff_customize_review_requests
              WHERE patch_id=$1 ORDER BY requested_at DESC LIMIT 1`,
            [patch],
          )
        ).rows[0]!.generation_id;
      const change = (opened: boolean, kinds: readonly string[]) =>
        recordStaffKinds(
          pool,
          realm,
          opened,
          staffKindsRequest(opened ? 'open-kinds' : 'close-kinds', [
            '--ruling',
            'test ruling: Q2 and Q3',
            ...kinds,
          ]),
        );

      // 1. Closed, as before: the press is taken and the worker refuses it.
      const [[firstName, first], ...others] = Object.entries(SETS) as [
        [string, ReturnType<typeof set>],
        ...[string, ReturnType<typeof set>][],
      ];
      const saved = await drafted(first);
      const refused = async (patch: string, why: string, actor = owner) => {
        assert.equal(
          (await sent(patch, actor))?.code,
          'KIND_NOT_ADMITTED',
          why,
        );
        assert.equal(await staged(patch), null, 'storage was staged: ' + why);
      };
      await refused(saved.patchId, 'nothing is open: ' + firstName);

      // 2. One closed member closes the set.
      const kinds = [
        ...new Set(
          Object.values(SETS).flatMap(({ patches }) =>
            patches.map(({ kind }) => kind),
          ),
        ),
        'addField',
        'requireApproval',
      ];
      await change(true, kinds);
      await change(false, ['declareDocumentGeneration']);
      await refused(saved.patchId, 'one member is closed: ' + firstName);

      // 3. Open: prepared as drafted; the sole owner may approve alone, and
      // beside a second approver that one does. It goes live.
      await change(true, ['declareDocumentGeneration']);
      const ready = await sent(saved.patchId);
      assert.equal(
        ready?.status,
        'PREPARED',
        firstName + ': ' + JSON.stringify(ready),
      );
      const preparation = (
        await pool.query<{ id: string }>(
          `SELECT preparation_id AS id FROM platform.release_activation_preparations WHERE staff_review_patch_id=$1`,
          [saved.patchId],
        )
      ).rows[0]!.id;
      const asOwner = () =>
        pool.query<{ item: { ownApproval?: { reason: string } } }>(
          `SELECT north_star_internal.staff_release_target($1,$2,$3,NULL,'customize','approve',$4) AS item`,
          [...scope, owner.principalId, preparation],
        );
      assert.equal(
        (await asOwner()).rows[0]!.item.ownApproval?.reason,
        'sole-owner',
      );
      await anotherApprover(pool, { tenantId, environmentId });
      await assert.rejects(asOwner(), /separate approver/u);
      await review.approve(preparation as never, owner.principalId);
      const outcomes = await review.activations();
      assert.equal(
        (await base()).releaseId,
        saved.releaseId,
        'the approved set is not live: ' + JSON.stringify(outcomes),
      );

      // 4. The other kinds with server-made IDs, on the application now live.
      for (const [name, other] of others) {
        const { patchId } = await drafted(other);
        const outcome = await sent(patchId);
        assert.equal(
          outcome?.status,
          'PREPARED',
          name + ': ' + JSON.stringify(outcome),
        );
        assert.equal(
          await review.drafting.withdrawStaffReview(patchId, owner),
          true,
        );
        await review.prepareRequested();
      }

      // 5. Loosening a live approval inside a set: the owner's is prepared,
      // the same by an author without the owner seat is not.
      const person = randomUUID();
      const role = randomUUID();
      await pool.query(
        `INSERT INTO platform.staff_accounts(tenant_id,environment_id,principal_id,user_handle,display_name,recovery_contact,status)
         VALUES($1,$2,$3,$4,'Second author','attended','active')`,
        [...scope, person, randomBytes(32)],
      );
      await pool.query(
        `INSERT INTO platform.current_policy_roles(tenant_id,environment_id,role_id,role_key) VALUES($1,$2,$3,$4)`,
        [...scope, role, 'open-sets-' + role],
      );
      await pool.query(
        `INSERT INTO platform.current_policy_permission_grants(tenant_id,environment_id,role_id,permission_id,resource_id)
         VALUES($1,$2,$3,'northstar.runtime:permission.customize_author','northstar.runtime:customization.application')`,
        [...scope, role],
      );
      await pool.query(
        `INSERT INTO platform.current_policy_memberships(tenant_id,environment_id,role_id,membership_id,principal_id)
         VALUES($1,$2,$3,gen_random_uuid(),$4)`,
        [...scope, role, person],
      );
      const author = await enter(await sessionFor(f, person));
      const live = async () =>
        (
          await pool.query<{ n: string }>(
            `SELECT count(*) AS n FROM jsonb_array_elements(platform.document_app($1,$2,$3)->'stateMachines') machine
              CROSS JOIN LATERAL jsonb_array_elements(machine->'transitions') move
              WHERE machine->'entity'->>'targetId'=$4 AND move->>'label'='Release order' AND move->'approval' IS NOT NULL`,
            [...scope, (await base()).releaseId, OFF.entity],
          )
        ).rows[0]!.n;
      assert.equal(await live(), '0');
      const on = { kind: OFF.kind, entity: OFF.entity, action: OFF.action };
      const put = await drafted(set(NOTE, on));
      assert.equal((await sent(put.patchId))?.status, 'PREPARED');
      const putPreparation = (
        await pool.query<{ id: string }>(
          `SELECT preparation_id AS id FROM platform.release_activation_preparations WHERE staff_review_patch_id=$1`,
          [put.patchId],
        )
      ).rows[0]!.id;
      await review.approve(putPreparation as never, owner.principalId);
      await review.activations();
      assert.equal(await live(), '1');
      const again = { ...NOTE, field: { type: 'text', label: 'Gate note' } };
      const loosening = await drafted(set(again, OFF), author);
      await refused(
        loosening.patchId,
        'a set takes a live approval off without the owner seat',
        author,
      );
      const own = await drafted(
        set({ ...NOTE, field: { type: 'text', label: 'Yard note' } }, OFF),
      );
      const ownReady = await sent(own.patchId);
      assert.equal(ownReady?.status, 'PREPARED', JSON.stringify(ownReady));
    },
    { drafts: true },
  );
});
