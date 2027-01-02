import { z } from 'zod';

import { ExchangeAsks } from './exchange-asks-schema.js';

const id = z
  .string()
  .max(180)
  .regex(
    /^[a-z][a-z0-9]*(?:\.[a-z][a-z0-9]*)+:[a-z][a-z0-9]*(?:[._-][a-z0-9]+)*$/u,
  );

const eligibilityFields = {
  workFields: z
    .array(id)
    .min(1)
    .max(16)
    .refine((ids) => new Set(ids).size === ids.length),
  fieldId: id,
};
export const BookingResourceEligibility = z.discriminatedUnion('source', [
  z.strictObject({
    ...eligibilityFields,
    source: z.literal('candidate'),
    required: z.boolean(),
  }),
  z.strictObject({
    ...eligibilityFields,
    source: z.literal('related'),
    required: z.literal(false),
    relationId: id,
    queryId: id,
  }),
]);
export type ResourceEligibility = z.infer<typeof BookingResourceEligibility>;

const distinctIds = z
  .array(id)
  .nonempty()
  .refine((values) => new Set(values).size === values.length);
/** The status of a class member that blocks it: counted now, so no "later". */
export const BookingMemberBlocks = z.strictObject({
  fieldId: id,
  values: distinctIds,
});
export const BookingResourceBlocks = z
  .strictObject({
    fieldId: id,
    values: distinctIds,
    /**
     * HIRE-RIGHT-1: of `values`, those that stop only what happens now: a
     * booking that begins later may be made, and the person is told. A
     * hand-over is still refused. Units booked by name only; absent keeps
     * every byte.
     */
    later: distinctIds.optional(),
  })
  .refine(
    ({ values, later }) => !later || later.every((v) => values.includes(v)),
    'A status that lets a later booking be made is one that blocks.',
  );

/**
 * RESOURCE-ALLOCATION-1 (review fix): a named resource's plan, on every Hold
 * of the resource type (Customize `declareResourceBlock` with `plan`). The
 * booking writer's trigger reads it from each booking row (migration 0197):
 * working hours of working days in the business time zone (`calendar`), days
 * off kept as owner-built records linking the resource (`timeOff`), and how
 * many allocations may overlap (`capacityFieldId`, a whole-number field of the
 * resource; blank reads 1). `overbook` mints one Overbook operation per role.
 */
const clock = z.string().regex(/^([01][0-9]|2[0-3]):[0-5][0-9]$/u);
export const BookingResourcePlan = z
  .strictObject({
    calendar: z
      .strictObject({
        days: z
          .array(z.int().min(1).max(7))
          .min(1)
          .max(7)
          .refine(
            (days) => days.every((day, i) => i === 0 || day > days[i - 1]!),
            'List each working day once, Monday (1) to Sunday (7).',
          ),
        from: clock,
        to: z.union([clock, z.literal('24:00')]),
      })
      .refine((c) => c.from < c.to, 'Working hours end after they start.')
      .optional(),
    timeOff: z
      .strictObject({
        entityId: id,
        relationId: id,
        fromFieldId: id,
        toFieldId: id,
      })
      .optional(),
    capacityFieldId: id.optional(),
    overbook: z.literal(true).optional(),
  })
  .refine(
    (plan) =>
      plan.calendar !== undefined ||
      plan.timeOff !== undefined ||
      plan.capacityFieldId !== undefined,
    'A plan names working hours, days off or a capacity.',
  );
export type BookingResourcePlanValue = z.infer<typeof BookingResourcePlan>;

/** The days a hand-over or return may be recorded late, at most (§3.2). */
export const MAX_BOOKING_BACKDATE_DAYS = 31;

/**
 * PICK-1: how a booking of a role is made, where the company chose another way
 * than being asked. `begins`: right away, at the moment it is pressed. `length`:
 * it ends so long after it begins, hours as they pass or days by the calendar.
 * `amount`, where some of a kind are booked: always one. What is left out is
 * asked, as before.
 */
