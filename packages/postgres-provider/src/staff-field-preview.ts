import type { Pool } from 'pg';
import {
  canonicalAuthoredProjection,
  parseNormalizedApplicationPackageJson,
} from '@north-star/canonical-model';
import {
  applyCustomizationPatches,
  customizationTargets,
  parseCustomizationPatch,
} from '@north-star/customization';
import {
  trustedContextForRequestRuntimeView,
  type RequestRuntimeView,
} from '../../runtime/src/request-runtime-view.js';
import { isStaffRequest, withTrustedRequestRead } from './request-context.js';
import { servingPointersSql } from './verified-release-generation.js';

// Same permission predicate as staff_propose_customization. The switch checks
// eligibility only. On opening the Builder, match the active, verified revision
// in the same snapshot as the record, never a revision supplied by the page.
export function staffFieldPreview(pool: Pool) {
  return async (
    view: RequestRuntimeView,
    target?: {
      readonly recordSurfaceId: string;
      readonly builderSurfaceId: string;
      readonly queryId: string;
      readonly entityId: string;
      readonly label?: string;
    },
  ) => {
    const context = trustedContextForRequestRuntimeView(view);
    if (!isStaffRequest(context)) return null;
    return withTrustedRequestRead(pool, context, async (client, snapshot) => {
      if (!snapshot) return null;
      if (!target) {
        const result = await client.query(
          'SELECT 1 WHERE EXISTS (SELECT FROM platform.customization_permission_roles())',
        );
        return result.rowCount === 1 ? { status: 'eligible' as const } : null;
      }
      const { rows } = await client.query<{ desired_state: Buffer }>(
        `SELECT revision.desired_state
           FROM ${servingPointersSql} AS pointer
           JOIN platform.tenant_releases AS release
             ON release.tenant_id = pointer.tenant_id
            AND release.environment_id = pointer.environment_id
            AND release.release_id = pointer.release_id
           JOIN platform.tenant_release_admissions AS admission
             ON admission.tenant_id = release.tenant_id
            AND admission.environment_id = release.environment_id
            AND admission.release_id = release.release_id
            AND admission.verification_evidence_id = release.verification_evidence_id
           JOIN platform.app_package_revisions AS revision
             ON revision.tenant_id = release.tenant_id
            AND revision.revision_id = release.app_package_revision_id
          WHERE pointer.tenant_id = $1 AND pointer.environment_id = $2
            AND pointer.pointer_id = $3 AND pointer.fence = $4
            AND pointer.release_id = $5 AND release.content_hash = $6
            AND pointer.physical_release_id = pointer.release_id
            AND pointer.physical_fence = pointer.fence
            AND EXISTS (SELECT FROM platform.customization_permission_roles())`,
        [
          context.tenantId,
          context.environmentId,
          view.pointer.pointerId,
          view.pointer.fence,
          view.release.releaseId,
          view.release.contentHash,
        ],
      );
      if (rows.length !== 1) return null;
      const definition = parseNormalizedApplicationPackageJson(
        rows[0]!.desired_state,
      );
      const paired = definition.surfaces.filter(
        (surface) =>
          surface.lifecycle === 'active' &&
          surface.dataSource.targetId === target.queryId,
      );
      const builder = paired.find(
        (surface) => surface.surfaceId === target.builderSurfaceId,
      );
      const record = paired.find(
        (surface) => surface.surfaceId === target.recordSurfaceId,
      );
      // Module references are on the normalized surfaces, not on the contextual
      // entries in the compiled manifest. Check them here before any preview.
      if (
        builder?.archetype !== 'builder' ||
        record?.surfaceRole !== 'record' ||
        !builder.module ||
        builder.module.targetId !== record.module?.targetId ||
        !definition.queries.some(
          (query) =>
            query.queryId === target.queryId &&
            query.queryType === 'get' &&
            query.sourceEntity.targetId === target.entityId,
        )
      )
        return null;
      const entity = customizationTargets(
        definition as unknown as Parameters<typeof customizationTargets>[0],
      ).recordTypes.find((candidate) => candidate.entityId === target.entityId);
      if (!entity) return null;
      const entityLabel = entity.label;
      if (target.label === undefined)
        return { status: 'ready' as const, entityLabel };
      const parsed = parseCustomizationPatch({
        kind: 'addField',
        entity: entity.entityId,
        field: { type: 'text', label: target.label },
        screens: 'record',
      });
      if (
        parsed.status !== 'parsed' ||
        applyCustomizationPatches(
          canonicalAuthoredProjection(definition) as unknown as Record<
            string,
            unknown
          >,
          [parsed.patch],
          undefined,
          true,
        ).status !== 'applied'
      )
        return { status: 'invalid' as const, entityLabel };
      return {
        status: 'preview' as const,
        entityLabel,
        label: target.label.trim(),
      };
    });
  };
}
