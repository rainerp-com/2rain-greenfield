import { parsePinnedOperationCatalog, } from '../../runtime/src/semantic-operation-gateway.js';
import { actionKind, stepRequestKey } from '../../runtime/src/step-actions.js';
import { registeredQueryFromPinnedView } from '../../runtime/src/semantic-query-gateway.js';
import { draftedType } from './step-draft.js';
/** An undo does this many parts at the most. */
const PARTS = 60;
const stepsOf = (operation) => operation?.effect.kind === 'transitionStateEffect'
    ? (operation.effect.linkedSteps ?? [])
    : [];
export async function readPressHistory(client, view, documents, 
/** The record itself and the types of its lines are told by their own rows. */
own) {
    const catalog = new Map(parsePinnedOperationCatalog(view.projections.operation.payload).map((operation) => [operation.operationId, operation]));
    const asked = documents.filter(({ actionId }) => stepsOf(catalog.get(actionId)).some(({ acts }) => acts !== undefined));
    if (!asked.length)
        return new Map();
    const { rows: presses } = await client.query(`SELECT change_document_id::text AS document,idempotency_key::text AS key,principal_id::text AS principal
       FROM platform.semantic_operation_receipts
      WHERE (tenant_id,environment_id)=($1,$2) AND change_document_id=ANY($3::uuid[])
        AND principal_id=ANY($4::uuid[]) AND release_id=ANY($5::uuid[]) AND action_id=ANY($6::text[])`, [
        view.tenantId,
        view.environmentId,
        asked.map(({ id }) => id),
        asked.map(({ actorId }) => actorId),
        asked.map(({ releaseId }) => releaseId),
        asked.map(({ actionId }) => actionId),
    ]);
    const { documentGenerations } = view.projections.surface.payload;
    const found = new Map();
    for (const { id, actionId, releaseId } of asked) {
        const operation = catalog.get(actionId);
        const press = presses.find(({ document }) => document === id);
        const steps = stepsOf(operation);
        const keys = press
            ? steps.flatMap(({ stepId, acts }) => acts === 'takeBack'
                ? Array.from({ length: PARTS }, (_, part) => stepRequestKey(press.key, `${stepId}:${String(part + 1)}`))
                : [stepRequestKey(press.key, stepId)])
            : [];
        const { rows } = press
            ? await client.query(`SELECT action_id AS action,idempotency_key::text AS key,mutation_result->>'slipId' AS slip,
                  mutation_result->>'documentId' AS document,mutation_result->>'recordId' AS record
             FROM platform.semantic_operation_receipts
            WHERE (tenant_id,environment_id,principal_id,release_id)=($1,$2,$3,$5) AND idempotency_key=ANY($4::uuid[])`, [view.tenantId, view.environmentId, press.principal, keys, releaseId])
            : { rows: [] };
        const made = new Map();
        for (const row of rows.sort((a, b) => keys.indexOf(a.key) - keys.indexOf(b.key))) {
            const step = steps.find(({ stepId }) => stepRequestKey(press.key, stepId) === row.key);
            const did = catalog.get(row.action);
            const drafts = (row.slip ?? row.document)
                ? draftedType(view, (step &&
                    actionKind(step, [...catalog.values()], documentGenerations)) ??
                    'makeSlip', row.action, step?.makes)?.entityId
                : undefined;
            const entityId = drafts ??
                (did &&
                    registeredQueryFromPinnedView(view, did.readBackQueryId)
                        ?.sourceEntityId);
            const recordId = row.slip ?? row.document ?? row.record;
            const fieldId = did && 'openItem' in did
                ? did.openItem
                    ?.item?.numberFieldId
                : undefined;
            if (entityId && recordId && !own.has(entityId))
                made.set(`${entityId} ${recordId}`, {
                    ...made.get(`${entityId} ${recordId}`),
                    entityId,
                    recordId,
                    ...(did && fieldId
                        ? { numbered: { queryId: did.readBackQueryId, fieldId } }
                        : {}),
                });
        }
        const undone = steps.find(({ acts }) => acts === 'takeBack');
        const effect = operation.effect;
        found.set(id, {
            label: operation.label ?? 'An action',
            told: [
                ...new Set([
                    ...stepsOf(undone && catalog.get(undone.operationId)).flatMap(({ onDay }) => onDay ?? []),
                    ...(effect.argumentFieldIds ?? []),
                ]),
            ],
            made: [...made.values()],
        });
    }
    return found;
}
