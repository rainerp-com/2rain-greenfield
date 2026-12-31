import { createHash } from 'node:crypto';

import { sourceOfOneRecord, toldColumns } from './engine-source-shape.js';
import {
  registerEngineSourceProvider,
  type EngineSourceDeclaration,
} from './engine-sources.js';
import { active, rows, target, type Json } from './record-fact.js';

/**
 * OUTSIDE-1-A2: "What this step still needs", for the page of the record. There
 * is one source for each action of a type that asks something, so a company
 * chooses the step where it chooses any other thing the system knows of a
 * record; no part and no line of the program names a type or a step.
 */
export const STEP_NEEDS_PROVIDER = 'northstar.needs';
export const STEP_NEEDS_COLUMNS = toldColumns(STEP_NEEDS_PROVIDER, [
  ['what', 'What it needs'],
  ['state', 'Where it stands'],
  ['why', 'What is missing'],
]);
/** Kept with the design that placed it: an ID never comes to mean another
 * action, so it is made of the action's own. */
export function stepNeedsSource(operationId: string): string {
  const source = `${STEP_NEEDS_PROVIDER}:source.${operationId.replace(':', '.')}`;
  return source.length <= 180
    ? source
    : `${STEP_NEEDS_PROVIDER}:source.long.a${createHash('sha256').update(operationId).digest('hex')}`;
}
/** Whether an engine source is one of these. */
export const isStepNeeds = (sourceId: string): boolean =>
  sourceId.startsWith(`${STEP_NEEDS_PROVIDER}:source.`);
/** The action such a source is about. */
export const stepOfSource = ({
  detail,
}: Pick<EngineSourceDeclaration, 'detail'>): string | undefined =>
  typeof detail?.operationId === 'string' ? detail.operationId : undefined;

export interface AskingStep {
  readonly operationId: string;
  readonly entityId: string;
  readonly action: string;
  /** The stage it starts from. */
  readonly from: string;
}
/** Every action of a design that asks something and refuses without it. */
export function askingSteps(revision: unknown): readonly AskingStep[] {
  const guarded = new Set(
    rows(revision, 'formulaRules')
      .filter(active)
      .flatMap((rule) => (rule.boundOperationIds ?? []) as readonly string[]),
  );
  const operationOf = new Map(
    rows(revision, 'operations').flatMap((operation) => {
      const effect = operation.effect as Json | undefined;
      return active(operation) && effect?.kind === 'transitionStateEffect'
        ? [[target(effect.transition), String(operation.operationId)] as const]
        : [];
    }),
  );
  return rows(revision, 'stateMachines')
    .filter(active)
    .flatMap((machine) =>
      rows(machine, 'transitions').flatMap((move) => {
        const operationId = operationOf.get(String(move.transitionId));
        return operationId !== undefined &&
          (guarded.has(operationId) ||
            rows(move, 'conditions').some((one) => one.otherwise === 'refuse'))
          ? [
              {
                operationId,
                entityId: target(machine.entity),
                action: String(move.label),
                from: String(
                  rows(machine, 'states').find(
                    (state) => state.stateId === target(move.fromState),
                  )?.label ?? '',
                ),
              },
            ]
          : [];
      }),
    );
}

registerEngineSourceProvider({
  provider: STEP_NEEDS_PROVIDER,
  sources: (revision) => {
    const steps = askingSteps(revision);
    return steps.flatMap(({ operationId, entityId, action, from }) => {
      // Several actions may have one name, each from a stage of its own.
      const alone =
        steps.filter(
          (one) => one.entityId === entityId && one.action === action,
        ).length === 1;
      return sourceOfOneRecord(revision, {
        sourceId: stepNeedsSource(operationId),
        label: `What “${action}”${alone ? '' : ` from ${from}`} still needs`,
        row: `One thing “${action}” asks before it goes on.`,
        columns: STEP_NEEDS_COLUMNS,
        typeIds: [entityId],
      }).map((source) => ({ ...source, detail: { operationId } }));
    });
  },
});
