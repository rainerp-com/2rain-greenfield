import assert from 'node:assert/strict';
import type { BrowserStaffFixture } from './staff-browser-fixture.js';
import { grantPreview, previewPaths } from './staff-builder-preview.js';
import { ownerSession, transport } from './staff-preview-client.js';
import { digest } from '../../apps/api/src/staff-protocol.js';
import { currentPolicyBindingsFromPermissions } from '../../packages/postgres-provider/src/current-policy.js';
import { readVerifiedServing } from '../../packages/postgres-provider/src/serving-gateways.js';
import type { VersionedNormalizedApplicationPackage } from '../../packages/canonical-model/src/index.js';
import { itemFlowsOf } from '../../packages/canonical-model/src/item-flow.js';
import { staffRequestEntry } from '../../packages/postgres-provider/src/request-context.js';
export async function planningSession(f: BrowserStaffFixture) {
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
      generation: {
        releaseId: serving.releaseId,
        pointerId: serving.pointerId,
        fence: serving.fence,
      },
      definition: revision.rows[0]
        .definition as VersionedNormalizedApplicationPackage,
      permissions: revision.rows[0].definition.permissions,
      relations: revision.rows[0].definition.relations as {
        sourceEntity: { targetId: string };
        targetEntity: { targetId: string };
        ownership: string;
        required: boolean;
        relationId: string;
      }[],
      flows: itemFlowsOf(revision.rows[0].definition),
    };
  };

  return {
    pool,
    review,
    handle,
    visit,
    builder,
    tenantId,
    environmentId,
    actor,
    active,
  };
}

export function planGrant(
  f: BrowserStaffFixture,
  permissions: Parameters<typeof currentPolicyBindingsFromPermissions>[0],
) {
  const {
    pool,
    realm: { tenantId, environmentId },
  } = f;
  const bindings = currentPolicyBindingsFromPermissions(permissions);
  const grant = async (id: string) => {
    const permission = bindings.find((p) => p.permissionId === id);
    assert.ok(permission, 'missing plan grant ' + id);
    const grant = await pool.query(
      `INSERT INTO platform.current_policy_permission_grants
       (tenant_id,environment_id,role_id,permission_id,resource_id)
     SELECT tenant_id,environment_id,role_id,$3,$4 FROM platform.current_policy_roles
      WHERE tenant_id=$1 AND environment_id=$2 AND role_key='staff-owner' AND revoked_at IS NULL`,
      [tenantId, environmentId, id, permission.resourceId],
    );
    assert.equal(grant.rowCount, 1);
  };
  return grant;
}
