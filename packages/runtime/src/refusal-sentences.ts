import { DOCUMENT_EMAIL_REFUSALS } from '../../canonical-model/src/document-email.js';
import { DOCUMENT_SEND_REFUSALS } from '../../canonical-model/src/document-send.js';
import { NO_CALENDAR } from '../../canonical-model/src/calendar-words.js';
import { VOID_REFUSALS } from '../../canonical-model/src/open-item-void.js';
import {
  BOOKING_OWNER_CANCELLED,
  CANCEL_EFFECT_SENTENCES,
} from '../../canonical-model/src/cancel-effects.js';
/**
 * Person-facing sentences for capability refusal codes (BOOKING-START-GUARD-1
 * fix round 1). A capability executor refuses with an Error whose message is a
 * code (`booking.startHandedOver`) and whose own string properties are the
 * details it carries (`handedOverAt`). The page's Task refusal
 * (apps/web/src/booking-task.ts) and the operations assistant's failed step
 * (packages/operations-agent/src/session.ts) read the same table here, so the
 * person reads the same sentence on either path.
 */

/**
 * ROLE-LINE-1: a rule of a save reads a field of the linked record that this
 * person may not see. The same words whichever the reason, and whatever the
 * field holds: they name the field and the link, never a value or a record.
 */
export const ruleReadNotSeen = (field: string, link: string): string =>
  `This needs “${field}” of the linked “${link}”, which you may not see. Nothing was saved. Ask somebody who may see it.`;
/** What they may see changed under the save, or could not be asked. */
export const RULE_READ_UNSURE =
  'What you may see changed while this was being saved, or could not be checked. Nothing was saved. Try again.';
/** The detail that marks a refusal which carries one of the two sentences. */
export const RULE_READ_REFUSED = 'notSeen';
export function ruleReadSentence(error: unknown): string | null {
  const { code, details, message } = (error ?? {}) as {
    readonly code?: unknown;
    readonly details?: Readonly<Record<string, unknown>>;
    readonly message?: unknown;
  };
  return (code === 'MODULE_VALIDATION_OPERAND_UNREADABLE' ||
    code === 'MODULE_TRANSITION_GUARD_REFUSED') &&
    details?.[RULE_READ_REFUSED] === 'true' &&
    typeof message === 'string'
    ? message
    : null;
}

/** An instant shown in the business calendar's zone, to the minute. */
export function zoned(instant: string, zone: string | null): string {
  const date = new Date(instant);
  if (!Number.isFinite(date.getTime())) return instant;
  const parts = new Intl.DateTimeFormat('en-GB', {
    timeZone: zone ?? 'UTC',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  }).formatToParts(date);
  const get = (type: string) => parts.find((p) => p.type === type)?.value;
  return `${get('year')}-${get('month')}-${get('day')} ${get('hour')}:${get('minute')}`;
}

export interface BookingRefusalWords {
  readonly unit: string;
  readonly owner: string;
  readonly role: string;
  readonly zone: string | null;
  /** The hold deadline pinned at review, if the Task pinned one. */
  readonly pinnedDeadline: string | null;
  readonly verb: string;
  /** BOOKING-START-GUARD-1: when the unit went out, if the refusal names it. */
  readonly handedOverAt?: string | null;
  /** BOOKING-SLOT-UI slice 3: the owner states a role's limit allows. */
  readonly states?: string | null;
  /** BOOKING-TIMES-1: the person stated when it happened. */
  readonly stated?: boolean;
  /** HIRE-RIGHT-1: what the page could read of the reason: a status, or who
   * has the unit, each by the person's own reads. */
  readonly because?: string | null;
  /** WORDS-PLAIN: the hours it is booked for, as this person's own read of the
   * booking has them, and the moment that was refused. */
  readonly booked?: {
    readonly from: string;
    readonly until: string;
    readonly confirmed: boolean;
  } | null;
  readonly startsAt?: string | null;
}
const sentenceCase = (words: string) =>
  words.slice(0, 1).toUpperCase() + words.slice(1);
/** What a step that moves a unit's stock is called in a refusal. */
const moving = (w: BookingRefusalWords) =>
  w.verb === 'exchange'
    ? 'exchanging it for'
    : w.verb === 'correct'
      ? 'correcting a hand-over or return of'
      : 'handing over or returning';
/** Said by the page before the engine, and by the engine (0059). */
export const LATE_RECORD_NOTE = 'Recording this late needs a note saying why.';

/** WORDS-PLAIN: which hour a hand-over waits for, and what comes first. The
 * hours only where the page read the booking for this very person. */
function startSentence({
  unit,
  zone,
  booked,
  startsAt,
}: BookingRefusalWords): string {
  if (booked && !booked.confirmed)
    return `${unit} can be handed over once its booking is confirmed. Nothing was changed. Confirm it first.`;
  const at = Date.parse(startsAt ?? '');
  if (booked && zone && Number.isFinite(at)) {
    const { from, until } = booked;
    if (at < Date.parse(from))
      return `${unit} is booked from ${zoned(from, zone)}, so it cannot be handed over before that. Nothing was changed. To hand it over earlier, change the hours of the booking first, then hand it over.`;
    if (at >= Date.parse(until))
      return `${unit} was booked until ${zoned(until, zone)}, so it cannot be handed over for those hours any more. Nothing was changed. Give it a new end where the hand-over asks for one, or book it again for the hours it is needed.`;
  }
  return `${unit} can be handed over only during its booked hours, once the booking is confirmed. Nothing was changed. If it goes out at another time, change the hours of the booking first, then hand it over.`;
}

