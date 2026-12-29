import type {
  LinkedActionReviewLine,
  RegisteredOperationDefinition,
} from '../../../packages/runtime/src/semantic-operation-gateway.js';
import type { StepActionKind } from '../../../packages/canonical-model/src/step-catalog.js';
import { sameRecord } from './linked-step-review.js';
import { companyMomentWords } from '../../../packages/runtime/src/company-time.js';
import {
  issuedWords,
  passingWords,
} from '../../../packages/runtime/src/step-actions.js';
import { issueAccountGuidance } from './ledger-refusals.js';
import { operationMessageRef } from './gateway-error-codes.js';
import { surfaceMessage } from './message-catalog.js';
import { plainRefusalSentence, refusalSentence } from './plain-refusals.js';
import { refusalWords } from './refusal-words.js';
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
  /** LOST-SAYS-1: the zone of the company's calendar, for a moment it tells. */
  readonly zone?: string | null;
  /** STEPS-2: a later step of the list posts what this one makes. */
  readonly postedAfter?: true;
  /** STEPS-2: the pressed action, its record's type, and the actions that lead
   * from the same stage to the same one without a step of this kind, each one
   * that this person may press, and what else of the pressed one it leaves. */
  readonly press?: {
    readonly action: string;
    readonly record: string;
    readonly instead: readonly {
      readonly label: string;
      readonly leaves?: 'bill' | 'take';
    }[];
  };
  /** STEPS-2 (b), (c): of a step on what the list makes: the step that makes
   * it, and whether a step of the list dates it. */
  readonly inList?: {
    readonly maker: string;
    readonly dated: boolean;
  };
  /** LOST-UNIT-2: the refused button of an undo: “Void” on customer invoice. */
  readonly denied?: string;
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

const cap = (text: string) => text.charAt(0).toUpperCase() + text.slice(1);

/** An engine's own refusal in the page's words; never a key or a code. */
export function stepActionRefusal(
  refusal: unknown,
  names: Pick<
    StepActionNames,
    'kind' | 'step' | 'typeLabel' | 'sets' | 'inList' | 'press'
  >,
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
      refusalSentence(refusal) ??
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
      : names.press && NOTHING_TO_TAKE.test(message)
        ? `${message} “${names.press.action}” also takes parts, so nothing of it was done: a ${names.press.record} without parts, or whose parts were all taken by hand, cannot be moved by it. If parts are missing here, add them; if they were taken by hand, put that slip back and press “${names.press.action}” again. ${withoutIt(names.press)}`
        : message;
  const plain = plainRefusalSentence(refusal) ?? catalogWords(refusal);
  // STEPS-2: what the list makes is undone with it: there is no record to
  // open, so each refusal says here what to do.
  if (names.inList && names.press)
    return madeRefusal(
      message,
      plain ?? issueAccountGuidance(refusal),
      refusalWords(refusal)?.sentence,
      { ...names, inList: names.inList, press: names.press },
    );
  if (names.press && plain && NOTHING_TO_BILL.test(plain))
    return `${plain} “${names.press.action}” also bills, so nothing of it was done: a ${names.press.record} that was already billed by hand cannot be moved by it. To have it billed here, take its lines off the draft they are on, or void the issued one, and press “${names.press.action}” again. ${withoutIt(names.press)}`;
  if (names.press && plain && NOTHING_CHARGED.test(plain))
    return `${plain} “${names.press.action}” also bills, so nothing of it was done. If something is to be billed, give its line an amount and press “${names.press.action}” again. ${withoutIt(names.press)}`;
  const listed = refusalWords(refusal)?.sentence;
  // LOST-UNIT-2: the record shows no button that takes back what is not done.
  if (!plain && names.kind === 'takeBack')
    return listed
      ? `Nothing was taken back: a part of it was refused. ${listed}`
      : `Nothing was taken back: a part of it was refused${codeOf(refusal)}. Give this to whoever looks after the application.`;
  return (
    plain ??
    listed ??
    `${names.step} cannot be done now. Open the record and choose ${names.step} there to see why.`
  );
}

