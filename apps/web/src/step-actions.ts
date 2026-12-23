import type {
  LinkedActionReviewLine,
  RegisteredOperationDefinition,
} from '../../../packages/runtime/src/semantic-operation-gateway.js';
import { postsItsRecord } from '../../../packages/canonical-model/src/linked-step.js';
import type { StepActionKind } from '../../../packages/canonical-model/src/step-catalog.js';
import { sameRecord } from './linked-step-review.js';
import { plainRefusalSentence } from './plain-refusals.js';
import { timeClockSentence } from './time-clock.js';
import { moveRefusalOf } from './validation-refusal.js';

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
  /** STEPS-2: a later step of the list posts what this one makes. */
  readonly postedAfter?: true;
  /** STEPS-2 (a): the field it sets, and the value as the page reads it. */
  readonly sets?: { readonly field: string; readonly value: string };
}

/** STEPS-2 (a): the field a step sets and its value, as the page says them. */
export function setFieldNames(
  line: Pick<LinkedActionReviewLine, 'stepId' | 'sets'>,
  catalog: readonly RegisteredOperationDefinition[],
  labelOf: (id: string) => string,
): { readonly field: string; readonly value: string } {
  const step = catalog
    .flatMap(({ effect }) =>
      effect.kind === 'transitionStateEffect' ? (effect.linkedSteps ?? []) : [],
    )
    .find(({ stepId }) => stepId === line.stepId)?.setField;
  const value = line.sets?.value;
  return {
    field: step ? labelOf(step.fieldId) : 'The field',
    value:
      value === undefined
        ? 'today'
        : typeof value === 'boolean'
          ? value
            ? 'yes'
            : 'no'
          : line.sets?.today
            ? `${value} (today)`
            : value.includes(':option.')
              ? `“${labelOf(value)}”`
              : `“${value}”`,
  };
}

const minute = (instant: string) =>
  `${instant.slice(0, 10)} ${instant.slice(11, 16)} UTC`;
const cap = (text: string) => text.charAt(0).toUpperCase() + text.slice(1);

/** An engine's own refusal in the page's words; never a key or a code. */
export function stepActionRefusal(
  refusal: unknown,
  names: Pick<StepActionNames, 'kind' | 'step' | 'typeLabel' | 'sets'>,
): string {
  if (refusal instanceof Error && refusal.name === 'StepNothingToPost')
    return refusal.message;
  if (names.kind === 'setField') {
    const field = names.sets?.field ?? 'The field';
    // No refusal of an engine: the company's calendar gave no day.
    if (refusal === undefined)
      return `${field} cannot be set to today: this company has no calendar yet, so nobody can say which day it is there.`;
    return `${field} cannot be set now: ${
      moveRefusalOf(refusal)?.message ??
      plainRefusalSentence(refusal) ??
      `the ${names.typeLabel.toLowerCase()} cannot be edited in the stage it is in.`
    }`;
  }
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
      if (names.kind === 'setField')
        return `You can't edit ${target}, so you can't set ${names.sets?.field ?? 'its field'}. The whole action waits for somebody who may do every step.`;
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
    case 'takeStock':
      return `This will also take the parts of that slip from stock (${step}): ${line.figures?.summary ?? 'its figures stand below'}. Exactly this is taken, or nothing.${notes}`;
    case 'issueBill':
      return `This will also issue the ${names.typeLabel} (${step}): ${line.figures?.summary ?? 'its figures stand below'} It gets its number when you confirm. Exactly these figures are issued, or nothing; an issued ${names.typeLabel.toLowerCase()} can only be voided or credited. Nothing is sent to the customer.${notes}`;
    case 'setField':
      return `This will also set ${names.sets?.field ?? 'a field'} on ${target} to ${names.sets?.value ?? 'the value shown'}${line.madeBy ? '' : ', before everything else'}.`;
    case 'makeSlip':
      return `This will also prepare a slip for everything still to be taken for ${target} (${step}).${names.postedAfter ? '' : ` Nothing leaves stock until a person confirms the slip. To take only a part, discard the slip afterwards and choose ${step} on the record.`}${notes}`;
    case 'makeRecord':
      return `This will also make a ${made ?? 'record'} from ${target} (${step}).${notes}`;
    case 'billLines':
      return `This will also bill the lines of ${target} onto a draft ${made ?? 'invoice'} (${step}).${names.postedAfter ? '' : ' The draft is not issued.'}${notes}`;
    case 'clockIn':
      return `This will also clock you in on ${target} when you confirm.`;
    case 'clockOut':
      return `This will also clock you out of ${target}${line.clockedInAt ? `, where you are clocked in since ${minute(line.clockedInAt)}` : ''}, without a note. To add a note, clock out on the record instead.`;
  }
}

/**
 * STEPS-2 (b), (c): under the sentences, the table each posting step's own
 * button shows: the same rows, so nothing is left for the person to look up.
 */
export function stepFiguresHtml(
  lines: readonly LinkedActionReviewLine[],
  nameOf: (operationId: string) => string,
  table: (
    columns: readonly string[],
    rows: readonly (readonly string[])[],
  ) => string,
): string {
  return lines
    .flatMap(({ figures, operationId, stepId }) =>
      figures?.rows.length
        ? [
            `<section data-step-figures="${escapeText(stepId)}"><h2>${escapeText(nameOf(operationId))}: what is posted</h2>${table(figures.columns, figures.rows)}</section>`,
          ]
        : [],
    )
    .join('');
}
const escapeText = (value: string) =>
  value
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;');

/**
 * STEPS-2: a finished record says how what its action posted is undone: each
 * step by its own button, the last one first, which is the order the engines
 * allow. Nothing undoes a whole list at once.
 */
export function stepUndoHtml(
  catalog: readonly RegisteredOperationDefinition[],
  entityId: string,
  stateId: string | null | undefined,
  typeLabel: (entityId: string) => string,
): string {
  const told = catalog.flatMap(({ effect, label, lifecycle }) => {
    if (
      effect.kind !== 'transitionStateEffect' ||
      lifecycle !== 'active' ||
      effect.entity.targetId !== entityId ||
      effect.toStateId !== stateId
    )
      return [];
    const undo = (effect.linkedSteps ?? [])
      .filter(postsItsRecord)
      .toReversed()
      .map((step) => {
        const type = typeLabel(step.targetEntityId);
        return catalog.some(
          (op) =>
            op.operationId === step.operationId &&
            'openItem' in op &&
            op.openItem !== undefined,
        )
          ? `Void the ${type} it issued, on the page of that ${type.toLowerCase()}, or credit it.`
          : `Put the parts back, from the ${type.toLowerCase()} it took.`;
      });
    return undo.length
      ? [
          `<p>${escapeText(`“${label ?? 'This action'}” also posted. No button undoes all of it at once. Undo it step by step, in this order:`)}</p><ol>${undo.map((words) => `<li>${escapeText(words)}</li>`).join('')}</ol>`,
        ]
      : [];
  });
  return told.length
    ? `<section class="linked-step-runs" data-step-undo aria-label="How to undo it"><h2>How to undo it</h2>${told.join('')}</section>`
    : '';
}
