import { createHash } from 'node:crypto';
import {
  BOOKING_AVAILABILITY_BINDING,
  BOOKING_AVAILABILITY_CAPABILITY,
  BOOKING_CAPABILITY,
  BOOKING_USAGE_BINDING,
  BOOKING_USAGE_CAPABILITY,
  CanonicalIdSchema,
  MAX_BOOKING_BACKDATE_DAYS,
  canonicalize,
} from '@north-star/canonical-model';
import { z } from 'zod';
import { BroughtButtonSchema } from '../../canonical-model/src/popup-actions.js';
import { linkTarget, recordComposition } from './apply/editor.js';
import { RECORD_ACTION_DISPLAY_LIMIT, nextOrder } from './apply/shared.js';
import { bookingClassTargets } from './booking-class.js';
import {
  applySlotPeriod,
  slotPeriodChoices,
  slotPeriodDraft,
  slotPeriodRevision,
} from './booking-slot-period.js';
import {
  applySlotStock,
  slotStockChoices,
  slotStockDraft,
  slotStockRevision,
} from './booking-slot-stock.js';
import {
  applySlotExchange,
  slotExchangeChoices,
  slotExchangeDraft,
  slotExchangeRevision,
} from './booking-slot-exchange.js';
import {
  applySlotLosses,
  slotLossesChoices,
  slotLossesDraft,
  slotLossesRevision,
} from './booking-slot-losses.js';
import {
  applySlotCorrections,
  slotCorrectionsChoices,
  slotCorrectionsDraft,
  slotCorrectionsRevision,
} from './booking-slot-corrections.js';
import {
  applySlotDates,
  slotDatesChoices,
  slotDatesDraft,
  slotDatesRevision,
} from './booking-slot-dates.js';
import {
  applySlotLate,
  lateNeedsDates,
  SLOT_LATE_SENTENCES,
  slotLateChoices,
  slotLateDraft,
  slotLateRevision,
} from './booking-slot-late.js';
import {
  applySlotMaking,
  slotMakingChoices,
  slotMakingDraft,
  slotMakingRevision,
} from './booking-slot-making.js';
import {
  applySlotPause,
  slotPauseChoices,
  slotPauseDraft,
  slotPauseRevision,
} from './booking-slot-pause.js';
import {
  applySlotMoments,
  slotMomentsChoices,
  slotMomentsDraft,
  slotMomentsRevision,
} from './booking-slot-moments.js';
import {
  applySlotStop,
  slotStopChoices,
  slotStopDraft,
  slotStopRevision,
} from './booking-slot-stop.js';
import {
  applySlotKind,
  slotKindChoices,
  slotKindDraft,
  slotKindRevision,
} from './booking-slot-kind.js';
import type { CustomizationPatch, SingleCustomizationPatch } from './patch.js';

/**
 * BOOKING-SLOT slice 1 (docs/design-notes/BOOKING-SLOT.md §3.1, §3.2): an
 * owner-built record type books named records of another type. The resource
 * declaration records its choices and writes nothing; the first slot that
 * books it mints its availability read and query. Slice 1 is scheduled only
 * (Hold, Confirm, Cancel) and has no slot retirement.
 */
const id: z.ZodType<string, string> = CanonicalIdSchema;
const verbs = ['hold', 'confirm', 'cancel'] as const;
type Verb = (typeof verbs)[number];
/** BOOKING-SLOT slice 2 (§3.2): every new role can change its hours; a
 * tracked role also records the hand-over (Start) and the return. */
const verbs3 = [
  'hold',
  'confirm',
  'cancel',
  'changeInterval',
  'start',
  'return',
] as const;
type Verb3 = (typeof verbs3)[number];
const FULFILMENT_VERBS: readonly Verb3[] = ['start', 'return'];
const VERB_LABEL: Record<Verb3, string> = {
  hold: 'Hold',
  confirm: 'Confirm',
  cancel: 'Cancel',
  changeInterval: 'Change hours for',
  start: 'Hand over',
  return: 'Return',
};
const VERB_ID: Record<Verb3, string> = {
  hold: 'hold',
  confirm: 'confirm',
  cancel: 'cancel',
  changeInterval: 'change_interval',
  start: 'start',
  return: 'return',
};
export const DEFAULT_CORRECTION_AGE_DAYS = 31;
export const BOOKING_SLOT_ROLE = /^[a-z][a-z0-9_]{0,39}$/u;
export const DEFAULT_BOOKING_HOLD_SECONDS = 900;

const resourceChoices = z.strictObject({
  resource: z.strictObject({ entityId: id, queryId: id, readPermission: id }),
  availability: z.strictObject({ queryId: id, permissionId: id, metricId: id }),
  kind: z.literal('unit'),
  unit: z.literal('each'),
  scale: z.literal(0),
  holdSeconds: z.int().min(1).max(86400),
});
export const BookableResourcePatch = z.strictObject({
  kind: z.literal('declareBookableResource'),
  resourceEntity: id,
  declarationRevision: id,
  choices: resourceChoices.nullable(),
});
const slotChoices = z.strictObject({
  owner: z.strictObject({
    entityId: id,
    queryId: id,
    readPermission: id,
    writePermission: id,
  }),
  resource: z.strictObject({
    entityId: id,
    declarationRevision: id,
    readPermission: id,
  }),
  role: z.string().regex(BOOKING_SLOT_ROLE),
  roleLabel: z.string().trim().min(1).max(120),
  fulfilment: z.literal('scheduled'),
  maxBackdateDays: z.literal(0),
  operationIds: z.record(z.enum(verbs), id),
  steward: z.null(),
});
/**
 * BOOKING-SLOT-UI §3.1: the role's Tasks on the owner's record page (null on a
 * first-party owner, whose page is not Customize-built) and the owner's
 * bookings read. Book is null until BOOKING-SLOT-UI slice 2.
 */
const taskIdsChoice = z.strictObject({
  hold: id,
  book: id.nullable(),
  confirm: id,
  cancel: id,
});
const bookingsChoice = z.strictObject({ queryId: id, permissionId: id });
const slotChoicesV2 = slotChoices.extend({
  taskIds: taskIdsChoice.nullable(),
  bookings: bookingsChoice,
});
/**
 * BOOKING-SLOT slice 2 (`booking.slot/v3`): scheduled or tracked, a bounded
 * backdate, Change hours on every role, and on a tracked role Start and Return
 * with the owner's steward permission. A v1 or v2 patch keeps its own bytes.
 */
const operationIdsV3 = z.strictObject({
  hold: id,
  confirm: id,
  cancel: id,
  changeInterval: id,
  start: id.optional(),
  return: id.optional(),
});
const stewardChoice = z.strictObject({
  permissionId: id,
  maxCorrectionAgeDays: z.int().min(0).max(90),
});
const taskIdsV3 = taskIdsChoice.extend({
  start: id.nullable(),
  return: id.nullable(),
});
const slotChoicesV3 = z.strictObject({
  owner: slotChoices.shape.owner,
  resource: slotChoices.shape.resource,
  role: slotChoices.shape.role,
  roleLabel: slotChoices.shape.roleLabel,
  fulfilment: z.enum(['scheduled', 'tracked']),
  maxBackdateDays: z.int().min(0).max(MAX_BOOKING_BACKDATE_DAYS),
  operationIds: operationIdsV3,
  steward: stewardChoice.nullable(),
  taskIds: taskIdsV3.nullable(),
  bookings: bookingsChoice,
});
/** Slice 1: a slot is declared once and is not retired (retirement is slice 2).
 * A `booking.slot/v1` patch (no taskIds, no bookings) replays to its own bytes. */
