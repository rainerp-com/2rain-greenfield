import type { LinkedActionReviewLine } from '../../../packages/runtime/src/semantic-operation-gateway.js';
import type { StepActionKind } from '../../../packages/canonical-model/src/step-catalog.js';
import { sameRecord } from './linked-step-review.js';
import { plainRefusalSentence } from './plain-refusals.js';
import { timeClockSentence } from './time-clock.js';

/**
 * STEPS-1 (c): what a person reads of an engine action that an action also
 * starts, before the yes. The draft itself stands below the sentence
 * (`stepDraftPages`).
 */
export interface StepActionNames {
  readonly kind: StepActionKind;
  /** The button's own label ("Bill lines"). */
  readonly step: string;
  /** What it acts on: "this record", or "Job J-1". */
  readonly target: string;
  /** The record type it drafts ("Customer invoice"), or null. */
  readonly made: string | null;
  readonly typeLabel: string;
}

const minute = (instant: string) =>
  `${instant.slice(0, 10)} ${instant.slice(11, 16)} UTC`;
const cap = (text: string) => text.charAt(0).toUpperCase() + text.slice(1);

/** An engine's own refusal in the page's words; never a key or a code. */
export function stepActionRefusal(
  refusal: unknown,
  names: Pick<StepActionNames, 'kind' | 'step' | 'typeLabel'>,
): string {
  const message = refusal instanceof Error ? refusal.message.trim() : '';
  if (names.kind === 'clockIn' || names.kind === 'clockOut')
    return timeClockSentence(message, {
      name: null,
      typeLabel: names.typeLabel,
    });
  // The slip's own sentences name only lines and slips of its record.
  if (refusal instanceof Error && refusal.name === 'LineStockDraftRefusal')
    return message === 'Unavailable'
      ? `${names.step} is not available here.`
      : message;
  return (
    plainRefusalSentence(refusal) ??
    `${names.step} cannot be done now. Open the record and choose ${names.step} there to see why.`
  );
}

export function stepActionLine(
  line: LinkedActionReviewLine,
  names: StepActionNames,
): string {
  const { step, target, made } = names;
  switch (line.outcome) {
    case 'run':
      break;
    case 'linkEmpty':
      return `This record isn't linked to a ${names.typeLabel.toLowerCase()}.`;
    case 'permission':
      return `You can't use ${step} on ${target}. The whole action waits for somebody who may do every step.`;
    case 'unavailable':
      return `The linked ${names.typeLabel.toLowerCase()} can't be found.`;
    case 'tryAgain':
      return 'Something changed while this was checked; try again.';
    case 'stale':
      return `${cap(target)} changed; check and confirm again.`;
    case 'sameTwice':
      return `Two links of this record name ${target}, and this action would do ${step} on it twice. Change one of the links first.`;
    case 'sameRecord':
      return sameRecord(target);
    case 'notOut':
      return `You are not clocked in on ${target}, so there is nothing to clock out of.`;
    default:
      return stepActionRefusal(line.refusal, names);
  }
  const notes = line.notes?.length ? ` ${line.notes.join(' ')}` : '';
  switch (names.kind) {
    case 'makeSlip':
      return `This will also prepare a slip for everything still to be taken for ${target} (${step}). Nothing leaves stock until a person confirms the slip. To take only a part, discard the slip afterwards and choose ${step} on the record.${notes}`;
    case 'makeRecord':
      return `This will also make a ${made ?? 'record'} from ${target} (${step}).${notes}`;
    case 'billLines':
      return `This will also bill the lines of ${target} onto a draft ${made ?? 'invoice'} (${step}). The draft is not issued.${notes}`;
    case 'clockIn':
      return `This will also clock you in on ${target} when you confirm.`;
    case 'clockOut':
      return `This will also clock you out of ${target}${line.clockedInAt ? `, where you are clocked in since ${minute(line.clockedInAt)}` : ''}, without a note. To add a note, clock out on the record instead.`;
  }
}