interface RefusalRow {
  readonly sentence: (w: BookingRefusalWords) => string;
  /** T6: return to "1 · Enter details" keeping the inputs. */
  readonly returnsToEntry: boolean;
  /** BOOKING-TIMES-1: a refusal of the time itself. When the person stated
   * one, the Task returns to it, with the sentence beside the field. */
  readonly ofStatedTime?: true;
}
/**
 * §3.5, one row per code. Rows with `returnsToEntry` are the catalog marks
 * T6 reads; any code not listed keeps the Task's ordinary refusal and its
 * "Retry same request" (C7).
 */
export const BOOKING_REFUSALS: Readonly<Record<string, RefusalRow>> =
  Object.freeze({
    'booking.noLongerAvailable': {
      sentence: (w) =>
        `${w.unit} was taken for part of these hours while you were choosing. Choose another unit or other hours.`,
      returnsToEntry: true,
    },
    // UNIT-STOCK-2: met on the owner's own clicks; both had no words, so the
    // page said the booking might have been made.
    'booking.startInPast': {
      sentence: () =>
        'The start has already passed. Choose a start that is still to come.',
      returnsToEntry: true,
    },
    'booking.elapsedInterval': {
      sentence: () =>
        'These hours are already over, or they end before they start. Choose hours that are still to come.',
      returnsToEntry: true,
    },
    'booking.staleRevision': {
      sentence: () =>
        'This booking changed since you opened it. Check it and try again.',
      returnsToEntry: false,
    },
    // BOOKING-SLOT-UI slice 3 (§3.5, §3.6): the business's state limit.
    'booking.ownerStateNotAllowed': {
      sentence: (w) =>
        w.states
          ? `${w.role} can be booked only while this ${w.owner} is ${w.states}.`
          : `${w.role} cannot be booked while this ${w.owner} is in its current state.`,
      returnsToEntry: false,
    },
    'booking.staleOwnerRevision': {
      sentence: (w) =>
        `This ${w.owner} was changed since you opened it. Reload it and try again.`,
      returnsToEntry: false,
    },
    'booking.slotOccupied': {
      sentence: (w) =>
        `This ${w.owner} already has a booking for ${w.role}. Confirm or cancel it first.`,
      returnsToEntry: false,
    },
    'booking.groupOperationRequired': {
      sentence: (w) =>
        `This ${w.role} booking belongs to a group. Change it from the group.`,
      returnsToEntry: false,
    },
    'booking.invalidState': {
      sentence: (w) =>
        `This booking cannot be changed that way now; there is nothing to ${w.verb}.`,
      returnsToEntry: false,
    },
    'booking.unresolvedBoundary': {
      sentence: (w) =>
        `A time you chose happens twice or not at all on that day${w.zone ? ` in ${w.zone}` : ''}. Choose the time again.`,
      returnsToEntry: true,
    },
    'booking.resourceBlocked': {
      // HIRE-RIGHT-1: booked for later, and not ready when its day came.
      sentence: (w) =>
        w.verb === 'hand over'
          ? `${w.unit} is ${w.because ?? 'marked unavailable now'}, so it is not handed over. Nothing was changed. Hand it over once that has passed.`
          : `${w.unit} is marked unavailable and cannot be booked.`,
      returnsToEntry: true,
    },
    'booking.resourceIneligible': {
      sentence: (w) => `${w.unit} is not allowed for this ${w.owner}.`,
      returnsToEntry: true,
    },
    // RESOURCE-ALLOCATION-1: a named resource's plan (working hours, days
    // off, capacity) refuses the hours; the last two are an owner's fix.
    'booking.outsideWorkingCalendar': {
      sentence: (w) =>
        `${w.unit} can be booked only inside its working hours, within one day; these hours run outside them. Choose other hours.`,
      returnsToEntry: true,
    },
    'booking.resourceTimeOff': {
      sentence: (w) =>
        `${w.unit} has a day off during these hours. Choose another unit or other days.`,
      returnsToEntry: true,
    },
    'booking.invalidResourcePlan': {
      sentence: (w) =>
        `The working hours, days off or capacity set for ${w.unit} no longer match its fields, so it cannot be booked. Ask whoever customizes this to correct them.`,
      returnsToEntry: false,
    },
    'booking.invalidResourceTimeOff': {
      sentence: () =>
        'A day off of this resource ends before it starts; correct its dates.',
      returnsToEntry: false,
    },
    'booking.calendarChanged': {
      sentence: () =>
        'Those times do not fit the business calendar. Check Start and End.',
      returnsToEntry: true,
    },
    // UNIT-EXCHANGE-1: the other unit chosen is the one the booking has.
    'booking.invalidSwap': {
      sentence: (w) =>
        `${w.unit} is the one this booking has already, or this booking has none to exchange. Choose another one.`,
      returnsToEntry: true,
    },
    // EXCHANGE-ASKS-1: what the company wants to know of an exchange.
    'booking.exchangeReasonRequired': {
      sentence: () =>
        'Type the reason for this exchange first. Nothing was changed.',
      returnsToEntry: true,
    },
    'booking.exchangeOtherKind': {
      sentence: (w) =>
        `${w.unit} is not of the same kind as the one this booking has, or one of the two has none. Nothing was changed. Choose one of the same kind.`,
      returnsToEntry: true,
    },
    // BOOKING-EDGES-1: nothing brings the other one to the stage of this record's.
    'booking.exchangeNoStage': {
      sentence: (w) =>
        `${w.unit} cannot take over the stage of the one this record has: no action that can be pressed here goes there from where it stands. Choose another one, or return the first one and book ${w.unit} by itself.`,
      returnsToEntry: true,
    },
    // BOOKING-SLOT-2: the hand-over (Start) and the return.
    'booking.invalidStart': {
      sentence: (w) => startSentence(w),
      returnsToEntry: false,
      ofStatedTime: true,
    },
    // GOING-OUT-1: a hand-over after the booked end, which names a new one.
    'booking.newEndNotNeeded': {
      sentence: (w) =>
        `The booked end of ${w.unit} has not passed, so its hand-over takes no new end. Change the dates of the booking instead, or leave the new end empty.`,
      returnsToEntry: true,
    },
    'booking.newEndOnly': {
      sentence: () =>
        'Only the end changes with this hand-over, and it has to be later than the booked one. Nothing was changed.',
      returnsToEntry: true,
    },
    'booking.newEndNotPermitted': {
      sentence: (w) =>
        `The booked end of ${w.unit} has passed, and you may not change the dates of its booking. Ask somebody who may. Nothing was changed.`,
      returnsToEntry: false,
    },
    'booking.newEndTaken': {
      sentence: (w) =>
        `${w.unit} is promised to somebody else before the new end, so it was not handed over and its dates did not change. Choose an earlier end, or another one.`,
      returnsToEntry: true,
    },
    // GOING-OUT-1: what the company asked before anything goes out; the refusal
    // carries what this person may read of it.
    'booking.notPaid': {
      sentence: (w) =>
        `${w.because ?? 'The bills of this record are not paid as far as they have to be.'} Nothing was ${w.verb === 'exchange' ? 'exchanged' : 'handed over'}.`,
      returnsToEntry: false,
    },
    'booking.capacityTaken': {
      // HIRE-RIGHT-1: a hand-over typed late meets who had it since; the page
      // adds what this person may read of it.
      sentence: (w) =>
        w.because || w.stated
          ? `${w.unit} was with another booking, or kept for one, since that time${w.because ? ` (${w.because})` : ''}. Nothing was changed.`
          : `${w.unit} is still out on another booking, so it cannot be handed over yet.`,
      returnsToEntry: false,
    },
    'booking.effectiveTimeOutsideBound': {
      sentence: () =>
        'That time is too far back for this role, or in the future. Nothing was changed.',
      returnsToEntry: false,
      ofStatedTime: true,
    },
    'booking.backdateReasonRequired': {
      sentence: () => LATE_RECORD_NOTE,
      returnsToEntry: false,
      ofStatedTime: true,
    },
    // BOOKING-TIMES-1: a time a person states for a hand-over or a return.
    'booking.invalidEffectiveTime': {
      sentence: () =>
        'That is not a date and time that can be recorded. Nothing was changed.',
      returnsToEntry: false,
      ofStatedTime: true,
    },
    'booking.inconsistentTimeline': {
      sentence: (w) =>
        w.verb === 'return'
          ? `${w.unit} went out after that time, or it is recorded as down after it, so it cannot have come back then. Correct that first, or give a later time. Nothing was changed.`
          : 'That time does not fit what is already recorded on this booking. Nothing was changed.',
      returnsToEntry: false,
      ofStatedTime: true,
    },
    // PAUSE-RENT-1: down time that is no stretch of time, or one more beside
    // one that still goes on; and an entry somebody took off in between.
    'booking.invalidPause': {
      sentence: () =>
        'It is marked as down already, or that is no stretch of time: it has to work again after it stopped. Nothing was changed.',
      returnsToEntry: false,
      ofStatedTime: true,
    },
    'booking.lateEntryNeedsCorrectionRight': {
      sentence: () =>
        'That is longer ago than a hand-over may be entered late. Whoever may correct hand-overs and returns can enter it. Nothing was changed.',
      returnsToEntry: false,
      ofStatedTime: true,
    },
    'booking.stopInvoiced': {
      sentence: () =>
        'An issued invoice has settled time after that already, so the charge cannot start again from then. Choose the moment that invoice was issued, or the day it ends if that was earlier, and bill the time before by hand. If that invoice was voided and its lines left as not to be billed, press “Bill it again” on it first. Nothing was changed.',
      returnsToEntry: false,
      ofStatedTime: true,
    },
    // RENT-STOPS-1: the order of the four moments, and a unit on its way back.
    'booking.momentOrder': {
      sentence: () =>
        'The order is out, stopped, collected, back, and that time does not fit it. Look at what is recorded on this booking, and correct the other one first if it is the wrong one. Nothing was changed.',
      returnsToEntry: false,
      ofStatedTime: true,
    },
    'booking.collectedAlready': {
      sentence: (w) =>
        `${w.unit} is recorded as collected and is on its way back. Record its return, or take the collection back first. Nothing was changed.`,
      returnsToEntry: false,
    },
    'booking.staleEvidence': {
      sentence: () =>
        'That entry was changed or taken off since you opened this. Open the record again. Nothing was changed.',
      returnsToEntry: false,
    },
    'booking.historicalOverlap': {
      sentence: (w) =>
        `${w.unit} was out on, or kept for, another booking at that time. Nothing was changed.`,
      returnsToEntry: false,
      ofStatedTime: true,
    },
    'booking.stockPeriodClosed': {
      sentence: () =>
        'Stock is closed for that time, so nothing can be moved then. Nothing was changed.',
      returnsToEntry: false,
      ofStatedTime: true,
    },
    'booking.beforeBooksStart': {
      sentence: () =>
        "That is before the day this company's books start, so its stock cannot move then. Nothing was changed.",
      returnsToEntry: false,
      ofStatedTime: true,
    },
    'booking.stockShortThen': {
      sentence: (w) =>
        `Moving ${w.unit}'s stock at that time would leave less than nothing where it moves from. Nothing was changed.`,
      returnsToEntry: false,
      ofStatedTime: true,
    },
    'booking.stockFollowedLater': {
      sentence: (w) =>
        `Since that time this company began, or stopped, to follow the item of ${w.unit} by number, so its stock is moved from that day on only. Nothing was changed. State a later time, or leave it empty for now.`,
      returnsToEntry: false,
      ofStatedTime: true,
    },
    // BOOKING-START-GUARD-1: a booking handed over keeps its start; the end
    // can still move. Correcting the hand-over changes when the unit actually
    // went out (the use leg), never the agreed start.
    'booking.startHandedOver': {
      sentence: (w) =>
        `This booking was handed over${w.handedOverAt ? ` on ${zoned(w.handedOverAt, w.zone)}` : ''}; its start can no longer change. To change when it actually went out, correct the hand-over.`,
      returnsToEntry: false,
    },
    // BILLING-BINDINGS-1B2 fix rounds 2 and 3 (R1, D3): a role billed by
    // possession bills one rental per record, whether the unit is still out
    // or already returned.
    'booking.possessionOutNow': {
      sentence: (w) =>
        `This ${w.owner}'s ${w.role} is out now. Start a new ${w.owner} for the next rental.`,
      returnsToEntry: false,
    },
    'booking.possessionAlreadyRecorded': {
      sentence: (w) =>
        `This ${w.owner} already had its ${w.role} out and returned. Start a new ${w.owner} for the next rental.`,
      returnsToEntry: false,
    },
    // CANCEL-EFFECTS-1 (ruling 6): no booking on a record only a cancelling
    // move reaches, whether or not its role has a state limit.
    [BOOKING_OWNER_CANCELLED]: {
      sentence: (w) => CANCEL_EFFECT_SENTENCES.ownerCancelled(w.owner),
      returnsToEntry: false,
    },
    // KIND-COUNT-1: things booked by name and asked for by kind, one count.
    'booking.classCapacityTaken': {
      sentence: () =>
        'There are not enough of this kind for these hours: the others are booked by name, asked for by kind, or cannot be used. Nothing was changed. Choose fewer, or other hours.',
      returnsToEntry: true,
    },
    'booking.classSearchLimit': {
      sentence: () =>
        'There are too many bookings of this kind in these hours to be sure that one is free, so nothing was booked. Choose shorter hours, or book one by its name.',
      returnsToEntry: true,
    },
    'booking.classUnitTaken': {
      sentence: () =>
        'That one is booked by somebody else for part of these hours. Choose another one.',
      returnsToEntry: true,
    },
    'booking.classMemberRequired': {
      sentence: () =>
        'That one does not belong to the kind that is asked for. Choose one that does, or add it to the kind first.',
      returnsToEntry: true,
    },
    'booking.classMemberExists': {
      sentence: () =>
        'It belongs to a kind already, and is counted once. Take it out of that kind first.',
      returnsToEntry: true,
    },
    'booking.kindPickRequired': {
      sentence: () => 'Choose which one it is.',
      returnsToEntry: true,
    },
    'booking.kindNotArrived': {
      sentence: () =>
        'That one is not here yet when these hours begin. Choose another one.',
      returnsToEntry: true,
    },
    'booking.kindOtherRecord': {
      sentence: () =>
        'Only another line of the same record can take it. Choose one of its lines, or leave it empty.',
      returnsToEntry: true,
    },
    'booking.kindEnded': {
      sentence: (w) =>
        `Nothing more is asked for by kind here: your company has switched it off. Book the ${w.role} by its name. Nothing was held.`,
      returnsToEntry: true,
    },
    'booking.kindNeedsLines': {
      sentence: (w) =>
        `This ${w.owner} takes one ${w.role} only, because it has no lines. Ask for one here, or ask on the lines of a record, one line for each.`,
      returnsToEntry: true,
    },
    'booking.kindBesideName': {
      sentence: (w) =>
        `This ${w.owner} takes one ${w.role} only, because it has no lines, and it has one already: booked by its name, or asked for by kind. Say which one that is, wait until it is back, or cancel it first. Nothing was held.`,
      returnsToEntry: true,
    },
    'booking.notAskedHere': {
      sentence: (w) =>
        `Your company set what a booking of a ${w.role} is made with here, so that is filled in and not asked. Leave it out. Nothing was held.`,
      returnsToEntry: true,
    },
    'booking.oneStartHere': {
      sentence: (w) =>
        `A booking of a ${w.role} needs one start here: a day with its hour, or right away, and not both. Nothing was held.`,
      returnsToEntry: true,
    },
    'booking.classFullyAssigned': {
      sentence: () => 'Nothing more is asked for by kind here.',
      returnsToEntry: false,
    },
    // WORDS-PLAIN: no hour of any day can be said without a time zone.
    'booking.noCalendar': {
      sentence: () => NO_CALENDAR,
      returnsToEntry: false,
    },
    'booking.tryAgain': {
      sentence: () =>
        'Someone else is changing this record, its unit or its stock right now. Nothing was changed. Try again.',
      returnsToEntry: false,
    },
    // UNIT-STOCK-1: a unit that is also stock.
    'booking.stockNotPermitted': {
      sentence: (w) =>
        `${sentenceCase(moving(w))} ${w.unit} also moves its stock, and your role may not move it. Ask whoever manages roles.`,
      returnsToEntry: false,
    },
    'booking.stockSameLocation': {
      sentence: (w) =>
        `${w.unit} has the same location for when it is available and when it is out. Give it two different locations first.`,
      returnsToEntry: false,
    },
    // UNIT-LINK-LATER-1: a link of the unit that its hand-over reads is empty.
    'booking.stockItemEmpty': {
      sentence: (w) =>
        `${w.unit} does not say which item it is in stock. Nothing was changed. It can be handed over once its link to an Item is filled in.`,
      returnsToEntry: false,
    },
    'booking.stockLocationEmpty': {
      sentence: (w) =>
        `${w.unit} does not say where it sits when it is available. Nothing was changed. It can be handed over once that link to a Location is filled in.`,
      returnsToEntry: false,
    },
    'booking.stockOutLocationEmpty': {
      sentence: (w) =>
        `${w.unit} does not say where it is when it is out. Nothing was changed. It can be handed over once that link to a Location is filled in.`,
      returnsToEntry: false,
    },
    // MOVE-IN-BOOKS-1: the place a unit names and its stock do not agree.
    'booking.stockMovedElsewhere': {
      sentence: () =>
        'Stock of this item was moved to another place, and no record says yet that it is kept there. Nothing was changed. Change the place of the one that was moved first, or move the stock back.',
      returnsToEntry: false,
    },
    'booking.stockKeptElsewhere': {
      sentence: (w) =>
        `${sentenceCase(w.unit)} is kept at another place since it came back, so its return cannot be taken back. Nothing was changed. Move its stock back and put its place back first.`,
      returnsToEntry: false,
    },
    // LOT-SERIAL-2: its item is followed by number, and the unit has none.
    'booking.stockNumberNotLinked': {
      sentence: (w) =>
        `The item of ${w.unit} is followed by lot or serial number, and this app does not say which field of it is its own number. Nothing was changed. Ask whoever changes the app to choose that field under “Stock moved” in Customize.`,
      returnsToEntry: false,
    },
    'booking.stockNumberEmpty': {
      sentence: (w) =>
        `The item of ${w.unit} is followed by lot or serial number, and ${w.unit} has no number of its own. Nothing was changed. Fill it in first.`,
      returnsToEntry: false,
    },
    'booking.stockTransferRequired': {
      sentence: (w) =>
        `${w.unit} is stock, and this step would not have moved its stock. Nothing was changed. Open the booking again, then use Hand over or Return there.`,
      returnsToEntry: false,
    },
    // LOST-UNIT-1B: a loss is reported, and taken back, by the owner's action.
    'booking.lossStockRequired': {
      sentence: (w) =>
        `${w.unit} is stock, and this would not have moved all of its stock. Nothing was changed. The action needs a step that takes it out of stock where it stands, or puts it back there.`,
      returnsToEntry: false,
    },
    'booking.lossNeedsAction': {
      sentence: (w) =>
        `${w.unit} is reported lost, or found again, only by the action on the record that does it with its steps. Nothing was changed.`,
      returnsToEntry: false,
    },
    'booking.lossFirst': {
      sentence: (w) =>
        `${w.unit} is reported lost on this booking. Take that report back first. Nothing was changed.`,
      returnsToEntry: false,
    },
    'booking.stockLinkRemoved': {
      sentence: (w) =>
        `${w.unit} left as stock, and this app has since been changed so that its role no longer moves stock. Nothing was changed. Ask whoever changes the app to link the role to stock again, then return it.`,
      returnsToEntry: false,
    },
    // UNIT-STOCK-2: the confirmation is for one item, from one place to another.
    'booking.stockReviewChanged': {
      sentence: (w) =>
        `What ${moving(w)} ${w.unit} moves in stock changed after you reviewed it: its item, where it sits or where it goes. Nothing was changed. Review it again before you confirm.`,
      returnsToEntry: true,
    },
    'booking.stockReviewRequired': {
      sentence: (w) =>
        `${sentenceCase(moving(w))} ${w.unit} also moves its stock, so the item and both places must be reviewed first. Nothing was changed. Use ${w.verb === 'exchange' ? 'Exchange' : w.verb === 'correct' ? 'its own button' : 'Hand over or Return'} on the record.`,
      returnsToEntry: false,
    },
    'booking.stockLinkedRole': {
      sentence: (w) =>
        `${w.unit} is stock, so its booking can only be handed over and returned. Nothing was changed.`,
      returnsToEntry: false,
    },
    // HIRE-CORRECT-1: a hand-over or a return that is put right.
    'booking.correctionReasonRequired': {
      sentence: () => 'A correction needs a reason. Nothing was changed.',
      returnsToEntry: false,
    },
    'booking.invalidCorrection': {
      sentence: () =>
        'That is what is recorded already, or it is nothing that can be put right here. Nothing was changed.',
      returnsToEntry: false,
      ofStatedTime: true,
    },
    'booking.handedOverBefore': {
      sentence: (w) =>
        `${w.unit} was handed over on this booking before, and that was taken back. It cannot be handed over on this booking a second time here. Nothing was changed. Somebody who may see the bookings of this ${w.owner} can hand it over again, as long as this app lets hand-overs be put right. Otherwise book it again; if its hours are not over, cancel this booking first.`,
      returnsToEntry: false,
    },
    // HIRE-FAULTS-2: another record's move hands it over again, earlier.
    'booking.outBeforeTakenBack': {
      sentence: (w) =>
        `${w.unit} was handed over on this booking before, and that was taken back. From here it cannot be handed over at an earlier time than that one. Nothing was changed. Use Hand over on the record that booked it: that takes the earlier time.`,
      returnsToEntry: false,
      ofStatedTime: true,
    },
    'booking.correctionNotLast': {
      sentence: (w) =>
        `Only the last thing recorded of ${w.unit} on this booking can be put right, and something was recorded after this one, or the unit was exchanged. Nothing was changed. Put the later one right first.`,
      returnsToEntry: false,
    },
    'booking.correctionBeforeRecord': {
      sentence: (w) =>
        `${w.unit} was out already when its booking was taken over into this app, so there is no hand-over here that could be taken back. Nothing was changed. Return it instead.`,
      returnsToEntry: false,
    },
    'booking.correctionPeriodClosed': {
      sentence: (w) =>
        `The books are closed for that time, so the stock of ${w.unit} cannot be put right then. Nothing was changed. Correct the bill by hand: change the draft, or give a credit or an invoice for the difference.`,
      returnsToEntry: false,
      ofStatedTime: true,
    },
    'booking.correctionStockTooLate': {
      sentence: (w) =>
        `That is longer ago than stock may still be changed, so the stock of ${w.unit} cannot be put right then. Nothing was changed. Correct the bill by hand: change the draft, or give a credit or an invoice for the difference.`,
      returnsToEntry: false,
      ofStatedTime: true,
    },
    'booking.correctionOpened': {
      sentence: () =>
        'That return opened a record about the unit that is not cancelled. Nothing was changed. Cancel or archive that record first. If neither can be done, because it is finished or its type cannot be cancelled, the return stands, and only its time can be put right.',
      returnsToEntry: false,
    },
    'booking.correctionMeterReadings': {
      sentence: (w) =>
        `This ${w.owner} is billed by meter readings too, and those were written for what is recorded now. Nothing was changed. Correct the bill by hand: change the draft, or give a credit or an invoice for the difference.`,
      returnsToEntry: false,
    },
    // ROUTES-3B: a role of a set books what the record's own link names.
    'booking.setLinkEmpty': {
      sentence: (w) =>
        `This ${w.owner} does not say yet what to book: fill in every link that has to be booked with it. Nothing was changed.`,
      returnsToEntry: false,
    },
    'booking.setLinkDiffers': {
      sentence: (w) =>
        `What is booked is not what this ${w.owner} names now. Nothing was changed. Put the link back, or cancel the booking and hold it again for what is named.`,
      returnsToEntry: false,
    },
    // HIRE-CORRECT-1: the dates of a booking and of the record that made it.
    'booking.datesReviewRequired': {
      sentence: (w) =>
        `This also changes the dates of the ${w.owner}, or they are locked in its present stage. Nothing was changed. Use Change dates on its page, which says which.`,
      returnsToEntry: false,
    },
    'booking.datesShared': {
      sentence: (w) =>
        `Something else on this ${w.owner} is booked by the same dates, and would be left behind. Nothing was changed. Cancel that booking first, change the dates, and hold it again.`,
      returnsToEntry: false,
    },
    'booking.datesReviewChanged': {
      sentence: (w) =>
        `This ${w.owner} or its booking changed after you reviewed it, so its own dates would no longer follow as you read. Nothing was changed. Review it again before you confirm.`,
      returnsToEntry: true,
    },
    'booking.approvalRequired': {
      sentence: () =>
        'This needs your confirmation; open the task again and confirm.',
      returnsToEntry: false,
    },
  });

