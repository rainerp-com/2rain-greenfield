/**
 * SAY-BOOK: what the booking engine states of a role that books one named
 * record (`operations.booking`, `kind: 'unit'`), as it works today.
 * Every need stands in its code; the place is beside it. `A` is
 * `db/migrations/0397_going_out.sql` (`booking_apply`), `X`
 * `packages/postgres-provider/src/booking-capability-executor.ts`, `W`
 * `booking_resolve_window` (0053), `P` `booking_plan_refusal` (0197).
 *
 * What is stated was pressed on PostgreSQL (`config-booking.proof.ts`).
 *
 * A booking has stages of its own, beside those of the record that booked: one
 * row for each role (`Stages.row`), which the walk follows press by press
 * together with the stages of the record and with every other row.
 */
import { keptTo } from './config-blocks-bills.js';
import type { STANDS_BY } from './config-contract.js';
import {
  OWN,
  registerConfigBlock,
  type Act,
  type ActRight,
  type Box,
  type Fill,
  type Inside,
  type Need,
  type Statement,
  type Value,
  type Want,
  type Where,
} from './config-contract.js';
import type { BookingMakes } from './booking-binding-schema.js';
import { mergedSteps, stepsOfMove } from './merged-steps.js';
import { blockedStatesOf, stepDoes, type StepDoes } from './record-hold.js';
import {
  active,
  rows,
  stateFieldIdOf,
  target,
  type Json,
} from './record-fact.js';
import { STEP_CATALOG } from './step-catalog.js';

/** Bookings read the zone and the first hour of the day of the whole business
 * (`tenant_calendar_at`, 0479), and not the calendar of a company: one may be
 * there without the other. An owner sets it, and nobody else (`calendar_set`), by
 * a button that a company adds to the page of a company. */
const SETS = STEP_CATALOG.setCalendar.button as Exclude<
  typeof STEP_CATALOG.setCalendar.button,
  string
>;
export const BUSINESS_ZONE = Object.freeze({
  id: 'businessZone',
  label: 'the time zone of the whole business',
  ...{ is: 'setUp', page: SETS.label },
  ...(SETS.ownerOnly ? { ownerOnly: true as const } : {}),
}) satisfies Value;
/** What an owner can do about it: press that button where the design has it. */
const zoneCure = (design: unknown): string => {
  const own = live(design, 'surfaces')
    .flatMap((surface) => rows(surface, 'popupActions'))
    .find(
      ({ status, target: of }) =>
        status === 'active' &&
        (of as Json).kind === 'engineAction' &&
        (of as Json).action === 'setCalendar',
    );
  return own
    ? `Let an owner press “${String((own.label as Json).text)}” on the page of the company before anybody works there.`
    : `Add the button “${SETS.label}” to the page of the company, where that is open for this business, and let an owner press it before anybody works there.`;
};

export const live = (design: unknown, section: string) =>
  rows(design, section).filter(active);
export const labelOf = (design: unknown, entityId: string) =>
  String(
    live(design, 'entities').find((one) => one.entityId === entityId)?.label ??
      entityId,
  );
const fieldOf = (design: unknown, id: unknown) =>
  live(design, 'fields').find(({ fieldId }) => fieldId === id);
const nameOf = (design: unknown, id: unknown) =>
  `“${String(fieldOf(design, id)?.label ?? id)}”`;
export const machineOf = (design: unknown, entityId: string) =>
  live(design, 'stateMachines').find((one) => target(one.entity) === entityId);
const bindingOf = (op: Json) => op.booking as Json | undefined;
export const bookings = (design: unknown) =>
  live(design, 'operations').flatMap((op) => {
    const booking = bindingOf(op);
    return booking ? [{ op, booking }] : [];
  });

/** The acts that are stated. */
const STATED = [
  ...(['hold', 'confirm', 'cancel', 'changeInterval'] as const),
  ...(['start', 'return', 'swap', 'correctActuals'] as const),
  ...(['pause:pauses', 'resume:pauses', 'correctActuals:pauses'] as const),
  ...(['pause:chargeStops', 'resume:chargeStops'] as const),
  ...(['pause:moments', 'correctActuals:moments'] as const),
] as const;
type Stated = (typeof STATED)[number];
/** An act by its operation, and by what it records where that is one thing. */
const doesOf = ({ operation, records }: Json) =>
  `${String(operation)}${records === undefined ? '' : `:${String(records)}`}`;
const LEFT: Readonly<Record<string, string>> = {
  setCapacity: 'engine: how many there are of what is booked by the amount',
  noShow: 'engine: that nobody came',
  changeQuantity: 'engine: how much of it is booked',
  recordExisting: 'engine: a booking of the time before',
  assignUnit: 'engine: which one of a kind it gets',
  releaseUnit: 'engine: which one of a kind it gets',
  addMember: 'engine: what belongs to a kind',
  removeMember: 'engine: what belongs to a kind',
  recordOutage: 'engine: one of a kind that is out for repair',
  chooseUnit: 'engine: which one of a kind it gets',
  changeCount: 'engine: how many of a kind are asked for',
};
/** Why this act is not stated; null: it is, and nothing is left out. */
function gapOf(booking: Json): string | null {
  if (!(STATED as readonly string[]).includes(doesOf(booking)))
    return LEFT[String(booking.operation)] ?? 'records';
  if (booking.kind !== 'unit') return 'kind';
  if (
    booking.bindingVersion !== 'booking.commitment/v1' &&
    booking.bindingVersion !== 'booking.fulfilment/v1'
  )
    return 'bindingVersion';
  // An exchange that is written down makes a record of its own.
  if ((booking.asks as Json | undefined)?.record !== undefined) return 'asks';
  return ['stock', 'overbook'].find((key) => key in booking) ?? null;
}

/** The stages of a booking, as `platform.booking_commitments` keeps them. */
const STAGES = [
  ...(['none', 'held', 'confirmed', 'out'] as const),
  // Of one that is out, what was recorded of it last (`booking_use_revisions`).
  ...(['down', 'stopped', 'collected', 'back', 'off'] as const),
] as const;
type Stage = (typeof STAGES)[number];
const stageId = (slotId: unknown, stage: Stage) => `${String(slotId)} ${stage}`;
/** One of these acts can always follow, or the work may end there. */
const ENDS: readonly Stage[] = ['none', 'back', 'off'];
/** It is with whoever booked it, and it still keeps the record from its end. */
const OUT: readonly Stage[] = ['out', 'down', 'stopped', 'collected'];
const STANDING: readonly Stage[] = ['held', 'confirmed', ...OUT];
const SAID: Readonly<Record<Stage, string>> = {
  none: 'not booked',
  held: 'held',
  confirmed: 'confirmed',
  out: 'handed over',
  down: 'down',
  stopped: 'out without a charge',
  collected: 'on its way back',
  back: 'back',
  off: 'cancelled',
};
/** What a page finds of a booking in each of its stages, by the names that the
 * condition of a button asks for (`bookingValue`, `apps/web/src/booking-task.ts`;
 * `pauseValue`, `booking-pauses.ts`). A page sees only one that still stands: of
 * one that is back or called off it finds no `state`. What is left of an earlier
 * booking of the same role while the next one is held (`recorded`, `lastPauseId`)
 * is told as of the first: no act goes from there by it. */
const ENTRY_THERE = 'its entry';
const NOTHING = {
  ...{ state: null, recorded: null, pauseState: null, lastPauseId: null },
  ...{ stopState: null, collectedState: null, momentId: null },
  ...{ stopEntry: null, collectedEntry: null },
};
const IS_OUT = {
  ...NOTHING,
  ...{ state: 'inUse', recorded: 'out', pauseState: 'none' },
  ...{ stopState: 'none', collectedState: 'out' },
};
const READS: Readonly<
  Record<Stage, Readonly<Record<(typeof STANDS_BY)[number], string | null>>>
> = {
  ...{ none: NOTHING, off: NOTHING, out: IS_OUT },
  held: { ...NOTHING, state: 'hold' },
  confirmed: { ...NOTHING, state: 'confirmed' },
  down: { ...IS_OUT, pauseState: 'open', lastPauseId: ENTRY_THERE },
  stopped: {
    ...IS_OUT,
    ...{ stopState: 'stopped', momentId: ENTRY_THERE, stopEntry: 'stands' },
  },
  collected: {
    ...{ ...IS_OUT, collectedState: 'collected', momentId: ENTRY_THERE },
    collectedEntry: 'stands',
  },
  back: {
    ...{ ...NOTHING, recorded: 'returned', pauseState: 'returned' },
    ...{ stopState: 'returned', collectedState: 'returned' },
    ...{ stopEntry: 'missing', collectedEntry: 'missing' },
  },
};
/** Whether every act on this role is stated: then its row is followed, and one
 * with an act that is not is “not known” by that act. */
