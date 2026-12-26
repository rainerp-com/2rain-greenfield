import { passingWords } from '../../../packages/runtime/src/step-actions.js';
import { companyMomentWords } from '../../../packages/runtime/src/company-time.js';
import type {
  LinkedActionReviewLine,
  LinkedMoveReviewLine,
  LinkedStepPreview,
  LinkedStepReviewLine,
  LinkedStepRunLine,
} from '../../../packages/runtime/src/semantic-operation-gateway.js';
import { parsePinnedOperationCatalog } from '../../../packages/runtime/src/semantic-operation-gateway.js';
import { openedRecordSentence } from '../../../packages/runtime/src/opened-record-run.js';
import type { RequestRuntimeView } from '../../../packages/runtime/src/request-runtime-view.js';
import { stillHeldBy } from '../../../packages/canonical-model/src/linked-step.js';

import { whenWords, zoned } from './booking-task.js';
import { listWholeness } from '../../../packages/customization/src/step-list-words.js';

/**
 * LINKED-STEP S1 + S2 (note §4, §5, §7, §11): the plain lines a person reads about a
 * linked step -- on the move page of record A before confirming, and on the
 * linked record B afterwards. Generic: any record type whose move declares a
 * linked step, and any record type such a step lands on. Read-only; the engine
 * stays the authority and the writer re-checks at confirm.
 */
const minute = (instant: string | null | undefined, zone?: string | null) =>
  instant ? companyMomentWords(instant, zone ?? null) : '';

/** The same instant where a time is asked too: in the zone it is typed in. */
const inZone = (instant: string | null | undefined, zone: string | null) =>
  instant && zone ? `${zoned(instant, zone)} (${zone})` : minute(instant, zone);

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
  /** The booked unit's role label, lower case ("vehicle"). */
  readonly unitRole: string;
  /** A's record type label, lower case ("delivery"). */
  readonly source: string;
  /** A's move label, lower case ("complete"). */
  readonly move: string;
  /** DELIVER-UNIT-1: the item and both places its stock moves between, null
   * where the person may not see one. */
  readonly stock?: {
    readonly item: string | null;
    readonly from: string | null;
    readonly to: string | null;
  };
  /** The linked record's other booked units that this leaves as they are. */
  readonly leaves?: readonly (string | null)[];
  /** The type of the record a Return also opens. */
  readonly opens?: string;
  /** EXCHANGE-ASKS-1: a signature place of the other record is empty. */
  readonly unsigned?: string;
  /** In which stage or state the unit may not leave, and who has it there,
   * null where unseen. */
  readonly kept?: {
    readonly state: string;
    readonly heldBy: readonly (string | null)[];
  };
  /** The booking's own sentence for why this step is refused. */
  readonly refused?: string;
  /** LOST-SAYS-1: the zone of the company's calendar. */
  readonly zone?: string | null;
}

const targetRef = (names: LinkedStepNames) =>
  names.targetName
    ? `${names.target} ${names.targetName}`
    : `a ${names.target.toLowerCase()} you cannot see`;
const unitRef = (names: LinkedStepNames) => names.unitName ?? 'the unit';
/** STEPS-1: two links of the record name one record, for the same action. */
const sameTwice = (target: string) =>
  `Two links of this record name ${target}, and this action would do the same step on it twice. Change one of the links first.`;
/** STEPS-1: they name one record that the list has moved by then. */
export const sameRecord = (target: string) =>
  `Two links of this record name ${target}: this action would move it, and then do another step that needs it as it was before. Change one of the links first.`;
const cap = (text: string) => text.charAt(0).toUpperCase() + text.slice(1);

/** DELIVER-UNIT-1: nobody confirms a movement they cannot read. */
export const stockUnseen = (names: LinkedStepNames): boolean =>
  names.stock !== undefined &&
  !(names.stock.item && names.stock.from && names.stock.to);
export const STOCK_UNSEEN =
  'You cannot see the item or the places this moves stock between, so it cannot be confirmed here. Ask whoever manages roles.';

/** What moves in stock with it, and from when the unit's use counts. */
function stockWords(
  line: LinkedStepReviewLine,
  names: LinkedStepNames,
): string {
  const { stock, operation } = line;
  if (stock === undefined) return '';
  const returning = operation === 'return';
  const more = `${momentWords(line)}${leavesWords(returning, names)}`;
  if (stock === null)
    return ` This moves no stock: the unit went out before its role moved stock.${more}`;
  if (stockUnseen(names)) return ` ${STOCK_UNSEEN}`;
  const { item, from, to } = names.stock ?? {};
  return ` Stock: ${stock.quantity} ${stock.unit} of ${item ?? 'its item'}${stock.number === undefined ? '' : `, number ${stock.number},`} moves from ${from ?? 'its place'} to ${to ?? 'its place'}.${more}`;
}

