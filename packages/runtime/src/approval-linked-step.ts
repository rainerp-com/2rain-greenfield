import {
  linkableBooking,
  type StepFieldValue,
} from '../../canonical-model/src/linked-step.js';
import type { RegisteredOperationDefinition } from './semantic-operation-gateway.js';
import { issuedWords, type StepFigures } from './step-actions.js';

/**
 * ONE-DOOR-1 (b): an action that needs an approval may also do a linked step.
 * What is approved is then the record as it is AND the step. This is what the
 * person who decides is told of the step, on every page that offers Approve.
 *
 * - `read`: they may read the linked record: it is named.
 * - `policy`, `unavailable`: they may not, or it could not be read just now:
 *   told that there is one, never which one, and Approve is refused.
 * - `undeclared`: nothing in the release reads a record of that type.
 * - `empty`: the record is linked to nothing now, so the action would stop.
 */
export interface ApprovalLinkedStep {
  /** The design's facts: the step's action and the record type it acts on. */
  readonly operationId: string;
  readonly targetEntityId: string;
  readonly access: 'read' | 'policy' | 'undeclared' | 'unavailable' | 'empty';
  /** STEPS-1 (d): the action goes on when the linked record refuses this move. */
  readonly whenRefused?: 'goOn';
  /** STEPS-1 (c): an engine action: it makes a draft, or runs a clock. */
  readonly acts?: true;
  /** STEPS-2 (a): the field it sets, and to what; the design's facts. */
  readonly setField?: StepFieldValue;
  /** STEPS-1 (c): on the approved record itself, not on a linked one. */
  readonly own?: true;
  /** STEPS-2: it sets a field of what an earlier step makes. */
  readonly made?: true;
  /** STEPS-2: it posts what an earlier step makes; the figures, when `read`. */
  readonly posts?: true;
  readonly figures?: StepFigures;
  /** Only when `read`. */
  readonly targetRecordId?: string;
  /** Its display name under the reader's own read, when it has one. */
  readonly name?: string;
  /** BOOKING-EDGES-1, only when `read`: who has the linked record after it. */
  readonly does?: 'takes' | 'keeps' | 'lets';
}

/** Whether these steps leave the reader free to approve. */
export function approvalStepsReadable(
  steps: readonly Pick<ApprovalLinkedStep, 'access'>[] | undefined,
): boolean {
  return (steps ?? []).every(
    ({ access }) => access === 'read' || access === 'empty',
  );
}

export const APPROVAL_STEP_READ_REQUIRED_SENTENCE =
  'This action also changes a linked record that you may not read, so you cannot approve it. You can decline it; someone who may read both records approves it.';
export const APPROVAL_FIGURES_READ_REQUIRED_SENTENCE =
  'This action also posts figures that you may not read, so you cannot approve it. You can decline it; someone who may read them approves it.';
export const APPROVAL_STEP_READ_UNAVAILABLE_SENTENCE =
  'This action also changes a linked record that could not be read just now, so it cannot be approved. Try again in a moment, or decline it.';

export const APPROVAL_STEP_READ_UNDECLARED_SENTENCE =
  'This action also changes a linked record, and this application has nothing that reads a record of its type for a person, so nobody can approve it. You can decline it; the owner can ask the assistant in Customize to take the approval off.';
/** STEPS-2: the day is part of what is approved, so it ends with that day. */
export const approvalDayWords = (day: string): string =>
  `It holds only for ${day}, the day it was asked in the company: an action confirmed on a later day needs a new approval.`;

/** STEPS-2: said when the approver sees no lines of what is issued. */
const missingLines = ({ lines }: StepFigures): string =>
  !lines
    ? 'Its lines could not be shown here.'
    : lines.tables.length
      ? ''
      : 'Its lines are not shown here: the page of that record has no table of them.';

/** Why Approve is not offered, or null when the steps do not stand in the way. */
export function approvalStepRefusal(
  steps: readonly Pick<ApprovalLinkedStep, 'access' | 'posts'>[] | undefined,
): string | null {
  if (approvalStepsReadable(steps)) return null;
  const barred = steps!.filter(({ access }) => access === 'policy');
  return barred.length
    ? barred.every(({ posts }) => posts)
      ? APPROVAL_FIGURES_READ_REQUIRED_SENTENCE
      : APPROVAL_STEP_READ_REQUIRED_SENTENCE
    : steps!.some(({ access }) => access === 'undeclared')
      ? APPROVAL_STEP_READ_UNDECLARED_SENTENCE
      : APPROVAL_STEP_READ_UNAVAILABLE_SENTENCE;
}