const followed = (design: unknown, slotId: unknown): boolean =>
  bookings(design)
    .filter(({ booking }) => booking.slotId === slotId)
    .every(({ booking }) => gapOf(booking) === null);
/** The roles of a type that books. */
const slotsOf = (design: unknown, ownerEntity: unknown) => [
  ...new Set(
    bookings(design)
      .filter(({ booking }) => booking.ownerEntity === ownerEntity)
      .map(({ booking }) => String(booking.slotId)),
  ),
];
/** From which of them an act goes, and to which. */
const MOVES: Readonly<
  Record<Stated, { readonly from: readonly Stage[]; readonly to?: Stage }>
> = {
  // A: `booking_live_owner_slot`: one at a time in a role.
  hold: { from: ['none', 'back', 'off'], to: 'held' },
  confirm: { from: ['held'], to: 'confirmed' },
  cancel: { from: ['held', 'confirmed'], to: 'off' },
  changeInterval: { from: ['held', 'confirmed', 'out'] },
  start: { from: ['confirmed'], to: 'out' },
  return: { from: ['out', 'down', 'stopped', 'collected'], to: 'back' },
  // `booking_fulfil` (0356), as every line below.
  swap: { from: ['held', 'confirmed', 'out', 'down', 'stopped'] },
  'pause:pauses': { from: ['out'], to: 'down' },
  'resume:pauses': { from: ['down'], to: 'out' },
  'correctActuals:pauses': { from: ['down'], to: 'out' },
  'pause:chargeStops': { from: ['out', 'down'], to: 'stopped' },
  'resume:chargeStops': { from: ['stopped'], to: 'out' },
  'pause:moments': { from: ['out', 'down', 'stopped'], to: 'collected' },
  // Each may put one time right, or take it back: where it stands is the same.
  'correctActuals:moments': { from: ['stopped', 'collected'] },
  correctActuals: { from: ['out', 'back'] },
};

/** The stages that a booking in this role can come to. */
const usedStages = (design: unknown, slotId: unknown) =>
  STAGES.filter(
    (stage) =>
      stage === 'none' ||
      bookings(design).some(
        ({ booking }) =>
          booking.slotId === slotId &&
          MOVES[doesOf(booking) as Stated]?.to === stage,
      ),
  );
/** The buttons of pages that press this act. */
function buttonsOf(design: unknown, operationId: string) {
  return live(design, 'surfaces').flatMap((surface) =>
    rows(surface.composition, 'actions').flatMap((action) =>
      rows(action, 'steps')
        .filter(({ operation }) => target(operation) === operationId)
        .map((step) => ({ action, step })),
    ),
  );
}
export const act = (operationId: string, argument: string) =>
  `${operationId} ${argument}`;
/** What each button gives the engine, and whether its box says it is a must. */
export function boxesOf(design: unknown, operationId: string) {
  const buttons = buttonsOf(design, operationId);
  const shows = new Map<string, Box>();
  const fills = new Map<string, Fill>();
  for (const { action, step } of buttons)
    for (const { path, value: given } of rows(step, 'bindings')) {
      const [of, argument] = path as readonly string[];
      if (of !== 'arguments' || argument === undefined) continue;
      const value = act(operationId, argument);
      const { source, inputId } = given as Json;
      const input = rows(action, 'inputs').find(
        (one) => source === 'input' && one.inputId === inputId,
      );
      if (input)
        shows.set(value, {
          value,
          must: input.required === true && shows.get(value)?.must !== false,
          ...(input.required === true ? {} : { empty: 'nothing is said' }),
        });
      else
        fills.set(value, {
          ...{ value, with: 'the button', from: [], mayFail: false },
        });
    }
  // What one of several buttons of an act leaves out is missing there.
  const all = <T extends { readonly value: string }>(some: Map<string, T>) =>
    [...some.values()].filter(({ value }) =>
      buttons.every(({ step }) =>
        rows(step, 'bindings').some(
          ({ path }) => act(operationId, (path as string[])[1] ?? '') === value,
        ),
      ),
    );
  return { buttons, shows: all(shows), fills: all(fills) };
}
const PINNED = {
  bookingId: 'the booking it is about',
  bookingRevision: 'how that booking was read',
} as const;
const PAUSED = {
  ...PINNED,
  pauseReason: 'what is recorded of it',
  reason: 'what happened',
} as const;
const ENTRY = {
  ...PINNED,
  evidenceId: 'which entry is put right',
  evidenceRevision: 'how that entry was read',
  reason: 'why it is put right',
} as const;
/** What a person gives an act, by the names of its engine. */
const ARGUMENTS: Readonly<Record<Stated, Readonly<Record<string, string>>>> = {
  hold: {
    resourceId: 'which one is booked',
    interval: 'from when until when',
    quantity: 'how many',
  },
  confirm: { ...PINNED },
  cancel: { ...PINNED, reason: 'why it is cancelled' },
  changeInterval: { ...PINNED, interval: 'from when until when' },
  start: { ...PINNED, reason: 'a note' },
  return: { ...PINNED, reason: 'a note' },
  swap: { ...PINNED, replacementResourceId: 'the other one', reason: 'why' },
  'pause:pauses': PAUSED,
  'resume:pauses': { ...PINNED, reason: 'a note' },
  'correctActuals:pauses': { ...ENTRY, void: 'that it is taken off' },
  'pause:chargeStops': PAUSED,
  'resume:chargeStops': { ...PINNED, reason: 'a note' },
  'pause:moments': PAUSED,
  'correctActuals:moments': ENTRY,
  correctActuals: ENTRY,
};

type Ask = (
  refusal: string,
  says: string,
  want: Want,
  cure: string,
  where?: Where,
) => void;
interface At {
  readonly design: unknown;
  readonly operationId: string;
  readonly booking: Json;
  /** What it books, by its name. */
  readonly thing: string;
  readonly ask: Ask;
  readonly keeps: (
    refusal: string,
    says: string,
    cure: string,
    ...values: readonly string[]
  ) => void;
}

/** Which statuses of what is booked stop it, on whichever act they stand
 * (`booking_block_operand`, 0131; `booking_guard_fixed_unit`, 0293). */
function unblocked({ design, booking, thing, ask, keeps }: At, now: boolean) {
  const { resourceEntity } = booking;
  const blocks = bookings(design).find(
    (one) =>
      one.booking.resourceEntity === resourceEntity &&
      one.booking.resourceBlocks !== undefined,
  )?.booking.resourceBlocks as Json | undefined;
  if (!blocks) return;
  const later = (blocks.later as readonly string[] | undefined) ?? [];
  const values = (blocks.values as readonly string[]).filter(
    (one) => now || !later.includes(one),
  );
  // HIRE-RIGHT-1: such a status lets hours be booked that are still to come.
  if (!now && later.length)
    keeps(
      'booking.resourceBlocked',
      `while the ${thing} stands where bookings are only stopped for now, its hours may not begin at once`,
      `Type later hours, or choose another ${thing}.`,
    );
  const machine = machineOf(design, String(resourceEntity));
  const staged = machine && stateFieldIdOf(machine) === blocks.fieldId;
  const field = fieldOf(design, blocks.fieldId);
  const label = staged ? 'its stage' : nameOf(design, blocks.fieldId);
  const free = staged
    ? !values.includes(target(machine.initialState))
    : rows(field?.fieldType, 'options')
        .filter(active)
        .some(({ optionId }) => !values.includes(String(optionId)));
  const says = `the ${thing} may not stand where ${label} stops bookings`;
  if (free)
    ask(
      'booking.resourceBlocked',
      says,
      keptTo(design, staged ? [] : [String(blocks.fieldId)], {
        kind: 'limit',
        values: [],
      }),
      `Choose another ${thing}.`,
    );
  else
    ask(
      'booking.resourceBlocked',
      says,
      staged
        ? {
            kind: 'open',
            why: `A new ${thing} stands where it is not booked; whether one ever gets on from there is not followed.`,
          }
        : { kind: 'never', why: `Every answer of ${label} stops bookings.` },
      `Let ${label} of a ${thing} not stop bookings from the first day.`,
    );
  if (!staged && field?.presence !== 'required')
    ask(
      'booking.invalidResourceBlock',
      `${label} of the ${thing} has to be filled in`,
      {
        kind: 'open',
        why: `Whether a ${thing} says it is not followed.`,
      },
      `Make ${label} a must.`,
    );
}
/** `booking_check_remaining` (0059): a thing that is out past its hours counts
 * as out for ever, so nobody gets any later hours until it is back. */