export const BookingSlotPatch = z.strictObject({
  kind: z.literal('declareBookingSlot'),
  slotId: id,
  slotRevision: id,
  choices: z.union([slotChoicesV3, slotChoicesV2, slotChoices]),
});
const slotTasksChoices = z.strictObject({
  taskIds: taskIdsChoice,
  bookings: bookingsChoice,
});
/** BOOKING-SLOT-UI §3.1: gives an existing role the Tasks it lacks. UNIT-STOCK-2:
 * or says what stock its Hand over and Return move (null: none).
 * BOOKING-EDGES-1: or which two dates of the owner its Hold starts from.
 * UNIT-EXCHANGE-1: or lets its booked record be exchanged (null: no more).
 * HIRE-CORRECT-1: or lets its dates be changed from the page, or its hand-overs
 * and returns be put right (null: no more).
 * PAUSE-RENT-1: or records when it did not work, or lets its charge stop
 * before the return (null: no more).
 * KIND-COUNT-1: or lets some of a kind be asked for (null: no more).
 * PICK-1: or says what of it is asked, and when it is firm (null: as before). */
export const BookingSlotTasksPatch = z.strictObject({
  kind: z.literal('addBookingSlotTasks'),
  slotId: id,
  revision: id,
  choices: z.union([
    slotTasksChoices,
    slotStockChoices,
    slotPeriodChoices,
    slotExchangeChoices,
    slotDatesChoices,
    slotLateChoices,
    slotCorrectionsChoices,
    slotLossesChoices,
    slotPauseChoices,
    slotStopChoices,
    slotKindChoices,
    slotMomentsChoices,
    slotMakingChoices,
  ]),
  /** Written when the change is drafted, never by its author: the buttons it
   * brings (BUTTON-ACTS-1). None stored, none written. */
  buttons: z.array(BroughtButtonSchema).max(24).optional(),
});
type ResourcePatch = z.infer<typeof BookableResourcePatch>;
type ResourceChoices = z.infer<typeof resourceChoices>;
type SlotPatch = z.infer<typeof BookingSlotPatch>;
type SlotChoices = z.infer<typeof BookingSlotPatch>['choices'];
type SlotTasksPatch = z.infer<typeof BookingSlotTasksPatch>;
type TaskIds = z.infer<typeof taskIdsChoice>;
type TaskIdsV3 = z.infer<typeof taskIdsV3>;
type SlotChoicesV3 = z.infer<typeof slotChoicesV3>;
const isV3 = (c: SlotChoices): c is SlotChoicesV3 =>
  'changeInterval' in c.operationIds;
/** The verbs a recorded role writes, in catalog order. */
function slotVerbs(c: SlotChoices): readonly Verb3[] {
  return verbs3.filter((verb) => verb in c.operationIds);
}
const operationOf = (c: SlotChoices, verb: Verb3) =>
  (c.operationIds as Partial<Record<Verb3, string>>)[verb]!;

export const BookableResourceDraft = z.strictObject({
  kind: z.literal('declareBookableResource'),
  bookableResource: z.strictObject({
    action: z.literal('declare'),
    entityId: id,
    queryId: id.optional(),
    holdSeconds: resourceChoices.shape.holdSeconds.optional(),
  }),
});
export const BookingSlotTasksDraft = z.strictObject({
  kind: z.literal('addBookingSlotTasks'),
  // An empty slot reaches the draft's own sentence (Choose a listed role).
  bookingSlotTasks: z.discriminatedUnion('action', [
    z.strictObject({
      action: z.literal('add'),
      slotId: z.string().max(200),
    }),
    ...slotStockDraft,
    ...slotPeriodDraft,
    ...slotExchangeDraft,
    ...slotDatesDraft,
    ...slotLateDraft,
    ...slotCorrectionsDraft,
    ...slotLossesDraft,
    ...slotPauseDraft,
    ...slotStopDraft,
    ...slotKindDraft,
    ...slotMomentsDraft,
    ...slotMakingDraft,
  ]),
});
export const BookingSlotDraft = z.strictObject({
  kind: z.literal('declareBookingSlot'),
  bookingSlot: z.strictObject({
    action: z.literal('declare'),
    ownerEntityId: id,
    resourceEntityId: id,
    role: slotChoices.shape.role,
    roleLabel: slotChoices.shape.roleLabel,
    fulfilment: z.enum(['scheduled', 'tracked']).optional(),
    maxBackdateDays: slotChoicesV3.shape.maxBackdateDays.optional(),
    ownerQueryId: id.optional(),
    writePermission: id.optional(),
  }),
});

type Row = Record<string, unknown>;
type Catalog = {
  entities: readonly Row[];
  queries: readonly Row[];
  permissions?: readonly Row[] | undefined;
  operations?: readonly Row[] | undefined;
  surfaces?: readonly Row[] | undefined;
};
const active = (row: Row) => row.lifecycle !== 'retired';
const ref = (kind: string, targetId: string) => ({
  kind,
  targetId,
  schemaVersion: 'v6',
});
function digest(value: unknown) {
  return createHash('sha256').update(canonicalize(value)).digest('hex');
}
const ns = (entityId: string) => entityId.split(':')[0]!;
/** §3 ID stem: a tenant type keeps its own local; any other type is hashed. */
export function bookingStem(entityId: string) {
  const local = (entityId.split(':')[1] ?? '').split('.').slice(1).join('.');
  return local.startsWith('custom_')
    ? local
    : 'custom_booking_' + digest(entityId).slice(0, 24);
}
export function availabilityIds(resourceEntity: string) {
  const at = (kind: string) =>
    ns(resourceEntity) +
    ':' +
    kind +
    '.' +
    bookingStem(resourceEntity) +
    '_availability';
  return {
    queryId: at('query'),
    permissionId: at('permission'),
    metricId: at('metric'),
  };
}
export const bookingAvailabilitySelectionId = (
  resourceEntity: string,
  i: number,
) =>
  ns(resourceEntity) +
  ':selection.' +
  bookingStem(resourceEntity) +
  '_avail_' +
  String(i);
export function bookingSlotIds(ownerEntity: string, role: string) {
  const base = bookingStem(ownerEntity) + '_' + role;
  return {
    slotId: ns(ownerEntity) + ':slot.' + base,
    operationIds: Object.fromEntries(
      verbs.map((verb) => [
        verb,
        ns(ownerEntity) + ':operation.' + base + '_' + verb,
      ]),
    ) as Record<Verb, string>,
  };
}
/** §3.2, slice 2: the role's operation IDs, Start and Return only when tracked. */
export function bookingSlotIdsV3(
  ownerEntity: string,
  role: string,
  fulfilment: 'scheduled' | 'tracked',
) {
  const base = bookingStem(ownerEntity) + '_' + role;
  return {
    slotId: ns(ownerEntity) + ':slot.' + base,
    operationIds: Object.fromEntries(
      verbs3
        .filter(
          (v) => fulfilment === 'tracked' || !FULFILMENT_VERBS.includes(v),
        )
        .map((verb) => [
          verb,
          ns(ownerEntity) + ':operation.' + base + '_' + VERB_ID[verb],
        ]),
    ) as SlotChoicesV3['operationIds'],
  };
}
/** §3.2: the owner's steward permission, minted once by its first tracked role. */
export function stewardPermissionId(ownerEntity: string) {
  return (
    ns(ownerEntity) +
    ':permission.' +
    bookingStem(ownerEntity) +
    '_booking_steward'
  );
}
export function resourceRevision(c: ResourceChoices) {
  return (
    ns(c.resource.entityId) +
    ':revision.br_' +
    digest(['booking.resource/v1', c])
  );
}
export function slotRevision(slotId: string, c: SlotChoices) {
  const domain = isV3(c)
    ? 'booking.slot/v3'
    : 'bookings' in c
      ? 'booking.slot/v2'
      : 'booking.slot/v1';
  return ns(slotId) + ':revision.bs_' + digest([domain, slotId, c]);
}
export function slotTasksRevision(
  slotId: string,
  c: z.infer<typeof slotTasksChoices>,
) {
  return (
    ns(slotId) + ':revision.bt_' + digest(['booking.slotTasks/v1', slotId, c])
  );
}
/** §3.2.1: the owner's bookings read, shared by every role and exact set. */
export function ownerBookingsIds(ownerEntity: string) {
  const at = (kind: string) =>
    ns(ownerEntity) + ':' + kind + '.' + bookingStem(ownerEntity) + '_bookings';
  return {
    queryId: at('query'),
    permissionId: at('permission'),
    metricId: at('metric'),
  };
}
const PAGE_TASKS = ['hold', 'confirm', 'cancel', 'start', 'return'] as const;
type PageTask = (typeof PAGE_TASKS)[number];
/** The Task IDs follow the recorded operation IDs, so replay never re-derives. */
export function bookingTaskIds(operationIds: Record<Verb, string>): TaskIds {
  const task = (verb: Verb) =>
    operationIds[verb].replace(':operation.', ':action.');
  return {
    hold: task('hold'),
    book: null,
    confirm: task('confirm'),
    cancel: task('cancel'),
  };
}
/** Slice 2: the Task IDs of a v3 role; Start and Return only when tracked. */
export function bookingTaskIdsV3(
  operationIds: SlotChoicesV3['operationIds'],
): TaskIdsV3 {
  const task = (opId: string | undefined) =>
    opId === undefined ? null : opId.replace(':operation.', ':action.');
  return {
    ...bookingTaskIds(operationIds),
    start: task(operationIds.start),
    return: task(operationIds.return),
  };
}
/** The Customize-built record page of a tenant type (the Generate precedent). */
function ownerRecordPage(source: Catalog, ownerEntity: string) {
  const local = (ownerEntity.split(':')[1] ?? '').split('.').slice(1).join('.');
  return (source.surfaces ?? []).find(
    (s) =>
      s.surfaceId === ns(ownerEntity) + ':surface.' + local + '_detail' &&
      s.surfaceRole === 'record' &&
      active(s),
  );
}