/** From when, or until when, its use counts: with day, time and zone. */
function momentWords({ moment, operation }: LinkedStepReviewLine): string {
  if (!moment) return '';
  const returning = operation === 'return';
  const verb = returning ? 'return' : 'start';
  const said = moment.stated
    ? whenWords(verb, moment.stated, moment.zone)
    : `${whenWords(verb, null, moment.zone)}${moment.zone ? ` It is now ${whenWords(verb, moment.now, moment.zone).replace(/^\S+(?: \S+)? on /u, '')}` : ''}`;
  return ` ${said} Its use ${returning ? 'ends' : 'starts'} then, and what is charged by its use ${returning ? 'stops' : 'counts from'} then.${moment.stated || moment.lateDays === null ? '' : ` If it ${returning ? 'came back' : 'left'} earlier, state the time below before you confirm.`}`;
}

/** "Delivered" must not read as if every booked unit had left. */
function leavesWords(
  returning: boolean,
  { leaves = [], target, targetName }: LinkedStepNames,
): string {
  if (!leaves.length) return '';
  const named = leaves.map((name) => name ?? 'a unit you cannot see');
  return ` It does not ${returning ? 'take back' : 'hand over'} ${named.join(' and ')}, also booked on ${targetName ? `${target} ${targetName}` : `that ${target.toLowerCase()}`}: do that there.`;
}

export function linkedStepLine(
  line: LinkedStepReviewLine,
  names: LinkedStepNames,
): string {
  const returning = line.operation === 'return';
  // DELIVER-UNIT-1: a refusal in the engine's own words, with the names.
  if (line.message) return `${line.message}${stockWords(line, names)}`;
  if (names.refused) return names.refused;
  if (line.opening?.denied)
    return `The same confirmation would also open one ${names.opens ?? 'other'} record, and you may not add one. Nothing can be confirmed here. Ask whoever manages roles.`;
  if (names.kept)
    return `${cap(unitRef(names))} is ${names.kept.state}, so it can't be handed over${names.kept.heldBy.length ? `: ${stillHeldBy(names.kept.heldBy)}` : ''}. Finish that first, or book another one on ${targetRef(names)}.`;
  switch (line.outcome) {
    case 'return':
      return `This will also ${names.step} ${unitRef(names)} on ${targetRef(names)} (all of it that is out), recorded as ${line.viewerName ?? 'you'} when you confirm.${stockWords(line, names)}`;
    case 'alreadyReturned':
      return `${cap(unitRef(names))} was already returned on ${targetRef(names)} by ${line.returnedByName ?? 'someone'} at ${minute(line.returnedAt, names.zone)}. Confirming records that, as ${line.viewerName ?? 'you'}; nothing is returned again.`;
    case 'notOut':
      return `${cap(unitRef(names))} isn't out on ${targetRef(names)} yet, so there is nothing to return.`;
    case 'handOver':
      return `This will also ${names.step} ${unitRef(names)} on ${targetRef(names)}, recorded as ${line.viewerName ?? 'you'} when you confirm.${stockWords(line, names)}${names.unsigned ? ` On ${targetRef(names)}, ${names.unsigned}` : ''}`;
    case 'alreadyOut':
      return `${cap(unitRef(names))} was already handed over on ${targetRef(names)} by ${line.handedOverByName ?? 'someone'} at ${minute(line.handedOverAt, names.zone)}. Confirming records that, as ${line.viewerName ?? 'you'}; nothing is handed over again.`;
    case 'notRecorded':
      // The engine allows Return on an in-use booking (booking.fulfilment
      // `return` needs state inUse), so this is a way forward, not a dead end.
      return `This ${names.unitRole} was already out when it was imported, and no hand-over was recorded. Return it on ${targetRef(names)}, then ${names.move} this ${names.source}.`;
    case 'linkEmpty':
      return `This record isn't linked to a ${names.target.toLowerCase()}.`;
    case 'noBooking':
      if (returning && line.latestState === 'returned')
        return `The booking on ${targetRef(names)} was returned, and no return was recorded.`;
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
      if (line.moment)
        return `The booking on ${targetRef(names)} starts at ${inZone(line.agreed?.start, line.moment.zone)}, so ${unitRef(names)} cannot have been handed over before then. Enter the time it really left below.`;
      return `The booking on ${targetRef(names)} starts at ${minute(line.agreed?.start, names.zone)}; it can't be handed over before then.`;
    case 'ended':
      if (line.moment && line.moment.lateDays !== null)
        return `The booked hours on ${targetRef(names)} ended at ${inZone(line.agreed?.end, line.moment.zone)}, and ${line.moment.stated ? 'the time you entered is' : 'it is now'} later than that. If ${unitRef(names)} left within those hours, enter the time it really left below. If it did not, change the booking's hours on the ${names.target.toLowerCase()} first.`;
      return `The booked hours on ${targetRef(names)} ended at ${minute(line.agreed?.end, names.zone)}; change the booking's hours on the ${names.target.toLowerCase()} before handing over.`;
    case 'permission':
      return `You can't ${returning ? 'return' : 'hand over'} on ${names.target.toLowerCase()}s.`;
    case 'tryAgain':
      return (
        passingWords(line.passing) ??
        'Something changed while you confirmed; try again.'
      );
    case 'stale':
      return `${cap(targetRef(names))} changed; check and confirm again.`;
    case 'unavailable':
      return `The linked ${names.target.toLowerCase()} can't be found.`;
    case 'sameTwice':
      return sameTwice(targetRef(names));
    case 'sameRecord':
      return sameRecord(targetRef(names));
    case 'refused':
    case 'wrongState':
    case 'rule':
    case 'needsApproval':
    case 'notAsApproved':
      return `${cap(targetRef(names))} could not be ${returning ? 'returned' : 'handed over'}.`;
  }
}