const overdue = ({ thing, keeps }: At, which = `the ${thing}`) =>
  keeps(
    'booking.capacityTaken',
    `${which} may not still be out with somebody else past the hours it was booked for: until it is back nobody gets it, for a later day neither`,
    `Take the ${thing} back from there first.`,
  );
/** Its hours, its days off, and how many may have it at once (P). */
function planned(
  { design, booking, thing, keeps }: At,
  ...hours: readonly string[]
) {
  const plan = bookings(design).find(
    (one) =>
      one.booking.resourceEntity === booking.resourceEntity &&
      one.booking.operation === 'hold' &&
      one.booking.resourcePlan !== undefined &&
      one.booking.overbook === undefined,
  )?.booking.resourcePlan as Json | undefined;
  if (plan?.calendar)
    keeps(
      'booking.outsideWorkingCalendar',
      `the hours have to be inside the working hours of the ${thing}`,
      'Type hours inside them.',
      ...hours,
    );
  const off = plan?.timeOff as Json | undefined;
  if (off) {
    const name = labelOf(design, String(off.entityId));
    keeps(
      'booking.resourceTimeOff',
      `the ${thing} may have no ${name} in those hours`,
      `Type other hours, or choose another ${thing}.`,
      ...hours,
    );
    keeps(
      'booking.invalidResourceTimeOff',
      `no ${name} of the ${thing} may end before it starts`,
      `Put ${nameOf(design, off.toFieldId)} right there.`,
    );
  }
  keeps(
    'booking.noLongerAvailable',
    plan?.capacityFieldId
      ? `no more may have the ${thing} in those hours than ${nameOf(design, plan.capacityFieldId)} says`
      : `nobody else may have the ${thing} in those hours`,
    `Type other hours, or choose another ${thing}.`,
    ...hours,
  );
}
const ruleOf = ({ design, booking }: At) =>
  bookings(design).find(
    (one) =>
      one.booking.slotId === booking.slotId &&
      one.booking.operation === 'hold' &&
      one.booking.resourceEligibility !== undefined,
  )?.booking.resourceEligibility as Json | undefined;
/** What the record and the thing have to say alike (0091). */
function alike(at: At) {
  const { design, thing, ask } = at;
  const rule = ruleOf(at);
  // One that is no must only narrows the list that a person chooses from.
  if (rule?.required !== true) return;
  const own = rule.workFields as readonly string[];
  const REFUSED = 'booking.resourceIneligible';
  const theirs = nameOf(design, rule.fieldId);
  const names = own.map((one) => nameOf(design, one)).join(' or ');
  // `booking_eligible` holds the answers themselves against each other, by what
  // they are and not by how they read.
  const answers = (id: unknown): readonly unknown[] | undefined => {
    const type = fieldOf(design, id)?.fieldType as Json | undefined;
    return type?.options === undefined
      ? undefined
      : rows(type, 'options')
          .filter(active)
          .map(({ optionId }) => optionId);
  };
  const his = answers(rule.fieldId);
  const meet = own.map((one) => {
    const mine = answers(one);
    if (!mine || !his) return mine === his ? 'may' : 'open';
    return mine.some((option) => his.includes(option)) ? 'may' : 'never';
  });
  // Hold is refused by that, so nothing is ever held that a later act is about.
  if (!meet.includes('may') && at.booking.operation !== 'hold') return;
  if (!meet.includes('may'))
    return ask(
      REFUSED,
      `${theirs} of the ${thing} has to be what ${names} says`,
      meet.includes('open')
        ? {
            kind: 'open',
            why: 'Whether a list of answers and a box that is typed can ever say the same is not followed.',
          }
        : {
            kind: 'never',
            why: 'Each has a list of answers of its own, and no answer of the one is an answer of the other, however alike they read.',
          },
      'Compare two boxes in which the same is typed, or let it only narrow the list.',
    );
  if (own.length === 1)
    ask(
      REFUSED,
      `${names} has to be filled in, for the ${thing} has to say the same`,
      { kind: 'filled', value: own[0]! },
      `Make ${names} a must.`,
    );
  else
    ask(
      REFUSED,
      `one of ${names} has to be filled in, for the ${thing} has to say the same as one of them`,
      { kind: 'open', why: 'That one of several is enough is not followed.' },
      'Compare one box alone.',
    );
  if (fieldOf(design, rule.fieldId)?.presence === 'required')
    ask(
      REFUSED,
      `${theirs} of the ${thing} has to be what ${names} says`,
      keptTo(design, [...own, String(rule.fieldId)], {
        kind: 'limit',
        values: own,
      }),
      `Choose a ${thing} that says the same.`,
    );
  else
    ask(
      REFUSED,
      `${theirs} of the ${thing} has to be filled in, and be what ${names} says`,
      { kind: 'open', why: `Whether a ${thing} says it is not followed.` },
      `Make ${theirs} a must on every ${thing}.`,
    );
}

/** Whether the button changes two dates of the record too (`periodOf`). */
const followsDates = (design: unknown, operationId: string) =>
  buttonsOf(design, operationId).some(({ action }) =>
    rows(action, 'inputs').some(
      ({ periodOf }) => (periodOf as Json | undefined)?.record !== undefined,
    ),
  );

/** The act that changes the dates of this role. */
const changeOf = (design: unknown, { slotId }: Json): string =>
  String(
    bookings(design).find(
      ({ booking }) =>
        booking.slotId === slotId && booking.operation === 'changeInterval',
    )?.op.operationId,
  );
/** “From when until when”, wherever it is typed (W; `booking_boundary`). */
/** PICK-1: the hours that a role fills in by itself when something is booked. */
const madeBy = ({ booking }: Pick<At, 'booking'>) =>
  booking.operation === 'hold'
    ? ((booking.makes as BookingMakes | undefined) ?? {})
    : {};
function typedHours(at: At, fixedStart: boolean): readonly string[] {
  const { operationId, ask, keeps } = at;
  const { begins, length } = madeBy(at);
  if (begins && length) return [];
  const hours = act(operationId, 'interval');
  ask(
    'booking.invalidInterval',
    begins
      ? 'the end has to be given'
      : length
        ? 'the start has to be given'
        : 'the hours have to be given',
    { kind: 'filled', value: hours },
    'Let the button ask for the hours, as a must.',
  );
  // One that begins right away has no start to type, and one of a fixed length
  // ends after it begins.
  if (!length)
    keeps(
      'booking.elapsedInterval',
      begins
        ? 'the end has to be after now'
        : 'the end has to be after the start, and after now',
      'Type a later end.',
      hours,
    );
  if (!begins)
    keeps(
      'booking.startInPast',
      fixedStart
        ? 'another start may not be before now'
        : 'the start may not be before now',
      'Type a start that is still to come.',
      hours,
    );
  keeps(
    'booking.unresolvedBoundary',
    'an hour that comes twice, or not at all, on the day the clocks change has to be told apart',
    'Say which of the two it is, or type another hour.',
    hours,
  );
  return [hours];
}

/** A: an act on a booking names it; its button does that by itself. */
function pinned({ operationId, ask }: At) {
  for (const argument of Object.keys(PINNED))
    ask(
      argument === 'bookingId'
        ? 'booking.endpointUnavailable'
        : 'booking.staleRevision',
      `the button has to say ${PINNED[argument as keyof typeof PINNED]}`,
      { kind: 'filled', value: act(operationId, argument) },
      'Let the button give the booking it stands beside.',
    );
}
/** `booking_effective_instant` (0059): when it really was, where a role lets
 * whoever does it type an earlier time. Left empty it is now. */