export const MAX_BOOKING_LENGTH = 366;
export const BookingLength = z.strictObject({
  count: z.int().min(1).max(MAX_BOOKING_LENGTH),
  unit: z.enum(['hours', 'days']),
});
export type BookingLength = z.infer<typeof BookingLength>;
export const BookingMakes = z
  .strictObject({
    begins: z.literal('now').optional(),
    length: BookingLength.optional(),
    amount: z.literal('one').optional(),
  })
  .refine(
    (makes) => Object.values(makes).some((answer) => answer !== undefined),
    'A role that is asked for everything says nothing of it.',
  );
export type BookingMakes = z.infer<typeof BookingMakes>;

/** Resolved inputs to a single operation in a booking slot. The immutable
 * release supplies the slot, both endpoint types, permissions and pack dials. */
const commitment = z.strictObject({
  bindingVersion: z.literal('booking.commitment/v1'),
  declarationRevision: id,
  slotRevision: id,
  slotId: id,
  resourceEntity: id,
  resourceEligibility: BookingResourceEligibility.optional(),
  resourceBlocks: BookingResourceBlocks.optional(),
  ownerEntity: id,
  ownerReadPermission: id,
  resourceReadPermission: id,
  operation: z.enum([
    'hold',
    'confirm',
    'cancel',
    'changeInterval',
    'setCapacity',
  ]),
  kind: z.enum(['unit', 'pool', 'class']),
  fulfilmentMode: z.enum(['tracked', 'scheduled']),
  maxBackdateDays: z.int().min(0).max(MAX_BOOKING_BACKDATE_DAYS),
  holdSeconds: z.int().min(1).max(86400),
  unit: z.string().min(1).max(120),
  scale: z.int().min(0).max(18),
  /** RESOURCE-ALLOCATION-1: on a limited role's Hold only. While the owning
   * record is outside the states its role may be held in, it keeps no live
   * booking in that role: a move out of those states is refused until the
   * booking is cancelled or returned (bookingReleaseGuards). */
  releaseOutsideStates: z.literal(true).optional(),
  /** RESOURCE-ALLOCATION-1: on a unit Hold only (BookingResourcePlan). */
  resourcePlan: BookingResourcePlan.optional(),
  /** On an Overbook Hold only: it may exceed the plan's capacity. */
  overbook: z.literal(true).optional(),
  /** GOING-OUT-1: on a tracked unit role's Hold and Hand over only: once its
   * booked end has passed the hand-over names the new end, and the booking moves
   * to it in the same commit (migration 0397). The Hold says it too, because a
   * booking keeps the word of its Hold: for how long it may still go out. */
  lateEnd: z.literal(true).optional(),
  /** PICK-1: on a role's Hold only, by its name or by kind: what the company
   * answered, so that nobody is asked for it (`booking-making.ts`). */
  makes: BookingMakes.optional(),
});
/** RENT-STOPS-1: where a booked thing is, in the company's own words: with the
 * one who has it, on its way back, or where it is kept. */
const placeName = z
  .string()
  .min(1)
  .max(60)
  .refine((name) => name.trim() === name);
export const BookingPlaceNames = z.strictObject({
  out: placeName,
  onTheWay: placeName,
  home: placeName,
});
export type BookingPlaceNames = z.infer<typeof BookingPlaceNames>;
export const BOOKING_PLACES: BookingPlaceNames = Object.freeze({
  out: 'With the customer',
  onTheWay: 'On its way back',
  home: 'Yard',
});
/** The names a binding gives, each it leaves out by the plain one. */
export const bookingPlaceNames = (
  booking: { readonly places?: unknown } | undefined,
): BookingPlaceNames =>
  BookingPlaceNames.parse({
    ...BOOKING_PLACES,
    ...(booking?.places as Partial<BookingPlaceNames> | undefined),
  });
