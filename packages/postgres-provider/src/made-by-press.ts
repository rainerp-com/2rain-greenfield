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
  type RequestRuntimeView,
} from '../../runtime/src/request-runtime-view.js';
import { withTrustedRequestRead } from './request-context.js';

export interface MadeRecord {
  readonly entityId: string;
  readonly recordId: string;
}
export type MadeByPressGateway = ReturnType<typeof madeByPressRead>;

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
  (pool: Pool) =>
  async (
    view: RequestRuntimeView,
    operationId: string,
    requestKey: string,
    result: ImmutableJsonValue | null | undefined,
  ): Promise<readonly MadeRecord[]> => {
    const { documentGenerations = [] } = view.projections.surface.payload as {
      readonly documentGenerations?: readonly Pick<
        DocumentGenerationDeclaration,
        'operationId' | 'target'
      >[];
    };
    const target = documentGenerations.find(
      (one) => one.operationId === operationId,
    )?.target;
    const entityId = target ? madeTypeOf(target) : null;
    if (!target || !entityId) return [];
    const ids = named(result);
    if (ids) return ids.map((recordId) => ({ entityId, recordId }));
    // One press of it may make several, and here it did not say how many.
    if (target.kind === 'credit') return [];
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
            WHERE (tenant_id,environment_id,principal_id,idempotency_key)=($1,$2,$3,$4)`,
          [
            view.tenantId,
            view.environmentId,
            view.principalId,
            requestKey,
            target.kind === 'create',
          ],
        );
        return rows.flatMap(({ made }) =>
          made ? [{ entityId, recordId: made }] : [],
        );
      },
    );
  };