function earlier({ booking, keeps }: At, note: string) {
  const days = Number(booking.maxBackdateDays);
  if (!days) return;
  keeps(
    'booking.effectiveTimeOutsideBound',
    `a time that is typed may not be to come, and not more than ${String(days)} days back`,
    'Type a later time, or let it stay empty: then it is now.',
  );
  keeps(
    'booking.backdateReasonRequired',
    'with a time that is typed, the note has to say why',
    'Write in the note why it is entered later.',
    note,
  );
}
/** `booking_check_use` (0059): only with a time that is typed, for nothing lies
 * between now and now. */
function elsewhere({ booking, keeps }: At, which: string) {
  if (Number(booking.maxBackdateDays))
    keeps(
      'booking.historicalOverlap',
      `with an earlier time that is typed, ${which} may have been with nobody else since then`,
      'Type a later time, or let it stay empty: then it is now.',
    );
}
/** X, `#settleExchange`: where an action of the record moves what it has over a
 * link, the other one is brought to the same stage, by an action of its own. */
function movedAlong({ design, booking, thing, ask }: At) {
  const links = live(design, 'relations')
    .filter(
      (one) =>
        target(one.sourceEntity) === booking.ownerEntity &&
        target(one.targetEntity) === booking.resourceEntity,
    )
    .map(({ relationId }) => relationId);
  const merged = mergedSteps(design);
  const moves = rows(merged, 'stateMachines')
    .filter((one) => active(one) && target(one.entity) === booking.ownerEntity)
    .flatMap((one) => rows(one, 'transitions'));
  if (
    moves.some((move) =>
      stepsOfMove(merged, move).some(
        (step) =>
          step.operationKind === 'move' && links.includes(step.relationId),
      ),
    )
  )
    ask(
      'booking.exchangeNoStage',
      `the other ${thing} has to come to the stage that the first one was brought to`,
      {
        kind: 'open',
        why: 'Whether an action leads there from where it stands, and whoever exchanges may press it, is not followed.',
      },
      `Let an action of a ${thing} lead there from each stage in which it is booked.`,
    );
}
/** What is recorded of one that is out: the one word of its button. */
function recorded(at: At) {
  pinned(at);
  at.ask(
    'booking.invalidPause',
    'the button has to say what it records',
    { kind: 'filled', value: act(at.operationId, 'pauseReason') },
    'Let the button give its one word.',
  );
}
/** A: such a time may be entered as late as it may be corrected; later than a
 * hand-over only by who may correct those. */
function lately({ operationId, booking, keeps }: At) {
  const note = act(operationId, 'reason');
  keeps(
    'booking.effectiveTimeOutsideBound',
    `a time that is typed may not be more than ${String(booking.maxCorrectionAgeDays)} days back`,
    'Type a later time, or let it stay empty: then it is now.',
  );
  keeps(
    'booking.backdateReasonRequired',
    'with an earlier time, the note has to say why',
    'Write in the note why it is entered later.',
    note,
  );
  keeps(
    'booking.lateEntryNeedsCorrectionRight',
    `a time more than ${String(booking.maxBackdateDays)} days back is entered only by who may correct hand-overs`,
    'Let somebody with that right enter it.',
  );
  keeps(
    'booking.inconsistentTimeline',
    'the time has to lie between the hand-over and the return, and beside no other such time',
    'Type a time that fits the others.',
  );
}
const began = ({ keeps }: At, says: string) =>
  keeps('booking.invalidPause', says, 'Type a later time.');
/** An entry that is put right: which one, and why. */
function entry(at: At) {
  const { operationId, booking, ask, keeps } = at;
  pinned(at);
  for (const argument of ['evidenceId', 'evidenceRevision'] as const)
    ask(
      // One of these two moments may also be entered anew, without an entry.
      argument === 'evidenceId' && booking.records === 'moments'
        ? 'booking.invalidCorrection'
        : 'booking.staleEvidence',
      `the button has to say ${ENTRY[argument]}`,
      { kind: 'filled', value: act(operationId, argument) },
      'Let the button give the entry it stands beside.',
    );
  ask(
    'booking.correctionReasonRequired',
    'it has to be said why it is put right',
    { kind: 'filled', value: act(operationId, 'reason') },
    'Let the button ask why, as a must.',
  );
  keeps(
    'booking.effectiveTimeOutsideBound',
    `it may not be longer ago than ${String(booking.maxCorrectionAgeDays)} days, nor to come`,
    'Type a later time; what is older stays as it is.',
  );
}
/** Each button of the act says one of these, and no two buttons the same thing
 * in one press. */