/**
 * The sentence for a booking refusal, or null when the code has none (the
 * ordinary refusal then stands). Two codes depend on the step:
 * `booking.closed` is "ran out" when the deadline pinned at review is at or
 * before the refusal (check-3 N2: no history read), and
 * `booking.endpointUnavailable` reads differently for Hold (the hours) and for
 * Confirm/Cancel (the booking is not this record's).
 */
export function bookingRefusal(
  code: string,
  operation: string,
  words: BookingRefusalWords,
  refusedAt: number,
): {
  readonly sentence: string;
  readonly returnsToEntry: boolean;
  /** The refusal is of the time the person stated: it goes beside it. */
  readonly besideTime?: true;
} | null {
  if (code === 'booking.closed') {
    const ranOut =
      words.pinnedDeadline !== null &&
      Date.parse(words.pinnedDeadline) <= refusedAt;
    return {
      sentence: ranOut
        ? `The hold on ${words.unit} ran out at ${zoned(words.pinnedDeadline!, words.zone).slice(11)}. Hold it again.`
        : 'This booking was already closed by someone else. Nothing was changed.',
      returnsToEntry: false,
    };
  }
  if (code === 'booking.endpointUnavailable')
    return operation === 'hold'
      ? {
          sentence:
            'Those times do not fit the business calendar. Check Start and End.',
          returnsToEntry: true,
        }
      : {
          sentence: `This booking is not this ${words.owner}'s, or it can no longer be found. Nothing was changed; reload the ${words.owner}.`,
          returnsToEntry: false,
        };
  const row = BOOKING_REFUSALS[code];
  if (!row) return null;
  const sentence = row.sentence(words);
  return words.stated && row.ofStatedTime
    ? { sentence, returnsToEntry: true, besideTime: true }
    : { sentence, returnsToEntry: row.returnsToEntry };
}

