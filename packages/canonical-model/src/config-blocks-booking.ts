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
 * A booking has stages of its own, beside those of the record that booked. The
 * contract knows one row of stages a record. So where that record has none and
 * books one thing, the stages of its booking are its stages, and it is followed
 * press by press; everywhere else whether one stands there is “not known”.
 */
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
import {
  active,
  rows,
  stateFieldIdOf,
  target,
  type Json,
} from './record-fact.js';

/** Bookings read the zone and the first hour of the day of the whole business
 * (`inventory_tenant_calendars`), and not the calendar of a company: one may be
 * there without the other. No page sets it. */
export const BUSINESS_ZONE = Object.freeze({
  id: 'businessZone',
  label: 'the time zone of the whole business',
  is: 'setUp',
}) satisfies Value;

const live = (design: unknown, section: string) =>
  rows(design, section).filter(active);
const labelOf = (design: unknown, entityId: string) =>
  String(
    live(design, 'entities').find((one) => one.entityId === entityId)?.label ??
      entityId,
  );
const fieldOf = (design: unknown, id: unknown) =>
  live(design, 'fields').find(({ fieldId }) => fieldId === id);
const nameOf = (design: unknown, id: unknown) =>
  `“${String(fieldOf(design, id)?.label ?? id)}”`;
const machineOf = (design: unknown, entityId: string) =>
  live(design, 'stateMachines').find((one) => target(one.entity) === entityId);
const bindingOf = (op: Json) => op.booking as Json | undefined;
const bookings = (design: unknown) =>
  live(design, 'operations').flatMap((op) => {
    const booking = bindingOf(op);
    return booking ? [{ op, booking }] : [];
  });

/** The acts that are stated. */
const STATED = ['hold'] as const;
type Stated = (typeof STATED)[number];
const LEFT: Readonly<Record<string, string>> = {
  setCapacity: 'engine: how many there are of what is booked by the amount',
  swap: 'engine: another one in its place',
  pause: 'engine: when it did not work, stopped being charged or was collected',
  resume: 'engine: that it works, or is charged, again',
  noShow: 'engine: that nobody came',
  changeQuantity: 'engine: how much of it is booked',
  correctActuals: 'engine: a hand-over or a return that is put right',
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
  if (!(STATED as readonly string[]).includes(String(booking.operation)))
    return LEFT[String(booking.operation)] ?? 'operation';
  if (booking.kind !== 'unit') return 'kind';
  if (
    booking.bindingVersion !== 'booking.commitment/v1' &&
    booking.bindingVersion !== 'booking.fulfilment/v1'
  )
    return 'bindingVersion';
  return (
    ['stock', 'records', 'lateEnd', 'overbook'].find((key) => key in booking) ??
    null
  );
}

/** The stages of a booking, as `platform.booking_commitments` keeps them. */
const STAGES = ['none', 'held', 'confirmed', 'out', 'back', 'off'] as const;
type Stage = (typeof STAGES)[number];
const stageId = (slotId: unknown, stage: Stage) => `${String(slotId)} ${stage}`;
/** One of these acts can always follow, or the work may end there. */
const ENDS: readonly Stage[] = ['none', 'back', 'off'];
/** The roles of a type that books. */
const slotsOf = (design: unknown, ownerEntity: unknown) => [
  ...new Set(
    bookings(design)
      .filter(({ booking }) => booking.ownerEntity === ownerEntity)
      .map(({ booking }) => String(booking.slotId)),
  ),
];
/** Whether the walk can follow the booking as the stages of this type. */
const followed = (design: unknown, { ownerEntity, slotId }: Json): boolean =>
  !machineOf(design, String(ownerEntity)) &&
  slotsOf(design, ownerEntity).length === 1 &&
  bookings(design)
    .filter(({ booking }) => booking.slotId === slotId)
    .every(({ booking }) => gapOf(booking) === null);
/** From which of them an act goes, and to which. */
const MOVES: Readonly<
  Record<Stated, { readonly from: readonly Stage[]; readonly to?: Stage }>
> = {
  // A: `booking_live_owner_slot`: one at a time in a role.
  hold: { from: ['none', 'back', 'off'], to: 'held' },
};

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
const act = (operationId: string, argument: string) =>
  `${operationId} ${argument}`;
