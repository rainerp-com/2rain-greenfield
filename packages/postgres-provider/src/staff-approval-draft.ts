import { createHmac, timingSafeEqual } from 'node:crypto';
import type { Pool } from 'pg';
import {
  canonicalAuthoredProjection,
  parseNormalizedApplicationPackageJson,
} from '@north-star/canonical-model';
import {
  composeMoveApproval,
  moveApprovalTargets,
  savedMoveApproval,
  type MoveApprovalChoice,
  type MoveApprovalTarget,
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

/**
 * Staff review admits a change without storage only for a staff role
 * (migration 0217 `staff_release_terms`, `STAFF_REVIEWABLE`), and an approval
 * changes no storage. Until that gate admits it, the page says so instead of
 * offering "Send for review", which would be refused.
 */
export const APPROVAL_REVIEW_WITHHELD =
  'The draft is saved, but an approval of a move cannot be sent for review from this page yet. Nothing has changed for anyone.';

/**
 * APPROVAL-FORM-1: the approval of one move, set on the signed-in Customize
 * page. As the staff role composer: each call is one signed-in request that
 * takes the actor's issued view, the paired Builder and record target and the
 * person's choice, never a change or authority. It reads the active verified
 * release the view pins, offers only record types the actor may read, and
 * rebuilds the one `requireApproval` change. The token binds that change to
 * this actor, target and generation and grants nothing. Saving goes through
 * the staff draft writer, which checks the author grant and the generation
 * again under the release lock.
 */
export function staffApprovalDraft(
  pool: Pool,
  queries: Pick<SemanticQueryGateway, 'previewEligibility'>,
  drafts: {
    readonly key: Buffer;
    readonly write: PostgresCustomizationService['draftStaffPreview'];
  },
) {
  return async (
    view: RequestRuntimeView,
    target: PairedTarget,
    request?: MoveApprovalChoice,
  ) => {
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
        // The author's own newest approval drafts on this release, from this
        // page or the AI drafter: prefill only, checked again below.
        const saved =
          request === undefined
            ? await client.query<{ change: unknown }>(
                `SELECT convert_from(saved.payload,'UTF8')::jsonb AS change
                   FROM platform.customization_patches AS saved
                   JOIN platform.tenant_releases AS parent
                     ON parent.tenant_id = saved.tenant_id
                    AND parent.environment_id = saved.environment_id
                    AND parent.release_id = $3
                    AND parent.app_package_revision_id = saved.parent_revision_id
                  WHERE saved.tenant_id = $1 AND saved.environment_id = $2
                    AND saved.authored_by = $4 AND saved.patch_kind = 'requireApproval'
                    AND saved.channel IN ('visualBuilder','conversationalAi')
                    AND saved.resulting_release_id <> $3
                  ORDER BY saved.created_at DESC, saved.patch_id
                  LIMIT 8`,
                [
                  context.tenantId,
                  context.environmentId,
                  view.release.releaseId,
                  context.principalId,
                ],
              )
            : { rows: [] };
        return {
          definition: rows[0]!.desired_state,
          policyEpoch: snapshot.policyVersion,
          saved: saved.rows.map(({ change }) => change),
        };
      },
    );
    if (!source) return null;
    const definition = parseNormalizedApplicationPackageJson(source.definition);
    const readable = async (ids: readonly string[]) => {
      for (const id of ids)
        if ((await queries.previewEligibility(view, id, null)) !== 'eligible')
          return false;
      return true;
    };
    if (
      !pairedBuilderEntity(definition, target) ||
      !(await readable([target.queryId]))
    )
      return null;
    const types: Omit<MoveApprovalTarget, 'queries'>[] = [];
    for (const { queries: ids, ...type } of moveApprovalTargets(definition))
      if (await readable(ids)) types.push(type);
    const offer = {
      types,
      roles: (definition.languageVersion === 'v6'
        ? (definition.staffRoles ?? [])
        : []
      ).map(({ roleKey, label }) => ({ roleKey, label })),
    };
    const offered = (choice: MoveApprovalChoice) =>
      types.some(
        ({ entity, moves }) =>
          entity === choice.entity &&
          moves.some(({ action }) => action === choice.action),
      );
    if (request === undefined) {
      const saved = source.saved
        .map(savedMoveApproval)
        .find((choice) => choice !== undefined && offered(choice));
      return { status: 'ready' as const, ...offer, ...(saved && { saved }) };
    }
    const composed = offered(request)
      ? composeMoveApproval(
          definition,
          canonicalAuthoredProjection(definition) as unknown as Record<
            string,
            unknown
          >,
          request,
        )
      : {
          status: 'refused' as const,
          field: 'move' as const,
          message: 'Choose a move from the list.',
        };
    if (composed.status !== 'proposed')
      return {
        status: 'invalid' as const,
        ...offer,
        refusal: { field: composed.field, message: composed.message },
      };
    const generation = {
      policyEpoch: source.policyEpoch,
      pointerId: view.pointer.pointerId,
      releaseId: view.release.releaseId,
      fence: view.pointer.fence,
    };
    const token = createHmac('sha256', drafts.key)
      .update('northstar.staff-approval-draft/v1\0')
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
    return {
      status: 'preview' as const,
      ...offer,
      stored: composed.stored,
      sentences: composed.sentences,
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
          if (outcome.status !== 'drafted')
            return outcome.status === 'refused' &&
              outcome.code === 'CUSTOMIZE_DRAFT_STALE'
              ? ('stale' as const)
              : ('refused' as const);
          return {
            status: outcome.reused ? ('reused' as const) : ('saved' as const),
            withheld: APPROVAL_REVIEW_WITHHELD,
          };
        },
      },
    };
  };
}