const isClass = (source: Catalog, entityId: string) =>
  (source.operations ?? []).some(
    (op) =>
      active(op) &&
      (op.booking as Row | undefined)?.kind === 'class' &&
      (op.booking as Row).resourceEntity === entityId,
  );
const unitBindings = (source: Catalog, resourceEntity: string) =>
  (source.operations ?? []).flatMap((op) => {
    const b = op.booking as Row | undefined;
    return active(op) &&
      b?.kind === 'unit' &&
      b.bindingVersion === 'booking.commitment/v1' &&
      b.resourceEntity === resourceEntity
      ? [b]
      : [];
  });

/**
 * Record types that can be booked by named record: a plain Q0 get with an
 * active read, not a booking class. `declared` is read from an existing slot.
 */
export function bookableResourceTargets(source: Catalog) {
  return bookingClassTargets(source)
    .filter((o) => !isClass(source, o.entityId))
    .map((o) => {
      const held = unitBindings(source, o.entityId)[0];
      return {
        entityId: o.entityId,
        label: o.label,
        reads: o.reads,
        ...(held && {
          declared: {
            declarationRevision: String(held.declarationRevision),
            readPermission: String(held.resourceReadPermission),
            holdSeconds: Number(held.holdSeconds),
          },
        }),
      };
    });
}
export type BookableResourceTarget = ReturnType<
  typeof bookableResourceTargets
>[number];

/** Record types that can own a booking: company-owned, with a get and an edit permission. */
export function bookingOwnerTargets(source: Catalog) {
  return bookingClassTargets(source)
    .filter(
      (o) =>
        o.writes.length > 0 &&
        source.entities.some(
          (e) =>
            e.entityId === o.entityId && e.companyOwnership === 'entityOwned',
        ),
    )
    .map((o) => ({
      ...o,
      recordPage: ownerRecordPage(source, o.entityId) !== undefined,
    }));
}
export type BookingOwnerTarget = ReturnType<typeof bookingOwnerTargets>[number];

function oneRead(
  offer: { reads: readonly { queryId: string; readPermission: string }[] },
  queryId: string | undefined,
  entityId: string,
) {
  const matches = offer.reads.filter((r) => !queryId || r.queryId === queryId);
  if (matches.length !== 1)
    throw new Error('Choose one offered detail query for ' + entityId);
  return matches[0]!;
}

export function draftBookableResource(
  offers: readonly BookableResourceTarget[],
  input: unknown,
): ResourcePatch {
  const { bookableResource: d } = BookableResourceDraft.parse(input);
  const offer = offers.find((o) => o.entityId === d.entityId);
  if (!offer)
    throw new Error('Choose a record type offered as bookable: ' + d.entityId);
  const read = oneRead(offer, d.queryId, d.entityId);
  const c = resourceChoices.parse({
    resource: { entityId: d.entityId, ...read },
    availability: availabilityIds(d.entityId),
    kind: 'unit',
    unit: 'each',
    scale: 0,
    holdSeconds: d.holdSeconds ?? DEFAULT_BOOKING_HOLD_SECONDS,
  });
  return {
    kind: 'declareBookableResource',
    resourceEntity: d.entityId,
    declarationRevision: resourceRevision(c),
    choices: c,
  };
}

/**
 * `prior` is the change set's members drafted before this one: a resource
 * declared there is used as is. Otherwise the resource's existing slot names
 * its declaration, or the default declaration is derived from the offer.
 */
export function draftBookingSlot(
  resources: readonly BookableResourceTarget[],
  owners: readonly BookingOwnerTarget[],
  input: unknown,
  prior: readonly unknown[] = [],
): SlotPatch {
  const { bookingSlot: d } = BookingSlotDraft.parse(input);
  const owner = owners.find((o) => o.entityId === d.ownerEntityId);
  if (!owner)
    throw new Error(
      'Choose a company-owned record type with an edit permission as the owner: ' +
        d.ownerEntityId,
    );
  const read = oneRead(owner, d.ownerQueryId, d.ownerEntityId);
  const writes = owner.writes.filter(
    (p) => !d.writePermission || p === d.writePermission,
  );
  if (writes.length !== 1)
    throw new Error(
      'Choose one offered update permission for ' + d.ownerEntityId,
    );
  const sameSet = prior
    .map((p) => BookableResourcePatch.safeParse(p))
    .flatMap((p) => (p.success ? [p.data] : []))
    .findLast((p) => p.resourceEntity === d.resourceEntityId && p.choices);
  const offer = resources.find((o) => o.entityId === d.resourceEntityId);
  let resource:
    { declarationRevision: string; readPermission: string } | undefined;
  if (sameSet?.choices)
    resource = {
      declarationRevision: sameSet.declarationRevision,
      readPermission: sameSet.choices.resource.readPermission,
    };
  else if (offer?.declared) resource = offer.declared;
  else if (offer) {
    const assumed = draftBookableResource(resources, {
      kind: 'declareBookableResource',
      bookableResource: { action: 'declare', entityId: offer.entityId },
    });
    resource = {
      declarationRevision: assumed.declarationRevision,
      readPermission: assumed.choices!.resource.readPermission,
    };
  }
  if (!resource)
    throw new Error(
      'Declare the resource bookable first: ' + d.resourceEntityId,
    );
  // Slice 2: every drafted role is `booking.slot/v3`; tracked adds Start,
  // Return and the owner's steward permission (§3.2).
  const fulfilment = d.fulfilment ?? 'scheduled';
  if (fulfilment === 'scheduled' && (d.maxBackdateDays ?? 0) > 0)
    throw new Error(
      'Late recording applies only to a role that tracks hand-over and return; a scheduled role has nothing to record late. Leave maxBackdateDays out, or make the role tracked.',
    );
  const { slotId, operationIds } = bookingSlotIdsV3(
    d.ownerEntityId,
    d.role,
    fulfilment,
  );
  const c = slotChoicesV3.parse({
    owner: { entityId: d.ownerEntityId, ...read, writePermission: writes[0] },
    resource: {
      entityId: d.resourceEntityId,
      declarationRevision: resource.declarationRevision,
      readPermission: resource.readPermission,
    },
    role: d.role,
    roleLabel: d.roleLabel,
    fulfilment,
    maxBackdateDays: d.maxBackdateDays ?? 0,
    operationIds,
    steward:
      fulfilment === 'tracked'
        ? {
            permissionId: stewardPermissionId(d.ownerEntityId),
            maxCorrectionAgeDays: DEFAULT_CORRECTION_AGE_DAYS,
          }
        : null,
    // BOOKING-SLOT-UI §3.1: the Tasks on a Customize-built page, and the read.
    taskIds: owner.recordPage ? bookingTaskIdsV3(operationIds) : null,
    bookings: {
      queryId: ownerBookingsIds(d.ownerEntityId).queryId,
      permissionId: ownerBookingsIds(d.ownerEntityId).permissionId,
    },
  });
  return {
    kind: 'declareBookingSlot',
    slotId,
    slotRevision: slotRevision(slotId, c),
    choices: c,
  };
}