/** LOST-UNIT-2: a refusal that a page of its own already has words for. */
function catalogWords(refusal: unknown): string | null {
  const { code } = operationMessageRef(refusal);
  if (
    [
      'OPERATION_REFUSED',
      'OPERATION_UNAVAILABLE',
      'OPERATION_UNSUPPORTED',
      'OPERATION_PERMISSION_DENIED',
      'OPERATION_CONFIRMATION_REQUIRED',
      'OPERATION_STOCK_NOT_PREPARED',
    ].includes(code)
  )
    return null;
  const { detail, nextAction } = surfaceMessage(code);
  return [detail, nextAction].filter(Boolean).join(' ');
}
const codeOf = (refusal: unknown) => {
  const { code } = (refusal ?? {}) as { readonly code?: unknown };
  return typeof code === 'string' && /^[A-Z][A-Z0-9_]+$/u.test(code)
    ? ` (${code})`
    : '';
};

const NOTHING_TO_BILL = /^Nothing new to bill/u;
/** Every line is free, or has no amount: a job under warranty. */
const NOTHING_CHARGED =
  /is 0\.00 or blank; nothing was billed\.$|^Nothing on this record was billed\.$/u;
const NOTHING_TO_TAKE = /is left to take from stock\.$/u;

/** The way on for a record that has nothing for the step to do: a button that
 * is there, or that somebody has to add one. */
const withoutIt = ({
  action,
  instead,
}: NonNullable<StepActionNames['press']>): string =>
  instead.length
    ? instead
        .map(
          ({ label, leaves }) =>
            `Or press “${label}”, which leads to the same stage without it${leaves === 'bill' ? '; it does not bill either' : leaves === 'take' ? '; it takes no parts either' : ''}.`,
        )
        .join(' ')
    : `No other action that you may press leads to the stage of “${action}”: ask whoever may change the application for one without that step.`;

/**
 * STEPS-2 (c): Issue refused inside a list, by the engine's own key. The
 * sentence names what is missing and a way that ends with the action done;
 * following each one is tested (`step-posting-words.test.ts`).
 */