const fulfilment = commitment.extend({
  bindingVersion: z.literal('booking.fulfilment/v1'),
  operation: z.enum([
    'start',
    'return',
    'swap',
    'pause',
    'resume',
    'noShow',
    'changeQuantity',
    'correctActuals',
    'recordExisting',
  ]),
  stewardPermission: id,
  maxCorrectionAgeDays: z.int().nonnegative(),
  /** UNIT-STOCK-1: on a unit role's Hand over and Return, and on its Exchange
   * (UNIT-EXCHANGE-1). The declared stock operation (documentStock/v6) that
   * moves the unit's stock in the same transaction, under its own permission. */
  stock: z.strictObject({ operationId: id }).optional(),
  /** PAUSE-RENT-1: on a role's `pause`, `resume` and `correctActuals`. They
   * record pauses and nothing else: the correction only takes one back, so a
   * role whose units are stock may have it too; an entry may be as late as the
   * role's use may be corrected (`maxCorrectionAgeDays`), and later than its
   * hand-overs only by who holds the steward permission. `chargeStops`, on its
   * `pause` and `resume` only: the charge stops although the unit is still
   * out, now or on a planned day, until its return or until it goes on.
   * LOST-UNIT-1B: `losses`, on a unit role's `return` and `correctActuals`
   * only, both under its right to return: the unit is lost, so its use ends on
   * a stated day, as far back as its hand-over, and nothing comes back; and
   * exactly that is taken back. Only a step of an action runs them.
   * RENT-STOPS-1: `moments`, on a unit role's `pause` (it was collected and is
   * on its way back) and `correctActuals` (when the charge stopped or it was
   * collected is put right, or taken back). No unit moves with either. */
  records: z.enum(['pauses', 'chargeStops', 'losses', 'moments']).optional(),
  /** RENT-STOPS-1: on that `pause` only: what the company calls the places. */
  places: BookingPlaceNames.optional(),
  /** EXCHANGE-ASKS-1: on a unit role's `swap` only: what the company wants to
   * know of an exchange, and the record it is written down as. */
  asks: ExchangeAsks.optional(),
});
const kit = commitment.extend({
  bindingVersion: z.literal('booking.kit/v1'),
  operation: z.enum(['hold', 'confirm', 'cancel']),
  memberOperations: z.array(id).min(1).max(20),
});
/** ROUTES-3B: this role of a set books what a link of the record names. While
 * the link is empty nothing can be held, or, where the company says so, the
 * role is left out. The writer reads the link from the locked record. */
export const BookingSetLink = z.strictObject({
  slotId: id,
  relationId: id,
  mayBeEmpty: z.boolean(),
});
export type BookingSetLink = z.infer<typeof BookingSetLink>;
const exactSet = kit.extend({
  bindingVersion: z.literal('booking.exactSet/v1'),
  /** ROUTES-3B: `changeInterval` moves all that is booked together at once,
   * each to a time of its own. */
  operation: z.enum(['hold', 'confirm', 'cancel', 'changeInterval']),
  links: z.array(BookingSetLink).min(1).max(20).optional(),
  kind: z.literal('unit'),
  setId: id,
  setRevision: id,
  usageQueryId: id.optional(),
  availabilityQueries: z.array(id).min(2).max(20).optional(),
  slots: z
    .array(id)
    .min(2)
    .max(20)
    .refine((slots) => new Set(slots).size === slots.length),
  memberOperations: z.array(id).min(2).max(20),
});
export const ExactResourceOffers = z.object({
  resources: z.array(
    z.object({ recordId: z.string(), fits: z.boolean().optional() }),
  ),
});
/** UNIT-EXCHANGE-1: what an availability read says of each resource, as far as
 * a page needs it to say why one is not free. */