const CAUSE_DEPTH = 4;

/** The refusal code an error (or a cause up to four deep) carries. */
export function refusalCode(
  error: unknown,
  family = '[a-z][A-Za-z]*',
): string | null {
  const pattern = new RegExp(`^${family}\\.[A-Za-z]+$`, 'u');
  for (let e: unknown = error, depth = 0; e && depth < CAUSE_DEPTH; depth++) {
    const message = (e as { message?: unknown }).message;
    if (typeof message === 'string' && pattern.test(message)) return message;
    e = (e as { cause?: unknown }).cause;
  }
  return null;
}

/**
 * The details a refusal carries: every own string property of the error (and
 * its causes) other than its name, message, stack and transport code. The
 * first one found wins.
 */
export function refusalDetails(
  error: unknown,
): Readonly<Record<string, string>> {
  const details: Record<string, string> = {};
  for (let e: unknown = error, depth = 0; e && depth < CAUSE_DEPTH; depth++) {
    if (typeof e === 'object')
      for (const [key, value] of Object.entries(e as object))
        if (
          typeof value === 'string' &&
          !['name', 'message', 'stack', 'code'].includes(key) &&
          !(key in details)
        )
          details[key] = value;
    e = (e as { cause?: unknown }).cause;
  }
  return details;
}