function madeRefusal(
  message: string,
  plain: string | null,
  listed: string | undefined,
  names: Pick<StepActionNames, 'step' | 'typeLabel'> &
    Required<Pick<StepActionNames, 'inList' | 'press'>>,
): string {
  const { step, typeLabel, inList, press } = names;
  const { maker, dated } = inList;
  const { action, record } = press;
  const type = typeLabel.toLowerCase();
  const nothing = 'Nothing was done.';
  const again = `then press “${action}” again`;
  const key = /^(?:openItem(?:Post)?|ledger|tax)\.[A-Za-z]+/u.exec(
    message,
  )?.[0];
  switch (key) {
    case 'openItemPost.documentDateMissing':
    case 'tax.taxPointMissing':
      return `${nothing} The ${type} has no document date, so it cannot be issued${dated ? '' : `, and no step of “${action}” sets one`}. If lines of this ${record} are on a draft ${type} already, set the document date there, ${again}. Otherwise ask whoever may change the application to add a step to “${action}” in Customize that sets the date of the ${type} “${maker}” makes to the day they confirm, ${again}.`;
    case 'openItemPost.forwardDate':
      return `${nothing} The document date of the ${type} is after today, and it can be issued only on that day or later. Correct the date on the draft ${type}, or wait for that day; ${again}.`;
    case 'ledger.closedBooks': {
      const through = /\d{4}-\d{2}-\d{2}/u.exec(message)?.[0];
      return `${nothing} The books are closed${through ? ` through ${through}` : ' for that period'}, and the ${type} is dated in the closed period. If it is on a draft with an older document date, give the draft a later one. Otherwise ask your bookkeeper to open the period; ${again}.`;
    }
    case 'ledger.beforeBooksStart':
      return `${nothing} The document date of the ${type} is before the day the books start. Correct the date on the draft ${type}; ${again}.`;
    case 'ledger.oneEntryPerTransaction':
      return `${nothing} “${action}” posts the ${type} together with another document, and this company books both. The books take these two only one at a time, so “${action}” can never do both here. Ask whoever may change the application to put them on different actions in Customize. Until then do the steps of “${action}” with their own buttons, and move this ${record} with an action that posts neither.`;
    case 'openItem.supplyOverTaken':
      return `${nothing} Some of what the draft ${type} charges for has come back to stock. Press “${maker}” on this ${record}, which brings the draft up to date, ${again}.`;
    case 'openItem.lineTaxCodeMissing':
      // SALES-TAX-T3A: the refusal itself names the line. LOST-UNIT-2: that line
      // went back with the rest, so its code is chosen where it is made.
      if (plain)
        return `${nothing} ${plain} The draft ${type} went back with the rest, so nothing can be typed on it: ask whoever may change the application to choose the tax code of what makes that line, in Customize under “Sales tax”; ${again}.`;
      return `${nothing} A line of the ${type} has no tax code. Give the line it comes from its tax code; ${again}.`;
    case 'openItem.lineTaxAnswer':
      // SALES-TAX-T4A: the refusal itself says which line, and why. LOST-UNIT-2:
      // its other way out, typing on the draft, is none here.
      if (plain)
        return `${nothing} ${plain} The draft ${type} went back with the rest, so nothing can be typed on it: have the place or the rule put right where they are kept; ${again}.`;
      return `${nothing} The tax rules have no answer for a line of the ${type}. Open the draft ${type}: it says which line and what is missing; ${again}.`;
    default:
  }
  const tax =
    /^ledger\.unmappedRole: northstar\.ledger:role\.tax_(?:payable|recoverable) (\S+)$/u.exec(
      message,
    )?.[1];
  if (tax)
    return `${nothing} No account is set up for the tax ${tax}. Ask your bookkeeper to choose the account of that tax for this company; ${again}.`;
  if (plain)
    return /Nothing was (?:changed|taken|done)\./u.test(plain)
      ? plain
      : `${nothing} ${plain}`;
  if (listed) return `${nothing} ${listed}`;
  return `${nothing} ${step} was refused for the ${type} this action makes. To see why, do the steps one by one: “${maker}” on this ${record}, and then “${step}” on the ${type} it makes, which says what is missing.`;
}

