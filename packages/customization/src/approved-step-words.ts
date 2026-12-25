/**
 * ONE-DOOR-1 (b): the words for an action that needs an approval and also does
 * a linked step, for the owner's form, the assistant and whoever approves the
 * design. One sentence, so none of them can say something else.
 */
type Json = Record<string, unknown>;

export function approvedStepSentence(
  source: string,
  action: string,
  target: string,
): string {
  return `The approval of ${action} on a ${source} covers this step too: whoever approves reads both, and a person who may not read the ${target} cannot approve it. An approval given before the step was added does not count.`;
}

import {
  mergedSteps,
  stepsOfMove,
} from '../../canonical-model/src/merged-steps.js';

interface Design {
  readonly entities: readonly {
    readonly entityId?: unknown;
    readonly label?: unknown;
  }[];
  readonly relations?: readonly Json[] | undefined;
  readonly stateMachines?: readonly Json[] | undefined;
}

/** Each action whose approval newly covers a step in this change. */
export function approvedStepSentences(from: Design, to: Design): string[] {
  const label = (definition: Design, id: unknown) =>
    String(
      definition.entities.find((entity) => entity.entityId === id)?.label ?? id,
    );
  const both = (stored: Design) => {
    const definition = mergedSteps(stored);
    return new Map(
      (definition.stateMachines ?? [])
        .filter((machine) => machine.lifecycle !== 'retired')
        .flatMap((machine) =>
          ((machine.transitions ?? []) as Json[]).flatMap((transition) => {
            if (!transition.approval) return [];
            return stepsOfMove(definition, transition).map((step) => {
              const relation = (definition.relations ?? []).find(
                (candidate) => candidate.relationId === step.relationId,
              );
              return [
                `${String(transition.transitionId)} ${String(step.operationId)} ${String(step.relationId)}`,
                approvedStepSentence(
                  label(definition, (machine.entity as Json).targetId),
                  String(transition.label),
                  label(
                    definition,
                    ((relation?.targetEntity ?? machine.entity) as Json)
                      .targetId,
                  ),
                ),
              ] as const;
            });
          }),
        ),
    );
  };
  const before = both(from);
  return [...both(to)]
    .filter(([id]) => !before.has(id))
    .map(([, sentence]) => sentence);
}