/** LINKED-STEP-MOVE: the names a move step's line needs. */
export interface LinkedMoveNames {
  /** B's move label ("Send out"). */
  readonly step: string;
  /** B's record type label ("Rental order"). */
  readonly target: string;
  /** B's display name, or null when the viewer cannot read it. */
  readonly targetName: string | null;
  /** A state's label by id (falls back to a readable form of the id). */
  readonly state: (stateId: string | null | undefined) => string;
  /** BOOKING-EDGES-1: the records that still hold B, null where unseen. */
  readonly heldBy?: readonly (string | null)[];
}

/** GREEN-TAG-1: what a confirmation opens besides its own step, in words. */
export function opensSentence(
  view: RequestRuntimeView,
  operationIds: readonly string[],
  label: (entityId: string) => string,
): string | null {
  return openedRecordSentence(
    parsePinnedOperationCatalog(view.projections.operation.payload),
    operationIds,
    label,
  );
}

/**
 * A state's readable name from its id: the Customize lifecycle member mints
 * `<ns>:state.<entity local>_<state slug>`, so
 * (`…:state.custom_visit_reserved`, `…:entity.custom_visit`) -> "Reserved".
 */
export function stateLabelFromId(
  stateId: string | null | undefined,
  entityId?: string,
): string {
  if (!stateId) return 'unknown';
  let tail = stateId.slice(stateId.lastIndexOf(':') + 1);
  tail = tail.startsWith('state.') ? tail.slice('state.'.length) : tail;
  const entity = entityId?.slice(entityId.lastIndexOf('.') + 1);
  if (entity && tail.startsWith(`${entity}_`))
    tail = tail.slice(entity.length + 1);
  return cap(tail.replace(/[._-]+/gu, ' '));
}

/** Where the linked record stands, and who has it. */
const standsNow = (line: LinkedMoveReviewLine, names: LinkedMoveNames) =>
  `${names.state(line.currentStateId)}${line.heldBy?.length ? `, and ${stillHeldBy(names.heldBy ?? [null])}` : ''}`;

/**
 * LINKED-STEP-MOVE (note §2 preview, §4 refusals): the plain line a person
 * reads above the button for a move step, or instead of it.
 */