const resourceAvailability = z.object({
  recordId: z.string(),
  fits: z.boolean().optional(),
  blocked: z.boolean().optional(),
  segments: z
    .array(
      z.object({
        start: z.string(),
        end: z.string(),
        remaining: z.string().optional(),
      }),
    )
    .optional(),
});
export type ResourceAvailability = z.infer<typeof resourceAvailability>;
export const ResourceAvailabilityAnswer = z.object({
  resources: z.array(resourceAvailability),
});
export const SavedExactBooking = z.object({
  bookingId: z.uuid(),
  revision: z.int().positive(),
  slotId: id,
  groupId: z.uuid(),
  state: z.string(),
  set: z.object({
    id,
    revision: id,
    ownerEntity: id,
    slots: z.array(id).min(1),
  }),
  resourceId: z.uuid(),
  agreed: z.object({ start: z.string(), end: z.string() }),
});
export type SavedBooking = z.infer<typeof SavedExactBooking>;
export const ExactOwnerUsage = z.object({
  ownerScope: z.object({ companyId: z.uuid() }),
  bookings: z.array(z.unknown()),
});
const owner = {
  operationId: id,
  recordId: z.uuid(),
  expectedOwnerRevision: z.int().positive(),
};
const endpoint = z.iso.datetime({ offset: true });
const interval = z.strictObject({
  kind: z.enum(['time', 'date']),
  start: z.string().min(1),
  end: z.string().min(1),
  startOffsetSeconds: z.int().optional(),
  endOffsetSeconds: z.int().optional(),
});
export const ExactSetHoldInput = z.strictObject({
  companyId: z.uuid(),
  calendar: z.strictObject({ id: z.uuid(), version: z.int().positive() }),
  members: z
    .array(
      z.strictObject({
        ...owner,
        resourceId: z.uuid(),
        quantity: z.literal('1'),
        interval,
        reviewed: z.strictObject({ start: endpoint, end: endpoint }),
      }),
    )
    .min(2)
    .max(20),
});
export const ExactSetChangeInput = z.strictObject({
  companyId: z.uuid(),
  groupId: z.uuid(),
  reason: z.string().optional(),
  members: z
    .array(
      z.strictObject({
        ...owner,
        bookingId: z.uuid(),
        bookingRevision: z.int().positive(),
      }),
    )
    .min(2)
    .max(20),
});
/** ROUTES-3B: the new time of each member, as the person read it. */
export const ExactSetTimesInput = ExactSetChangeInput.extend({
  /** Whether the record's own two dates follow, as the person read. */
  ownerDates: z.boolean().optional(),
  members: z
    .array(
      z.strictObject({
        ...ExactSetChangeInput.shape.members.element.shape,
        interval,
        reviewed: z.strictObject({ start: endpoint, end: endpoint }),
      }),
    )
    .min(2)
    .max(20),
});
export type ExactSetOperation = z.infer<typeof exactSet>['operation'];
export const exactSetInput = (operation: ExactSetOperation) =>
  operation === 'hold'
    ? ExactSetHoldInput
    : operation === 'changeInterval'
      ? ExactSetTimesInput
      : ExactSetChangeInput;
export const exactSetArguments = (
  operation: ExactSetOperation,
  args: unknown,
) => exactSetInput(operation).safeParse(args);

/** G19: assign, release or move one place of a class claim; edit stored
 * membership (owner = the class record); or book a member out for an outage,
 * releasing the places on it in the same command. */
const classCommand = commitment.extend({
  bindingVersion: z.literal('booking.class/v1'),
  operation: z.enum([
    'assignUnit',
    'releaseUnit',
    'addMember',
    'removeMember',
    'recordOutage',
    'chooseUnit',
    'changeCount',
  ]),
  kind: z.literal('class'),
  memberEntity: id,
  memberReadPermission: id,
  /** KIND-COUNT-1: on `chooseUnit` only. The role by name that the picked
   * member is booked in from then on, by its Hold: one asked for by kind less,
   * one booked by name more, in one commit. */
  names: z.strictObject({ slotId: id, holdOperationId: id }).optional(),
  /** On `chooseUnit` only: more may be promised than there is. Left out, a
   * booking that no longer fits is refused; there, it is only said. */
  short: z.literal('warn').optional(),
  /** On `chooseUnit` only: the day from which a member counts, one of its own
   * date fields. Not arrived before that day; one without a day is here. */
  countsFrom: id.optional(),
  /** On `chooseUnit` only: the company no longer asks by kind here. What was
   * asked for keeps its rules, is counted and can be picked; nothing new. */
  ended: z.literal(true).optional(),
  /** UNIT-DOWN-1 (G4): a member of this class is blocked while its own field
   * has one of these values. The class record's own status stays
   * `resourceBlocks`. */
  memberBlocks: BookingMemberBlocks.optional(),
});
export const BookingOperationBinding = z
  .discriminatedUnion('bindingVersion', [
    commitment,
    fulfilment,
    kit,
    exactSet,
    classCommand,
  ])
  .refine((binding) => binding.kind === 'pool' || binding.scale === 0)
  .refine(
    (binding) =>
      binding.bindingVersion !== 'booking.class/v1' ||
      (binding.operation === 'chooseUnit') === (binding.names !== undefined),
  )
  .refine(
    (binding) =>
      binding.bindingVersion !== 'booking.class/v1' ||
      binding.operation === 'chooseUnit' ||
      (binding.short === undefined && binding.countsFrom === undefined),
  )
  .refine(
    (binding) =>
      binding.operation !== 'setCapacity' ||
      (binding.kind === 'pool' &&
        binding.resourceEntity === binding.ownerEntity),
  );