function oneOf({ design, operationId, ask }: At, all: readonly string[]) {
  for (const { action, step } of buttonsOf(design, operationId)) {
    const given = rows(step, 'bindings').filter(({ path }) =>
      all.includes((path as string[])[1] ?? ''),
    );
    const boxed = given.some(({ value }) =>
      rows(action, 'inputs').some(
        ({ inputId, required }) =>
          inputId === (value as Json).inputId && required !== true,
      ),
    );
    ask(
      'booking.invalidCorrection',
      `“${String(action.label)}” has to say what is put right`,
      given.length !== 1 || boxed
        ? {
            kind: 'never',
            why: boxed
              ? 'Its box may stay empty.'
              : 'It says none of it, or more than one thing.',
          }
        : { kind: 'met', because: 'box' },
      'Let the button ask for one time, as a must.',
    );
  }
}
/** Told as it was set: a minute and a half is no two minutes. */
const lasting = (seconds: number): string => {
  const [many, one] =
    seconds % 60 ? [seconds, 'second'] : [seconds / 60, 'minute'];
  return `${String(many)} ${one}${many === 1 ? '' : 's'}`;
};
const BY: Readonly<Record<Stated, (at: At) => void>> = {
  hold: (at) => {
    const { design, operationId, booking, thing, ask, keeps } = at;
    // The booking keeps it from then on, so no later act asks for it.
    ask(
      'booking.noCalendar',
      'the hours are read in the time zone of the whole business',
      { kind: 'filled', value: BUSINESS_ZONE.id },
      zoneCure(design),
    );
    const which = act(operationId, 'resourceId');
    ask(
      'booking.endpointUnavailable',
      `a ${thing} has to be chosen`,
      { kind: 'filled', value: which },
      `Let the button ask for the ${thing}, as a must.`,
    );
    const maker = live(design, 'operations').some(({ effect }) => {
      const { kind, entity } = effect as Json;
      return (
        kind === 'createRecordEffect' &&
        target(entity) === booking.resourceEntity
      );
    });
    if (maker)
      keeps(
        'booking.endpointUnavailable',
        `there has to be a ${thing} of this company to choose`,
        `Let somebody make a ${thing}.`,
      );
    else
      ask(
        'booking.endpointUnavailable',
        `there has to be a ${thing} of this company to choose`,
        { kind: 'open', why: `Nothing in the design says who makes one.` },
        `Let somebody make a ${thing}.`,
      );
    // Of what every company shares a role sees nothing without a tick of its
    // own, and `booking_require_permission` asks it in no company at all.
    if (
      live(design, 'entities').find(
        ({ entityId }) => entityId === booking.resourceEntity,
      )?.companyOwnership === 'tenantShared' &&
      rows(design, 'staffRoles').length
    )
      ask(
        'booking.endpointUnavailable',
        `whoever books has to be able to see a ${thing}, which every company shares`,
        {
          kind: 'open',
          why: 'Which roles have the tick that shows them is not followed for a booking.',
        },
        'Give the role the tick that shows them.',
      );
    const many = act(operationId, 'quantity');
    // A: one named thing is one, and nothing else.
    ask(
      'booking.invalidQuantity',
      'the button has to say that it is one',
      { kind: 'filled', value: many },
      'Let the button give the number one.',
    );
    const hours = typedHours(at, false);
    // One that begins right away meets what is only stopped for now as well.
    unblocked(at, madeBy(at).begins === 'now');
    alike(at);
    planned(at, ...hours);
    overdue(at);
    keeps(
      'booking.slotOccupied',
      `it may have only one ${thing} at a time here`,
      `Cancel or return the ${thing} it has first.`,
    );
  },
  confirm: (at) => {
    const { booking, thing, keeps } = at;
    pinned(at);
    // `booking_expire`: a hold lasts so many seconds, and then it is over.
    keeps(
      'booking.closed',
      `it has to be confirmed within ${lasting(Number(booking.holdSeconds))}, and before its hours are over`,
      `Hold the ${thing} once more.`,
    );
    unblocked(at, false);
    alike(at);
    planned(at);
  },
  cancel: pinned,
  changeInterval: (at) => {
    const { design, operationId, thing, ask, keeps } = at;
    pinned(at);
    const hours = typedHours(at, true);
    keeps(
      'booking.closed',
      `the hours of a ${thing} that is only held or confirmed may not be over`,
      `Hold the ${thing} once more.`,
    );
    keeps(
      'booking.startHandedOver',
      `once the ${thing} was handed over its start stays as it was`,
      'Change the end alone.',
      ...hours,
    );
    if (followsDates(design, operationId))
      ask(
        'booking.datesReviewRequired',
        'the dates of the record are changed with it, and it is saved like an edit',
        {
          kind: 'open',
          why: 'Whether the record can be saved with the new dates is not followed.',
        },
        'Let the dates of the record not follow.',
      );
    unblocked(at, false);
    alike(at);
    planned(at, ...hours);
    overdue(at);
  },
  start: (at) => {
    const { operationId, thing, keeps } = at;
    pinned(at);
    // `booking_fulfil` (0356): not a minute before its hours begin, and once
    // they are over the clock has said that nobody came.
    keeps(
      'booking.invalidStart',
      'it can be handed over only inside its hours, and not before they begin',
      'Change the hours first, or wait until they begin.',
    );
    // GOING-OUT-1: up to 31 days after its hours the page asks for a new end.
    if (at.booking.lateEnd) {
      keeps(
        'booking.newEndOnly',
        'once its hours are over the hand-over asks for a new end, later than the old one',
        'Type a later end; the start stays.',
      );
      keeps(
        'booking.elapsedInterval',
        'the new end has to be after now',
        'Type a later end.',
      );
      keeps(
        'booking.startInPast',
        'the start of a late hand-over stays as it was booked',
        'Change the end alone.',
      );
      keeps(
        'booking.unresolvedBoundary',
        'a new end that comes twice, or not at all, on the day the clocks change has to be told apart',
        'Say which of the two it is, or type another hour.',
      );
      keeps(
        'booking.newEndTaken',
        `nobody else may have the ${thing} until the new end`,
        'Type an earlier end, or have the other booking changed first.',
      );
      // `booking_may_go_out_late` (0397).
      keeps(
        'booking.closed',
        `its hours may not have been over for more than ${String(Math.max(31, Number(at.booking.maxBackdateDays)))} days, and nothing else may have been booked for it since`,
        `Hold the ${thing} once more.`,
      );
      keeps(
        'booking.newEndNotPermitted',
        'a new end is given only by who may change the hours as well',
        'Let somebody with that right hand it over.',
      );
      if (followsDates(at.design, changeOf(at.design, at.booking)))
        at.ask(
          'booking.datesReviewRequired',
          'the dates of the record are changed with a new end, and it is saved like an edit',
          {
            kind: 'open',
            why: 'Whether the record can be saved with the new dates is not followed.',
          },
          'Let the dates of the record not follow.',
        );
    } else
      keeps(
        'booking.closed',
        'its hours may not be over',
        `Hold the ${thing} once more.`,
      );
    // `booking_check_handover` (0059).
    keeps(
      'booking.capacityTaken',
      `the ${thing} may not still be out with somebody else`,
      `Take the ${thing} back from there first.`,
    );
    earlier(at, act(operationId, 'reason'));
    elsewhere(at, `the ${thing}`);
    unblocked(at, true);
    alike(at);
  },
  return: (at) => {
    const { booking, operationId, keeps } = at;
    pinned(at);
    earlier(at, act(operationId, 'reason'));
    if (Number(booking.maxBackdateDays))
      keeps(
        'booking.inconsistentTimeline',
        'it may not come back before it was handed over',
        'Type a time after the hand-over.',
      );
  },
  swap: (at) => {
    const { design, operationId, booking, thing, ask, keeps } = at;
    pinned(at);
    const other = act(operationId, 'replacementResourceId');
    ask(
      'booking.endpointUnavailable',
      `another ${thing} has to be chosen`,
      { kind: 'filled', value: other },
      `Let the button ask for the other ${thing}, as a must.`,
    );
    keeps(
      'booking.invalidSwap',
      `it has to be another ${thing} than the one that is booked`,
      `Choose another ${thing}.`,
      other,
    );
    keeps(
      'booking.collectedAlready',
      `the ${thing} may not be on its way back already`,
      `Return it, and hold another ${thing}.`,
    );
    unblocked(at, false);
    alike(at);
    planned(at);
    overdue(at, `the other ${thing}`);
    elsewhere(at, `the other ${thing}`);
    movedAlong(at);
    const asks = booking.asks as Json | undefined;
    if (asks?.reason === true)
      ask(
        'booking.exchangeReasonRequired',
        'it has to be said why',
        { kind: 'filled', value: act(operationId, 'reason') },
        'Let the button ask why, as a must.',
      );
    // `booking_exchange_asks` (0343): one that has none is of no kind.
    const link = live(design, 'relations').find(
      ({ relationId }) => relationId === asks?.sameRelationId,
    );
    if (link) {
      const kind = labelOf(design, target(link.targetEntity));
      if (link.required === true)
        keeps(
          'booking.exchangeOtherKind',
          `both have to be of the same ${kind}`,
          `Choose a ${thing} of the same ${kind}.`,
          other,
        );
      else
        ask(
          'booking.exchangeOtherKind',
          `both have to have a ${kind}, and the same`,
          { kind: 'open', why: `Whether a ${thing} says it is not followed.` },
          `Make the ${kind} of a ${thing} a must.`,
        );
    }
    earlier(at, act(operationId, 'reason'));
    if (Number(booking.maxBackdateDays))
      keeps(
        'booking.inconsistentTimeline',
        'it may not be exchanged before it was handed over',
        'Type a time after the hand-over.',
      );
  },
  'pause:pauses': (at) => {
    recorded(at);
    lately(at);
  },
  'resume:pauses': (at) => {
    pinned(at);
    lately(at);
    began(at, 'it may not work again before it was down');
  },
  'correctActuals:pauses': (at) => {
    entry(at);
    at.ask(
      'booking.invalidCorrection',
      'the button has to say that it is taken off',
      { kind: 'filled', value: act(at.operationId, 'void') },
      'Let the button say so.',
    );
  },
  'pause:chargeStops': (at) => {
    recorded(at);
    lately(at);
  },
  'resume:chargeStops': (at) => {
    pinned(at);
    lately(at);
    began(at, 'the charge may not go on before it stopped');
    at.keeps(
      'booking.stopInvoiced',
      'no invoice may have been issued for the time after the stop',
      'Bill what is still to come by hand.',
    );
  },
  'pause:moments': (at) => {
    recorded(at);
    lately(at);
    at.keeps(
      'booking.momentOrder',
      'it may not be collected before the charge stopped',
      'Type a time that fits the other one.',
    );
  },
  'correctActuals:moments': (at) => {
    entry(at);
    oneOf(at, ['start', 'void']);
    at.keeps(
      'booking.momentOrder',
      'the charge may not stop after it was collected',
      'Type a time that fits the other one.',
    );
    at.keeps(
      'booking.correctionNotLast',
      'only the stop and the collection that count now can be put right, and not one after which the charge went on again',
      'Leave it as it is: the time after it is charged.',
    );
    at.keeps(
      'booking.inconsistentTimeline',
      'the charge may not stop again before an earlier stop was over',
      'Type a later time.',
    );
  },
  correctActuals: (at) => {
    const { thing, keeps } = at;
    entry(at);
    oneOf(at, ['start', 'end', 'takeBack', 'void', 'outcome']);
    keeps(
      'booking.inconsistentTimeline',
      'the return may not be before the hand-over',
      'Type a time that fits the other one.',
    );
    keeps(
      'booking.correctionNotLast',
      'only the last thing that happened can be taken back',
      'Take back what came after it first.',
    );
    keeps(
      'booking.capacityTaken',
      `nobody else may have the ${thing} since`,
      `Take the ${thing} back from there first.`,
    );
    keeps(
      'booking.historicalOverlap',
      `the ${thing} may not have been with somebody else then`,
      'Type hours in which nobody else had it.',
    );
    // One that never came back has its hours again (`booking_fulfil`).
    keeps(
      'booking.noLongerAvailable',
      `where a return is taken back, nobody else may have booked the ${thing} since for the hours it had`,
      'Have the other booking changed first.',
    );
    if (ruleOf(at)?.required === true)
      keeps(
        'booking.resourceIneligible',
        `where a return is taken back, the ${thing} still has to say the same as the record`,
        'Put right what the two say first.',
      );
  },
};

