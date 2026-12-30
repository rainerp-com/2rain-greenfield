import { storedPressNotes, } from '../../runtime/src/press-notes.js';
import { auditFieldId } from './module-runtime-interpreter.js';
import { withRecordRead } from './record-writer-transaction.js';
/** The part of the stored outcome that names what did not happen, and why. */
export const undoneStepValue = (run) => run.undone ? { undone: { ...run.undone } } : {};
const WHY = {
    wrongState: 'it is not in the stage that action starts from',
    needsApproval: 'that action needs an approval there, and none covers the record as it is',
};
export function undoneStepSentence(undone, operations) {
    const label = operations.find(({ operationId }) => operationId === undone.operationId)?.label;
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
export async function undoneStepNotes(pool, context, changeDocumentId, stepFieldIds, operations) {
    const stored = await withRecordRead(pool, context, async (client) => client.query(`SELECT c.value#>'{newState,value,undone}' AS undone
         FROM platform.trust_business_change_documents d,
              jsonb_array_elements(d.changes) WITH ORDINALITY c(value, at)
        WHERE (d.tenant_id,d.environment_id,d.change_document_id)=($1,$2,$3)
          AND c.value->>'fieldId'=ANY($4::text[])
          AND c.value#>'{newState,value,undone}' IS NOT NULL
        ORDER BY c.at`, [context.tenantId, context.environmentId, changeDocumentId, stepFieldIds]));
    if (!stored.rows.length)
        return {};
    return {
        capabilityResult: storedPressNotes(stored.rows.map(({ undone }) => undoneStepSentence(undone, operations))),
    };
}
/**
 * LOST-SAYS-1: what the change document of a press says of these steps of it,
 * by step ID: how each ended and on which record. A step that a rule did not
 * ask for is not there; one that was only started tells the rest by its own
 * receipt.
 */
export async function storedSteps(client, scope, changeDocumentId, stepIds) {
    const { rows } = await client.query(`SELECT c.value->>'fieldId' AS field,c.value#>>'{newState,value,outcome}' AS outcome,
            c.value#>>'{newState,value,targetRecordId}' AS record
       FROM platform.trust_business_change_documents d,
            jsonb_array_elements(d.changes) c(value)
      WHERE (d.tenant_id,d.environment_id,d.change_document_id)=($1,$2,$3)
        AND c.value->>'fieldId'=ANY($4::text[]) AND c.value#>'{newState,value,rule}' IS NULL`, [
        scope.tenantId,
        scope.environmentId,
        changeDocumentId,
        stepIds.map(auditFieldId),
    ]);
    return new Map(stepIds.flatMap((stepId) => {
        const found = rows.find(({ field }) => field === auditFieldId(stepId));
        return found
            ? [[stepId, { outcome: found.outcome, recordId: found.record }]]
            : [];
    }));
}