/** A resource retirement matches only the immediately preceding declaration. */
export function retiredBookableResources(chain: readonly CustomizationPatch[]) {
  const latest = new Map<string, ResourcePatch>();
  const retired = new Set<ResourcePatch>();
  for (const change of chain)
    for (const p of change.kind === 'changeSet' ? change.patches : [change]) {
      if (p.kind !== 'declareBookableResource') continue;
      const previous = latest.get(p.resourceEntity);
      if (
        !p.choices &&
        previous?.choices &&
        previous.declarationRevision === p.declarationRevision
      )
        retired.add(previous);
      latest.set(p.resourceEntity, p);
    }
  return retired;
}

export const BOOKING_SLOT_REFUSALS = {
  resourceRevision:
    'This change was drafted against an older version of {X}; draft it again.',
  resourceDeclared: '{X} is already bookable.',
  resourceNotOffered:
    '{X} cannot be made bookable because it has no record page everyone allowed to see it can read.',
  resourcePair: 'Use the record page and read permission offered for {X}.',
  resourceIsClass:
    '{X} is booked by class; a type is booked either by class or by named record, not both.',
  resourceTaken:
    '{X} already has an availability list this change did not create.',
  capability:
    'This app already declares booking in a way this change cannot reuse.',
  resourceInUse: 'Retire every role that books {X} first.',
  slotRevision:
    'This change was drafted against an older version of this role; draft it again.',
  slotDeclared: '{Owner} already books a “{role}”; choose a new role name.',
  slotIds:
    'The task names for this role do not match its role name; draft it again.',
  ownerNotOffered:
    '{Owner} cannot book: it needs a record page and an edit permission.',
  ownerShared:
    '{Owner} must belong to one company to book resources; types shared by every company cannot.',
  resourceUndeclared: 'Make {Resource} bookable first.',
  resourceMismatch:
    '{Resource} is already bookable, but this role does not match how it was made bookable.',
  selfBooking: 'A record type cannot book itself.',
  availabilityChanged:
    "{Resource}'s availability list was changed outside this member.",
  bookingsTaken:
    '{Owner} already has a bookings list this change did not create.',
  bookingsChanged: "{Owner}'s bookings list was changed outside this member.",
  taskIds:
    'The booking buttons for this role do not match its page; draft it again.',
  stewardMismatch:
    'Hand-over and return need their own permission; a scheduled role has none.',
  stewardTaken:
    '{Owner} already has a hand-over permission this change did not create.',
  stewardChanged:
    "{Owner}'s hand-over permission was changed outside this member.",
  pageFull:
    'The {Owner} page already shows {count} actions; this role needs {more} more.',
  resourceNoList:
    '{Resource} has no list to choose a unit from; it needs a list and a name field.',
  slotUnknown: 'This role is not declared; declare it first.',
  slotTasksRevision:
    'This change was drafted against an older version of this role; draft it again.',
  tasksPresent: 'The {Owner} page already has every booking button for {role}.',
  slotStock: '{sentence}',
  slotPeriod: '{sentence}',
  slotExchange: '{sentence}',
  slotDates: '{sentence}',
  slotCorrections: '{sentence}',
  slotLate: '{sentence}',
  slotLosses: '{sentence}',
  slotPause: '{sentence}',
  slotStop: '{sentence}',
  slotKind: '{sentence}',
  slotMoments: '{sentence}',
  slotMaking: '{sentence}',
  ownerNoPage:
    'The {Owner} page is built in, so it gets no booking buttons; the assistant can still book.',
} as const;
export type BookingSlotRefusal = keyof typeof BOOKING_SLOT_REFUSALS;
export interface BookingSlotProblem {
  readonly cause: BookingSlotRefusal;
  readonly subject: string;
  readonly words?: Readonly<Record<string, string>>;
}
/** The plain sentence with the blocking ID appended (§4). */
export function bookingSlotMessage(problem: BookingSlotProblem): string {
  let text: string = BOOKING_SLOT_REFUSALS[problem.cause];
  for (const [key, value] of Object.entries(problem.words ?? {}))
    text = text.replaceAll('{' + key + '}', value);
  return text + ' (' + problem.subject + ')';
}

const labelOf = (source: Catalog, entityId: string) =>
  String(
    source.entities.find((e) => e.entityId === entityId)?.label ?? entityId,
  );

function takenAvailability(source: Catalog, c: ResourceChoices) {
  return (
    (source.permissions ?? []).some(
      (p) => p.permissionId === c.availability.permissionId,
    ) || source.queries.some((q) => q.queryId === c.availability.queryId)
  );
}

export function applyBookableResource(
  authored: Row,
  patch: ResourcePatch,
  previous: readonly SingleCustomizationPatch[],
  retired: boolean,
): BookingSlotProblem | null {
  const source = authored as unknown as Catalog;
  const { resourceEntity, choices: c, declarationRevision } = patch;
  const X = { X: labelOf(source, resourceEntity) };
  const prior = previous.findLast(
    (p): p is ResourcePatch =>
      p.kind === patch.kind && p.resourceEntity === resourceEntity,
  );
  if (!c) {
    if (!prior?.choices || prior.declarationRevision !== declarationRevision)
      return {
        cause: 'resourceRevision',
        subject: declarationRevision,
        words: X,
      };
    const slot = previous.find(
      (p): p is SlotPatch =>
        p.kind === 'declareBookingSlot' &&
        p.choices.resource.entityId === resourceEntity,
    );
    return slot
      ? { cause: 'resourceInUse', subject: slot.slotId, words: X }
      : null;
  }
  if (prior?.choices)
    return { cause: 'resourceDeclared', subject: resourceEntity, words: X };
  if (
    resourceRevision(c) !== declarationRevision ||
    canonicalize(c.availability) !==
      canonicalize(availabilityIds(resourceEntity))
  )
    return {
      cause: 'resourceRevision',
      subject: declarationRevision,
      words: X,
    };
  if (c.resource.entityId !== resourceEntity)
    return { cause: 'resourcePair', subject: c.resource.entityId, words: X };
  if (retired) return null;
  const offer = bookingClassTargets(source).find(
    (o) => o.entityId === resourceEntity,
  );
  if (!offer)
    return { cause: 'resourceNotOffered', subject: resourceEntity, words: X };
  if (
    !offer.reads.some(
      (r) =>
        r.queryId === c.resource.queryId &&
        r.readPermission === c.resource.readPermission,
    )
  )
    return { cause: 'resourcePair', subject: c.resource.queryId, words: X };
  if (isClass(source, resourceEntity))
    return { cause: 'resourceIsClass', subject: resourceEntity, words: X };
  if (takenAvailability(source, c))
    return {
      cause: 'resourceTaken',
      subject: c.availability.queryId,
      words: X,
    };
  return null;
}

