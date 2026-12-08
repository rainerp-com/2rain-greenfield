import type {
  LinkedStepPreview,
  LinkedStepReviewLine,
  LinkedStepRunLine,
} from '../../../packages/runtime/src/semantic-operation-gateway.js';

/**
 * LINKED-STEP S1 (note §4, §5, §7): the plain lines a person reads about a
 * linked step -- on the move page of record A before confirming, and on the
 * linked record B afterwards. Generic: any record type whose move declares a
 * linked step, and any record type such a step lands on. Read-only; the engine
 * stays the authority and the writer re-checks at confirm.
 */
const minute = (instant: string | null | undefined) =>
  instant ? `${instant.slice(0, 10)} ${instant.slice(11, 16)} UTC` : '';

/** The names a line needs, resolved under the viewer's own reads. */
export interface LinkedStepNames {
  /** The step's operation label, lower case ("hand over"). */
  readonly step: string;
  /** B's record type label ("Visit"). */
  readonly target: string;
  /** B's display name ("Order A"), or null when the viewer cannot read it. */
  readonly targetName: string | null;
  /** The booked unit's display name ("U-1"), when known. */
  readonly unitName: string | null;
}

const article = (target: string) => `the ${target.toLowerCase()}`;
const targetRef = (names: LinkedStepNames) =>
  names.targetName
    ? `${names.target} ${names.targetName}`
    : `a ${names.target.toLowerCase()} you cannot see`;
const unitRef = (names: LinkedStepNames) => names.unitName ?? 'the unit';
const cap = (text: string) => text.charAt(0).toUpperCase() + text.slice(1);

export function linkedStepLine(
  line: LinkedStepReviewLine,
  names: LinkedStepNames,
): string {
  const target = article(names.target);
  switch (line.outcome) {
    case 'handOver':
      return `This will also ${names.step} ${unitRef(names)} on ${targetRef(names)}, recorded as ${line.viewerName ?? 'you'} when you confirm.`;
    case 'alreadyOut':
      return `${cap(unitRef(names))} was already handed over on ${targetRef(names)}${line.handedOverByName ? ` by ${line.handedOverByName}` : ''} at ${minute(line.handedOverAt)}. Confirming records that, as ${line.viewerName ?? 'you'}; nothing is handed over again.`;
    case 'notRecorded':
      return `${cap(targetRef(names))} shows ${unitRef(names)} already out, but nobody recorded handing it over there, so this cannot mark it again. Record the hand-over on ${target} first.`;
    case 'linkEmpty':
      return `This record isn't linked to a ${names.target.toLowerCase()}.`;
    case 'noBooking':
      return line.latestState === 'cancelled'
        ? `The booking on ${targetRef(names)} was cancelled.`
        : line.latestState === 'noShow'
          ? `The booking on ${targetRef(names)} was marked no-show.`
          : line.latestState === 'returned' || line.latestState === 'completed'
            ? `The booking on ${targetRef(names)} is closed.`
            : `There is no open booking on ${targetRef(names)}.`;
    case 'notConfirmed':
      return `The booking on ${targetRef(names)} isn't confirmed yet.`;
    case 'notStarted':
      return `The booking on ${targetRef(names)} starts at ${minute(line.agreed?.start)}; it can't be handed over before then.`;
    case 'ended':
      return `The booked hours on ${targetRef(names)} ended at ${minute(line.agreed?.end)}; change the booking's hours on ${target} before handing over.`;
    case 'permission':
      return `You can't hand over on ${names.target.toLowerCase()}s.`;
    case 'tryAgain':
      return 'Something changed while you confirmed; try again.';
    case 'stale':
      return `${cap(targetRef(names))} changed; check and confirm again.`;
    case 'unavailable':
      return `The linked ${names.target.toLowerCase()} can't be found.`;
    case 'refused':
      return `${cap(targetRef(names))} could not be handed over.`;
  }
}

/** The review's summary: one line per step, and whether it can be confirmed. */
export function linkedStepSummary(
  review: LinkedStepPreview,
  label: (line: LinkedStepReviewLine) => LinkedStepNames,
): { readonly text: string; readonly confirmable: boolean } {
  return {
    text: review.lines
      .map((line) => linkedStepLine(line, label(line)))
      .join(' '),
    confirmable: review.linkedSteps !== undefined,
  };
}

/**
 * B's line for one run (note §7): which record's move did it, who handed over
 * and when. `source` is A's type label and display name ("Delivery D-33").
 */
export function linkedStepRunLine(
  run: LinkedStepRunLine,
  source: string,
): string {
  const by = run.handedOverByName ? ` by ${run.handedOverByName}` : '';
  return run.outcome === 'handedOver'
    ? `Handed over${by} at ${minute(run.handedOverAt)}, from ${source}.`
    : `${source} completed on ${minute(run.createdAt)}; already handed over${by} at ${minute(run.handedOverAt)}.`;
}

/** B's block: a titled list, or nothing when no run names this record. */
export function renderLinkedStepRuns(lines: readonly string[]): string {
  if (lines.length === 0) return '';
  const escape = (text: string) =>
    text
      .replaceAll('&', '&amp;')
      .replaceAll('<', '&lt;')
      .replaceAll('>', '&gt;')
      .replaceAll('"', '&quot;')
      .replaceAll("'", '&#39;');
  return `<section class="linked-step-runs" data-linked-step-runs aria-label="Linked hand-overs"><h2>Linked hand-overs</h2><ul>${lines.map((line) => `<li>${escape(line)}</li>`).join('')}</ul></section>`;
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