export type BookingOperationBinding = z.infer<typeof BookingOperationBinding>;

/**
 * BOOKING-SLOT-UI §3.2.2 (round 3 ruling): the live answer of an owner's
 * bookings read, selected by `usage: {live: true}` and served by
 * platform.booking_owner_live. Live bookings only (at most one per role), no
 * cursor, no history, no `operation`; `zone` is the business calendar's.
 */
const liveBooking = z.object({
  bookingId: z.string(),
  revision: z.number().int().positive(),
  slotId: z.string(),
  groupId: z.string().nullable(),
  state: z.enum(['hold', 'confirmed', 'inUse']),
  agreed: z.object({ start: z.string(), end: z.string() }),
  resourceId: z.string().nullable(),
  deadline: z.string().nullable(),
  /** LOST-UNIT-1B: what it has booked is lost: it needs another one. */
  unitLost: z.literal(true).optional(),
  /** KIND-COUNT-1: how many, where some of a kind are asked for. */
  quantity: z.string().optional(),
});
export type LiveBooking = z.infer<typeof liveBooking>;
/** LOST-UNIT-1B: the last booking of a role, ended because its unit is lost. */
const bookingLost = z.object({
  slotId: z.string(),
  bookingId: z.string(),
  resourceId: z.string(),
  agreed: z.object({ start: z.string(), end: z.string() }),
  since: z.string(),
  until: z.string(),
  exchanged: z.boolean(),
  /** Until when the record had what else it booked: `infinity` while something
   * is out or to come, null without anything else. Its own dates end then. */
  othersUntil: z.string().nullable(),
});
export type BookingLost = z.infer<typeof bookingLost>;
/** UNIT-EXCHANGE-1: one booking that was exchanged, with each unit it had. A
 * unit the reader may not open has no ID. */
const use = { from: z.string(), until: z.string().nullable() };
const bookingExchange = z.object({
  bookingId: z.string(),
  slotId: z.string(),
  uses: z.array(z.object({ ...use, resourceId: z.string().nullable() })),
});
export type BookingExchange = z.infer<typeof bookingExchange>;
/** EXCHANGE-ASKS-1: a unit the reader may not open has no ID. */
const bookingExchangeReason = z.object({
  slotId: z.string(),
  at: z.string(),
  reason: z.string(),
  from: z.string().nullable(),
  to: z.string().nullable(),
});
export type BookingExchangeReason = z.infer<typeof bookingExchangeReason>;
/** HIRE-CORRECT-1: the last hand-over or return of a role's last booking, as
 * it is recorded now, and the evidence a correction of it names. */