function mintedAvailability(source: Catalog, r: ResourceChoices) {
  const read = (source.permissions ?? []).find(
    (p) => active(p) && p.permissionId === r.resource.readPermission,
  );
  const detail = source.queries.find(
    (q) => active(q) && q.queryId === r.resource.queryId,
  );
  if (!read || !detail) return null;
  // Its own label, so a grant screen never shows two "Equipment read" rows.
  const permission = {
    ...read,
    permissionId: r.availability.permissionId,
    label: 'See ' + labelOf(source, r.resource.entityId) + ' availability',
  };
  const query = {
    ...detail,
    tier: 'q2',
    queryId: r.availability.queryId,
    permission: ref('permissionReference', r.availability.permissionId),
    selections: ((detail.selections as Row[] | undefined) ?? []).map(
      (s, i) => ({
        ...s,
        selectionId: bookingAvailabilitySelectionId(r.resource.entityId, i),
      }),
    ),
    readModel: {
      capability: ref('capabilityReference', BOOKING_AVAILABILITY_CAPABILITY),
      binding: BOOKING_AVAILABILITY_BINDING,
      queries: { resource: ref('queryReference', r.resource.queryId) },
      resultFields: { availability: r.availability.metricId },
    },
  };
  return { permission, query };
}

type Minted = { readonly permission: Row; readonly query: Row };
/** The stored availability rows still grant read on the resource and serve
 * the availability read model under that permission. */
function availabilityIntact(
  permission: Row | undefined,
  query: Row | undefined,
  minted: Minted,
): boolean {
  const same = (a: unknown, b: unknown) =>
    canonicalize(a ?? null) === canonicalize(b ?? null);
  return (
    !!permission &&
    !!query &&
    active(permission) &&
    active(query) &&
    permission.permissionId === minted.permission.permissionId &&
    permission.action === 'read' &&
    same(permission.resource, minted.permission.resource) &&
    query.queryId === minted.query.queryId &&
    query.tier === 'q2' &&
    same(query.sourceEntity, minted.query.sourceEntity) &&
    query.queryType === minted.query.queryType &&
    same(query.legalEntityScope, minted.query.legalEntityScope) &&
    same(query.parameters, minted.query.parameters) &&
    same(query.permission, minted.query.permission) &&
    same(query.readModel, minted.query.readModel)
  );
}

const CAPABILITIES = [
  [BOOKING_CAPABILITY, 'appendFact'],
  [BOOKING_AVAILABILITY_CAPABILITY, 'read'],
] as const;

export function applyBookingSlot(
  authored: Row,
  patch: SlotPatch,
  previous: readonly SingleCustomizationPatch[],
): BookingSlotProblem | null {
  const source = authored as unknown as Catalog;
  const { slotId, choices: c } = patch;
  const owner = c.owner.entityId,
    resourceEntity = c.resource.entityId;
  const words = {
    Owner: labelOf(source, owner),
    Resource: labelOf(source, resourceEntity),
    X: labelOf(source, resourceEntity),
    role: c.roleLabel,
  };
  if (
    previous.some(
      (p) => p.kind === 'declareBookingSlot' && p.slotId === patch.slotId,
    )
  )
    return { cause: 'slotDeclared', subject: slotId, words };
  if (slotRevision(slotId, c) !== patch.slotRevision)
    return { cause: 'slotRevision', subject: patch.slotRevision, words };
  const derived = isV3(c)
    ? bookingSlotIdsV3(owner, c.role, c.fulfilment)
    : bookingSlotIds(owner, c.role);
  if (
    derived.slotId !== slotId ||
    canonicalize(derived.operationIds) !== canonicalize(c.operationIds)
  )
    return { cause: 'slotIds', subject: slotId, words };
  // §4 slice 2: a tracked role needs the steward permission; a scheduled has none.
  if (isV3(c) && (c.fulfilment === 'tracked') !== (c.steward !== null))
    return { cause: 'stewardMismatch', subject: slotId, words };
  if (
    isV3(c) &&
    c.steward &&
    c.steward.permissionId !== stewardPermissionId(owner)
  )
    return { cause: 'slotIds', subject: c.steward.permissionId, words };
  if (owner === resourceEntity)
    return { cause: 'selfBooking', subject: owner, words };
  const declared = previous.findLast(
    (p): p is ResourcePatch =>
      p.kind === 'declareBookableResource' &&
      p.resourceEntity === resourceEntity,
  );
  const r = declared?.choices;
  if (!r)
    return {
      cause: 'resourceUndeclared',
      subject: c.resource.declarationRevision,
      words,
    };
  // Review NOTE 13: a resource made bookable in an earlier change with another
  // hold time and no role yet is bookable; the drafter, which reads only the
  // catalog, assumed the default declaration (chain-aware drafting is owed).
  if (
    declared.declarationRevision !== c.resource.declarationRevision ||
    r.resource.readPermission !== c.resource.readPermission
  )
    return {
      cause: 'resourceMismatch',
      subject: c.resource.declarationRevision,
      words,
    };
  const offers = bookingClassTargets(source);
  const ownerOffer = offers.find((o) => o.entityId === owner);
  if (
    !ownerOffer?.reads.some(
      (q) =>
        q.queryId === c.owner.queryId &&
        q.readPermission === c.owner.readPermission,
    ) ||
    !ownerOffer.writes.includes(c.owner.writePermission)
  )
    return {
      cause: 'ownerNotOffered',
      subject: ownerOffer ? c.owner.writePermission : owner,
      words,
    };
  if (
    !source.entities.some(
      (e) => e.entityId === owner && e.companyOwnership === 'entityOwned',
    )
  )
    return { cause: 'ownerShared', subject: owner, words };
  if (
    !offers
      .find((o) => o.entityId === resourceEntity)
      ?.reads.some(
        (q) =>
          q.queryId === r.resource.queryId &&
          q.readPermission === r.resource.readPermission,
      )
  )
    return {
      cause: 'resourceNotOffered',
      subject: r.resource.readPermission,
      words,
    };
  if (isClass(source, resourceEntity))
    return { cause: 'resourceIsClass', subject: resourceEntity, words };

  const minted = mintedAvailability(source, r)!;
  const permissions = authored.permissions as Row[];
  const queries = authored.queries as Row[];
  const first = !previous.some(
    (p) =>
      p.kind === 'declareBookingSlot' &&
      p.choices.resource.entityId === resourceEntity,
  );
  if (first) {
    if (takenAvailability(source, r))
      return {
        cause: 'resourceTaken',
        subject: r.availability.queryId,
        words,
      };
    const requirements = authored.capabilityRequirements as Row[];
    for (const [capabilityId, effect] of CAPABILITIES) {
      const existing = requirements.find(
        (row) => row.capabilityId === capabilityId,
      );
      if (
        existing &&
        (!active(existing) ||
          existing.capabilityVersion !== 1 ||
          existing.supportStatus !== 'supported' ||
          !(existing.declaredEffects as string[]).includes(effect))
      )
        return { cause: 'capability', subject: capabilityId, words };
    }
    for (const [capabilityId, effect] of CAPABILITIES)
      if (!requirements.some((row) => row.capabilityId === capabilityId))
        requirements.push({
          kind: 'capabilityRequirement',
          schemaVersion: 'v6',
          capabilityId,
          capabilityVersion: 1,
          supportStatus: 'supported',
          declaredEffects: [effect],
          requiredProjections: ['operation', 'policy', 'query', 'storage'],
        });
    permissions.push(minted.permission);
    queries.push(minted.query);
  } else {
    const permission = permissions.find(
      (p) => p.permissionId === r.availability.permissionId,
    );
    const query = queries.find((q) => q.queryId === r.availability.queryId);
    // By what matters, not byte equality: a field added to the resource since
    // the first role grows its detail query, never this list (review DEFECT 1).
    if (!availabilityIntact(permission, query, minted))
      return {
        cause: 'availabilityChanged',
        subject: r.availability.queryId,
        words,
      };
  }
  const operations = authored.operations as Row[];
  const written = slotVerbs(c);
  for (const verb of written)
    if (operations.some((op) => op.operationId === operationOf(c, verb)))
      return { cause: 'slotDeclared', subject: operationOf(c, verb), words };
  if (isV3(c) && c.steward) {
    const problem = stewardPermission(authored, previous, c, words);
    if (problem) return problem;
  }
  const module = source.entities.find((e) => e.entityId === owner)!.module;
  for (const verb of written) {
    const fulfilment = FULFILMENT_VERBS.includes(verb);
    operations.push({
      kind: 'operationDefinition',
      schemaVersion: 'v6',
      tier: 'o1',
      operationId: operationOf(c, verb),
      label: VERB_LABEL[verb] + ' ' + c.roleLabel,
      module,
      permission: ref('permissionReference', c.owner.writePermission),
      readBack: ref('queryReference', c.owner.queryId),
      // Owner ruling: a person confirms every booking change but a Hold,
      // including each hand-over and return.
      confirmation: verb === 'hold' ? 'none' : 'humanRequired',
      effect: {
        kind: 'registeredCapabilityEffect',
        schemaVersion: 'v6',
        capability: ref('capabilityReference', BOOKING_CAPABILITY),
      },
      booking: {
        bindingVersion: fulfilment
          ? 'booking.fulfilment/v1'
          : 'booking.commitment/v1',
        operation: verb,
        slotId,
        slotRevision: patch.slotRevision,
        declarationRevision: c.resource.declarationRevision,
        ownerEntity: owner,
        resourceEntity,
        ownerReadPermission: c.owner.readPermission,
        resourceReadPermission: c.resource.readPermission,
        kind: 'unit',
        fulfilmentMode: c.fulfilment,
        holdSeconds: r.holdSeconds,
        maxBackdateDays: c.maxBackdateDays,
        unit: 'each',
        scale: 0,
        ...(fulfilment &&
          isV3(c) &&
          c.steward && {
            stewardPermission: c.steward.permissionId,
            maxCorrectionAgeDays: c.steward.maxCorrectionAgeDays,
          }),
      },
    });
  }
  if (!('bookings' in c)) return null;
  // BOOKING-SLOT-UI §3.1: the owner's bookings read, then the role's Tasks.
  const ids = ownerBookingsIds(owner);
  const page = ownerRecordPage(source, owner);
  if (
    c.bookings.queryId !== ids.queryId ||
    c.bookings.permissionId !== ids.permissionId ||
    (c.taskIds !== null &&
      canonicalize(c.taskIds) !==
        canonicalize(
          isV3(c)
            ? bookingTaskIdsV3(c.operationIds)
            : bookingTaskIds(c.operationIds),
        )) ||
    (c.taskIds === null) !== (page === undefined)
  )
    return { cause: 'taskIds', subject: slotId, words };
  const read = ownerBookingsRead(authored, previous, c.owner, words);
  if (read) return read;
  return c.taskIds
    ? writeBookingTasks(authored, page!, c, slotId, c.taskIds, words)
    : null;
}

