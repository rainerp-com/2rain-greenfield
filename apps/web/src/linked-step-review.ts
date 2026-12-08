import type {
  LinkedStepPreview,
  LinkedStepReviewLine,
} from '../../../packages/runtime/src/semantic-operation-gateway.js';

/**
 * LINKED-STEP S1 (note §4, §5): the plain lines a person reads on a move page
 * whose action also does a linked step. Read-only, from `prepareMoveReview`;
 * the engine stays the authority and the writer re-checks at confirm.
 */
const minute = (instant: string | null | undefined) =>
  instant ? `${instant.slice(0, 10)} ${instant.slice(11, 16)} UTC` : '';

export function linkedStepLine(
  line: LinkedStepReviewLine,
  stepLabel: string,
  targetLabel: string,
): string {
  const target = targetLabel.toLowerCase();
  switch (line.outcome) {
    case 'handOver':
      return `This will also ${stepLabel} on the ${target} it links to (recorded when you confirm).`;
    case 'alreadyOut':
      return `Already handed over on the ${target} at ${minute(line.handedOverAt)}. Confirming records that; nothing is handed over again.`;
    case 'linkEmpty':
      return `This record isn't linked to a ${target}.`;
    case 'noBooking':
      return line.latestState === 'cancelled'
        ? `The ${target}'s booking was cancelled.`
        : line.latestState === 'noShow'
          ? `The ${target}'s booking was marked no-show.`
          : line.latestState === 'returned' || line.latestState === 'completed'
            ? `The ${target}'s booking is closed.`
            : `The ${target} has no open booking.`;
    case 'notConfirmed':
      return `The ${target}'s booking isn't confirmed yet.`;
    case 'notStarted':
      return `The ${target}'s booking starts at ${minute(line.agreed?.start)}; it can't be handed over before then.`;
    case 'ended':
      return `The ${target}'s booked hours ended at ${minute(line.agreed?.end)}; change the booking's hours on the ${target} before handing over.`;
    case 'permission':
      return `You can't hand over on ${target}s.`;
    case 'tryAgain':
      return 'Something changed while you confirmed; try again.';
    case 'stale':
      return `The ${target} changed; check and confirm again.`;
    case 'unavailable':
      return `The linked ${target} can't be found.`;
    case 'refused':
      return `The ${target} could not be handed over.`;
  }
}

/** The review's summary: one line per step, and whether it can be confirmed. */
export function linkedStepSummary(
  review: LinkedStepPreview,
  label: (line: LinkedStepReviewLine) => {
    readonly step: string;
    readonly target: string;
  },
): { readonly text: string; readonly confirmable: boolean } {
  return {
    text: review.lines
      .map((line) => {
        const names = label(line);
        return linkedStepLine(line, names.step, names.target);
      })
      .join(' '),
    confirmable: review.linkedSteps !== undefined,
  };
}

/** A refusal raised at confirm, by its reason (the transaction rolled back). */
export function linkedStepRefusalReason(
  error: unknown,
): LinkedStepReviewLine['outcome'] | null {
  if (
    typeof error === 'object' &&
    error !== null &&
    (error as { code?: unknown }).code === 'MODULE_LINKED_STEP_REFUSED'
  ) {
    const reason = (error as { details?: { reason?: unknown } }).details
      ?.reason;
    return typeof reason === 'string'
      ? (reason as LinkedStepReviewLine['outcome'])
      : 'refused';
  }
  return null;
}