export function linkedMoveLine(
  line: LinkedMoveReviewLine,
  names: LinkedMoveNames,
): string {
  const b = names.targetName
    ? `${names.target} ${names.targetName}`
    : `a ${names.target.toLowerCase()} you cannot see`;
  const from = names.state(line.fromStateId);
  const to = names.state(line.toStateId);
  const step = names.step;
  /** Said where this record then has B together with others. */
  const shared = line.heldBy?.length
    ? ` ${cap(stillHeldBy(names.heldBy ?? [null]))}: ${b} comes back when every one of them has let it go.`
    : '';
  // STEPS-1 (d): the owner said that the action goes on without this step.
  const optional = line.whenRefused === 'goOn';
  if (
    optional &&
    (line.outcome === 'wrongState' || line.outcome === 'needsApproval')
  )
    return `${cap(b)} will not be moved to ${to} (${step}): ${line.outcome === 'wrongState' ? `it is ${names.state(line.currentStateId)}` : 'it needs an approval first, and none covers it as it is now'}. This action goes on without that step${line.stays === 'byHand' ? ', and this record no longer holds it: somebody who may moves it on by hand' : ''}.`;
  switch (line.outcome) {
    case 'sameTwice':
      return sameTwice(b);
    case 'sameRecord':
      return sameRecord(b);
    case 'move':
      if (optional)
        return `This will also move ${b} from ${from} to ${to} (${step}) if its own checks allow it when you confirm. If they do not, this action goes on without that step and the page says why.${shared}`;
      return `This will also move ${b} from ${from} to ${to} (${step}), with the same checks as pressing ${step}. ${step}'s own checks run when you confirm.${shared}`;
    case 'alreadyMoved':
      return `${cap(b)} was already ${to}. Confirming records that; it is not moved again.${shared}`;
    case 'goesOn':
      return `${cap(b)} stays ${names.state(line.currentStateId)}, not ${to}: it was moved from ${from} in the meantime. Confirming goes on with this record, which still has it.${shared}`;
    case 'stillHeld':
      return `${cap(b)} stays ${names.state(line.currentStateId ?? line.fromStateId)}: ${stillHeldBy(names.heldBy ?? [null])}. Confirming finishes this record's step all the same; ${b} does not move with it.`;
    case 'letGo': {
      const now = names.state(line.currentStateId);
      if (line.stays === 'free')
        return `${cap(b)} is ${now} already, not ${from}. Confirming finishes this record's part; it is not moved.`;
      return `${cap(b)} stays ${now}. ${
        line.stays === 'byHand'
          ? `Somebody who may brings it to ${to} by pressing ${step} on it.`
          : `${names.target} has no action from ${now} to ${to}; whoever manages Customize can add one.`
      } Confirming finishes this record's part, and this record no longer holds it.`;
    }
    case 'wrongState':
      // COMPANY-RULES-1: this very move, or nothing of the action.
      if (line.asked)
        return `A rule asks to move ${b} from ${from} to ${to} (${step}), but it is ${standsNow(line, names)}. Nothing is done: ${line.heldBy?.length ? 'finish that first' : `bring it to ${from} first`}, or ask whoever manages Customize to change the rule.`;
      if (line.heldBy?.length)
        return `${cap(b)} is ${names.state(line.currentStateId)}: ${stillHeldBy(names.heldBy ?? [null])}, so this record can't take it again (${step}). Finish that first.`;
      return `${cap(b)} is ${names.state(line.currentStateId)}, so it can't be moved to ${to} (${step}). Move it back to ${from} first, or ask whoever manages Customize to change this step.`;
    case 'linkEmpty':
      return `This record isn't linked to a ${names.target.toLowerCase()}.`;
    case 'permission':
      return `You can't ${step.toLowerCase()} ${names.target.toLowerCase()}s.`;
    case 'tryAgain':
      return (
        passingWords(line.passing) ??
        'Something changed while you confirmed; try again.'
      );
    case 'stale':
      return `${cap(b)} changed; check and confirm again.`;
    case 'unavailable':
      return `The linked ${names.target.toLowerCase()} can't be found.`;
    case 'needsApproval':
      return `${cap(b)} needs an approval before ${step}, and none covers it as it is now. Ask for approval of ${step} on the ${names.target.toLowerCase()}, then come back and confirm.`;
    case 'notAsApproved':
      return `This action needs an approval, and what is approved is that ${b} goes from ${from} to ${to} (${step}). ${
        line.heldBy?.length
          ? `It can't: ${stillHeldBy(names.heldBy ?? [null])}. Finish that first`
          : `It is ${names.state(line.currentStateId)} now. Bring it to ${from} first`
      }, or ask whoever manages Customize to take the approval off this action.`;
    case 'rule':
      if (line.message) return line.message;
      return `${cap(b)} can't be moved to ${to} (${step}).`;
    default:
      return `${cap(b)} can't be moved to ${to} right now; ${step.toLowerCase()} it on the ${names.target.toLowerCase()} to see why.`;
  }
}