/** The inside: the calendar of the business, and what whoever presses it has to
 * be allowed beside the button's own right (A, `booking_require_permission`). */
function insideOf(design: unknown, op: Json, booking: Json): Inside {
  const rights: ActRight[] = [
    { permissionId: String(booking.ownerReadPermission), to: 'inside' },
    { permissionId: String(booking.resourceReadPermission), to: 'inside' },
    // The page offers no button of a booking to whoever may not see bookings
    // (`apps/web/src/booking-task.ts`, `readLiveBookings`).
    ...live(design, 'queries').flatMap((query): ActRight[] => {
      const model = query.readModel as Json | undefined;
      return target(model?.capability) ===
        'northstar.booking:capability.owner_usage' &&
        target(query.sourceEntity) === booking.ownerEntity &&
        buttonsOf(design, String(op.operationId)).length
        ? [{ permissionId: target(query.permission), to: 'read' }]
        : [];
    }),
  ];
  return {
    contract: {
      act: `booking.${String(booking.operation)}`,
      label: String(op.label ?? booking.operation),
      ...{ values: {}, rights, always: [], choices: [] },
    },
    answers: [{ chosen: {} }],
  };
}

/** The stages of the record in which an act on its booking goes; none: in all. */
function stagesNamed({ precondition }: Json): ReadonlySet<string> {
  const named = new Set<string>();
  const visit = (one: unknown) => {
    if (!one || typeof one !== 'object') return;
    const { kind, value } = one as Json;
    if (kind === 'textValue') named.add(String(value));
    else Object.values(one).forEach(visit);
  };
  visit(precondition);
  return named;
}
/** X: `refuseCancelledOwner`; A: `booking_owner_state_allowed` (0141). */
function stagesOf(design: unknown, op: Json, booking: Json) {
  const machine = machineOf(design, String(booking.ownerEntity));
  if (!machine) return undefined;
  const into = new Map<string, boolean>();
  for (const one of rows(machine, 'transitions')) {
    const to = target(one.toState);
    into.set(to, (into.get(to) ?? true) && one.meaning === 'cancels');
  }
  const named = stagesNamed(op);
  return rows(machine, 'states')
    .map(({ stateId }) => String(stateId))
    .filter((one) => (!named.size || named.has(one)) && into.get(one) !== true);
}

/** Where an act begins and ends: in the row of its role, and in which stages of
 * the record. */
function whereOf(design: unknown, op: Json, booking: Json) {
  const does = doesOf(booking) as Stated;
  const { from, to } = MOVES[does];
  const at = (stage: Stage) => stageId(booking.slotId, stage);
  const used = usedStages(design, booking.slotId);
  return {
    beside: followed(design, booking.slotId)
      ? {
          beside: [
            {
              row: String(booking.slotId),
              from: from.filter((one) => used.includes(one)).map(at),
              ...(to ? { to: at(to) } : {}),
            },
          ],
          ...(does === 'cancel' ? { cancels: true as const } : {}),
        }
      : {},
    // Cancel, hand-over and return go wherever the record stands.
    allowed: LIMITED.has(does) ? stagesOf(design, op, booking) : undefined,
  };
}
const LIMITED: ReadonlySet<Stated> = new Set([
  'hold',
  'confirm',
  'changeInterval',
  'swap',
]);

/** PICK-1: the hours are no box where the role fills both of them in. */
function askedBoxes(
  { buttons, shows, fills }: ReturnType<typeof boxesOf>,
  operationId: string,
  booking: Json,
): ReturnType<typeof boxesOf> {
  const { begins, length } = madeBy({ booking });
  const hours = act(operationId, 'interval');
  if (!begins || !length || !shows.some(({ value }) => value === hours))
    return { buttons, shows, fills };
  return {
    buttons,
    shows: shows.filter(({ value }) => value !== hours),
    fills: [
      ...fills,
      { ...{ value: hours, with: 'the role' }, from: [], mayFail: false },
    ],
  };
}

export type StatedBooking =
  | { readonly block: string; readonly needs: readonly Need[] }
  | {
      readonly block: string;
      readonly act: Pick<Act, 'entityId' | 'label'> & Partial<Act>;
      readonly sees: readonly string[];
    };
export function statedBookingAct(
  design: unknown,
  op: Json,
): StatedBooking | undefined {
  const booking = bindingOf(op);
  if (!booking || gapOf(booking) !== null) return undefined;
  const operationId = String(op.operationId);
  const does = doesOf(booking) as Stated;
  const entityId = String(booking.ownerEntity);
  const needs: Need[] = [];
  const ask: Ask = (refusal, says, want, cure, where = OWN) =>
    needs.push({
      ...{ block: 'booking', says, where, want, cure, refusal },
      otherwise: 'refuse',
    });
  const thing = labelOf(design, String(booking.resourceEntity));
  BY[does]({
    ...{ design, operationId, booking, thing, ask },
    keeps: (refusal, says, cure, ...values) =>
      ask(refusal, says, { kind: 'limit', values }, cure),
  });
  const { beside, allowed } = whereOf(design, op, booking);
  if (allowed && !allowed.length)
    ask(
      'booking.ownerStateNotAllowed',
      'there has to be a stage in which it may be done',
      { kind: 'never', why: 'It may be done in none that there is.' },
      'Choose the stages in which it may be booked once more.',
    );
  const { buttons, shows, fills } = askedBoxes(
    boxesOf(design, operationId),
    operationId,
    booking,
  );
  // No button presses it, so nobody does: it is stated by the block itself.
  if (!buttons.length && does !== 'hold') return { block: 'booking', needs };
  if (!buttons.length)
    ask(
      'no button',
      `a button has to press “${String(op.label ?? operationId)}”`,
      {
        kind: 'open',
        why: 'No page of the design has one; what else presses it is not followed.',
      },
      'Give the page of the record a button for it.',
    );
  return {
    block: 'booking',
    act: {
      ...{ entityId, label: String(op.label ?? operationId) },
      ...(allowed?.length ? { from: allowed } : {}),
      ...beside,
      ...{ shows, fills, needs, inside: insideOf(design, op, booking) },
    },
    sees: [String(booking.resourceEntity)],
  };
}

export type OnAct = NonNullable<Statement['needs']>[number];
/** A record and its lines, each of which may have booked something or be clocked
 * on, and where a need on the record finds them. */
export const withLines = (
  design: unknown,
  entityId: string,
): readonly { readonly entityId: string; readonly where: Where }[] => [
  { entityId, where: OWN },
  ...live(design, 'relations')
    .filter(
      (one) =>
        one.ownership === 'parentScopedChild' &&
        target(one.targetEntity) === entityId,
    )
    .map((one) => ({
      entityId: target(one.sourceEntity),
      where: {
        ...{ at: 'here' as const, none: 'meets' as const },
        relationId: String(one.relationId),
      },
    })),
];
/** Every move of a type, with the acts that make it, and whether the record ends
 * by it: no action leads on from there (`finishes`, record-finish.ts). */
export function movesOf(design: unknown, entityId: string) {
  const ops = live(design, 'operations');
  const machines = live(design, 'stateMachines').filter(
    (one) => target(one.entity) === entityId,
  );
  const makes = (id: string) =>
    ops.flatMap(({ operationId, effect }) => {
      const one = effect as Json;
      if (target(one.transition) === id) return [String(operationId)];
      return rows(one, 'transitions').some((ref) => target(ref) === id)
        ? // One that is stated goes by its own name, another by its move too.
          [String(operationId), `${String(operationId)} ${id}`]
        : [];
    });
  const moves = machines.flatMap((machine) =>
    rows(machine, 'transitions').map((move) => ({
      move,
      acts: makes(String(move.transitionId)),
    })),
  );
  return moves.map(({ move, acts }) => ({
    ...{ move, acts },
    ends: !moves.some(
      (next) =>
        next.acts.length > 0 &&
        target(next.move.fromState) === target(move.toState) &&
        target(next.move.toState) !== target(move.toState),
    ),
  }));
}
interface StepOver {
  readonly relationId: string;
  /** The type of the thing it moves, and the stages of it that stop bookings. */
  readonly of: string;
  readonly stopped: ReadonlySet<string>;
  readonly does: StepDoes;
  /** A rule of the company asks for it: it never takes (`holdLinks`). */
  readonly byRule: boolean;
}
/** What the steps of an action do to the things they move (`stepOf`,
 * record-holds.ts). */
