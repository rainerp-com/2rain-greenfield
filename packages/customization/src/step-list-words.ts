/**
 * STEPS-1: the words for an action that does a short list of steps, and for a
 * step that may stay undone, for the owner's form, the assistant and whoever
 * approves the design. One place, so none of them can say something else.
 */
import { linkableAction } from '../../canonical-model/src/linked-step.js';
import type { StepActionKind } from '../../canonical-model/src/step-catalog.js';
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

/**
 * What a list says of itself as a whole. A step that may stay undone is not
 * part of “all or none”: every page says the same of it.
 */
export const listWholeness = (mayStayUndone: boolean): string =>
  mayStayUndone
    ? 'Everything else is done together, or none of it.'
    : 'All of it is done together, or none of it.';

/** `“Take” on the Job itself`, or `on the Visit its “Visit” link names`. */
export function stepPlace(
  step: string,
  target: string,
  link: string | null,
): string {
  return link === null
    ? `“${step}” on the ${target} itself`
    : `“${step}” on the ${target} its “${link}” link names`;
}

const MAKES: Readonly<Record<StepActionKind, (who: string) => string>> = {
  makeSlip: () =>
    'It prepares a slip for everything still to be taken; nothing leaves stock until a person confirms the slip.',
  makeRecord: () => 'It makes the new record as that button does.',
  billLines: () =>
    'It bills the lines onto a draft invoice; the invoice is never issued by this.',
  clockIn: () =>
    'It clocks in the person who confirms, and never anybody else.',
  clockOut: () =>
    'It clocks out the person who confirms, without a note, and never anybody else.',
};

/** What an engine action's step does, for the owner and the approver alike. */
export function actionStepSentence(
  source: string,
  action: string,
  place: string,
  kind: StepActionKind,
): string {
  const draft =
    kind === 'clockIn' || kind === 'clockOut'
      ? ''
      : ' The person reads what it drafts before they confirm.';
  return `When a person confirms “${action}” on a ${source}, the same confirmation also does ${place}. ${MAKES[kind](source)}${draft} The person needs the right to do it themselves; if they may not, or it is refused, nothing of the action happens.`;
}

/** The list one action does now, numbered in the order the steps run. */
export function stepListSentence(
  source: string,
  action: string,
  steps: readonly { readonly words: string; readonly mayStayUndone: boolean }[],
): string {
  return `“${action}” on a ${source} does ${String(steps.length)} steps in this order: ${steps.map(({ words, mayStayUndone }, at) => `${String(at + 1)}. ${words}${mayStayUndone ? ' (may stay undone)' : ''}`).join('; ')}. ${listWholeness(steps.some((step) => step.mayStayUndone))}`;
}

/** The sentence for one stored action step, or null for another kind. */
export function storedActionSentence(
  design: Design,
  machine: Json,
  transition: Json,
  step: Json,
): string | null {
  if (step.operationKind !== 'action') return null;
  const relation = design.relations?.find(
    (row) => row.relationId === step.relationId,
  );
  const targetId = String(refOf(relation?.targetEntity ?? machine.entity));
  const act = linkableAction(
    design as unknown as Parameters<typeof linkableAction>[0],
    String(step.operationId),
    targetId,
  );
  if (!act?.kind) return null;
  const label = (id: unknown) =>
    String(design.entities.find((row) => row.entityId === id)?.label ?? id);
  return actionStepSentence(
    label(refOf(machine.entity)),
    String(transition.label),
    stepPlace(
      String(
        design.operations?.find((row) => row.operationId === step.operationId)
          ?.label ?? step.operationId,
      ),
      label(targetId),
      step.relationId
        ? relationLabels(design as never)(String(step.relationId))
        : null,
    ),
    act.kind,
  );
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
                    return {
                      words: stepPlace(
                        labelOf(
                          design.operations,
                          'operationId',
                          step.operationId,
                        ),
                        entity(refOf(relation?.targetEntity ?? machine.entity)),
                        step.relationId
                          ? linkLabel(String(step.relationId))
                          : null,
                      ),
                      mayStayUndone: step.whenRefused !== undefined,
                    };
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
