import { documentGenerationsOf, readyStagesProblem, } from '../../canonical-model/src/document-generation.js';
import { billStagesOf, listOr } from '../../canonical-model/src/bill-stages.js';
import { normalizeApplicationPackage, VersionedNormalizedApplicationPackageSchema, } from '../../canonical-model/src/index.js';
import { DeclareDocumentGenerationSchema, } from './document-generation.js';
export function readyButtons(source) {
    const parsed = VersionedNormalizedApplicationPackageSchema.safeParse(source);
    const def = (parsed.success ? parsed.data : normalizeApplicationPackage(source));
    return documentGenerationsOf(def).flatMap((button) => {
        const stages = billStagesOf(def, button.sourceEntityId)
            .filter(({ id, cancelled }) => button.gateStateIds?.length
            ? button.gateStateIds.includes(id)
            : !cancelled)
            .map(({ id, label }) => ({ id, label }));
        return stages.length &&
            readyStagesProblem(def, { ...button, readyStateIds: [stages[0].id] }) ===
                null
            ? [
                {
                    button: button.operationId,
                    source: button.sourceEntityId,
                    label: button.label,
                    description: `${def.entities.find((e) => e.entityId === button.sourceEntityId)?.label ?? button.sourceEntityId} · ${button.label}`,
                    stages,
                    now: button.readyStateIds ?? [],
                },
            ]
            : [];
    });
}
/** What the form, the approver and the assistant read. */
export const readySentence = (type, button, stages) => stages.length
    ? `The list “Ready to bill”, which you make with one press under “Save a list view”, holds every ${type} record that is ${listOr(stages)} and of which “${button}” has not billed everything, with the amount still to bill, the one that got there first on top. A draft invoice counts as billed while it stands. It is told only to somebody who may read ${type}, its lines and that kind of invoice. It bills nothing by itself. A record that leaves those stages leaves the list.`
    : `The list “Ready to bill” no longer holds ${type} records for “${button}”.`;
export function draftReadyStages(buttons, wanted) {
    const found = buttons.find((one) => one.button === wanted.button);
    if (!found ||
        wanted.states.some((id) => !found.stages.some((stage) => stage.id === id)))
        throw new Error('Choose a listed button that bills the lines of a record, and its listed stages.');
    return DeclareDocumentGenerationSchema.parse({
        kind: 'declareDocumentGeneration',
        schemaVersion: 'v6',
        label: found.label,
        source: found.source,
        target: {
            kind: 'ready',
            button: found.button,
            states: [...new Set(wanted.states)],
        },
    });
}