/** The review's summary: one line per step, and whether it can be confirmed. */
export function linkedStepSummary(
  review: LinkedStepPreview,
  label: (line: LinkedStepReviewLine) => LinkedStepNames,
  moveLabel?: (line: LinkedMoveReviewLine) => LinkedMoveNames,
  /** STEPS-1 (c): the sentence of an engine action's line. */
  actionText?: (line: LinkedActionReviewLine) => string,
): { readonly text: string; readonly confirmable: boolean } {
  // A stock movement the person may not read is told, never confirmed.
  const confirmable =
    review.linkedSteps !== undefined &&
    !review.lines.some((line) => line.stock && stockUnseen(label(line)));
  const said = [
    ...review.lines.map((line) => ({
      stepId: line.stepId,
      text: linkedStepLine(line, label(line)),
    })),
    ...(moveLabel
      ? (review.moveLines ?? []).map((line) => ({
          stepId: line.stepId,
          text: linkedMoveLine(line, moveLabel(line)),
        }))
      : []),
    ...(actionText
      ? (review.actionLines ?? []).map((line) => ({
          stepId: line.stepId,
          text: actionText(line),
        }))
      : []),
  ];
  const order = review.order ?? [];
  // STEPS-1: a list reads as numbered steps in the order they run, and what
  // is done together; one step reads as it did.
  if (said.length > 1)
    return {
      text: [
        ...said
          .sort((a, b) => order.indexOf(a.stepId) - order.indexOf(b.stepId))
          .map(({ text }, at) => `${String(at + 1)}. ${text}`),
        listWholeness(
          (review.moveLines ?? []).some(
            ({ whenRefused, outcome }) =>
              whenRefused === 'goOn' && outcome !== 'alreadyMoved',
          ),
        ),
      ].join(' '),
      confirmable,
    };
  return {
    text: said.map(({ text }) => text).join(' '),
    confirmable,
  };
}

/**
 * B's line for one run (note §7): which record's move did it, who handed over
 * and when. `source` is A's type label and display name ("Delivery D-33").
 */
export function linkedStepRunLine(
  run: LinkedStepRunLine,
  source: string,
  /** The move's own label on A ("Complete"). */
  move: string,
  /** LOST-SAYS-1: the zone of the company's calendar. */
  zone: string | null = null,
): string {
  const by = ` by ${run.handedOverByName ?? 'someone'}`;
  // HIRE-CORRECT-1: it stands in its history, and no longer counts.
  const undone = run.takenBackAt
    ? `. That was taken back at ${minute(run.takenBackAt, zone)}: it never happened.`
    : '.';
  switch (run.outcome) {
    case 'handedOver':
      return `Handed over${by} at ${minute(run.handedOverAt, zone)}, from ${source}${undone}`;
    case 'returned':
      return `Returned${by} at ${minute(run.handedOverAt, zone)}, from ${source}${undone}`;
    case 'alreadyReturned':
      return `${source} (${move}) on ${minute(run.createdAt, zone)}; already returned${by} at ${minute(run.handedOverAt, zone)}${undone}`;
    default:
      return `${source} (${move}) on ${minute(run.createdAt, zone)}; already handed over${by} at ${minute(run.handedOverAt, zone)}${undone}`;
  }
}

/**
 * LINKED-STEP-MOVE (amendment 11): a rule's own sentence raised at confirm,
 * when B's move was refused by a rule bound to it.
 */
export function linkedStepRefusalMessage(error: unknown): string | null {
  // STEPS-2: a list whose draft or figures changed says of which step.
  if (!['rule', 'stale'].includes(linkedStepRefusalReason(error) ?? ''))
    return null;
  const message = (error as { details?: { message?: unknown } }).details
    ?.message;
  return typeof message === 'string' ? message : null;
}

/** DELIVER-UNIT-1: which step the booking or its stock refused, by the code
 * that has a sentence. */
export function linkedStepEngineRefusal(
  error: unknown,
): { readonly stepId: string; readonly engineCode: string } | null {
  const { code, details } = error as {
    code?: unknown;
    details?: { stepId?: unknown; engineCode?: unknown };
  };
  return code === 'MODULE_LINKED_STEP_REFUSED' &&
    typeof details?.stepId === 'string' &&
    typeof details.engineCode === 'string'
    ? { stepId: details.stepId, engineCode: details.engineCode }
    : null;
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
