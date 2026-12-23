import type { RegisteredOperationDefinition } from './semantic-operation-gateway.js';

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
  /** STEPS-1 (c): on the approved record itself, not on a linked one. */
  readonly own?: true;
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
export const APPROVAL_STEP_READ_UNAVAILABLE_SENTENCE =
  'This action also changes a linked record that could not be read just now, so it cannot be approved. Try again in a moment, or decline it.';

export const APPROVAL_STEP_READ_UNDECLARED_SENTENCE =
  'This action also changes a linked record, and this application has nothing that reads a record of its type for a person, so nobody can approve it. You can decline it; the owner can ask the assistant in Customize to take the approval off.';

/** Why Approve is not offered, or null when the steps do not stand in the way. */
export function approvalStepRefusal(
  steps: readonly Pick<ApprovalLinkedStep, 'access'>[] | undefined,
): string | null {
  if (approvalStepsReadable(steps)) return null;
  return steps!.some(({ access }) => access === 'policy')
    ? APPROVAL_STEP_READ_REQUIRED_SENTENCE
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
  },
): string {
  const operation = operations.find(
    ({ operationId }) => operationId === step.operationId,
  );
  const does = `“${operation?.label ?? 'A step'}”`;
  const target = words.target;
  if (step.access === 'empty')
    return `This action also does ${does} on the ${target} it links to. It is linked to none now, so the action stops until it is, and then needs a new approval.`;
  if (step.access !== 'read')
    return `This action also does ${does} on a linked ${target} that ${step.access === 'policy' ? 'you may not read' : step.access === 'undeclared' ? 'nobody can read here' : 'could not be read just now'}. Your approval would cover that too.`;
  const together = words.listed
    ? ''
    : ', in the same confirmation: both are done, or neither';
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
  return `This action also does ${does} on ${linked}${from}${step.whenRefused ? `${words.listed ? ':' : ', in the same confirmation:'} if the ${target}'s own rules refuse it then, the action goes on without it` : together}.${has} Your approval covers this step. A later change of the ${target} does not end your approval; the ${target}'s own checks run when the action is confirmed.`;
}