/**
 * §3.2, §7: the first tracked role on an owner mints `<own>_booking_steward`
 * (action `transition` on the owner, a copy of the owner's edit permission
 * with its action changed); a later tracked role verifies it by meaning.
 * Start and Return run under the owner's edit permission; the steward is the
 * distinct permission the binding names for later corrections.
 */
function stewardPermission(
  authored: Row,
  previous: readonly SingleCustomizationPatch[],
  c: SlotChoicesV3,
  words: Readonly<Record<string, string>>,
): BookingSlotProblem | null {
  const owner = c.owner.entityId;
  const stewardId = c.steward!.permissionId;
  const permissions = authored.permissions as Row[];
  const write = permissions.find(
    (p) => active(p) && p.permissionId === c.owner.writePermission,
  );
  if (!write)
    return {
      cause: 'ownerNotOffered',
      subject: c.owner.writePermission,
      words,
    };
  const first = !slotPatches(previous).some(
    (p) =>
      p.choices.owner.entityId === owner &&
      isV3(p.choices) &&
      p.choices.steward !== null,
  );
  const existing = permissions.find((p) => p.permissionId === stewardId);
  if (first) {
    if (existing) return { cause: 'stewardTaken', subject: stewardId, words };
    permissions.push({
      ...write,
      permissionId: stewardId,
      action: 'transition',
      label: 'Correct ' + words.Owner + ' hand-overs and returns',
    });
    return null;
  }
  const same = (a: unknown, b: unknown) =>
    canonicalize(a ?? null) === canonicalize(b ?? null);
  return existing &&
    active(existing) &&
    existing.action === 'transition' &&
    same(existing.resource, write.resource)
    ? null
    : { cause: 'stewardChanged', subject: stewardId, words };
}

/** The slot patches in force, including one this change set already applied. */
const slotPatches = (previous: readonly SingleCustomizationPatch[]) =>
  previous.filter((p): p is SlotPatch => p.kind === 'declareBookingSlot');

function mintedBookings(source: Catalog, owner: SlotChoices['owner']) {
  const read = (source.permissions ?? []).find(
    (p) => active(p) && p.permissionId === owner.readPermission,
  );
  const detail = source.queries.find(
    (q) => active(q) && q.queryId === owner.queryId,
  );
  if (!read || !detail) return null;
  const ids = ownerBookingsIds(owner.entityId);
  const permission = {
    ...read,
    permissionId: ids.permissionId,
    label: 'See ' + labelOf(source, owner.entityId) + ' bookings',
  };
  const query = {
    ...detail,
    tier: 'q2',
    queryId: ids.queryId,
    permission: ref('permissionReference', ids.permissionId),
    selections: ((detail.selections as Row[] | undefined) ?? []).map(
      (sel, i) => ({
        ...sel,
        selectionId:
          ns(owner.entityId) +
          ':selection.' +
          bookingStem(owner.entityId) +
          '_bookings_' +
          String(i),
      }),
    ),
    readModel: {
      capability: ref('capabilityReference', BOOKING_USAGE_CAPABILITY),
      binding: BOOKING_USAGE_BINDING,
      queries: { owner: ref('queryReference', owner.queryId) },
      resultFields: { usage: ids.metricId },
    },
  };
  return { permission, query };
}

/**
 * The first role on an owner mints `<own>_bookings`; a later one verifies it by
 * meaning (BOOKING-SLOT-1 NOTE 2: permission id, action, resource; query id,
 * tier, permission reference, read model, source entity, query type, company
 * scope and its parameters), never by bytes.
 */
function ownerBookingsRead(
  authored: Row,
  previous: readonly SingleCustomizationPatch[],
  owner: SlotChoices['owner'],
  words: Readonly<Record<string, string>>,
): BookingSlotProblem | null {
  const source = authored as unknown as Catalog;
  const ids = ownerBookingsIds(owner.entityId);
  const minted = mintedBookings(source, owner);
  if (!minted)
    return { cause: 'ownerNotOffered', subject: owner.readPermission, words };
  const permissions = authored.permissions as Row[];
  const queries = authored.queries as Row[];
  const first =
    !slotPatches(previous).some(
      (p) =>
        p.choices.owner.entityId === owner.entityId && 'bookings' in p.choices,
    ) &&
    !previous.some(
      (p) =>
        p.kind === 'addBookingSlotTasks' &&
        'bookings' in p.choices &&
        slotPatches(previous).some(
          (slot) =>
            slot.slotId === p.slotId &&
            slot.choices.owner.entityId === owner.entityId,
        ),
    );
  if (first) {
    if (
      permissions.some((p) => p.permissionId === ids.permissionId) ||
      queries.some((q) => q.queryId === ids.queryId)
    )
      return { cause: 'bookingsTaken', subject: ids.queryId, words };
    const requirements = authored.capabilityRequirements as Row[];
    const existing = requirements.find(
      (row) => row.capabilityId === BOOKING_USAGE_CAPABILITY,
    );
    if (
      existing &&
      (!active(existing) ||
        existing.capabilityVersion !== 1 ||
        existing.supportStatus !== 'supported' ||
        !(existing.declaredEffects as string[]).includes('read'))
    )
      return { cause: 'capability', subject: BOOKING_USAGE_CAPABILITY, words };
    if (!existing)
      requirements.push({
        kind: 'capabilityRequirement',
        schemaVersion: 'v6',
        capabilityId: BOOKING_USAGE_CAPABILITY,
        capabilityVersion: 1,
        supportStatus: 'supported',
        declaredEffects: ['read'],
        requiredProjections: ['operation', 'policy', 'query', 'storage'],
      });
    permissions.push(minted.permission);
    queries.push(minted.query);
    return null;
  }
  return availabilityIntact(
    permissions.find((p) => p.permissionId === ids.permissionId),
    queries.find((q) => q.queryId === ids.queryId),
    minted,
  )
    ? null
    : { cause: 'bookingsChanged', subject: ids.queryId, words };
}

