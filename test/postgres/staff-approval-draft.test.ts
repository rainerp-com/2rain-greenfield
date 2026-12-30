// postgres-suite: postgres-381 (estimate 164 s)
import '../helpers/use-orders-design.js';
import assert from 'node:assert/strict';
import { randomBytes, randomUUID } from 'node:crypto';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { digest } from '../../apps/api/src/staff-protocol.js';
import { CustomizationServiceRefusal } from '../../packages/postgres-provider/src/customization-service.js';
import { staffApprovalDraft } from '../../packages/postgres-provider/src/staff-approval-draft.js';
import {
  staffRequestEntry,
  withReadSnapshot,
} from '../../packages/postgres-provider/src/request-context.js';
import { readCompiledRelease } from '../../apps/web/scripts/compiled-release-files.js';
import {
  applyCustomizationPatches,
  CustomizationPatchSchema,
} from '../../packages/customization/src/index.js';
import { nextPlatformRelease } from '../helpers/application-before-stock-count-workflow.js';
import { withStaffBrowser } from '../helpers/staff-browser-fixture.js';
import { staffDocumentGateway } from '../helpers/staff-document-stock.js';
import { ownerSession, sessionFor } from '../helpers/staff-preview-client.js';

const ns = 'northstar.app:';
const orders = ns + 'entity.purchase_order';
const on = {
  kind: 'requireApproval',
  entity: orders,
  action: 'Release order',
};
const choice = {
  entity: orders,
  action: 'Release order',
  required: true,
  requesterMayDecide: false,
};
const target = {
  recordSurfaceId: ns + 'surface.location_detail',
  builderSurfaceId: ns + 'surface.location_detail_preview',
  queryId: ns + 'query.location_get',
  entityId: ns + 'entity.location',
};
const AUTHOR = 'northstar.runtime:permission.customize_author';
/** READ-RIGHT-1: a live role that may approve an order but not read one. */
const APPROVE_LINES = ns + 'permission.purchase_order_approve_line_changes';
const withoutRead = [
  {
    kind: 'requireApproval',
    entity: ns + 'entity.purchase_order_line',
    changes: true,
    whileIn: ['Released'],
  },
  {
    kind: 'saveStaffRole',
    role: {
      roleKey: 'checker',
      label: 'Checker',
      applicationPermissions: [APPROVE_LINES],
    },
  },
].map((change) => CustomizationPatchSchema.parse(change));
/** The shipped application with that role. */
const withBlindRole = () => {
  const base = JSON.parse(
    readFileSync('apps/web/release/app.authored.json', 'utf8'),
  ) as Record<string, unknown>;
  const result = applyCustomizationPatches(base, withoutRead);
  assert.ok(result.status === 'applied', JSON.stringify(result));
  const authored = { ...result.authored, package: base.package };
  return {
    authored,
    compiled: nextPlatformRelease(
      readCompiledRelease('apps/web/release/app.compiled'),
      authored,
      result.permissionBindings,
    ),
  };
};