/** What each button gives the engine, and whether its box says it is a must. */
function boxesOf(design: unknown, operationId: string) {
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
  return { buttons, shows: [...shows.values()], fills: [...fills.values()] };
}
/** What a person gives an act, by the names of its engine. */
const ARGUMENTS: Readonly<Record<Stated, Readonly<Record<string, string>>>> = {
  hold: {
    resourceId: 'which one is booked',
    interval: 'from when until when',
    quantity: 'how many',
  },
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
  if (free) keeps('booking.resourceBlocked', says, `Choose another ${thing}.`);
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
/** Its hours, its days off, and how many may have it at once (P). */
function planned({ design, booking, thing, keeps }: At, hours: string) {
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
      hours,
    );
  const off = plan?.timeOff as Json | undefined;
  if (off) {
    const name = labelOf(design, String(off.entityId));
    keeps(
      'booking.resourceTimeOff',
      `the ${thing} may have no ${name} in those hours`,
      `Type other hours, or choose another ${thing}.`,
      hours,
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
    hours,
  );
}
/** What the record and the thing have to say alike (0091). */
function alike({ design, booking, thing, ask, keeps }: At) {
  const rule = bookings(design).find(
    (one) =>
      one.booking.slotId === booking.slotId &&
      one.booking.operation === 'hold' &&
      one.booking.resourceEligibility !== undefined,
  )?.booking.resourceEligibility as Json | undefined;
  // One that is no must only narrows the list that a person chooses from.
  if (rule?.required !== true) return;
  const own = rule.workFields as readonly string[];
  const REFUSED = 'booking.resourceIneligible';
  const theirs = nameOf(design, rule.fieldId);
  const names = own.map((one) => nameOf(design, one)).join(' or ');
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
    keeps(
      REFUSED,
      `${theirs} of the ${thing} has to be what ${names} says`,
      `Choose a ${thing} that says the same.`,
      ...own,
    );
  else
    ask(
      REFUSED,
      `${theirs} of the ${thing} has to be filled in, and be what ${names} says`,
      { kind: 'open', why: `Whether a ${thing} says it is not followed.` },
      `Make ${theirs} a must on every ${thing}.`,
    );
}

/** “From when until when”, wherever it is typed (W; `booking_boundary`). */
function typedHours({ operationId, ask, keeps }: At, fixedStart: boolean) {
  const hours = act(operationId, 'interval');
  ask(
    'booking.invalidInterval',
    'the hours have to be given',
    { kind: 'filled', value: hours },
    'Let the button ask for the hours, as a must.',
  );
  for (const [refusal, says, cure] of [
    [
      'booking.elapsedInterval',
      'the end has to be after the start, and after now',
      'Type a later end.',
    ],
    [
      'booking.startInPast',
      fixedStart
        ? 'another start may not be before now'
        : 'the start may not be before now',
      'Type a start that is still to come.',
    ],
    [
      'booking.unresolvedBoundary',
      'an hour that comes twice, or not at all, on the day the clocks change has to be told apart',
      'Say which of the two it is, or type another hour.',
    ],
  ] as const)
    keeps(refusal, says, cure, hours);
  return hours;
}

const BY: Readonly<Record<Stated, (at: At) => void>> = {
  hold: (at) => {
    const { design, operationId, booking, thing, ask, keeps } = at;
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
    const many = act(operationId, 'quantity');
    // A: one named thing is one, and nothing else.
    ask(
      'booking.invalidQuantity',
      'the button has to say that it is one',
      { kind: 'filled', value: many },
      'Let the button give the number one.',
    );
    const hours = typedHours(at, false);
    unblocked(at, false);
    alike(at);
    planned(at, hours);
    keeps(
      'booking.slotOccupied',
      `it may have only one ${thing} at a time here`,
      `Cancel or return the ${thing} it has first.`,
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

/** X: `refuseCancelledOwner`; A: `booking_owner_state_allowed` (0141). */
function stagesOf(design: unknown, op: Json, booking: Json) {
  const machine = machineOf(design, String(booking.ownerEntity));
  if (!machine) return undefined;
  const into = new Map<string, boolean>();
  for (const one of rows(machine, 'transitions')) {
    const to = target(one.toState);
    into.set(to, (into.get(to) ?? true) && one.meaning === 'cancels');
  }
  const named = new Set<string>();
  const visit = (one: unknown) => {
    if (!one || typeof one !== 'object') return;
    const { kind, value } = one as Json;
    if (kind === 'textValue') named.add(String(value));
    else Object.values(one).forEach(visit);
  };
  const { precondition } = op;
  if (precondition && (precondition as Json).kind !== 'booleanPredicate')
    visit(precondition);
  return rows(machine, 'states')
    .map(({ stateId }) => String(stateId))
    .filter((one) => (!named.size || named.has(one)) && into.get(one) !== true);
}

export function statedBookingAct(design: unknown, op: Json) {
  const booking = bindingOf(op);
  if (!booking || gapOf(booking) !== null) return undefined;
  const operationId = String(op.operationId);
  const does = booking.operation as Stated;
  const entityId = String(booking.ownerEntity);
  const needs: Need[] = [];
  const ask: Ask = (refusal, says, want, cure, where = OWN) =>
    needs.push({
      ...{ block: 'booking', says, where, want, cure, refusal },
      otherwise: 'refuse',
    });
  const thing = labelOf(design, String(booking.resourceEntity));
  ask(
    'booking.endpointUnavailable',
    'the hours are read in the time zone of the whole business',
    { kind: 'filled', value: BUSINESS_ZONE.id },
    'Have the time zone of the business set up before anybody works there.',
  );
  BY[does]({
    ...{ design, operationId, booking, thing, ask },
    keeps: (refusal, says, cure, ...values) =>
      ask(refusal, says, { kind: 'limit', values }, cure),
  });
  const { buttons, shows, fills } = boxesOf(design, operationId);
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
  const { from, to } = MOVES[does];
  const at = (stage: Stage) => stageId(booking.slotId, stage);
  const stages = followed(design, booking)
    ? { from: from.map(at), ...(to ? { to: at(to) } : {}) }
    : undefined;
  const allowed = stagesOf(design, op, booking);
  return {
    block: 'booking',
    act: {
      ...{ entityId, label: String(op.label ?? operationId) },
      ...(stages ?? (allowed ? { from: allowed } : {})),
      ...{ shows, fills, needs, inside: insideOf(design, op, booking) },
    } satisfies Pick<Act, 'entityId' | 'label'> & Partial<Act>,
    sees: [String(booking.resourceEntity)],
  };
}

const SAID: Readonly<Record<Stage, string>> = {
  none: 'without one booked',
  held: 'held',
  confirmed: 'confirmed',
  out: 'handed over',
  back: 'back',
  off: 'cancelled',
};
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
    operations: `booking(operation=${STATED.join('|')} kind=unit
      bindingVersion=booking.commitment/v1|booking.fulfilment/v1 slotId
      resourceEntity ownerEntity ownerReadPermission resourceReadPermission
      resourceEligibility(source=candidate required workFields fieldId)
      resourceBlocks(fieldId values later)
      resourcePlan(calendar(days from to) capacityFieldId
        timeOff(entityId relationId fromFieldId toFieldId)))`,
    stateMachines: `entity@ref initialState@ref lifecycle=active|retired
      stateField(fieldId) states(stateId)
      transitions(toState@ref meaning=cancels)`,
    surfaces: `lifecycle=active|retired composition(actions(
      inputs(inputId required) steps(operation@ref bindings(path value@given))))`,
    entities: 'entityId label lifecycle=active|retired',
    fields: `fieldId label presence=optional|required lifecycle=active|retired
      fieldType(options(optionId lifecycle=active|retired))`,
    queries: `lifecycle=active|retired sourceEntity@ref permission@ref
      readModel(capability@ref)`,
  },
  quiet: {
    'how it is kept': {
      operations: `booking(declarationRevision slotRevision unit=each scale
        fulfilmentMode=scheduled|tracked holdSeconds maxBackdateDays)`,
    },
  },
  open: {
    ...Object.fromEntries(
      Object.entries(LEFT).map(([key, why]) => [
        `operations.booking.operation=${key}`,
        why,
      ]),
    ),
    ...Object.fromEntries(
      ['confirm', 'cancel', 'changeInterval', 'start', 'return'].map((key) => [
        `operations.booking.operation=${key}`,
        'engine: what it asks for inside',
      ]),
    ),
    'operations.booking.kind=pool': 'engine: what is booked by the amount',
    'operations.booking.kind=class': 'engine: one of a kind that is booked',
    'operations.booking.resourceEligibility.source=related':
      'engine: what a list beside the thing has to say',
    'operations.booking.releaseOutsideStates':
      'engine: a stage in which nothing may be booked any more',
    'operations.booking.overbook': 'engine: more than there is',
    'operations.booking.resourcePlan.overbook': 'engine: more than there is',
    'operations.booking.lateEnd': 'engine: it goes out after its booked end',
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
        ARGUMENTS[booking.operation as Stated],
      ))
        values.push({
          ...{ id: act(String(op.operationId), argument), label, entityId },
          is: 'inAct',
        });
      if (!followed(design, booking) || stages.has(entityId)) continue;
      const thing = labelOf(design, String(booking.resourceEntity));
      const used = STAGES.filter((stage) =>
        all.some(({ booking: one }) => {
          const { from, to } = MOVES[one.operation as Stated];
          return (
            one.slotId === booking.slotId && (to === stage || from[0] === stage)
          );
        }),
      );
      const named = used.map((stage) => ({
        stateId: stageId(booking.slotId, stage),
        label: `${thing} ${SAID[stage]}`,
        ...(ENDS.includes(stage) ? { end: true as const } : {}),
      }));
      stages.set(entityId, {
        ...{ entityId, initial: named[0]!.stateId, states: named },
      });
      for (const { stateId, label } of named)
        values.push({ id: stateId, label, entityId, is: 'inAct' });
    }
    return { values, stages: [...stages.values()] };
  },
});