function stepsOver(design: unknown, move: Json): readonly StepOver[] {
  const merged = mergedSteps(design);
  const own = rows(merged, 'stateMachines')
    .flatMap((one) => rows(one, 'transitions'))
    .find((one) => one.transitionId === move.transitionId);
  return stepsOfMove(merged, own).flatMap((step): StepOver[] => {
    if (step.operationKind !== 'move' || !step.relationId) return [];
    const op = live(design, 'operations').find(
      ({ operationId }) => operationId === step.operationId,
    );
    const id = target((op?.effect as Json | undefined)?.transition);
    for (const machine of live(design, 'stateMachines')) {
      const to = rows(machine, 'transitions').find(
        ({ transitionId }) => transitionId === id,
      );
      if (!to) continue;
      const of = target(machine.entity);
      const stopped = blockedStatesOf(
        live(design, 'operations'),
        ...([of, stateFieldIdOf(machine)] as const),
      );
      const byRule = step.rule !== undefined;
      const does = stepDoes(
        {
          ...{ from: target(to.fromState), to: target(to.toState) },
          ...{ keeps: step.keeps, asked: byRule },
        },
        move.meaning === 'cancels',
        stopped,
      );
      return [{ relationId: step.relationId, of, stopped, does, byRule }];
    }
    return [];
  });
}
const gives = ({ does }: StepOver) => does === 'lets' || does === 'asked';
/** Whether this action moves a thing of that type itself, so that it may give it
 * back by that (`mustGiveBack`, record-finish.ts). Its own Return comes too late:
 * the steps run once the record has moved. */
const givesBack = (design: unknown, move: Json, resourceEntity: unknown) =>
  stepsOver(design, move).some(
    (one) => one.of === resourceEntity && gives(one),
  );

/** `stepsToGiveBack`, `wayBack` (record-finish.ts): an ordinary action does not end
 * a record that still has a thing which a step of its own took, as long as another
 * of its actions gives it back on the way to an end. Where none does, it ends with
 * the thing out; one that calls the record off lets go of it. */
function keptTaken(design: unknown): readonly OnAct[] {
  const found: OnAct[] = [];
  for (const machine of live(design, 'stateMachines')) {
    const entityId = target(machine.entity);
    const moves = movesOf(design, entityId)
      .filter(({ acts }) => acts.length > 0)
      .map((one) => ({ ...one, over: stepsOver(design, one.move) }));
    const takes = new Map(
      moves.flatMap(({ over }) =>
        over
          .filter(({ does, byRule }) => does === 'keeps' && !byRule)
          .map((one) => [one.relationId, one] as const),
      ),
    );
    if (!takes.size) continue;
    const goOn = moves.filter(
      ({ move }) =>
        move.meaning !== 'cancels' &&
        target(move.fromState) !== target(move.toState),
    );
    /** The stages from which the record comes to an end. */
    const ending = new Set(
      goOn.flatMap(({ move, ends }) => (ends ? [target(move.toState)] : [])),
    );
    for (let before = -1; before !== ending.size;) {
      before = ending.size;
      for (const { move } of goOn)
        if (ending.has(target(move.toState)))
          ending.add(target(move.fromState));
    }
    for (const { move, acts, ends, over } of goOn) {
      if (!ends) continue;
      const here = new Set([target(move.fromState)]);
      for (const at of here)
        for (const one of goOn)
          if (one.move !== move && target(one.move.fromState) === at)
            here.add(target(one.move.toState));
      for (const [relationId, { of, stopped }] of takes) {
        if (over.some((one) => one.relationId === relationId && gives(one)))
          continue;
        const back = goOn.find(
          (one) =>
            one.move !== move &&
            here.has(target(one.move.fromState)) &&
            ending.has(target(one.move.toState)) &&
            one.over.some(
              (step) =>
                step.relationId === relationId &&
                step.does === 'lets' &&
                !step.byRule,
            ),
        );
        if (!back) continue;
        const thing = labelOf(design, of);
        const took = moves
          .filter(({ over: steps }) =>
            steps.some(
              (one) => one.relationId === relationId && one.does === 'keeps',
            ),
          )
          .map((one) => `“${String(one.move.label)}”`);
        const loose =
          takes.size > 1 ||
          rows(move, 'conditions').some((one) =>
            JSON.stringify(one).includes(`"${relationId}"`),
          );
        const need: Need = {
          ...{ block: 'booking', otherwise: 'refuse' },
          says: `the ${thing} that ${took.join(' or ')} took has to be given back first`,
          where: { at: 'linked', relationId },
          want: loose
            ? {
                kind: 'open',
                why: `Which of the things it took are still out is not followed.`,
              }
            : {
                kind: 'stage',
                stateIds: rows(machineOf(design, of), 'states')
                  .map(({ stateId }) => String(stateId))
                  .filter((id) => !stopped.has(id)),
              },
          cure: `Press “${String(back.move.label)}” first: it gives it back.`,
          refusal: 'MODULE_RECORD_STILL_HAS',
        };
        found.push(...acts.map((actId) => ({ actId, need })));
      }
    }
  }
  return found;
}
/** What a booking that still stands keeps from being done: Archive of the
 * record that booked and of what is booked (`require_record_archivable`), and a
 * move that calls the record off, or out of the stages in which it may have one
 * (`requireBookingsReleased`, `record-state-move.ts`). Each role is asked by its
 * own row; what somebody else booked, and a role with an act that is not stated,
 * by the acts that settle it. */
function keptBooked(design: unknown): readonly OnAct[] {
  const all = bookings(design);
  const ending = ({ operation }: Json) =>
    operation === 'cancel' || operation === 'return';
  const ofRole = (slotId: unknown) =>
    all.filter(({ booking }) => booking.slotId === slotId);
  const need = (
    says: string,
    refusal: string,
    want: Want,
    where: Where = OWN,
    cure = 'Give somebody the action that returns or cancels the booking.',
  ): Need => ({
    ...{ block: 'booking', where, otherwise: 'refuse', says, refusal },
    ...{ want, cure },
  });
  const settledBy = (some: typeof all): Want => ({
    kind: 'settled',
    by: some.map(({ op }) => String(op.operationId)),
  });
  /** The role stands in none of these stages. */
  const stands = (slotId: string, not: readonly Stage[]): Want =>
    followed(design, slotId)
      ? {
          ...{ kind: 'stage', row: slotId },
          stateIds: usedStages(design, slotId)
            .filter((stage) => !not.includes(stage))
            .map((stage) => stageId(slotId, stage)),
        }
      : settledBy(ofRole(slotId).filter(({ booking }) => ending(booking)));
  const found: OnAct[] = [];
  const types = new Set(
    all.flatMap(({ booking }) =>
      [booking.ownerEntity, booking.resourceEntity].map(String),
    ),
  );
  for (const { operationId, effect } of live(design, 'operations')) {
    const { kind, entity } = effect as Json;
    const of = target(entity);
    if (kind !== 'archiveRecordEffect' || !types.has(of)) continue;
    const add = (says: string, want: Want) =>
      found.push({
        actId: String(operationId),
        need: need(says, 'MODULE_ARCHIVE_BOOKED', want),
      });
    for (const slotId of slotsOf(design, of))
      add('nothing may be booked for it', stands(slotId, STANDING));
    const theirs = all.filter(
      ({ booking }) => booking.resourceEntity === of && ending(booking),
    );
    if (all.some(({ booking }) => booking.resourceEntity === of))
      add('nobody may have it booked', settledBy(theirs));
  }
  for (const machine of live(design, 'stateMachines')) {
    const entityId = target(machine.entity);
    const near = withLines(design, entityId).flatMap((one) =>
      slotsOf(design, one.entityId).map((slotId) => ({ ...one, slotId })),
    );
    if (!near.length) continue;
    for (const { move, acts, ends } of movesOf(design, entityId)) {
      const add = (one: Need) =>
        found.push(...acts.map((actId) => ({ actId, need: one })));
      const cancels = move.meaning === 'cancels';
      const left = all
        .filter(
          ({ op, booking }) =>
            booking.operation === 'hold' &&
            booking.releaseOutsideStates === true &&
            booking.ownerEntity === entityId &&
            !stagesNamed(op).has(target(move.toState)),
        )
        .map(({ booking }) => booking.slotId);
      for (const { entityId: of, where, slotId } of near) {
        const whose =
          of === entityId ? 'it' : `one of its ${labelOf(design, of)}`;
        if (cancels || left.includes(slotId)) {
          add(
            need(
              `nothing may still be booked for ${whose}`,
              'MODULE_MOVE_BOOKINGS_OPEN',
              stands(slotId, STANDING),
              where,
            ),
          );
          continue;
        }
        if (!ends) continue;
        // It ends by an ordinary action (`finishRefusal`): what is only held or
        // confirmed does not stop that, and what has no Return is never asked for.
        const back = ofRole(slotId).find(
          ({ booking }) => booking.operation === 'return',
        );
        if (!back) continue;
        const { resourceEntity } = back.booking;
        add(
          need(
            `no ${labelOf(design, String(resourceEntity))} may still be out for ${whose}`,
            'MODULE_MOVE_BOOKINGS_OPEN',
            of === entityId && givesBack(design, move, resourceEntity)
              ? {
                  kind: 'open',
                  why: 'The action moves it itself; whether it is given back by that is not followed.',
                }
              : stands(slotId, OUT),
            where,
            'Return it first.',
          ),
        );
      }
    }
  }
  return found;
}