/** The hand-over instant a booking refusal carries, if any. */
export function bookingHandedOverAt(error: unknown): string | null {
  const at = refusalDetails(error).handedOverAt;
  return at !== undefined && Number.isFinite(Date.parse(at)) ? at : null;
}

export interface PersonFacingRefusal {
  readonly code: string;
  readonly sentence: string;
  readonly details: Readonly<Record<string, string>>;
}

/** Words a caller outside a Task knows about the step that was refused. */
export interface RefusalContext {
  /** The capability operation refused (booking: `changeInterval`, ...). */
  readonly operation?: string | undefined;
  /** The business calendar's zone, for instants in the sentence. */
  readonly zone?: string | null | undefined;
  readonly now?: number | undefined;
}

const LATE_STOCK: readonly string[] = [
  'INVENTORY_BACKDATE_LIMIT_EXCEEDED',
  'INVENTORY_FOLLOWED_LATER',
];
const lateStockRefusal = (error: unknown) => {
  let refusal = error as {
    readonly cause?: unknown;
    readonly code?: unknown;
    readonly details?: Readonly<Record<string, string>>;
    readonly message: string;
  } | null;
  for (let depth = 0; refusal && depth < CAUSE_DEPTH; depth++) {
    if (LATE_STOCK.includes(String(refusal.code))) return refusal;
    refusal = (refusal.cause ?? null) as typeof refusal;
  }
  return null;
};
/**
 * PARTS-2: stock dated before the day on which the company began, or ended, to
 * follow the item by number. What lay there was written over on that day, so an
 * earlier entry would leave pieces that nobody can move.
 */