const binding = (path: string[], value: Row) => ({ path, value });
const fromRecord = (field: string) => ({ source: 'record', field });
const fromBooking = (slotId: string, field: string) => ({
  source: 'booking',
  slotId,
  field,
});
const stateIs = (slotId: string, operator: string, compare: string | null) => ({
  value: fromBooking(slotId, 'state'),
  operator,
  compare,
});

/**
 * BOOKING-SLOT-UI §3.1 table: Hold, Confirm and Cancel (Book is slice 2) on the
 * owner's record page, as bindRatePlan writes Generate's Task. Adds exactly the
 * Tasks the page lacks; refuses past the page's action limit.
 */
function writeBookingTasks(
  authored: Row,
  page: Row,
  c: SlotChoices,
  slotId: string,
  taskIds: TaskIds | TaskIdsV3,
  words: Readonly<Record<string, string>>,
): BookingSlotProblem | null {
  const owner = c.owner.entityId;
  const composition = recordComposition(authored, page, owner);
  const actions = composition.actions as Row[];
  // Slice 2: a tracked role's page also gets Hand over and Return.
  const ids = taskIds as Partial<Record<PageTask, string | null>>;
  const missing = PAGE_TASKS.filter(
    (verb) => ids[verb] && !actions.some((a) => a.actionId === ids[verb]),
  );
  if (!missing.length)
    return { cause: 'tasksPresent', subject: taskIds.hold, words };
  if (actions.length + missing.length > RECORD_ACTION_DISPLAY_LIMIT)
    return {
      cause: 'pageFull',
      subject: page.surfaceId as string,
      words: {
        ...words,
        count: String(actions.length),
        more: String(missing.length),
      },
    };
  const list = linkTarget(authored, c.resource.entityId);
  if (missing.includes('hold') && !list)
    return { cause: 'resourceNoList', subject: c.resource.entityId, words };
  const base = taskIds.hold.replace(/_hold$/u, '').replace(':action.', ':');
  const at = (kind: string, rest: string) =>
    base.replace(':', ':' + kind + '.') + '_' + rest;
  const record = [
    binding(['recordId'], fromRecord('recordId')),
    binding(['expectedRevision'], fromRecord('revision')),
  ];
  const step = (verb: PageTask, extra: Row[]) => ({
    stepId: at('step', verb),
    operation: ref('operationReference', operationOf(c, verb)),
    bindings: [...record, ...extra],
  });
  const pinned = [
    binding(['arguments', 'bookingId'], fromBooking(slotId, 'bookingId')),
    binding(['arguments', 'bookingRevision'], fromBooking(slotId, 'revision')),
  ];
  const tasks: Record<PageTask, () => Row> = {
    hold: () => ({
      actionId: taskIds.hold,
      label: 'Hold ' + c.roleLabel,
      description:
        'Hold one ' +
        words.Resource +
        ' for this ' +
        words.Owner +
        ' for the hours you choose.',
      conditions: [stateIs(slotId, 'equals', null)],
      inputs: [
        {
          inputId: at('input', 'hold_when'),
          label: 'When',
          orderKey: 1,
          type: 'interval',
          required: true,
        },
        {
          inputId: at('input', 'hold_resource'),
          label: 'Which ' + words.Resource,
          orderKey: 2,
          type: 'reference',
          required: true,
          query: ref('queryReference', list!.queryId),
          labelField: ref('fieldReference', list!.fieldId),
        },
      ],
      steps: [
        step('hold', [
          binding(['arguments', 'resourceId'], {
            source: 'input',
            inputId: at('input', 'hold_resource'),
          }),
          binding(['arguments', 'quantity'], { source: 'literal', value: '1' }),
          binding(['arguments', 'interval'], {
            source: 'input',
            inputId: at('input', 'hold_when'),
          }),
        ]),
      ],
    }),
    confirm: () => ({
      actionId: taskIds.confirm,
      label: 'Confirm ' + c.roleLabel,
      description:
        'Confirm the held ' + words.Resource + ' for this ' + words.Owner + '.',
      conditions: [stateIs(slotId, 'equals', 'hold')],
      inputs: [],
      steps: [step('confirm', pinned)],
    }),
    cancel: () => ({
      actionId: taskIds.cancel,
      label: 'Cancel ' + c.roleLabel,
      description:
        'Release the ' +
        words.Resource +
        ' booked for this ' +
        words.Owner +
        '.',
      conditions: [
        stateIs(slotId, 'notEquals', null),
        stateIs(slotId, 'notEquals', 'inUse'),
        stateIs(slotId, 'notEquals', 'group'),
      ],
      inputs: [
        {
          inputId: at('input', 'cancel_reason'),
          label: 'Reason',
          orderKey: 1,
          type: 'text',
          required: false,
          presentation: { kind: 'multiline' },
        },
      ],
      steps: [
        step('cancel', [
          ...pinned,
          binding(['arguments', 'reason'], {
            source: 'input',
            inputId: at('input', 'cancel_reason'),
          }),
        ]),
      ],
    }),
    // Slice 2: the hand-over and the return, each confirmed by a person, act
    // on the booking pinned at review, recorded as of now. A later time is
    // the operation's `effectiveAt`, bounded by the role's backdate days.
    start: () => fulfilmentTask('start', 'confirmed'),
    return: () => fulfilmentTask('return', 'inUse'),
  };
  function fulfilmentTask(verb: 'start' | 'return', state: string): Row {
    return {
      actionId: ids[verb]!,
      label: VERB_LABEL[verb] + ' ' + c.roleLabel,
      description:
        verb === 'start'
          ? 'Record that the ' +
            words.Resource +
            ' booked for this ' +
            words.Owner +
            ' was handed over.'
          : 'Record that the ' +
            words.Resource +
            ' handed over for this ' +
            words.Owner +
            ' came back.',
      conditions: [stateIs(slotId, 'equals', state)],
      inputs: [
        {
          inputId: at('input', verb + '_reason'),
          label: 'Note',
          orderKey: 1,
          type: 'text',
          required: false,
          presentation: { kind: 'multiline' },
        },
      ],
      steps: [
        step(verb, [
          ...pinned,
          binding(['arguments', 'reason'], {
            source: 'input',
            inputId: at('input', verb + '_reason'),
          }),
        ]),
      ],
    };
  }
  for (const verb of missing)
    actions.push({ ...tasks[verb](), orderKey: nextOrder(actions) });
  return null;
}

/** BOOKING-SLOT-UI §3.1: one rule. Accepts a role lacking at least one Task,
 * adds exactly the missing ones, refuses a role that already has them all. */
