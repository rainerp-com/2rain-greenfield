/**
 * STEPS-1: the words for an action that does a short list of steps, and for a
 * step that may stay undone, for the owner's form, the assistant and whoever
 * approves the design. One place, so none of them can say something else.
 */
import { relationLabels } from './relation-labels.js';

type Json = Record<string, unknown>;

interface Design {
  readonly entities: readonly {
    readonly entityId?: unknown;
    readonly label?: unknown;
  }[];
  readonly operations?: readonly Json[] | undefined;
  readonly relations?: readonly Json[] | undefined;
  readonly stateMachines?: readonly Json[] | undefined;
}

const refOf = (value: unknown) =>
  (value as { readonly targetId?: unknown } | undefined)?.targetId;

/** What becomes of the action when the linked record's own rules say no. */
export function goesOnSentence(
  source: string,
  target: string,
  step: string,
): string {
  const lower = target.toLowerCase();
  return `If the ${lower}'s own rules refuse ${step} — it is in another stage, a check refuses, or an approval is missing — the ${source.toLowerCase()} goes on without it, and the page says what did not happen and why. A person who may not do ${step} stops everything: a missing right is never passed over.`;
}

/** The list one action does now, numbered in the order the steps run. */
export function stepListSentence(
  source: string,
  action: string,
  steps: readonly string[],
): string {
  return `“${action}” on a ${source} does ${String(steps.length)} steps in this order, all of them or none: ${steps.map((step, at) => `${String(at + 1)}. ${step}`).join('; ')}.`;
}

/** Each action whose list of two or more steps is new or changed. */
export function stepListSentences(from: Design, to: Design): string[] {
  const lists = (design: Design) => {
    const linkLabel = relationLabels(design as never);
    const labelOf = (
      rows: readonly Json[] | undefined,
      key: string,
      id: unknown,
    ) => String(rows?.find((row) => row[key] === id)?.label ?? id);
    const entity = (id: unknown) =>
      labelOf(design.entities as readonly Json[], 'entityId', id);
    return new Map(
      (design.stateMachines ?? [])
        .filter((machine) => machine.lifecycle !== 'retired')
        .flatMap((machine) =>
          ((machine.transitions ?? []) as Json[]).flatMap((transition) => {
            const steps = (transition.linkedSteps ?? []) as Json[];
            if (steps.length < 2) return [];
            return [
              [
                String(transition.transitionId),
                stepListSentence(
                  entity(refOf(machine.entity)),
                  String(transition.label),
                  steps.map((step) => {
                    const relation = design.relations?.find(
                      (row) => row.relationId === step.relationId,
                    );
                    return `“${labelOf(design.operations, 'operationId', step.operationId)}” on the ${entity(refOf(relation?.targetEntity))} its “${linkLabel(String(step.relationId))}” link names${step.whenRefused ? ' (may stay undone)' : ''}`;
                  }),
                ),
              ] as const,
            ];
          }),
        ),
    );
  };
  const before = lists(from);
  return [...lists(to)]
    .filter(([id, sentence]) => before.get(id) !== sentence)
    .map(([, sentence]) => sentence);
}
