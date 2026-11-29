/**
 * X30-APPROVAL-BLOCK (skeleton): submit a move for approval and decide it.
 *
 * Both run in a trusted request transaction against the request's pinned
 * release: the move's compiled `approval` names the decider, so a caller can
 * never choose who decides. The image is computed from the stored rows under
 * the record lock, never supplied. Authority lives in the definer functions of
 * migration 0087 (the decider's live grant in the RECORD's company).
 *
 * Skeleton scope: the build lane turns these into pinned platform operations
 * with a trust receipt (change document, event) and a worklist read model.
 */
import type pg from 'pg';
import type { StorageTargetPayloadV1 } from '@north-star/compiler';
import type { TrustedRequestContext } from '../../runtime/src/request-context.js';
import type { RequestRuntimeView } from '../../runtime/src/request-runtime-view.js';
import { parsePinnedOperationCatalog } from '../../runtime/src/semantic-operation-gateway.js';
import {
  loadPinnedStorageTarget,
  ModuleRuntimeInterpreterError,
  withModuleRuntimeRole,
} from './module-runtime-interpreter.js';
import { moveApprovalImage } from './move-approval.js';
import { withTrustedRequestTransaction } from './request-context.js';

export type MoveApprovalDecisionOutcome =
  'decided' | 'notDecidable' | 'selfRefused' | 'alreadyDecided' | 'stale';

const refuse = (code: string, message: string) =>
  new ModuleRuntimeInterpreterError(code, message);

function approvalMove(view: RequestRuntimeView, operationId: string) {
  const catalog = parsePinnedOperationCatalog(
    view.projections.operation.payload,
  );
  const definition = catalog.find(
    (operation) => operation.operationId === operationId,
  );
  if (
    !definition ||
    definition.effect.kind !== 'transitionStateEffect' ||
    !definition.effect.approval
  )
    throw refuse(
      'MODULE_MOVE_APPROVAL_NOT_DECLARED',
      'This action does not need an approval.',
    );
  return {
    definition,
    effect: definition.effect,
    approval: definition.effect.approval,
  };
}

export class PostgresMoveApprovalService {
  constructor(private readonly pool: pg.Pool) {}

  /** Submit the record's current revision image for one declared move. */
  async request(
    view: RequestRuntimeView,
    context: TrustedRequestContext,
    input: { operationId: string; recordId: string; expectedRevision: number },
  ): Promise<string> {
    const { definition, effect, approval } = approvalMove(
      view,
      input.operationId,
    );
    return withTrustedRequestTransaction(this.pool, context, async (client) => {
      const storage: StorageTargetPayloadV1 = await loadPinnedStorageTarget(
        client,
        { view, context } as never,
        () => undefined,
      );
      const entity = storage.entities.find(
        (candidate) => candidate.entityId === effect.entity.targetId,
      );
      if (!entity)
        throw refuse('MODULE_RECORD_NOT_FOUND', 'module record was not found');
      return withModuleRuntimeRole(client, async () => {
        const revision = await client.query<{ revision: string }>(
          `SELECT "${entity.optimisticRevision.column}"::text AS revision
             FROM north_star_module."${entity.physicalTableName}"
            WHERE "${entity.recordIdentity.column}" = $1
              AND "${entity.archive.archivedAtColumn}" IS NULL
            FOR UPDATE`,
          [input.recordId],
        );
        // Unknown, archived and another company's rows (RLS) read the same.
        if (!revision.rows[0])
          throw refuse(
            'MODULE_RECORD_NOT_FOUND',
            'module record was not found',
          );
        if (Number(revision.rows[0].revision) !== input.expectedRevision)
          throw refuse(
            'MODULE_REVISION_CONFLICT',
            'module record revision does not match expectedRevision',
          );
        const image = await moveApprovalImage(
          client,
          storage,
          entity,
          input.recordId,
          'held',
        );
        if (!image)
          throw refuse(
            'MODULE_RECORD_NOT_FOUND',
            'module record was not found',
          );
        const created = await client
          .query<{ id: string | null }>(
            'SELECT north_star_internal.move_approval_request($1, $2::uuid, $3::uuid, $4, $5, $6, $7, $8, $9)::text AS id',
            [
              entity.entityId,
              input.recordId,
              image.company,
              effect.transition.targetId,
              approval.deciderPermissionId,
              approval.deciderResourceId,
              approval.requesterMayDecide,
              image.digest,
              definition.permissionId,
            ],
          )
          .catch((error: unknown) => {
            // No move permission in the record's company reads as an
            // unknown record: no existence oracle across companies.
            if ((error as { code?: unknown }).code === '42501')
              throw refuse(
                'MODULE_RECORD_NOT_FOUND',
                'module record was not found',
              );
            throw error;
          });
        const id = created.rows[0]?.id;
        if (!id)
          throw refuse(
            'MODULE_MOVE_APPROVAL_ALREADY_REQUESTED',
            'This version of the record is already waiting for a decision or approved.',
          );
        return id;
      });
    });
  }

  /**
   * Decide one request. The record row is locked first (FOR SHARE) and its
   * image recomputed, so a decision on a record that changed since submit is
   * refused as stale rather than recorded.
   */
  async decide(
    view: RequestRuntimeView,
    context: TrustedRequestContext,
    input: {
      operationId: string;
      recordId: string;
      approvalId: string;
      decision: 'APPROVED' | 'DECLINED';
    },
  ): Promise<MoveApprovalDecisionOutcome> {
    const { effect } = approvalMove(view, input.operationId);
    return withTrustedRequestTransaction(this.pool, context, async (client) => {
      const storage: StorageTargetPayloadV1 = await loadPinnedStorageTarget(
        client,
        { view, context } as never,
        () => undefined,
      );
      const entity = storage.entities.find(
        (candidate) => candidate.entityId === effect.entity.targetId,
      );
      if (!entity) return 'notDecidable';
      return withModuleRuntimeRole(client, async () => {
        const image = await moveApprovalImage(
          client,
          storage,
          entity,
          input.recordId,
          'forShare',
        );
        const outcome = await client.query<{
          outcome: MoveApprovalDecisionOutcome;
        }>(
          'SELECT north_star_internal.move_approval_decide($1::uuid, $2, $3) AS outcome',
          [input.approvalId, input.decision, image?.digest ?? null],
        );
        return outcome.rows[0]!.outcome;
      });
    });
  }
}
