export function approvedStepSentence(source, action, target) {
    return `The approval of ${action} on a ${source} covers this step too: whoever approves reads both, and a person who may not read the ${target} cannot approve it. An approval given before the step was added does not count.`;
}
import { mergedSteps, stepsOfMove, } from '../../canonical-model/src/merged-steps.js';
/** Each action whose approval newly covers a step in this change. */
export function approvedStepSentences(from, to) {
    const label = (definition, id) => String(definition.entities.find((entity) => entity.entityId === id)?.label ?? id);
    const both = (stored) => {
        const definition = mergedSteps(stored);
        return new Map((definition.stateMachines ?? [])
            .filter((machine) => machine.lifecycle !== 'retired')
            .flatMap((machine) => (machine.transitions ?? []).flatMap((transition) => {
            if (!transition.approval)
                return [];
            return stepsOfMove(definition, transition).map((step) => {
                const relation = (definition.relations ?? []).find((candidate) => candidate.relationId === step.relationId);
                return [
                    `${String(transition.transitionId)} ${String(step.operationId)} ${String(step.relationId)}`,
                    approvedStepSentence(label(definition, machine.entity.targetId), String(transition.label), label(definition, (relation?.targetEntity ?? machine.entity)
                        .targetId)),
                ];
            });
        })));
    };
    const before = both(from);
    return [...both(to)]
        .filter(([id]) => !before.has(id))
        .map(([, sentence]) => sentence);
}