// APPROVAL-FORM-2, after its review: the provider behind the form, called as
// the ERP calls it. A person who is not the owner is offered only record types
// they may read. One approval has one spelling, so a draft the assistant wrote
// with the default settings spelled out, the older stored kind included, stays
// one change that can be sent.
test('the approval form shows an author only what they may read, and one approval is one saved change', async () => {
  await withStaffBrowser(
    async (f) => {
      const review = f.review!;
      const { pool, realm } = f;
      const { tenantId, environmentId } = realm;
      const formOf = async (
        handle: string,
        write: typeof review.drafting.draftStaffPreview = review.drafting
          .draftStaffPreview,
      ) => {
        const { entry, queryGateway } = await staffDocumentGateway(f, handle);
        const draft = staffApprovalDraft(review.runtime, queryGateway, {
          key: randomBytes(32),
          write,
          submit: review.drafting.requestStaffReview,
        });
        return (request?: Parameters<typeof draft>[2]) =>
          withReadSnapshot(review.runtime, () =>
            entry.run({}, (view) => draft(view, target, request)),
          );
      };
      const ownerHandle = await ownerSession(f);
      const owner = await formOf(ownerHandle);

      // Another author: every permission of the owner's but one, the read of
      // purchase orders (disclosed fixture; the product gives the author
      // grant with the owner seat).
      const person = randomUUID();
      const role = randomUUID();
      await pool.query(
        "INSERT INTO platform.staff_accounts(tenant_id,environment_id,principal_id,user_handle,display_name,recovery_contact,status) VALUES($1,$2,$3,$4,'Second author','attended','active')",
        [tenantId, environmentId, person, randomBytes(32)],
      );
      await pool.query(
        'INSERT INTO platform.current_policy_roles(tenant_id,environment_id,role_id,role_key) VALUES($1,$2,$3,$4)',
        [tenantId, environmentId, role, 'second-author'],
      );
      await pool.query(
        `INSERT INTO platform.current_policy_permission_grants(tenant_id,environment_id,role_id,permission_id,resource_id)
         SELECT g.tenant_id,g.environment_id,$3,g.permission_id,g.resource_id
           FROM platform.current_policy_permission_grants g
           JOIN platform.current_policy_roles r USING (tenant_id,environment_id,role_id)
          WHERE (r.tenant_id,r.environment_id,r.role_key)=($1,$2,'staff-owner') AND r.revoked_at IS NULL
            AND g.revoked_at IS NULL AND g.permission_id<>$4`,
        [tenantId, environmentId, role, ns + 'permission.purchase_order_read'],
      );
      await pool.query(
        'INSERT INTO platform.current_policy_memberships(tenant_id,environment_id,membership_id,principal_id,role_id) VALUES($1,$2,gen_random_uuid(),$3,$4)',
        [tenantId, environmentId, person, role],
      );
      const other = await formOf(await sessionFor(f, person));
      const seen = async (form: typeof owner) =>
        (await form())?.types.map(({ entity }) => entity) ?? [];
      const all = await seen(owner);
      assert.ok(
        all.includes(orders),
        'the owner is not offered the order: ' + String(all),
      );
      const theirs = await seen(other);
      // READ-RIGHT-1: the role without the read is named to the owner, never
      // to an author who may not read the type the sentence names.
      const blind = async (form: typeof owner) => (await form())?.blind ?? [];
      const named = await blind(owner);
      assert.equal(named.length, 1, JSON.stringify(named));
      assert.match(
        named[0]!,
        /^The staff role “Checker” holds .* may not read/u,
      );
      assert.deepEqual(
        await blind(other),
        [],
        'an author reads the name of a record type they may not read',
      );
      assert.ok(theirs.length, 'the second author is offered no record type');
      assert.ok(
        !theirs.includes(orders),
        'an author is shown the moves of a record type they may not read',
      );
      assert.deepEqual(
        all.filter((entity) => !theirs.includes(entity)),
        [orders],
      );
      const refused = await other(choice);
      assert.ok(
        refused?.status === 'invalid',
        'an author composed an approval on a record type they may not read',
      );
      assert.equal(refused.refusal.message, 'Choose a move from the list.');
      await pool.query(
        `UPDATE platform.current_policy_permission_grants SET revoked_at=clock_timestamp()
          WHERE (tenant_id,environment_id,role_id,permission_id)=($1,$2,$3,$4)`,
        [tenantId, environmentId, role, AUTHOR],
      );
      assert.equal(
        await other(),
        null,
        'a person without the author grant is shown the form',
      );

      // The assistant writes the default out; the stored change does not.
      const actor = await staffRequestEntry(review.runtime, () => ({
        tenantId,
        environmentId,
        digest: digest(ownerHandle),
        foreground: false,
      })).enter({});
      const drafted = await review.draftByAi(
        { ...on, required: true, requesterMayDecide: false },
        actor,
      );
      assert.ok(drafted.status === 'drafted', JSON.stringify(drafted));
      const stored = async () =>
        (
          await pool.query<{ patch_id: string; change: unknown }>(
            `SELECT patch_id, convert_from(payload,'UTF8')::jsonb AS change
               FROM platform.customization_patches
              WHERE tenant_id=$1 AND environment_id=$2 AND patch_kind='requireApproval'`,
            [tenantId, environmentId],
          )
        ).rows;
      assert.deepEqual(
        await stored(),
        [{ patch_id: drafted.patchId, change: on }],
        'the default settings of an approval are stored in a second spelling',
      );
      // A draft from before this rule holds the default. The same draft,
      // stored as the assistant used to write it.
      const client = await pool.connect();
      try {
        await client.query('BEGIN');
        await client.query("SET LOCAL session_replication_role = 'replica'");
        const bytes = Buffer.from(
          `{"action":"Release order","entity":"${orders}","kind":"requireApproval","requesterMayDecide":false}`,
        );
        const { rowCount } = await client.query(
          `UPDATE platform.customization_patches SET payload=$2, payload_digest=encode(sha256($2),'hex') WHERE patch_id=$1`,
          [drafted.patchId, bytes],
        );
        assert.equal(rowCount, 1);
        await client.query('COMMIT');
      } finally {
        client.release();
      }
      const opened = await owner();
      assert.deepEqual(
        opened?.status === 'ready' && opened.saved,
        choice,
        'the old draft does not open on the form',
      );
      const shown = await owner(choice);
      assert.ok(shown?.status === 'preview');
      // ONE-COPY-4: pressed while a change goes live, as on the other forms.
      const waiting = await formOf(ownerHandle, () =>
        Promise.reject(
          new CustomizationServiceRefusal(
            'CUSTOMIZE_RELEASE_BUSY',
            'Try again in a minute.',
          ),
        ),
      );
      const held = await waiting(choice);
      assert.ok(held?.status === 'preview');
      assert.deepEqual(
        await held.draft.save(held.draft.token),
        { status: 'notSent', message: 'Try again in a minute.' },
        'a save while a change goes live is not told why',
      );
      const saved = await shown.draft.save(shown.draft.token);
      assert.equal(
        (await stored()).length,
        1,
        'saving an old draft again made a second change of it',
      );
      assert.ok(
        typeof saved === 'object' && 'reviewToken' in saved,
        'nothing to send: ' + JSON.stringify(saved),
      );
      assert.equal(saved.status, 'reused');
      assert.equal(
        await shown.draft.submit!(saved.reviewToken),
        'submitted',
        'the old draft cannot be sent for review',
      );
      const [prepared] = await review.prepareRequested();
      assert.equal(prepared?.status, 'PREPARED', JSON.stringify(prepared));
    },
    { drafts: true, initial: withBlindRole() },
  );
});
