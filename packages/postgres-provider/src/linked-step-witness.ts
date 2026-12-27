/**
 * STEP-REQUIRED-1: what the review of a move with linked steps has to answer
 * on a record that release verification has just made. For each step there is
 * ONE right answer, worked out from facts the check reads itself; anything
 * else, an unknown outcome too, stops the go-live. Nothing here reads the
 * database, and nothing is confirmed.
 */
import {
  staysWhereItIs,
  type CompiledLinkedStep,
} from '../../canonical-model/src/linked-step.js';
import {
  stepOutcome,
  type StepDoes,
} from '../../canonical-model/src/record-hold.js';
import {
  STEP_CATALOG,
  stepFamily,
} from '../../canonical-model/src/step-catalog.js';
import type { LinkedStepPreview } from '../../runtime/src/semantic-operation-gateway.js';

/** What the check knows of one step before it reads the review. */
export interface WitnessedStep {
  readonly step: CompiledLinkedStep;
  /** The record its link names: one the check made. Null: the link is empty.
   * Absent: the step follows no link. */
  readonly linked?: {
    readonly recordId: string;
    readonly revision: number;
  } | null;
  /** A hand-over or a return: what the database lets the checking person do
   * with the linked type. The rights of a type, or of a booking role, that is
   * new in this change are given only when it goes live, so the database
   * refuses the read (`unavailable`) or the press (`permission`) until then. */
  readonly rights?: { readonly read: boolean; readonly press: boolean };
  /** A move of the linked record. */
  readonly move?: {
    readonly fromStateId: string;
    readonly toStateId: string;
    /** The stage in which a new record of the linked type stands. */
    readonly newStateId: string | null;
    /** The linked type's other moves that begin in that stage. */
    readonly others: ReadonlySet<string>;
    readonly needsApproval: boolean;
    readonly mayMove: boolean;
    readonly does: StepDoes;
    readonly stopped: ReadonlySet<string>;
  };
}

interface RightAnswer {
  readonly outcomes: readonly string[];
  /** Whether the step can run on the new record. */
  readonly runs: boolean;
  /** The record goes its own way: by another move than the step's. */
  readonly away?: boolean;
}
const stops = (outcome: string): RightAnswer => ({
  outcomes: [outcome],
  runs: false,
});

function moveAnswer(
  { step, move }: WitnessedStep,
  /** The pressed move needs an approval, which covers the step as designed. */
  ownApproval: boolean,
): RightAnswer | null {
  // Without the first stage from the design itself nothing is known.
  if (!move || move.newStateId === null) return null;
  const at = stepOutcome(
    move.does,
    { from: move.fromStateId, to: move.toStateId },
    move.stopped,
    { state: move.newStateId, has: false, had: false, others: false },
  );
  // Nobody has a new record: it stands free, or goes its own way from there.
  const outcomes =
    at === 'free' ? ['letGo'] : at === 'elsewhere' ? ['letGo', 'move'] : [at];
  if (ownApproval && (at === 'elsewhere' || outcomes.some(staysWhereItIs)))
    return stops('notAsApproved');
  const goesOn = (outcome: string) =>
    step.whenRefused === 'goOn' &&
    (STEP_CATALOG.move.mayPass ?? []).some((passed) => passed === outcome);
  const outcome =
    at === 'move' && move.needsApproval ? 'needsApproval' : outcomes[0]!;
  if (
    !move.mayMove &&
    !staysWhereItIs(outcome) &&
    (outcome !== 'wrongState' || goesOn(outcome))
  )
    return stops('permission');
  if (outcome === 'wrongState' || outcome === 'needsApproval')
    return { outcomes: [outcome], runs: goesOn(outcome) };
  return { outcomes, runs: true, away: at === 'elsewhere' };
}

/** The one right answer to a step on the new record; null when unknown. */
function rightAnswer(
  witnessed: WitnessedStep,
  ownApproval: boolean,
): RightAnswer | null {
  const { step, linked } = witnessed;
  if (linked === null) return stops('linkEmpty');
  switch (stepFamily(step)) {
    // The check runs no engine action, so none of them may come to a yes.
    case 'action':
      return stops('refused');
    case 'booking':
      // Nothing is ever booked on a record the check made.
      if (!witnessed.rights) return null;
      return stops(
        !witnessed.rights.read
          ? 'unavailable'
          : witnessed.rights.press
            ? 'noBooking'
            : 'permission',
      );
    case 'move':
      return moveAnswer(witnessed, ownApproval);
  }
}