export function applyBookingSlotTasks(
  authored: Row,
  patch: SlotTasksPatch,
  previous: readonly SingleCustomizationPatch[],
): BookingSlotProblem | null {
  const source = authored as unknown as Catalog;
  const slot = slotPatches(previous).findLast((p) => p.slotId === patch.slotId);
  if (!slot) return { cause: 'slotUnknown', subject: patch.slotId };
  const c = slot.choices;
  const words = {
    Owner: labelOf(source, c.owner.entityId),
    Resource: labelOf(source, c.resource.entityId),
    X: labelOf(source, c.resource.entityId),
    role: c.roleLabel,
  };
  if ('stock' in patch.choices) {
    if (slotStockRevision(patch.slotId, patch.choices) !== patch.revision)
      return { cause: 'slotTasksRevision', subject: patch.revision, words };
    const problem = applySlotStock(
      authored,
      patch.slotId,
      patch.choices,
      c.roleLabel,
    );
    return problem
      ? {
          cause: 'slotStock',
          subject: problem.subject,
          words: { sentence: problem.sentence },
        }
      : null;
  }
  if ('period' in patch.choices) {
    if (slotPeriodRevision(patch.slotId, patch.choices) !== patch.revision)
      return { cause: 'slotTasksRevision', subject: patch.revision, words };
    const problem = applySlotPeriod(authored, patch.slotId, patch.choices);
    return problem
      ? {
          cause: 'slotPeriod',
          subject: problem.subject,
          words: { sentence: problem.sentence },
        }
      : null;
  }
  if ('exchange' in patch.choices) {
    if (slotExchangeRevision(patch.slotId, patch.choices) !== patch.revision)
      return { cause: 'slotTasksRevision', subject: patch.revision, words };
    const problem = applySlotExchange(
      authored,
      patch.slotId,
      patch.choices,
      c.roleLabel,
    );
    return problem
      ? {
          cause: 'slotExchange',
          subject: problem.subject,
          words: { sentence: problem.sentence },
        }
      : null;
  }
  if ('dates' in patch.choices) {
    if (slotDatesRevision(patch.slotId, patch.choices) !== patch.revision)
      return { cause: 'slotTasksRevision', subject: patch.revision, words };
    const problem =
      !patch.choices.dates && lateNeedsDates(authored, patch.slotId)
        ? {
            sentence: SLOT_LATE_SENTENCES.needed(c.roleLabel),
            subject: patch.slotId,
          }
        : applySlotDates(authored, patch.slotId, patch.choices);
    return problem
      ? {
          cause: 'slotDates',
          subject: problem.subject,
          words: { sentence: problem.sentence },
        }
      : null;
  }
  if ('late' in patch.choices) {
    if (slotLateRevision(patch.slotId, patch.choices) !== patch.revision)
      return { cause: 'slotTasksRevision', subject: patch.revision, words };
    const problem = applySlotLate(authored, patch.slotId, patch.choices);
    return problem
      ? {
          cause: 'slotLate',
          subject: problem.subject,
          words: { sentence: problem.sentence },
        }
      : null;
  }
  if ('corrections' in patch.choices) {
    if (slotCorrectionsRevision(patch.slotId, patch.choices) !== patch.revision)
      return { cause: 'slotTasksRevision', subject: patch.revision, words };
    const problem = applySlotCorrections(
      authored,
      patch.slotId,
      patch.choices,
      c.roleLabel,
    );
    return problem
      ? {
          cause: 'slotCorrections',
          subject: problem.subject,
          words: { sentence: problem.sentence },
        }
      : null;
  }
  if ('losses' in patch.choices) {
    if (slotLossesRevision(patch.slotId, patch.choices) !== patch.revision)
      return { cause: 'slotTasksRevision', subject: patch.revision, words };
    const problem = applySlotLosses(
      authored,
      patch.slotId,
      patch.choices,
      c.roleLabel,
    );
    return problem
      ? {
          cause: 'slotLosses',
          subject: problem.subject,
          words: { sentence: problem.sentence },
        }
      : null;
  }
  if ('downTime' in patch.choices) {
    if (slotPauseRevision(patch.slotId, patch.choices) !== patch.revision)
      return { cause: 'slotTasksRevision', subject: patch.revision, words };
    const problem = applySlotPause(
      authored,
      patch.slotId,
      patch.choices,
      c.roleLabel,
    );
    return problem
      ? {
          cause: 'slotPause',
          subject: problem.subject,
          words: { sentence: problem.sentence },
        }
      : null;
  }
  if ('chargeStop' in patch.choices) {
    if (slotStopRevision(patch.slotId, patch.choices) !== patch.revision)
      return { cause: 'slotTasksRevision', subject: patch.revision, words };
    const problem = applySlotStop(
      authored,
      patch.slotId,
      patch.choices,
      c.roleLabel,
    );
    return problem
      ? {
          cause: 'slotStop',
          subject: problem.subject,
          words: { sentence: problem.sentence },
        }
      : null;
  }
  if ('byKind' in patch.choices) {
    if (slotKindRevision(patch.slotId, patch.choices) !== patch.revision)
      return { cause: 'slotTasksRevision', subject: patch.revision, words };
    const problem = applySlotKind(
      authored,
      patch.slotId,
      patch.choices,
      c.roleLabel,
    );
    return problem
      ? {
          cause: 'slotKind',
          subject: problem.subject,
          words: { sentence: problem.sentence },
        }
      : null;
  }
  if ('moments' in patch.choices) {
    if (slotMomentsRevision(patch.slotId, patch.choices) !== patch.revision)
      return { cause: 'slotTasksRevision', subject: patch.revision, words };
    const problem = applySlotMoments(
      authored,
      patch.slotId,
      patch.choices,
      c.roleLabel,
    );
    return problem
      ? {
          cause: 'slotMoments',
          subject: problem.subject,
          words: { sentence: problem.sentence },
        }
      : null;
  }
  if ('making' in patch.choices) {
    if (slotMakingRevision(patch.slotId, patch.choices) !== patch.revision)
      return { cause: 'slotTasksRevision', subject: patch.revision, words };
    const problem = applySlotMaking(authored, patch.slotId, patch.choices);
    return problem
      ? {
          cause: 'slotMaking',
          subject: problem.subject,
          words: { sentence: problem.sentence },
        }
      : null;
  }
  if (slotTasksRevision(patch.slotId, patch.choices) !== patch.revision)
    return { cause: 'slotTasksRevision', subject: patch.revision, words };
  const ids = ownerBookingsIds(c.owner.entityId);
  if (
    canonicalize(patch.choices.taskIds) !==
      canonicalize(bookingTaskIds(c.operationIds)) ||
    patch.choices.bookings.queryId !== ids.queryId ||
    patch.choices.bookings.permissionId !== ids.permissionId
  )
    return { cause: 'taskIds', subject: patch.slotId, words };
  const page = ownerRecordPage(source, c.owner.entityId);
  if (!page)
    return {
      cause: 'ownerNoPage',
      subject:
        ns(c.owner.entityId) +
        ':surface.' +
        (c.owner.entityId.split(':')[1] ?? '').split('.').slice(1).join('.') +
        '_detail',
      words,
    };
  const read = ownerBookingsRead(authored, previous, c.owner, words);
  if (read) return read;
  return writeBookingTasks(
    authored,
    page,
    c,
    patch.slotId,
    patch.choices.taskIds,
    words,
  );
}

/** The drafter's member: the recorded slot's own Task and read IDs. */
export function draftBookingSlotTasks(
  slots: readonly SlotPatch[],
  input: unknown,
): SlotTasksPatch & { choices: z.infer<typeof slotTasksChoices> } {
  const { bookingSlotTasks: d } = BookingSlotTasksDraft.parse(input);
  if (d.action !== 'add')
    throw new Error(
      'Stock and dates are drafted from the listed roles, not here.',
    );
  const slot = slots.findLast((p) => p.slotId === d.slotId);
  if (!slot) throw new Error('Choose a declared booking role: ' + d.slotId);
  const ids = ownerBookingsIds(slot.choices.owner.entityId);
  const choices = slotTasksChoices.parse({
    taskIds: bookingTaskIds(slot.choices.operationIds),
    bookings: { queryId: ids.queryId, permissionId: ids.permissionId },
  });
  return {
    kind: 'addBookingSlotTasks',
    slotId: d.slotId,
    revision: slotTasksRevision(d.slotId, choices),
    choices,
  };
}
