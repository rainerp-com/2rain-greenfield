import { createHmac, timingSafeEqual } from 'node:crypto';
import type { Pool } from 'pg';
import { parseNormalizedApplicationPackageJson } from '@north-star/canonical-model';
import {
  composeStaffRole,
  staffRoleChoices,
  type StaffRolePermissionChoice,
  type StaffRoleTerms,
} from '@north-star/customization';
import type { SemanticQueryGateway } from '../../runtime/src/semantic-query-gateway.js';
import {
  trustedContextForRequestRuntimeView,
  type RequestRuntimeView,
} from '../../runtime/src/request-runtime-view.js';
import type { PostgresCustomizationService } from './customization-service.js';
import { isStaffRequest, withTrustedRequestRead } from './request-context.js';
import {
  ACTIVE_STAFF_DEFINITION_SQL,
  pairedBuilderEntity,
  type PairedTarget,
} from './staff-field-preview.js';

export interface StaffRoleDraftRequest {
  readonly label: string;
  readonly permissionIds: readonly string[];
}

export type StaffRoleDraftResult =
  | {
      readonly status: 'ready' | 'invalid';
      readonly entityLabel: string;
      readonly choices: readonly StaffRolePermissionChoice[];
    }
  | {
      readonly status: 'preview';
      readonly entityLabel: string;
      readonly choices: readonly StaffRolePermissionChoice[];
      readonly role: StaffRoleTerms;
      readonly draft: {
        readonly token: string;
        save(
          token: string,
        ): Promise<
          | 'stale'
          | 'refused'
          | 'saved'
          | 'reused'
          | {
              readonly status: 'saved' | 'reused';
              readonly reviewToken: string;
            }
        >;
        submit?(token: string): Promise<'submitted' | 'stale' | 'refused'>;
      };
    };

/**
 * ROLE-PUBLISH-SIGNED-1: a company staff role composed in the signed-in
 * Builder, as one ordinary reviewed Customize change. Each call is one
 * signed-in request: it takes the actor's issued view, the paired Builder and
 * record target and the person's name and selection, never a change or
 * authority. It reads the active verified release the view pins and the
 * permissions the actor holds now, then rebuilds a single `saveStaffRole`
 * change from them. The token binds that change to this actor, target and
 * generation. Saving is a later request through the staff draft writer, which
 * checks the author grant, the delegation and the generation again under the
 * release lock; submitting needs the separate review token of that saved
 * patch. Neither grants anything: a different person approves with a passkey,
 * and only an owner's later assignment gives the role to anyone.
 */
export function staffRoleDraft(
  pool: Pool,
  queries: Pick<SemanticQueryGateway, 'previewEligibility'>,
  drafts: {
    readonly key: Buffer;
    readonly write: PostgresCustomizationService['draftStaffPreview'];
    readonly submit?: PostgresCustomizationService['prepareStaffReview'];
  },
) {
  return async (
    view: RequestRuntimeView,
    target: PairedTarget,
    request?: StaffRoleDraftRequest,
  ): Promise<StaffRoleDraftResult | null> => {
    const context = trustedContextForRequestRuntimeView(view);
    if (!isStaffRequest(context)) return null;
    const source = await withTrustedRequestRead(
      pool,
      context,
      async (client, snapshot) => {
        if (!snapshot) return null;
        const { rows } = await client.query<{ desired_state: Buffer }>(
          ACTIVE_STAFF_DEFINITION_SQL,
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
        // What the author may delegate: their own live grants.
        const held = await client.query<{ permission_id: string }>(
          `SELECT DISTINCT g.permission_id
             FROM platform.current_policy_memberships m
             JOIN platform.current_policy_roles r USING (tenant_id, environment_id, role_id)
             JOIN platform.current_policy_permission_grants g USING (tenant_id, environment_id, role_id)
            WHERE (m.tenant_id, m.environment_id, m.principal_id) = ($1, $2, $3)
              AND m.revoked_at IS NULL AND r.revoked_at IS NULL AND g.revoked_at IS NULL`,
          [context.tenantId, context.environmentId, context.principalId],
        );
        return {
          definition: rows[0]!.desired_state,
          policyEpoch: snapshot.policyVersion,
          held: new Set(held.rows.map((row) => row.permission_id)),
        };
      },
    );
    if (!source) return null;
    const definition = parseNormalizedApplicationPackageJson(source.definition);
    const paired = pairedBuilderEntity(definition, target);
    if (!paired) return null;
    if (
      (await queries.previewEligibility(view, target.queryId, null)) !==
      'eligible'
    )
      return null;
    const choices = staffRoleChoices(definition, source.held);
    if (request === undefined)
      return { status: 'ready', entityLabel: paired.label, choices };
    const composed = composeStaffRole(definition, source.held, request);
    if (composed.status !== 'proposed')
      return { status: 'invalid', entityLabel: paired.label, choices };

    const generation = {
      policyEpoch: source.policyEpoch,
      pointerId: view.pointer.pointerId,
      releaseId: view.release.releaseId,
      fence: view.pointer.fence,
    };
    // The token grants nothing. It binds the server-built change to this
    // actor, target and generation.
    const token = createHmac('sha256', drafts.key)
      .update('northstar.staff-role-draft/v1\0')
      .update(
        JSON.stringify([
          context.tenantId,
          context.environmentId,
          context.principalId,
          generation,
          [
            target.recordSurfaceId,
            target.builderSurfaceId,
            target.queryId,
            target.entityId,
          ],
          composed.change,
        ]),
      )
      .digest();
    const reviewSignature = (patchId: string) =>
      createHmac('sha256', drafts.key)
        .update('northstar.staff-role-review/v1\0')
        .update(token)
        .update(patchId)
        .digest();
    const submit = drafts.submit;
    return {
      status: 'preview',
      entityLabel: paired.label,
      choices,
      role: composed.terms,
      draft: {
        token: token.toString('hex'),
        async save(supplied: string) {
          if (!/^[a-f0-9]{64}$/u.test(supplied)) return 'refused' as const;
          if (!timingSafeEqual(Buffer.from(supplied, 'hex'), token))
            return 'stale' as const;
          const outcome = await drafts.write(
            composed.change,
            context,
            generation,
          );
          if (outcome.status === 'drafted') {
            const status = outcome.reused
              ? ('reused' as const)
              : ('saved' as const);
            if (!submit) return status;
            return {
              status,
              reviewToken:
                outcome.patchId +
                '.' +
                reviewSignature(outcome.patchId).toString('hex'),
            };
          }
          return outcome.code === 'CUSTOMIZE_DRAFT_STALE'
            ? ('stale' as const)
            : ('refused' as const);
        },
        ...(submit && {
          async submit(supplied: string) {
            const parts =
              /^([0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12})\.([a-f0-9]{64})$/u.exec(
                supplied,
              );
            if (!parts) return 'refused' as const;
            const patchId = parts[1]!;
            if (
              !timingSafeEqual(
                Buffer.from(parts[2]!, 'hex'),
                reviewSignature(patchId),
              )
            )
              return 'stale' as const;
            try {
              await submit(patchId, context, generation);
              return 'submitted' as const;
            } catch (error) {
              if (
                error instanceof Error &&
                'code' in error &&
                (error.code === 'CUSTOMIZE_DRAFT_STALE' ||
                  error.code === 'CUSTOMIZE_ROLE_NOT_DELEGABLE')
              )
                return error.code === 'CUSTOMIZE_DRAFT_STALE'
                  ? ('stale' as const)
                  : ('refused' as const);
              throw error;
            }
          },
        }),
      },
    };
  };
}