export interface WitnessedReview {
  readonly review: LinkedStepPreview;
  readonly grant?: string | undefined;
}

/**
 * Why the review is wrong, with the step it is about; null when it is right.
 * A token is right only when every step is a move that can run on the new
 * record; it then names exactly those records, as they are.
 */
export function linkedStepWitnessProblem(
  design: {
    readonly steps: readonly WitnessedStep[];
    /** The pressed move needs an approval; nobody gave one. */
    readonly ownApproval: boolean;
  },
  { review, grant }: WitnessedReview,
): { readonly stepId: string | null; readonly problem: string } | null {
  const all = [
    ...review.lines.map((line) => ({ family: 'booking', line })),
    ...(review.moveLines ?? []).map((line) => ({ family: 'move', line })),
    ...(review.actionLines ?? []).map((line) => ({ family: 'action', line })),
  ];
  const wrong = (stepId: string | null, problem: string) => ({
    stepId,
    problem,
  });
  if (!design.steps.length || all.length !== design.steps.length)
    return wrong(null, 'the review does not have one line for each step');
  let runs = !design.ownApproval;
  for (const witnessed of design.steps) {
    const { step, linked, move } = witnessed;
    const { stepId } = step;
    const found = all.filter(({ line }) => line.stepId === stepId);
    const [told] = found;
    if (!told || found.length > 1 || told.family !== stepFamily(step))
      return wrong(stepId, 'the review does not have one line for the step');
    const right = rightAnswer(witnessed, design.ownApproval);
    if (!right || !right.outcomes.includes(told.line.outcome))
      return wrong(
        stepId,
        `the review answered “${told.line.outcome}”, and the right answer is ${right ? right.outcomes.map((one) => `“${one}”`).join(' or ') : 'not known'}`,
      );
    if (
      linked !== undefined &&
      told.line.targetRecordId !== (linked?.recordId ?? null)
    )
      return wrong(stepId, 'the review is about another record');
    if (
      'latestState' in told.line &&
      (told.line.latestState != null || told.line.resourceRecordId != null)
    )
      return wrong(stepId, 'the review tells of a booking nobody made');
    if (
      linked &&
      move &&
      'currentStateId' in told.line &&
      told.line.currentStateId !== move.newStateId
    )
      return wrong(stepId, 'the review shows another stage of the new record');
    // The move a person reads about: the step's own, and another one of the
    // linked type, from its first stage, only where the record goes away.
    if (move && 'currentStateId' in told.line) {
      const named = told.line.operationId;
      const own = named === step.operationId;
      if (
        right.away
          ? own
            ? told.line.outcome === 'move'
            : !move.others.has(named)
          : !own
      )
        return wrong(
          stepId,
          'the review names another move than the step does',
        );
    }
    // A rule's step is asked of the rule, and the check asks none.
    runs &&= right.runs && !step.rule;
  }
  const reviewed = review.linkedSteps;
  if (!runs)
    return grant !== undefined || reviewed !== undefined
      ? wrong(null, 'the review came to a yes that nobody may give here')
      : null;
  if (grant === undefined || reviewed?.length !== design.steps.length)
    return wrong(null, 'the review did not come to the yes it should offer');
  for (const [index, { step, linked }] of design.steps.entries()) {
    const entry = reviewed[index]!;
    const told = review.moveLines?.find((line) => line.stepId === step.stepId);
    const outcome = told?.outcome;
    // The yes names a move only where it is not the step's own.
    const other =
      outcome === 'move' && told?.operationId !== step.operationId
        ? told?.operationId
        : undefined;
    if (
      !linked ||
      entry.stepId !== step.stepId ||
      !('targetRecordId' in entry) ||
      entry.targetRecordId !== linked.recordId ||
      entry.targetRevision !== linked.revision ||
      ('operationId' in entry ? entry.operationId : undefined) !== other ||
      entry.expect !==
        (outcome === 'wrongState' || outcome === 'needsApproval'
          ? 'notMoved'
          : outcome)
    )
      return wrong(
        step.stepId,
        'the yes covers something else than the review',
      );
  }
  return null;
}
