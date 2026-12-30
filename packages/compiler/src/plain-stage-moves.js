/**
 * FACTS-OF-DATES-1: how an example record is brought into a stage. A save may
 * ask for the stage of a linked record, and a record is always made in the
 * first one, so its example is moved there by the record's own actions, and
 * only by those that wait for nothing: no rule, condition, approval or step on
 * another record. Each stage with the shortest way; the first with none.
 */
import { compiledApprovalBindings } from '../../canonical-model/src/move-approval.js';
import { mergedSteps, stepsOfMove, } from '../../canonical-model/src/merged-steps.js';
import { guardableMachineIds } from './workflows.js';
export function plainStageMoves(revision) {
    let waits;
    let guardable;
    let design;
    return (stateFieldId) => {
        waits ??= new Set([
            ...(revision.formulaRules ?? []).flatMap(({ boundOperationIds }) => boundOperationIds),
            ...compiledApprovalBindings(revision).moves.keys(),
        ]);
        guardable ??= guardableMachineIds(revision);
        const merged = (design ??= mergedSteps(revision));
        const machine = merged.stateMachines.find((one) => one.lifecycle !== 'retired' && one.stateField.fieldId === stateFieldId);
        if (!machine)
            return null;
        const ways = new Map([
            [machine.initialState.targetId, []],
        ]);
        if (!guardable.has(machine.machineId))
            return ways;
        const moves = machine.transitions.flatMap((transition) => {
            const { conditions } = transition;
            const operation = revision.operations.find(({ effect, lifecycle }) => lifecycle === 'active' &&
                effect.kind === 'transitionStateEffect' &&
                effect.transition.targetId === transition.transitionId);
            return operation &&
                !conditions?.length &&
                !stepsOfMove(merged, transition).length &&
                !waits.has(operation.operationId)
                ? [
                    {
                        from: transition.fromState.targetId,
                        to: transition.toState.targetId,
                        by: operation.operationId,
                    },
                ]
                : [];
        });
        for (const from of ways.keys())
            for (const move of moves)
                if (move.from === from && !ways.has(move.to))
                    ways.set(move.to, [...ways.get(from), move.by]);
        return ways;
    };
}
