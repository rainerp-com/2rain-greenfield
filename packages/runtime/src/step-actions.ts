/**
 * STEPS-1 (c): the engine actions of a list. Each runs through the ordinary
 * door of the operation its own button starts -- its permission decision, its
 * checks, its receipt -- inside the one transaction of the action that
 * carries the list, so all of it is committed or none. This file says what
 * such a step sends, how its refusal is told, and how its words join.
 */
import { createHash } from 'node:crypto';

import type {
  CompiledLinkedStep,
  LinkedStepRefusal,
  ReviewedLinkedAction,
} from '../../canonical-model/src/linked-step.js';
import { linkableAction } from '../../canonical-model/src/linked-step.js';
import type { StepActionKind } from '../../canonical-model/src/step-catalog.js';
import { storedPressNotes, type PressSentence } from './press-notes.js';
import { operationFaultOf } from './operation-fault.js';
import type { ImmutableJsonValue } from './request-runtime-view.js';

/** The refusal of a list, whichever step raised it: everything is undone. */
export class StepActionRefusal extends Error {
  override readonly name = 'LinkedStepRefusalError';
  readonly code = 'MODULE_LINKED_STEP_REFUSED' as const;
  readonly details: Readonly<Record<string, string>>;
  constructor(
    readonly reason: LinkedStepRefusal,
    step: Pick<CompiledLinkedStep, 'stepId' | 'operationId'>,
    /** The engine's own error, for the page to put in its words. */
    override readonly cause?: unknown,
  ) {
    super(`linkedStep.${reason}`);
    this.details = Object.freeze({
      reason,
      stepId: step.stepId,
      operationId: step.operationId,
    });
  }
}

export const actionSteps = (
  steps: readonly CompiledLinkedStep[],
): readonly CompiledLinkedStep[] =>
  steps.filter(({ operationKind }) => operationKind === 'action');

/**
 * The request one step of a list writes under: the same press and step give
 * the same one, two steps never do. An automation then hears each of two
 * steps that do one action, and the list's own request stays the press's.
 */
export function stepRequestId(pressKey: string, stepId: string): string {
  const hex = createHash('sha256')
    .update(`northstar.step-request/v1:${pressKey}:${stepId}`)
    .digest('hex');
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-8${hex.slice(13, 16)}-8${hex.slice(17, 20)}-${hex.slice(20, 32)}`;
}

/** Which entry of the catalogue a pinned action step is. */
export function actionKind(
  step: CompiledLinkedStep,
  operations: readonly unknown[],
  documentGenerations: unknown,
): StepActionKind | null {
  return (
    linkableAction(
      { operations, documentGenerations } as unknown as Parameters<
        typeof linkableAction
      >[0],
      step.operationId,
      step.targetEntityId,
    )?.kind ?? null
  );
}

/**
 * What the step's button would send: the record, never a value of the
 * person's. A question the button asks is answered as when it is left empty,
 * which the review says before the yes.
 */
export function actionInput(
  kind: StepActionKind,
  reviewed: ReviewedLinkedAction,
  revision: number | null,
  step: Pick<CompiledLinkedStep, 'setField'> = {},
): Record<string, ImmutableJsonValue> | null {
  const recordId = reviewed.targetRecordId;
  switch (kind) {
    case 'setField':
      // The value is the one the person read, bound by the reviewed token.
      return revision === null || !step.setField || reviewed.value === undefined
        ? null
        : {
            recordId,
            expectedRevision: revision,
            patch: { [step.setField.fieldId]: reviewed.value },
          };
    case 'makeSlip':
    case 'clockIn':
      return { recordId };
    case 'clockOut':
      // Not clocked in here: the engine is asked with an entry that is not
      // there, so its own words would be "not yours"; the step says so first.
      return reviewed.entryId && reviewed.entryRevision
        ? {
            recordId,
            arguments: {
              entryId: reviewed.entryId,
              entryRevision: reviewed.entryRevision,
            },
          }
        : null;
    case 'makeRecord':
    case 'billLines':
      return revision === null
        ? null
        : { recordId, expectedRevision: revision };
  }
}

/** STEPS-2 (a): whether what a person read is still what the design says. A day
 * was fixed when they read it; a value the owner chose is that value. */
export const reviewedValueStands = (
  step: Pick<CompiledLinkedStep, 'setField'>,
  value: string | boolean | undefined,
): boolean =>
  step.setField === undefined
    ? value === undefined
    : step.setField.value.kind === 'today'
      ? typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/u.test(value)
      : value === step.setField.value.value;

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

const sentencesOf = (
  result: ImmutableJsonValue | undefined,
): readonly PressSentence[] => {
  if (!isRecord(result) || !Array.isArray(result.notes)) return [];
  const reads = Array.isArray(result.noteReads) ? result.noteReads : [];
  return result.notes.flatMap((text, at) =>
    typeof text === 'string'
      ? [
          {
            text,
            plain: String((reads[at] as { plain?: unknown })?.plain ?? text),
            about: ((reads[at] as { about?: readonly string[] })?.about ??
              []) as readonly string[],
          },
        ]
      : [],
  );
};

/** What the page says after the list: each action by name, then its notes. */
export function joinedStepNotes(
  own: ImmutableJsonValue | undefined,
  actions: readonly {
    readonly label: string;
    readonly result: ImmutableJsonValue | undefined;
  }[],
): ImmutableJsonValue {
  return storedPressNotes([
    ...sentencesOf(own),
    ...actions.flatMap(({ label, result }) => {
      const text =
        isRecord(result) && result.drafted === 0
          ? `“${label}” was done with it: nothing new was drafted.`
          : `“${label}” was done with it.`;
      return [{ text, plain: text, about: [] }, ...sentencesOf(result)];
    }),
  ]) as unknown as ImmutableJsonValue;
}

/** A fault that passes (another person's locks, a lost connection): try again. */
export const isPassingFault = (error: unknown): boolean =>
  operationFaultOf(error) === 'passing';
