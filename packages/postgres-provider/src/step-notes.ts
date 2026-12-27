/**
 * STEPS-1 (d): what an action says about a step its owner allowed to stay
 * undone. It is stored with the action's own change document, so the record's
 * history has it and a repeated request says it again.
 */
import type { Pool, PoolClient } from 'pg';
import type { TrustedRequestContext } from '@north-star/runtime';

import {
  storedPressNotes,
  type PressSentence,
} from '../../runtime/src/press-notes.js';
import type { RegisteredOperationDefinition } from '../../runtime/src/semantic-operation-gateway.js';
import type { LinkedMoveRun } from './linked-step-runner.js';
import { auditFieldId } from './module-runtime-interpreter.js';
import { withRecordRead } from './record-writer-transaction.js';

/** The part of the stored outcome that names what did not happen, and why. */
export const undoneStepValue = (run: LinkedMoveRun) =>
  run.undone ? { undone: { ...run.undone } } : {};

const WHY: Readonly<Record<string, string>> = {
  wrongState: 'it is not in the stage that action starts from',
  needsApproval:
    'that action needs an approval there, and none covers the record as it is',
};

export function undoneStepSentence(
  undone: NonNullable<LinkedMoveRun['undone']>,
  operations: readonly Pick<
    RegisteredOperationDefinition,
    'operationId' | 'label'
  >[],
): PressSentence {
  const label = operations.find(
    ({ operationId }) => operationId === undone.operationId,
  )?.label;
  const what = `“${label ?? 'A step'}” was not done on the linked record`;
  const rest = `This action went on without it${undone.letGo ? ', and this record no longer has the linked one: whoever may moves it on by hand' : ''}.`;
  return {
    text: `${what}: ${undone.message ? `its rule says “${undone.message}”` : (WHY[undone.reason] ?? 'its own rules refused it')}. ${rest}`,
    plain: `${what}: its own rules refused it. ${rest}`,
    about: [undone.targetEntityId],
  };
}

/**
 * The notes of one committed action, or nothing when every step was done.
 * It reads only what the named steps stored, never another field's value.
 */
export async function undoneStepNotes(
  pool: Pool,
  context: TrustedRequestContext,
  changeDocumentId: string,
  stepFieldIds: readonly string[],
  operations: Parameters<typeof undoneStepSentence>[1],
): Promise<{
  readonly capabilityResult?: ReturnType<typeof storedPressNotes>;
}> {
  const stored = await withRecordRead(pool, context, async (client) =>
    client.query<{ undone: NonNullable<LinkedMoveRun['undone']> }>(
      `SELECT c.value#>'{newState,value,undone}' AS undone
         FROM platform.trust_business_change_documents d,
              jsonb_array_elements(d.changes) WITH ORDINALITY c(value, at)
        WHERE (d.tenant_id,d.environment_id,d.change_document_id)=($1,$2,$3)
          AND c.value->>'fieldId'=ANY($4::text[])
          AND c.value#>'{newState,value,undone}' IS NOT NULL
        ORDER BY c.at`,
      [context.tenantId, context.environmentId, changeDocumentId, stepFieldIds],
    ),
  );
  if (!stored.rows.length) return {};
  return {
    capabilityResult: storedPressNotes(
      stored.rows.map(({ undone }) => undoneStepSentence(undone, operations)),
    ),
  };
}

/**
 * LOST-SAYS-1: what the change document of a press says of these steps of it,
 * by step ID: how each ended and on which record. A step that a rule did not
 * ask for is not there; one that was only started tells the rest by its own
 * receipt.
 */
export async function storedSteps(
  client: PoolClient,
  scope: { readonly tenantId: string; readonly environmentId: string },
  changeDocumentId: string,
  stepIds: readonly string[],
): Promise<
  ReadonlyMap<
    string,
    { readonly outcome: string | null; readonly recordId: string | null }
  >
> {
  const { rows } = await client.query<{
    field: string;
    outcome: string | null;
    record: string | null;
  }>(
    `SELECT c.value->>'fieldId' AS field,c.value#>>'{newState,value,outcome}' AS outcome,
            c.value#>>'{newState,value,targetRecordId}' AS record
       FROM platform.trust_business_change_documents d,
            jsonb_array_elements(d.changes) c(value)
      WHERE (d.tenant_id,d.environment_id,d.change_document_id)=($1,$2,$3)
        AND c.value->>'fieldId'=ANY($4::text[]) AND c.value#>'{newState,value,rule}' IS NULL`,
    [
      scope.tenantId,
      scope.environmentId,
      changeDocumentId,
      stepIds.map(auditFieldId),
    ],
  );
  return new Map(
    stepIds.flatMap((stepId) => {
      const found = rows.find(({ field }) => field === auditFieldId(stepId));
      return found
        ? [[stepId, { outcome: found.outcome, recordId: found.record }]]
        : [];
    }),
  );
}