function followedLaterSentence(
  details: Readonly<Record<string, string>>,
): string | null {
  const { effectivePeriod, firstDay, mode, prepared } = details;
  if (!effectivePeriod || !firstDay || !mode) return null;
  const why = `This company follows the item ${
    mode === 'none'
      ? 'by quantity alone'
      : mode === 'batch'
        ? 'by batch'
        : 'by serial number'
  } since ${firstDay}, and this is for ${effectivePeriod}. Nothing was changed.`;
  if (prepared)
    return `${why} Discard it and prepare it again today${mode === 'none' ? '' : ', with its number'}.`;
  return `${why} Date it ${firstDay} or later${mode === 'none' ? ', without a number,' : ' and give its number,'} and write the real day in its note.`;
}

/**
 * SHOP-STOCK-1: stock dated further back than its company allows. The posting
 * names the day typed, the day it was typed on, the limit and, where the books
 * are closed for the day the limit gives, the first open one; the sentence says
 * the last day possible and a way out that fits a typed day or a slip.
 */
export function lateStockSentence(error: unknown): string | null {
  const refusal = lateStockRefusal(error);
  if (refusal?.code === 'INVENTORY_FOLLOWED_LATER')
    return followedLaterSentence(refusal.details ?? {});
  if (refusal?.code !== 'INVENTORY_BACKDATE_LIMIT_EXCEEDED') return null;
  const { effectivePeriod, recordedPeriod, openFrom, prepared } =
    refusal.details ?? {};
  const days = /exceeds the (\d+) day backdate window$/u.exec(
    refusal.message,
  )?.[1];
  const today = Date.parse(`${recordedPeriod ?? ''}T00:00:00Z`);
  if (!effectivePeriod || days === undefined || !Number.isFinite(today))
    return null;
  const limit = `at most ${days} ${days === '1' ? 'day' : 'days'} late`;
  // Nobody types the day of a prepared slip.
  if (prepared)
    return `This was prepared on ${effectivePeriod}, and stock can be taken or put back ${limit}, so it can no longer be confirmed. Nothing was changed. Discard it and prepare it again today.`;
  const count =
    'If only the quantity on hand has to be right, enter a stock count today.';
  if (openFrom && recordedPeriod && openFrom > recordedPeriod)
    return `Stock can be entered ${limit}, and this is for ${effectivePeriod}. The books are closed for every day that is possible today. Nothing was changed. Reopen the period first.`;
  const last =
    openFrom ??
    new Date(today - Number(days) * 86_400_000).toISOString().slice(0, 10);
  return days === '0'
    ? `This company does not take stock entries for an earlier day, and this one is for ${effectivePeriod}. Nothing was changed. Date it today (${last}) and write the real day in its note. ${count}`
    : `Stock can be entered ${limit}, and this is for ${effectivePeriod}. The last day possible today is ${last}${openFrom ? ', because the books are closed before it' : ''}. Nothing was changed. Date it ${last} or later and write the real day in its note. ${count}`;
}