/** The acts stand with those of all engines (`engine act`). */
registerConfigBlock({
  block: 'booking',
  nature: {
    ...{ money: true, stock: true, givesRight: true },
    changed: {
      by: ['addBookingSlotTasks', 'limitBookingStates', 'declareResourceBlock'],
      but: 'what is booked',
    },
    takenOff: {
      none: 'No change takes a booking off a live design; it is only stopped in stages.',
    },
  },
  reads: {
    operations: `operationId label lifecycle=active|retired precondition@guard
      effect:archiveRecordEffect(entity@ref) effect:createRecordEffect(entity@ref)
      effect:transitionStateEffect(transition@ref)
      effect:registeredCapabilityEffect(transitions@ref)
      booking(
      operation=${[...new Set(STATED.map((one) => one.split(':')[0]!))].join('|')}
      records=pauses|chargeStops|moments asks(reason sameRelationId) lateEnd
      maxCorrectionAgeDays kind=unit makes(begins=now length)
      bindingVersion=booking.commitment/v1|booking.fulfilment/v1 slotId
      releaseOutsideStates holdSeconds maxBackdateDays
      resourceEntity ownerEntity ownerReadPermission resourceReadPermission
      resourceEligibility(required workFields fieldId)
      resourceBlocks(fieldId values later)
      resourcePlan(calendar capacityFieldId
        timeOff(entityId toFieldId)))`,
    stateMachines: `machineId entity@ref initialState@ref
      lifecycle=active|retired stateField(fieldId) states(stateId)
      transitions(transitionId fromState@ref toState@ref meaning=cancels
        linkedSteps(operationKind=move relationId operationId keeps))`,
    surfaces: `lifecycle=active|retired composition(actions(label
      inputs(inputId required periodOf(record)) steps(operation@ref bindings(path value@given))))`,
    relations: `relationId required sourceEntity@ref targetEntity@ref
      ownership=parentScopedChild|reference lifecycle=active|retired`,
    entities: `entityId label lifecycle=active|retired
      companyOwnership=entityOwned|tenantShared`,
    staffRoles: '',
    fields: `fieldId label presence=optional|required lifecycle=active|retired
      fieldType(options(optionId lifecycle=active|retired))`,
    queries: `lifecycle=active|retired sourceEntity@ref permission@ref
      readModel(capability@ref)`,
  },
  quiet: {
    'how it is kept': {
      operations: `booking(declarationRevision slotRevision unit=each scale
        fulfilmentMode=scheduled|tracked)`,
    },
    'how long it is, where nobody types the end': {
      operations: 'booking(makes(length(count unit=hours|days)))',
    },
    'how the places are called': {
      operations: 'booking(places(out onTheWay home))',
    },
    'it only says which days and hours those are': {
      operations: `booking(resourcePlan(calendar(days from to)
        timeOff(relationId fromFieldId)))`,
    },
    // `booking_check_eligibility` (0091) refuses for one that is a must alone,
    // and a list beside the thing never is one (`BookingResourceEligibility`).
    'it narrows the list that a person chooses from, and refuses nobody': {
      operations: `booking(resourceEligibility(source=candidate|related
        relationId queryId))`,
    },
    'a right that no act here takes': {
      operations: 'booking(stewardPermission)',
    },
  },
  open: {
    ...Object.fromEntries(
      Object.entries(LEFT).map(([key, why]) => [
        `operations.booking.operation=${key}`,
        why,
      ]),
    ),
    'operations.booking.kind=pool': 'engine: what is booked by the amount',
    'operations.booking.kind=class': 'engine: one of a kind that is booked',
    'operations.booking.makes.amount': 'engine: one of a kind that is booked',
    'operations.booking.overbook': 'engine: more than there is',
    'operations.booking.resourcePlan.overbook': 'engine: more than there is',
    'operations.booking.asks.record':
      'engine: the record that an exchange is written down as',
    'operations.booking.records=losses':
      'engine: one that is lost, or found again',
    'operations.booking.memberOperations': 'engine: several booked together',
    ...Object.fromEntries(
      [
        ...[
          'bindingVersion=booking.exactSet/v1',
          'bindingVersion=booking.kit/v1',
        ],
        ...['links', 'setId', 'setRevision', 'slots'],
        ...['usageQueryId', 'availabilityQueries'],
      ].map((key) => [
        `operations.booking.${key}`,
        'engine: several booked together',
      ]),
    ),
    ...Object.fromEntries(
      [
        ...[
          'bindingVersion=booking.class/v1',
          'memberEntity',
          'names',
          'short',
        ],
        ...['memberReadPermission', 'memberBlocks', 'countsFrom', 'ended'],
      ].map((key) => [
        `operations.booking.${key}`,
        'engine: one of a kind that is booked',
      ]),
    ),
    'operations.booking.stock': 'engine: a thing whose stock moves with it',
  },
  states: (design): Statement => {
    const all = bookings(design).filter(
      ({ booking }) => gapOf(booking) === null,
    );
    const values: Value[] = [BUSINESS_ZONE];
    const stages = new Map<string, NonNullable<Statement['stages']>[number]>();
    for (const { op, booking } of all) {
      const entityId = String(booking.ownerEntity);
      for (const [argument, label] of Object.entries(
        ARGUMENTS[doesOf(booking) as Stated],
      ))
        values.push({
          ...{ id: act(String(op.operationId), argument), label, entityId },
          is: 'inAct',
        });
      const row = String(booking.slotId);
      if (!followed(design, row) || stages.has(row)) continue;
      const used = usedStages(design, row);
      const named = used.map((stage) => ({
        ...{ stateId: stageId(row, stage), label: SAID[stage] },
        reads: READS[stage],
        // One that nobody hands over is over with its hours.
        ...(ENDS.includes(stage) ||
        (stage === 'confirmed' && !used.includes('out'))
          ? { end: true as const }
          : {}),
      }));
      stages.set(row, {
        ...{
          row,
          label: `the ${labelOf(design, String(booking.resourceEntity))}`,
          entityId,
        },
        ...{ initial: named[0]!.stateId, states: named },
      });
    }
    return {
      ...{ values, stages: [...stages.values()] },
      acts: all.flatMap(({ op, booking }): Act[] => {
        const stated = statedBookingAct(design, op);
        if (!stated || 'act' in stated) return [];
        const { beside, allowed } = whereOf(design, op, booking);
        return [
          {
            ...{ actId: String(op.operationId), block: 'booking' },
            label: String(op.label ?? op.operationId),
            entityId: String(booking.ownerEntity),
            by: { kind: 'step', says: 'something that is no button of a page' },
            ...(allowed?.length ? { from: allowed } : {}),
            ...beside,
            ...{ shows: [], fills: [], needs: stated.needs },
          },
        ];
      }),
      needs: [...keptBooked(design), ...keptTaken(design)],
    };
  },
});