/** One step in words, for the person who decides. */
export function approvalStepSentence(
  step: ApprovalLinkedStep,
  operations: readonly RegisteredOperationDefinition[],
  words: {
    /** The linked record type's name ("Visit"). */
    readonly target: string;
    readonly state: (stateId: string) => string;
    /** STEPS-1: one of several: what is done together is said once, after them. */
    readonly listed?: boolean;
    /** STEPS-2 (a): what a field, or a choice of it, is called. */
    readonly field?: (id: string) => string;
  },
): string {
  const operation = operations.find(
    ({ operationId }) => operationId === step.operationId,
  );
  const set = step.setField;
  const called = words.field ?? ((id: string) => id);
  const does = set
    ? `“Set ${called(set.fieldId)} to ${
        set.value.kind === 'today'
          ? 'the day the person confirms'
          : set.value.kind === 'field'
            ? `the day in ${called(set.value.fieldId)}`
            : typeof set.value.value === 'boolean'
              ? set.value.value
                ? 'yes'
                : 'no'
              : set.value.value.includes(':option.')
                ? called(set.value.value)
                : set.value.value
      }”`
    : `“${operation?.label ?? 'A step'}”`;
  const target = words.target;
  if (step.posts)
    return step.access === 'read'
      ? `This action also does ${does} on the ${target} it makes: ${step.figures ? [step.figures.summary, issuedWords(step.figures), step.figures.issued ? missingLines(step.figures) : ''].filter(Boolean).join(' ') : 'its figures could not be shown.'} Your approval covers exactly these figures. If one of them changes before the action is confirmed, nothing is posted and an approval is asked for again.${step.figures?.day ? ` ${approvalDayWords(step.figures.day)}` : ''}`
      : `This action also does ${does} on the ${target} it makes, whose figures ${step.access === 'policy' ? 'you may not read' : 'could not be read just now'}. Your approval would cover them too.`;
  if (step.access === 'empty')
    return `This action also does ${does} on the ${target} it links to. It is linked to none now, so the action stops until it is, and then needs a new approval.`;
  if (step.access !== 'read')
    return `This action also does ${does} on a linked ${target} that ${step.access === 'policy' ? 'you may not read' : step.access === 'undeclared' ? 'nobody can read here' : 'could not be read just now'}. Your approval would cover that too.`;
  const together = words.listed
    ? ''
    : ', in the same confirmation: both are done, or neither';
  if (set && step.made)
    return `This action also does ${does} on the ${target} it makes${together}. Your approval covers this step and its value.`;
  if (set)
    return `This action also does ${does} on ${target} ${step.name ?? step.targetRecordId}${together}. Your approval covers this step and its value.`;
  if (step.acts)
    return `This action also does ${does} on ${step.own ? 'this record itself' : `${target} ${step.name ?? step.targetRecordId}`}${together}. Your approval covers this step, but not its figures: what it drafts is worked out when the action is confirmed, and the person who confirms reads it first.`;
  const effect = operation?.effect;
  const from =
    effect?.kind === 'transitionStateEffect'
      ? `, from ${words.state(effect.fromStateId)} to ${words.state(effect.toStateId)}`
      : '';
  const linked = `${target} ${step.name ?? step.targetRecordId}`;
  const has =
    step.does === undefined
      ? ''
      : step.does === 'lets'
        ? ` After it this record no longer has ${linked}.`
        : ` After it this record ${step.does === 'takes' ? 'has' : 'still has'} ${linked}, and nobody can book it until it is let go.`;
  // DELIVER-UNIT-1: the approver is told that stock moves with it.
  const stock =
    operation && linkableBooking(operation)?.stockOperationId
      ? ' Stock moves with it: one unit, between the place it is kept at and the place it is out at.'
      : '';
  return `This action also does ${does} on ${linked}${from}${step.whenRefused ? `${words.listed ? ':' : ', in the same confirmation:'} if the ${target}'s own rules refuse it then, the action goes on without it` : together}.${stock}${has} Your approval covers this step. A later change of the ${target} does not end your approval; the ${target}'s own checks run when the action is confirmed.`;
}
