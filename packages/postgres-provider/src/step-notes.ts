/**
 * STEPS-1 (d): what an action says about a step its owner allowed to stay
 * undone. It is stored with the action's own change document, so the record's
 * history has it and a repeated request says it again.
 */
import type { Pool } from 'pg';
import type { TrustedRequestContext } from '@north-star/runtime';

import {
  storedPressNotes,
  type PressSentence,
} from '../../runtime/src/press-notes.js';
import type { RegisteredOperationDefinition } from '../../runtime/src/semantic-operation-gateway.js';
import type { LinkedMoveRun } from './linked-step-runner.js';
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