const bookingRecorded = z.object({
  slotId: z.string(),
  bookingId: z.string(),
  revision: z.number().int().positive(),
  state: z.enum(['inUse', 'returned']),
  resourceId: z.string().nullable(),
  evidenceId: z.string(),
  evidenceRevision: z.number().int().positive(),
  handedOver: z.string(),
  returned: z.string().nullable(),
  /** The booked one was exchanged meanwhile: its hand-over stays. */
  exchanged: z.boolean(),
  /** The request that recorded its return: what that opened is found by it. */
  pressed: z.string().nullable(),
  /** From when the charge was to stop, where its return came before that and
   * took the stop off: it counts again for a later one. */
  stop: z.string().nullable(),
  /** How often it was down in that use; such time goes or moves with it. */
  paused: z.number(),
  /** Who else had the same one while a correction can still reach; `by` only
   * for a person who may read that record. */
  others: z.array(
    z.object({
      start: z.string(),
      end: z.string().optional(),
      by: z.object({ entityId: z.string(), recordId: z.string() }).optional(),
    }),
  ),
  agreed: z.object({ start: z.string(), end: z.string() }),
});
export type BookingRecorded = z.infer<typeof bookingRecorded>;
/** HIRE-CORRECT-1: what the charges of a role ask of its corrections. */
const bookingCorrected = z.object({
  slotId: z.string(),
  /** The booking whose use stands; absent when none does. */
  booking: z.string().optional(),
  /** Those whose every hand-over was taken back. */
  earlier: z.array(z.string()),
  /** The change of the record from which on its use belongs to `booking`; what
   * was billed before was for an earlier one. */
  since: z.string().optional(),
  /** The change that took back the last hand-over of `booking`: what was billed
   * before it was for a hand-over that never was. */
  again: z.string().optional(),
  /** Something of what stands was put right. */
  changed: z.boolean(),
});
/** HIRE-CORRECT-1: what stock says of a booking's unit, in the order it counts,
 * and what the booking says of its use. */
const bookingUnitStock = z.object({
  bookingId: z.string(),
  /** Something of it was corrected or taken back before. */
  corrected: z.boolean(),
  steps: z.array(z.object({ out: z.boolean(), at: z.string() })),
  uses: z.array(
    z.object({
      evidenceId: z.string(),
      start: z.string(),
      end: z.string().nullable(),
    }),
  ),
});
export type BookingUnitStock = z.infer<typeof bookingUnitStock>;
/** PAUSE-RENT-1: the pauses of the booking of one role, in order. */
const bookingPauses = z.object({
  slotId: z.string(),
  bookingId: z.string(),
  revision: z.number().int().positive(),
  state: z.enum(['inUse', 'returned']),
  /** RENT-STOPS-1: when it came back; absent while it is out. */
  back: z.string().optional(),
  /** A stop planned for later that was taken off, because it came back or was
   * collected before; it counts again once that is put right. */
  off: z.string().nullish(),
  /** The booking engine's own clock, which says whether a stop has begun. */
  now: z.string(),
  times: z.array(
    z.object({
      id: z.string(),
      revision: z.number().int().positive(),
      start: z.string(),
      end: z.string().nullable(),
      reason: z.string(),
    }),
  ),
});
export type BookingPauses = z.infer<typeof bookingPauses>;
/** The same from a unit's side, beside its availability (0254). */
export const UnitExchangesAnswer = z.object({
  zone: z.string().nullable().optional(),
  exchanged: z
    .array(
      z.object({
        ...use,
        entityId: z.string(),
        recordId: z.string().nullable(),
      }),
    )
    .optional(),
});
/** The live answer's shape (pinned by test/postgres/booking-slot-ui.test.ts). */
export const BookingOwnerLiveSchema = z.object({
  schemaVersion: z.literal('booking.ownerLive/v1'),
  asOf: z.string(),
  ownerRef: z.object({ entityId: z.string(), recordId: z.string() }),
  ownerScope: z.union([
    z.object({ kind: z.literal('company'), companyId: z.string() }),
    z.object({ kind: z.literal('shared') }),
  ]),
  zone: z.string().nullable(),
  bookings: z.array(liveBooking),
  /** Only when a booking of this record was exchanged, live or over. */
  exchanged: z.array(bookingExchange).optional(),
  /** EXCHANGE-ASKS-1: only where a reason must be typed: each exchange of this
   * record with its reason, before the hand-over too. */
  exchangeReasons: z.array(bookingExchangeReason).optional(),
  /** HIRE-RIGHT-1: only where the last booking of a role ended without a
   * hand-over that may still be typed in. */
  lapsed: z
    .array(liveBooking.extend({ state: z.literal('noShow') }))
    .optional(),
  /** Only when a role may correct what was recorded (HIRE-CORRECT-1). */
  corrections: z.array(bookingRecorded).optional(),
  stock: z.array(bookingUnitStock).optional(),
  /** The roles whose every hand-over was taken back. */
  undone: z.array(z.string()).optional(),
  /** What its charges ask of the corrections of a role's use. */
  corrected: z.array(bookingCorrected).optional(),
  /** LOST-UNIT-1B: only while one is lost. */
  lost: z.array(bookingLost).optional(),
  /** PAUSE-RENT-1: by role that records them, the booking that is out or came
   * back last, with its pauses. Absent when no role of this record does. */
  pauses: z.array(bookingPauses).optional(),
});

