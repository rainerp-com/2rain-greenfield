// postgres-suite: postgres-302 (estimate 420 s)
import assert from 'node:assert/strict';
import { randomBytes, randomUUID } from 'node:crypto';
import test from 'node:test';
import { recordStaffKinds } from '../../apps/api/src/staff-open-kinds.js';
import { digest } from '../../apps/api/src/staff-protocol.js';
import type { DraftOutcome } from '../../packages/postgres-provider/src/customization-service.js';
import { staffRequestEntry } from '../../packages/postgres-provider/src/request-context.js';
import { readVerifiedServing } from '../../packages/postgres-provider/src/serving-gateways.js';
import { fillMember } from '../helpers/bom-fill-fixture.js';
import { docgenTypes, raiseRepairOrder } from '../helpers/docgen-fixture.js';
import { fillHostPatches } from '../helpers/line-fill-fixture.js';
import {
  ent,
  hostChange,
  lineStockMember,
} from '../helpers/line-stock-fixture.js';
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
/** A type of the owner's own, live with an approval on one action. */
const SITE = { label: 'Site order' };
const ON = {
  kind: 'requireApproval',
  entity: ent('site_order'),
  action: 'Done',
};
const OFF = { ...ON, required: false };
/** One more action into the same stage, straight from the first one. */
const round = (label: string) => ({
  kind: 'extendLifecycle',
  entity: ON.entity,
  states: [],
  transitions: [{ label, from: 'Open', to: 'Done' }],
});
const note = (label: string) => ({ ...NOTE, field: { type: 'text', label } });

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
        // The command refuses the money and stock kinds until each has its own
        // review; what they do once open is proved here, below the command.
        recordStaffKinds(pool, realm, opened, {
          kinds,
          ruling: 'test ruling: Q2 and Q3',
        });

      // 1. Closed, as before: the press is taken and the worker refuses it.
      const [[firstName, first], ...others] = Object.entries(SETS) as [
        [string, ReturnType<typeof set>],
        ...[string, ReturnType<typeof set>][],
      ];
      const saved = await drafted(first);
      const refused = async (
        patch: string,
        why: string,
        actor = owner,
        code = 'KIND_NOT_ADMITTED',
      ) => {
        assert.equal((await sent(patch, actor))?.code, code, why);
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
        'extendLifecycle',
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
              WHERE machine->'entity'->>'targetId'=$4 AND move->>'label'='Done' AND move->'approval' IS NOT NULL`,
            [...scope, (await base()).releaseId, OFF.entity],
          )
        ).rows[0]!.n;
      assert.equal(await live(), '0');
      const put = await drafted(set(hostChange(SITE), ON));
      const putReady = await sent(put.patchId);
      assert.equal(putReady?.status, 'PREPARED', JSON.stringify(putReady));
      const putPreparation = (
        await pool.query<{ id: string }>(
          `SELECT preparation_id AS id FROM platform.release_activation_preparations WHERE staff_review_patch_id=$1`,
          [put.patchId],
        )
      ).rows[0]!.id;
      await review.approve(putPreparation as never, owner.principalId);
      await review.activations();
      assert.equal(await live(), '1');
      // The database alone, for the same changes and both authors.
      const kept = async (value: unknown, who: string) =>
        (
          await pool.query<{ kept: boolean }>(
            `SELECT north_star_internal.staff_approvals_kept($1,$2,$3,$4::jsonb,$5) AS kept`,
            [...scope, (await base()).releaseId, JSON.stringify(value), who],
          )
        ).rows[0]!.kept;
      for (const [value, why] of [
        [round('Done now'), 'an action round a live approval'],
        [set(note('Dock note'), round('Done now')), 'the same inside a set'],
        [set(note('Gate note'), OFF), 'a live approval taken off in a set'],
      ] as const) {
        assert.equal(await kept(value, author.principalId), false, why);
        assert.equal(await kept(value, owner.principalId), true, why);
        await refused(
          (await drafted(value, author)).patchId,
          'sent without the owner seat: ' + why,
          author,
          'OWNER_SEAT_REQUIRED',
        );
      }
      // An approval of edits, in place of the one on an action: no signed-in
      // company can make one today, so the live design is given one here.
      const client = await pool.connect();
      try {
        await client.query('BEGIN');
        await client.query("SET LOCAL session_replication_role = 'replica'");
        const design = `(SELECT r.app_package_revision_id FROM platform.tenant_releases r WHERE (r.tenant_id,r.environment_id,r.release_id)=($1,$2,$3))`;
        const at = [...scope, (await base()).releaseId];
        const {
          rows: [stored],
        } = await client.query<{ app: string }>(
          `SELECT convert_from(desired_state,'UTF8') AS app FROM platform.app_package_revisions WHERE tenant_id=$1 AND revision_id=${design}`,
          at,
        );
        const app = JSON.parse(stored!.app) as {
          operations: Record<string, unknown>[];
          stateMachines: {
            entity: { targetId: string };
            states: { stateId: string }[];
            transitions: Record<string, unknown>[];
          }[];
        };
        const machine = app.stateMachines.find(
          ({ entity }) => entity.targetId === ON.entity,
        )!;
        const asked = async () => {
          await client.query(
            `UPDATE platform.app_package_revisions SET desired_state=convert_to($4,'UTF8') WHERE tenant_id=$1 AND revision_id=${design}`,
            [...at, JSON.stringify(app)],
          );
          return (
            await client.query<{ kept: boolean }>(
              `SELECT north_star_internal.staff_approvals_kept($1,$2,$3,$4::jsonb,$5) AS kept`,
              [...at, JSON.stringify(round('Done now')), author.principalId],
            )
          ).rows[0]!.kept;
        };
        for (const move of machine.transitions) delete move.approval;
        assert.equal(await asked(), true, 'no approval left on the type');
        app.operations[0]!.changeApproval = {
          whileIn: [{ targetId: machine.states[1]!.stateId }],
        };
        assert.equal(
          await asked(),
          false,
          'an action round a live approval of edits',
        );
      } finally {
        await client.query('ROLLBACK');
        client.release();
      }
      assert.equal(
        await kept(
          { ...round('Done now'), entity: ns + 'entity.purchase_order' },
          author.principalId,
        ),
        true,
        'a type without an approval asks for no owner seat',
      );
      // The owner may: an action round it, and taking it off.
      for (const value of [
        round('Done at once'),
        set(note('Yard note'), OFF),
      ]) {
        const own = await drafted(value);
        const ownReady = await sent(own.patchId);
        assert.equal(ownReady?.status, 'PREPARED', JSON.stringify(ownReady));
        assert.equal(
          await review.drafting.withdrawStaffReview(own.patchId, owner),
          true,
        );
        await review.prepareRequested();
      }
    },
    { drafts: true },
  );
});