/** LOST-SAYS-1: a step that finds nothing to do, and why where it is known. */
function nothingHere(
  line: LinkedActionReviewLine,
  { kind, step, target, typeLabel, sets }: StepActionNames,
): string {
  const type = typeLabel.toLowerCase();
  switch (kind) {
    case 'billLines':
      return line.onDraft === 'apart'
        ? `A draft invoice exists already with what ${step} would bill for ${target}, so nothing is billed here, and that draft is not issued by this action. Issue it on its own page.`
        : line.onDraft === 'here'
          ? `What ${step} would bill for ${target} stands on that draft invoice already.`
          : `There is nothing to bill for ${target}, so ${step} does nothing.`;
    case 'billTime':
      return `No charge of ${target} is due, so ${step} drafts nothing.`;
    case 'makeSlip':
      return `Nothing is left to take from stock for ${target}, so ${step} does nothing.`;
    case 'takeStock':
      return `Nothing leaves stock (${step}): there is no slip to take.`;
    case 'issueBill':
      return `No ${type} is issued here (${step}), because this action bills nothing.`;
    case 'setField':
    case 'copyDay':
      return `${sets?.field ?? 'The field'} is not set: this action makes no ${type}.`;
    default:
      return `${step} finds nothing to do for ${target}.`;
  }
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
      // LOST-UNIT-2: of an undo, the button that was refused, not the undo.
      return names.denied
        ? `You can't use ${names.denied}, which is a part of this. The whole action waits for somebody who may do every step.`
        : `You can't use ${step} on ${target}. The whole action waits for somebody who may do every step.`;
    case 'unavailable':
      return `The linked ${names.typeLabel.toLowerCase()} can't be found.`;
    case 'tryAgain':
      return (
        passingWords(line.passing) ??
        'Something changed while this was checked; try again.'
      );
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
  // LOST-SAYS-1: what does nothing is not promised.
  if (line.nothing) return `${nothingHere(line, names)}${notes}`;
  const joins = line.joins
    ? ` A draft ${made ?? 'invoice'} exists already, and these lines go onto it.${names.postedAfter ? ' Everything on it is issued with it.' : ''}`
    : '';
  switch (names.kind) {
    case 'takeStock':
      return `This will also take the parts of that slip from stock (${step}): ${line.figures?.summary ?? 'its figures stand below'}. Exactly this is taken, or nothing.${notes}`;
    case 'issueBill':
      return `This will also issue the ${names.typeLabel} (${step}): ${[line.figures?.summary ?? 'its figures stand below', line.figures ? issuedWords(line.figures) : ''].filter(Boolean).join(' ')} It gets its number when you confirm. Exactly these figures are issued, or nothing; an issued ${names.typeLabel.toLowerCase()} can only be voided or credited. ${line.figures?.issued?.supplier ? 'It pays nothing.' : 'Nothing is sent to the customer.'}${notes}`;
    case 'moveGoods':
      return `This will also do ${step} on ${target}: ${(line.figures?.summary ?? 'its figures stand below').replace(/\.+$/u, '')}. Exactly this is posted, or nothing.${notes}`;
    case 'moveMade':
      return `This will also do ${step} on ${target}.${notes}`;
    case 'copyDay':
      return `This will also set “${names.sets?.field ?? 'the date'}” on ${target}.${notes}`;
    case 'setField':
      return `This will also set ${names.sets?.field ?? 'a field'} on ${target} to ${names.sets?.value ?? 'the value shown'}${line.madeBy ? '' : ', before everything else'}.`;
    case 'makeSlip':
      return `This will also prepare a slip for everything still to be taken for ${target} (${step}).${names.postedAfter ? '' : ` Nothing leaves stock until a person confirms the slip. To take only a part, discard the slip afterwards and choose ${step} on the record.`}${notes}`;
    case 'makeRecord':
      return `This will also make a ${made ?? 'record'} from ${target} (${step}).${notes}`;
    case 'billLines':
      return `This will also bill the lines of ${target} onto a draft ${made ?? 'invoice'} (${step}).${joins}${names.postedAfter ? '' : ' The draft is not issued.'}${notes}`;
    // LOST-UNIT-1B: what each of these does is said by its notes, worked out
    // on this record.
    case 'billTime':
      return `This will also draft every charge of ${target} that is due (${step}).${joins}${names.postedAfter ? '' : ' The draft is not issued.'}${notes}`;
    case 'endLost':
      return `This will also end the booking, because what it has booked is lost.${notes}`;
    case 'collect':
      return `This will also record on ${target} that what it booked is collected.${notes}`;
    case 'moveBooked':
      return `This will also do ${step} on what is booked.${notes}`;
    case 'addLine':
      return `This will also add a line for it to ${names.typeLabel}.${notes}`;
    case 'takeBack':
      return `This takes back, all of it or none:${notes}`;
    case 'clockIn':
      return `This will also clock you in on ${target} when you confirm.`;
    case 'clockOut':
      return `This will also clock you out of ${target}${line.clockedInAt ? `, where you are clocked in since ${companyMomentWords(line.clockedInAt, names.zone ?? null)}` : ''}, without a note. To add a note, clock out on the record instead.`;
  }
}