/** BOOKING-SLOT-UI T1: the interval value a Task input binds whole. */
export const BookingIntervalValue = z.strictObject({
  kind: z.literal('time'),
  start: z.string(),
  end: z.string(),
  startOffsetSeconds: z.number().int().optional(),
  endOffsetSeconds: z.number().int().optional(),
});

/** PICK-1: the same value where the role fills one of the two in. */
export const BookingMadeInterval = z
  .strictObject({
    kind: z.enum(['time', 'now']),
    start: z.string().optional(),
    startOffsetSeconds: z.int().optional(),
    end: z.string().optional(),
    endOffsetSeconds: z.int().optional(),
    length: BookingLength.optional(),
  })
  .refine(
    (one) =>
      (one.kind === 'now') === (one.start === undefined) &&
      (one.length === undefined) === (one.end !== undefined),
  );
export type BookingMadeInterval = z.infer<typeof BookingMadeInterval>;

/**
 * BOOKING-SLOT-UI reader floors (§2.1). Composition floor: a record Task with
 * an interval input or a booking value (T1, T3; T6's marks are runtime). The
 * bookings-read floor: a record page reading a booking value needs a binary
 * that serves `usage: {live: true}` (platform.booking_owner_live).
 */
export const BOOKING_TASK_SURFACE_READER = 89;
export const BOOKING_LIVE_SURFACE_READER = 90;
/**
 * BOOKING-EDGES-1: an interval input that starts from the record's own dates
 * (`periodFrom`). A runtime below it would ask for the hours again and compare
 * nothing. Next above the base's top, renumbered at merge.
 */
export const BOOKING_PERIOD_SURFACE_READER = 185;
/**
 * HIRE-CORRECT-1: a Task that changes the dates of a booking (`periodOf`). A
 * runtime below it would move the booking and leave the record's own dates,
 * by which it is billed.
 */
export const BOOKING_CHANGES_SURFACE_READER = 205;

/** BOOKING-EDGES-1 (N7): the availability answer as the Hold's list reads it:
 * whether each record is free, and the bookings that take it. */
export const BookingFreeAnswer = z.object({
  resources: z.array(
    z.object({
      recordId: z.string(),
      fits: z.boolean(),
      blocked: z.boolean().optional(),
      /** HIRE-RIGHT-1: free for these later hours, and blocked at present. */
      blockedNow: z.boolean().optional(),
      /** KIND-COUNT-1: `class` for a kind, and how many of it are free. */
      kind: z.string().nullable().optional(),
      available: z.string().optional(),
      /** Whether it is counted by a kind, whose bookings may need it. */
      classMember: z.boolean().optional(),
    }),
  ),
  taken: z.array(
    z.object({
      recordId: z.string(),
      /** The value that decides whether it is blocked, as the caller reads it. */
      state: z.string().nullable(),
      bookings: z.array(
        z.object({
          by: z
            .object({ entityId: z.string(), recordId: z.string() })
            .nullable(),
          state: z.enum(['hold', 'confirmed', 'inUse']),
          start: z.string(),
          end: z.string(),
        }),
      ),
    }),
  ),
});