/**
 * Generic: when a refusal carries a known code with a person-facing sentence,
 * that sentence and the details it carries; otherwise null. Booking codes read
 * BOOKING_REFUSALS, the table the page's Task refusal reads.
 */
export function personFacingRefusal(
  error: unknown,
  context: RefusalContext = {},
): PersonFacingRefusal | null {
  const late = lateStockSentence(error);
  if (late)
    return {
      code: String(lateStockRefusal(error)!.code),
      sentence: late,
      details: {},
    };
  const code = refusalCode(error);
  if (!code) return null;
  const details = refusalDetails(error);
  const supply = supplyRefusalSentence(error);
  if (supply) return { code, sentence: supply, details };
  if (code.startsWith('booking.')) {
    const operation = context.operation ?? '';
    const found = bookingRefusal(
      code,
      operation,
      {
        unit: 'The unit',
        owner: 'record',
        role: 'slot',
        zone: context.zone ?? null,
        pinnedDeadline: null,
        verb: bookingVerb(operation),
        handedOverAt: bookingHandedOverAt(error),
        because: details.why ?? null,
      },
      context.now ?? Date.now(),
    );
    return found ? { code, sentence: found.sentence, details } : null;
  }
  const send =
    DOCUMENT_SEND_REFUSALS[code] ??
    DOCUMENT_EMAIL_REFUSALS[code] ??
    VOID_REFUSALS[code];
  return send ? { code, sentence: send, details } : null;
}

