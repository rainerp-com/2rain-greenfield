/**
 * NEXT-STEP-1: the records that one press of a button made, by what the press
 * answered and the receipt that stands under its own key. IDs only, and only of
 * presses of the very person who asks: whoever shows one reads it under that
 * person's own right first. Where it cannot be told how many were made, none is
 * named.
 */
import type { Pool } from 'pg';

import type { DocumentGenerationDeclaration } from '../../canonical-model/src/document-generation-schema.js';
import { madeTypeOf } from '../../canonical-model/src/made-type.js';
import {
  trustedContextForRequestRuntimeView,
  type ImmutableJsonValue,
} from '../../runtime/src/request-runtime-view.js';
import type { MadeByPressGateway } from '../../runtime/src/made-by-press.js';
import { parsePinnedOperationCatalog } from '../../runtime/src/semantic-operation-gateway.js';
import { withTrustedRequestRead } from './request-context.js';

/** The IDs a press named itself: one for each record it made. */
const named = (
  result: ImmutableJsonValue | null | undefined,
): readonly string[] | null => {
  const { raised, drafted } = (result ?? {}) as {
    readonly raised?: unknown;
    readonly drafted?: unknown;
  };
  const ids = [raised, drafted].find((one) => Array.isArray(one));
  return ids ? (ids as unknown[]).map(String) : null;
};

export const madeByPressRead =
  (pool: Pool): MadeByPressGateway =>
  async (view, operationId, requestKey, result) => {
    const { billingPlans = [], documentGenerations = [] } = view.projections
      .surface.payload as {
      readonly billingPlans?: readonly {
        readonly bindings?: {
          readonly drafts?: {
            readonly generateOperationId: string;
            readonly documentEntityId: string;
          };
        };
      }[];
      readonly documentGenerations?: readonly Pick<
        DocumentGenerationDeclaration,
        'operationId' | 'target'
      >[];
    };
    const target = documentGenerations.find(
      (one) => one.operationId === operationId,
    )?.target;
    // The charges of a period go onto one draft, which its receipt names.
    const charges = billingPlans.find(
      ({ bindings }) => bindings?.drafts?.generateOperationId === operationId,
    )?.bindings?.drafts;
    const entityId = target
      ? madeTypeOf(target)
      : (charges?.documentEntityId ?? null);
    if (!entityId) return [];
    const ids = named(result);
    if (ids) return ids.map((recordId) => ({ entityId, recordId }));
    // One press of it may make several, and here it did not say how many.
    if (target?.kind === 'credit') return [];
    return withTrustedRequestRead(
      pool,
      trustedContextForRequestRuntimeView(view),
      async (client) => {
        const { rows } = await client.query<{ made: string | null }>(
          // A bill that got nothing new made none; several drafts name none.
          `SELECT CASE WHEN $5 THEN mutation_result->>'recordId'
                    WHEN mutation_result->>'drafted'='0' THEN NULL
                    ELSE mutation_result->>'documentId' END AS made
             FROM platform.semantic_operation_receipts
            WHERE (tenant_id,environment_id,principal_id,idempotency_key)=($1,$2,$3,$4)
              AND action_id=ANY($6::text[])`,
          [
            view.tenantId,
            view.environmentId,
            view.principalId,
            requestKey,
            target?.kind === 'create',
            // The button itself, or the ordinary create that it goes through.
            [
              operationId,
              ...parsePinnedOperationCatalog(
                view.projections.operation.payload,
              ).flatMap((one) =>
                one.effect.kind === 'createRecordEffect' &&
                one.effect.entity.targetId === entityId
                  ? [one.operationId]
                  : [],
              ),
            ],
          ],
        );
        return rows.flatMap(({ made }) =>
          made ? [{ entityId, recordId: made }] : [],
        );
      },
    );
  };