/** The verb a booking operation reads as in a sentence. */
export function bookingVerb(operation: string): string {
  return (
    (
      {
        changeInterval: 'change',
        start: 'hand over',
        return: 'return',
        swap: 'exchange',
        pause: 'mark as down',
        resume: 'mark as working again',
        correctActuals: 'correct',
      } as Record<string, string>
    )[operation] ?? operation
  );
}

/**
 * BILL-TAKEN-1: the database's refusals of a billed stock quantity (supplied_quantity_claims), in
 * plain words. They name no record: the press names the line and the bill
 * itself when it can see the reason before it writes.
 */
export const SUPPLY_REFUSALS: Readonly<Record<string, string>> = Object.freeze({
  'openItem.supplyOverTaken':
    'Some of what this bill charges for has come back to stock. Press the billing button on the record it came from again, then issue the bill.',
  'openItem.supplyReturnedUnsettled':
    'Goods already billed on this line came back, and their bill still charges for them. Press the button again: it says how that is corrected before more of the line is billed.',
  'openItem.supplyBilledOtherWay':
    'This line is already billed another way, in full or by what was taken. Void that bill first.',
  'openItem.supplyShareMoved':
    'Somebody else billed a share of this line at the same moment. Nothing was billed. Read the record again and type up to which percent to bill now.',
  'openItem.supplyOtherParty':
    'The rest of a line goes to the same customer, in the same currency, as what is billed of it already. Nothing was billed. Read the record again.',
  'openItem.supplyOverAgreed':
    'Together the bills of this line would charge more than is agreed for it. Somebody else billed it at the same moment, or another button did. Nothing was billed. Read the record again.',
  'openItem.supplyBilledElsewhere':
    'This line is already billed on another bill. Press the button again: it says which one.',
  'openItem.creditVoidBilledSince':
    'After this credit, more of the same order line was billed or drafted in its place. Void that bill first; while it is still a draft, issue it and then void it. If that draft was removed, press the billing button first. After that this credit can be voided.',
});

export function supplyRefusalSentence(error: unknown): string | null {
  return error instanceof Error && Object.hasOwn(SUPPLY_REFUSALS, error.message)
    ? SUPPLY_REFUSALS[error.message]!
    : null;
}
