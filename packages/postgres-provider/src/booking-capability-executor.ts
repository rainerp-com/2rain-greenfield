import { toldShort } from '../../runtime/src/asked-short.js';
import { askAhead, settlePress } from './ready-before.js';
import {
  BookingIntervalValue,
  BookingOwnerLiveSchema,
  exactSetArguments,
  type BookingUnitStock,
} from '../../canonical-model/src/booking-binding-schema.js';
import { BehaviorRefusal } from '../../canonical-model/src/act-behavior.js';
import {
  BOOKING_NOT_ASKED,
  completeMaking,
} from '../../canonical-model/src/booking-making.js';
import type { ImmutableJsonValue } from '../../runtime/src/request-runtime-view.js';
import {
  dateTimeWriteAt,
  resolveTypedEntry,
} from '../../canonical-model/src/date-time-field.js';
import {
  ownerBookingsQuery,
  ownerDatesOf,
  rolesByDates,
} from '../../runtime/src/booking-dates.js';
import { openedRecordKey } from '../../runtime/src/opened-record-run.js';
import { wayToEdit } from '../../runtime/src/way-to-edit.js';
import { fulfillmentTable, quoteFulfillmentIdentifier } from './fulfillment.js';
import {
  stretchesToCorrect,
  type StockStretch,
  type UnitUse,
} from './unit-stock-timeline.js';
import type { Pool, PoolClient } from 'pg';
import type { ScheduledWorker } from './worker-scheduler.js';
import { BOOKING_CAPABILITY } from '@north-star/canonical-model';
import {
  BillingPlansSchema,
  billingEvidenceQuery,
} from '../../canonical-model/src/billing.js';
import { SERVICE_USE_PROTOCOL } from '../../canonical-model/src/service-evidence.js';
import {
  BOOKING_OWNER_CANCELLED,
  cancelledOnlyStates,
  compiledStateField,
} from '../../canonical-model/src/cancel-effects.js';
import {
  followsRole,
  isLineType,
} from '../../canonical-model/src/booking-kind.js';
import { BOOKING_LIMITED_COMMANDS } from '../../canonical-model/src/booking.js';
import {
  PROJECTION_FAMILY_IDS,
  type StorageTargetPayloadV1,
} from '@north-star/compiler';
import {
  ordinaryMove,
  ownerDatesUpdate,
  parsePinnedOperationCatalog,
  SEMANTIC_OPERATION_RESULT_VERSION,
  type ExchangeStage,
  type RegisteredCapabilityOperationAuthorization as Authorization,
  type RegisteredCapabilityOperationAuthorizationRequest as Preparation,
  type RegisteredCapabilityOperationExecutionRequest as Execution,
  type RegisteredCapabilityOperationExecutor,
  type SemanticOperationResultEnvelope,
  type UnitStockPreview,
  type UnitStockPreviewRequest,
  type UseCorrection,
} from '../../runtime/src/semantic-operation-gateway.js';
import {
  registeredSemanticQueryFromPinnedView,
  SEMANTIC_QUERY_REQUEST_VERSION,
  SemanticQueryPolicyDeniedError,
} from '../../runtime/src/semantic-query-gateway.js';
import type {
  PostgresCapabilityOperationExecutorContext,
  PostgresCapabilityOperationExecutorFactory,
} from './capability-operation-executor-factory.js';
import { withModuleRuntimeRole } from './module-runtime-interpreter.js';
import {
  custodyBinding,
  CustodyBookingRefused,
  CustodyImageChanged,
  readCustodyImage,
  type CustodyImage,
  type CustodyPhase,
  type CustodySubject,
} from './document-stock-custody.js';
import {
  unitTransferCompanionId,
  type UnitTransferRequest,
} from './inventory-posting-service.js';
import {
  approvedMovement,
  attestUnitStock,
  stockTransactionEntity,
  unitStockKernel,
  unitStockLeg,
  unitStockRefusal,
  unitStockSubject,
  unitTransferRequest,
} from './unit-stock-transfer.js';
import { InventoryPostingError } from './inventory-posting-error.js';
import { goingOut, readableHere } from './going-out.js';
import { reservedUnitRefusal } from './reserved-unit-refusal.js';
import {
  ExchangeMoveRefused,
  exchangedLinks,
  readHolds,
  stagePutBy,
  writeExchange,
} from './record-holds.js';
import {
  readMoveTarget,
  uuidV5,
  type LinkedStepState,
  withLapsedBooking,
} from './linked-step-runner.js';
import {
  joinRecordWrites,
  recordWriterAttempt,
  withIdempotentRecordWrite as withIdempotentTransaction,
  withRecordRead as withTrustedRequestRead,
  withRecordWrite as withTrustedRequestTransaction,
} from './record-writer-transaction.js';

const object = (value: unknown): value is Readonly<Record<string, unknown>> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);
const evidenceArgs = ['bookingId', 'bookingRevision', 'effectiveAt', 'reason'];
/**
 * UNIT-STOCK-2: what a Hand over or Return of a unit that is stock moves, as
 * the person reviewed it. The confirmed input carries these three records, so
 * the confirmation is for them and nothing else.
 */
const stockArgs = ['stockItem', 'stockFrom', 'stockTo'] as const;
/** UNIT-EXCHANGE-1: the same three of the other unit, which goes out. */
const stockOutArgs = ['stockOutItem', 'stockOutFrom', 'stockOutTo'] as const;
/** HIRE-CORRECT-1: whether the record's own dates follow, as the person read. */
const datesArg = 'ownerDates';
const callKeys = {
  start: evidenceArgs,
  return: [...evidenceArgs, 'returnedQuantity'],
  swap: [...evidenceArgs, 'replacementResourceId', 'endPause'],
  pause: [...evidenceArgs, 'pauseReason', 'until'],
  resume: evidenceArgs,
  noShow: ['bookingId', 'bookingRevision', 'reason'],
  changeQuantity: ['bookingId', 'bookingRevision', 'quantity'],
  correctActuals: [
    'bookingId',
    'bookingRevision',
    'evidenceId',
    'evidenceRevision',
    'start',
    'end',
    'void',
    'outcome',
    // HIRE-CORRECT-1: the last hand-over or return did not take place.
    'takeBack',
    // RENT-STOPS-1: which of the two, where none is recorded yet.
    'moment',
    'reason',
  ],
  recordExisting: [
    'resourceId',
    'sourceKey',
    'evidence',
    'interval',
    'quantity',
    'actuals',
    'state',
    'earliestEvidenceAt',
  ],

  hold: ['resourceId', 'quantity', 'interval'],
  confirm: ['bookingId', 'bookingRevision'],
  cancel: ['bookingId', 'bookingRevision', 'reason'],
  changeInterval: ['bookingId', 'bookingRevision', 'interval'],
  setCapacity: ['resourceId', 'capacityRevision', 'quantity', 'reason'],
  // G19: the class commands (booking.class/v1).
  assignUnit: [
    'bookingId',
    'bookingRevision',
    'resourceId',
    'fromResourceId',
    'reason',
  ],
  releaseUnit: ['bookingId', 'bookingRevision', 'resourceId', 'reason'],
  // KIND-COUNT-1: `asNow`, whatever else joined or left the kind meanwhile.
  addMember: ['resourceId', 'membershipRevision', 'reason', 'asNow'],
  removeMember: ['resourceId', 'membershipRevision', 'reason', 'asNow'],
  changeCount: ['bookingId', 'bookingRevision', 'quantity', 'reason'],
  // KIND-COUNT-1: the picked one, and the record that takes it by name when
  // that is not the one that asked.
  chooseUnit: [
    'bookingId',
    'bookingRevision',
    'resourceId',
    'intoRecordId',
    'reason',
  ],
  recordOutage: ['resourceId', 'interval', 'reason'],
} as const;
const records = (booking: object | undefined): unknown =>
  booking && 'records' in booking ? booking.records : undefined;
const refusal = (
  reason: string,
  detail: Readonly<Record<string, string>> = {},
) =>
  Object.assign(new Error(reason), {
    ...detail,
    code: 'SEMANTIC_OPERATION_INPUT_INVALID',
  });
function refused(
  reason = 'booking.endpointUnavailable',
  detail: Readonly<Record<string, string>> = {},
): never {
  throw refusal(reason, detail);
}

/** ASKED-SHORT-1: the refusals that say: not to be had for these hours. */
const NOT_TO_BE_HAD: ReadonlySet<string> = new Set([
  'booking.noLongerAvailable',
  'booking.capacityTaken',
  'booking.classCapacityTaken',
  'booking.resourceBlocked',
  'booking.unitOutage',
]);
/** Somebody asked for a thing, for some of a kind, or for other hours or more of
 * what they have. The hand-over of what is promised already asks for nothing. */
function saidShort(
  { definition: { booking } }: Execution,
  command: Readonly<Record<string, ImmutableJsonValue>>,
  error: unknown,
): unknown {
  if (
    !(error instanceof Error) ||
    !NOT_TO_BE_HAD.has(error.message) ||
    !booking ||
    ![
      'hold',
      'confirm',
      'changeInterval',
      'changeQuantity',
      'changeCount',
    ].includes(booking.operation)
  )
    return error;
  const { interval, resourceId, bookingId, quantity } = command;
  const hours = BookingIntervalValue.safeParse(interval).data;
  if (typeof resourceId !== 'string' && typeof bookingId !== 'string')
    return error;
  return toldShort(error, {
    asking: {
      entityId: booking.ownerEntity,
      recordId: String(command.recordId),
    },
    ...(typeof resourceId === 'string'
      ? { thing: { entityId: booking.resourceEntity, recordId: resourceId } }
      : { booking: String(bookingId) }),
    ...(hours && {
      hours: {
        from: hours.start,
        until: hours.end,
        ...(hours.startOffsetSeconds !== undefined && {
          fromOffset: hours.startOffsetSeconds,
        }),
        ...(hours.endOffsetSeconds !== undefined && {
          untilOffset: hours.endOffsetSeconds,
        }),
      },
    }),
    ...(quantity !== undefined && { asked: String(quantity) }),
    ...(booking.kind === 'unit' && { asked: '1', short: '1' }),
  });
}

/**
 * The one command a booking operation applies (LINKED-STEP S1 §3.3, A2): the
 * executor and a linked step build it here, once, and the same bytes go to the
 * attest and to `booking_apply`, whose grant match compares them exactly.
 */
export function buildBookingCommand(
  args: Readonly<Record<string, unknown>>,
  recordId: string,
  expectedOwnerRevision: number,
): Record<string, ImmutableJsonValue> {
  return {
    ...(args as Record<string, ImmutableJsonValue>),
    recordId,
    expectedOwnerRevision,
    expectedRevision: (args.bookingRevision ??
      args.capacityRevision ??
      args.membershipRevision ??
      0) as ImmutableJsonValue,
  };
}

interface BookingDecision {
  bookingId?: string;
  groupId?: string;
  members?: readonly ImmutableJsonValue[];
  placeId?: string;
  unitId?: string;
  placesNamed?: number;
  shortPlaces?: number;
  stillAsked?: number;
  releasedPlaces?: number;
  conflictPlaces?: number;
  limit?: boolean;
  unitKey?: string;
  change?: string;
  revision: number;
  state: string;
  deadline: string;
  resourceKey?: string;
}

export function bookingDecision(result: BookingDecision) {
  const decision: Record<string, ImmutableJsonValue> = {
    revision: result.revision,
  };
  for (const field of [
    'placeId',
    'unitId',
    'placesNamed',
    'shortPlaces',
    'stillAsked',
    'releasedPlaces',
    'conflictPlaces',
    'limit',
    'unitKey',
    'change',
  ] as const) {
    const value = result[field];
    if (value !== undefined) decision[field] = value;
  }
  if (result.members) decision.members = result.members;
  if (result.groupId) decision.groupId = result.groupId;
  if (result.bookingId) {
    Object.assign(decision, {
      bookingId: result.bookingId,
      state: result.state,
      deadline: result.deadline,
    });
  } else if (result.resourceKey) {
    decision.resourceKey = result.resourceKey;
  }
  return decision;
}

/**
 * BOOKING-START-GUARD-1. Once a booking has been handed over its start can no
 * longer move (the end can). The guard is the database's: a trigger on
 * platform.booking_commitments refuses `booking.startHandedOver` for every
 * writer (0137). This is the friendly half: before any approval is attested,
 * one trusted read (`booking_start_after_handover`) answers whether this
 * Change hours would move a handed-over booking's start, and when the unit
 * went out, so the refusal can name the hand-over. It answers only where
 * booking_apply would itself reach the start check (same release and fence,
 * permissions, revisions, a top-level booking not closed); anything else is
 * NULL and booking_apply keeps the last word.
 */
async function refuseHandedOverStart(
  service: PostgresCapabilityOperationExecutorContext,
  request: Execution,
  command: Readonly<Record<string, ImmutableJsonValue>>,
) {
  if (
    request.definition.booking?.operation !== 'changeInterval' ||
    typeof command.bookingId !== 'string' ||
    !object(command.interval)
  )
    return;
  const handedOverAt = await withTrustedRequestRead(
    service.pool,
    request.context,
    async (client) =>
      (
        await client.query<{ at: Date | null }>(
          'SELECT north_star_internal.booking_start_after_handover($1,$2,$3,$4,$5) AS at',
          [
            request.view.release.releaseId,
            request.view.pointer.fence,
            request.definition.operationId,
            command,
            request.idempotencyKey,
          ],
        )
      ).rows[0]!.at,
  );
  if (handedOverAt)
    return refused('booking.startHandedOver', {
      handedOverAt: handedOverAt.toISOString(),
    });
}

/**
 * Fix rounds 2 and 3 R1 (reviews BILLING-BINDINGS-1B2-confirm, -confirm2). A
 * role whose slot a rate plan bills by booking possession bills one booking
 * with use per record; a second rental on the record could never be billed.
 * So a command that would create a booking on such a role (Hold, a kit or set
 * hold, recordExisting) is refused while the record already has a booking
 * with use there. Every door that creates a booking (the Hold task,
 * workflows, composed actions, the API, kit and set writers) reaches
 * platform.booking_apply through this executor; the only other caller, the
 * linked-step runner, hands over only and creates no booking. So the refusal
 * lives here, not in button visibility.
 *
 * The read is the trusted platform read booking_possession_state (0135), not
 * the caller's query gateway: it needs the owner read booking_apply needs
 * anyway, never "See {owner} bookings", and answers one word for that
 * record, slot and company (D1). Each member is read against its own owner
 * type and record (D2). A request whose key already has its receipt, or a
 * recordExisting whose source key already has its import, is a replay that
 * booking_apply answers with the prior result, so no check applies (D3).
 * "Has use" is the protocol's test (`engagementsWithUse`: an unvoided use
 * leg), so a hold cancelled or expired before its hand-over can be held
 * again. Billing's billing.oneBookingPerRecord stays as the backstop.
 */
async function refuseSecondPossession(
  service: PostgresCapabilityOperationExecutorContext,
  request: Execution,
) {
  const booking = request.definition.booking;
  const input = request.input;
  if (!booking || !object(input) || !object(input.arguments)) return;
  const args = input.arguments;
  const creates: {
    operationId: string;
    ownerEntity: string;
    recordId: string;
    slotId: string;
    sourceKey: string | null;
  }[] = [];
  if (
    (booking.operation === 'hold' &&
      booking.bindingVersion !== 'booking.exactSet/v1') ||
    booking.operation === 'recordExisting'
  )
    creates.push({
      operationId: request.definition.operationId,
      ownerEntity: booking.ownerEntity,
      recordId: String(input.recordId),
      slotId: booking.slotId,
      sourceKey:
        booking.operation === 'recordExisting' &&
        typeof args.sourceKey === 'string'
          ? args.sourceKey
          : null,
    });
  // KIND-COUNT-1: a pick makes a booking by name, on the record that takes it.
  if (booking.bindingVersion === 'booking.class/v1' && booking.names)
    creates.push({
      operationId: booking.names.holdOperationId,
      ownerEntity: booking.ownerEntity,
      recordId: String(args.intoRecordId || input.recordId),
      slotId: booking.names.slotId,
      sourceKey: null,
    });
  if (
    booking.operation === 'hold' &&
    (booking.bindingVersion === 'booking.kit/v1' ||
      booking.bindingVersion === 'booking.exactSet/v1') &&
    Array.isArray(args.members)
  ) {
    const operations = parsePinnedOperationCatalog(
      request.view.projections.operation.payload,
    );
    for (const m of args.members) {
      if (!object(m)) continue;
      const member = operations.find((o) => o.operationId === m.operationId);
      if (member && 'booking' in member && member.booking)
        creates.push({
          operationId: member.operationId,
          // D2: the member's own owner type and record, never the kit's.
          ownerEntity: member.booking.ownerEntity,
          recordId:
            typeof m.recordId === 'string'
              ? m.recordId
              : String(input.recordId),
          slotId: member.booking.slotId,
          sourceKey: null,
        });
    }
  }
  if (!creates.length) return;
  const surface = request.view.projections.surface.payload;
  const plans =
    object(surface) && 'billingPlans' in surface
      ? BillingPlansSchema.parse(surface.billingPlans)
      : [];
  const billed = ({ ownerEntity, slotId }: (typeof creates)[number]) =>
    plans.some((plan) => {
      const source = billingEvidenceQuery(plan.bindings?.arrearsSource);
      if (
        source?.protocol !== SERVICE_USE_PROTOCOL ||
        source.subjectId !== slotId
      )
        return false;
      const usage = registeredSemanticQueryFromPinnedView(
        request.view,
        source.queryId,
      );
      return usage?.queryType === 'get' && usage.sourceEntityId === ownerEntity;
    });
  for (const create of creates.filter(billed)) {
    let state: string;
    try {
      state = await withTrustedRequestRead(
        service.pool,
        request.context,
        async (client) =>
          (
            await client.query<{ state: string }>(
              'SELECT north_star_internal.booking_possession_state($1,$2,$3,$4,$5) AS state',
              [
                request.view.release.releaseId,
                create.operationId,
                create.recordId,
                request.idempotencyKey,
                create.sourceKey,
              ],
            )
          ).rows[0]!.state,
      );
    } catch (error) {
      const message = (error as { code?: unknown; message?: unknown }).message;
      if (
        (error as { code?: unknown }).code === 'P0001' &&
        typeof message === 'string' &&
        /^booking\.[A-Za-z]+$/u.test(message)
      )
        return refused(message);
      throw error;
    }
    if (state === 'replay') return;
    if (state === 'out') return refused('booking.possessionOutNow');
    if (state === 'returned')
      return refused('booking.possessionAlreadyRecorded');
    if (state !== 'none') return refused();
  }
}

/** PICK-1: what the company chose that nobody is asked for is filled in here, on
 * every way in, and refused where it is given another way. The command of a role
 * that chose nothing is the one that was given. */
export async function asMade(
  booking: Booking | undefined,
  args: Readonly<Record<string, ImmutableJsonValue>>,
): Promise<Readonly<Record<string, unknown>>> {
  if (
    booking?.operation !== 'hold' ||
    booking.bindingVersion !== 'booking.commitment/v1'
  )
    // A length is a choice of a Hold of one role; nothing else has it.
    return (object(args.interval) && 'length' in args.interval) ||
      (Array.isArray(args.members) &&
        args.members.some(
          (member: unknown) =>
            object(member) &&
            object(member.interval) &&
            'length' in member.interval,
        ))
      ? refused(BOOKING_NOT_ASKED)
      : args;
  try {
    return await completeMaking(booking, args);
  } catch (error) {
    if (error instanceof BehaviorRefusal) return refused(error.code);
    throw error;
  }
}

/** KIND-COUNT-1: the pick of the slot this booking by kind belongs to. */
const pickOf = ({ definition: { booking }, view }: Execution) =>
  parsePinnedOperationCatalog(view.projections.operation.payload)
    .flatMap((op) =>
      op.lifecycle === 'active' &&
      'booking' in op &&
      op.booking?.operation === 'chooseUnit' &&
      op.booking.slotId === booking?.slotId
        ? [op.booking]
        : [],
    )
    .at(0);
/**
 * KIND-COUNT-1: nothing new where the company has ended it. And a record keeps
 * one booking by name in a role, so a record that is no line can hand over one picked thing only. More than one asked for there
 * could never be served, and would be kept from everybody else.
 */
function refuseAsking(request: Execution, storage: StorageTargetPayloadV1) {
  const { booking } = request.definition;
  const { input } = request;
  if (
    booking?.kind === 'class' &&
    booking.operation === 'hold' &&
    pickOf(request)?.ended
  )
    return refused('booking.kindEnded');
  if (
    booking?.kind !== 'class' ||
    !['hold', 'changeCount'].includes(booking.operation) ||
    !object(input) ||
    !object(input.arguments) ||
    !(Number(input.arguments.quantity) > 1) ||
    !followsRole(request.view.projections.operation.payload, booking) ||
    isLineType(storage.relations, booking.ownerEntity)
  )
    return;
  refused('booking.kindNeedsLines');
}

/**
 * SMALL-FIXES-1: a record that is no line keeps one of a role, so it is booked
 * by its name or asked for by kind, never both: the pick would find the role
 * taken, and the one asked for would be kept from everybody until a booking is
 * cancelled. The two slots of the role this Hold is of; undefined where a
 * record may have both.
 */
function eitherSlot(
  { definition: { booking }, view }: Execution,
  storage: StorageTargetPayloadV1,
): readonly string[] | undefined {
  if (
    booking?.operation !== 'hold' ||
    isLineType(storage.relations, booking.ownerEntity)
  )
    return undefined;
  return parsePinnedOperationCatalog(view.projections.operation.payload)
    .flatMap((op) =>
      op.lifecycle === 'active' &&
      'booking' in op &&
      op.booking?.operation === 'chooseUnit' &&
      op.booking.ownerEntity === booking.ownerEntity &&
      op.booking.names
        ? [[op.booking.slotId, op.booking.names.slotId]]
        : [],
    )
    .find((slots) => slots.includes(booking.slotId));
}

/** Asked once the booking is written, in its transaction: that holds the
 * record's bookings, so of two people at the same moment the second one sees
 * what the first one did. Refused, it takes the booking back with it. */
async function refuseBoth(
  client: PoolClient,
  request: Execution,
  slots: readonly string[],
): Promise<void> {
  const { view, definition, input } = request;
  const queryId = ownerBookingsQuery(view, definition.booking!.ownerEntity);
  if (!queryId) return;
  await client.query('SAVEPOINT either_slot');
  let answer: unknown;
  try {
    const { rows } = await client.query<{ usage: unknown }>(
      'SELECT platform.booking_owner_live($1,$2,$3,$4) AS usage',
      [
        view.release.releaseId,
        view.pointer.fence,
        queryId,
        (input as { readonly recordId: string }).recordId,
      ],
    );
    answer = rows[0]!.usage;
  } catch (error) {
    // Who may not read the bookings of the record is told nothing of them.
    if ((error as { code?: unknown }).code !== 'P0001') throw error;
    await client.query('ROLLBACK TO SAVEPOINT either_slot');
  }
  await client.query('RELEASE SAVEPOINT either_slot');
  if (answer === undefined) return;
  const live = new Set(
    BookingOwnerLiveSchema.parse(answer).bookings.map(({ slotId }) => slotId),
  );
  if (slots.every((slotId) => live.has(slotId)))
    refused('booking.kindBesideName');
}

/**
 * CANCEL-EFFECTS-1 review fix (ruling 6). A record in a state that only
 * cancelling moves reach (every active generic move into it is marked
 * `cancels`) belongs to a cancelled record: no role is held, confirmed or
 * moved on it, whether or not the role has a state limit, so a cancelled
 * record is never booked again behind the writer's refusal. The page
 * withholds those Tasks there (surface-composition.ts firstStepGuardHolds);
 * every booking door (Task, workflow, assistant, API, kit and set members)
 * reaches booking_apply through this executor, so the refusal lives here.
 * The owner's state is one trusted read (`booking_owner_state`, migration
 * 0205). Race: the command carries the owner revision the person saw, and
 * booking_apply refuses it as stale if the record moved after this read.
 * Cancel, hand-over and return are never refused here. An exchange is: it would
 * give a cancelled record another unit (UNIT-EXCHANGE-1).
 */
async function refuseCancelledOwner(
  service: PostgresCapabilityOperationExecutorContext,
  request: Execution,
) {
  const booking = request.definition.booking;
  const input = request.input;
  if (
    !booking ||
    !object(input) ||
    typeof input.recordId !== 'string' ||
    ![
      ...BOOKING_LIMITED_COMMANDS,
      'swap',
      'chooseUnit',
      'changeCount',
    ].includes(booking.operation)
  )
    return;
  const catalog = request.view.projections.operation.payload;
  const owners = [{ entity: booking.ownerEntity, recordId: input.recordId }];
  if (object(input.arguments) && input.arguments.intoRecordId)
    owners.push({
      entity: booking.ownerEntity,
      recordId: String(input.arguments.intoRecordId),
    });
  if (object(input.arguments) && Array.isArray(input.arguments.members)) {
    const operations = parsePinnedOperationCatalog(catalog);
    for (const m of input.arguments.members) {
      if (!object(m)) continue;
      const member = operations.find((o) => o.operationId === m.operationId);
      if (member && 'booking' in member && member.booking)
        owners.push({
          entity: member.booking.ownerEntity,
          recordId:
            typeof m.recordId === 'string' ? m.recordId : input.recordId,
        });
    }
  }
  for (const owner of owners) {
    const field = compiledStateField(catalog, owner.entity);
    if (!field) continue;
    const only = cancelledOnlyStates(catalog, owner.entity, field);
    if (!only.size) continue;
    const state = await withTrustedRequestRead(
      service.pool,
      request.context,
      async (client) =>
        (
          await client.query<{ state: string | null }>(
            'SELECT north_star_internal.booking_owner_state($1,$2,$3,$4) AS state',
            [
              request.view.release.releaseId,
              owner.entity,
              owner.recordId,
              field,
            ],
          )
        ).rows[0]?.state ?? null,
    );
    if (state !== null && only.has(state))
      return refused(BOOKING_OWNER_CANCELLED);
  }
}

/** The request key of the record's own edit in a change of its dates: its
 * receipt says that the press was carried out. */
export const ownerDatesKey = (idempotencyKey: string): string =>
  uuidV5(idempotencyKey, 'changeInterval\u0000ownerDates');

type AppliedBooking = BookingDecision & {
  refused?: string;
  changeDocumentId: string;
  domainEventId: string;
  invocationId: string;
  outboxId: string;
};

type Booking = NonNullable<Execution['definition']['booking']>;
/** A unit's stage and revision, read as a linked step reads them. */
const readStage = (
  client: PoolClient,
  storage: StorageTargetPayloadV1,
  at: { readonly entity: string; readonly field: string },
  unitId: string,
  lock: false | 'update' = false,
) =>
  readMoveTarget(
    client,
    storage,
    {
      stepId: at.entity,
      definition: {
        effect: { entity: { targetId: at.entity }, stateFieldId: at.field },
      },
    } as unknown as Parameters<typeof readMoveTarget>[2],
    unitId,
    lock,
  );
/** Whose hold an exchange passes on, and to which record; else undefined. */
function exchangedHold(
  request: Execution,
  command: Readonly<Record<string, ImmutableJsonValue>>,
): Parameters<typeof writeExchange>[1] | undefined {
  const { booking, operationId } = request.definition;
  const { bookingId, replacementResourceId: unitId } = command;
  if (
    booking?.operation !== 'swap' ||
    typeof bookingId !== 'string' ||
    typeof unitId !== 'string'
  )
    return undefined;
  return {
    releaseId: request.view.release.releaseId,
    links: exchangedLinks(
      parsePinnedOperationCatalog(request.view.projections.operation.payload),
      booking,
    ),
    holderId: (request.input as { readonly recordId: string }).recordId,
    bookingId,
    unitId,
    operationId,
  };
}
/** The stock operation a Hand over, Return, Exchange or correction runs with,
 * when its role has one. */
function movesStock(booking: Booking | undefined): string | undefined {
  return booking?.bindingVersion === 'booking.fulfilment/v1' &&
    ['start', 'return', 'swap', 'correctActuals'].includes(booking.operation)
    ? booking.stock?.operationId
    : undefined;
}
/** The three confirmed arguments of one unit's stock. */
const confirmedAs = (keys: UnitMove['confirmed'], image: CustodyImage | null) =>
  keys && {
    [keys[0]]: image?.line.itemId,
    [keys[1]]: image?.line.fromLocationId,
    [keys[2]]: image?.line.toLocationId,
  };
/** The person confirmed this item, from this place, to this place; and of an
 * exchange those of the other unit too. */
const asReviewed = (
  moves: readonly UnitMove[],
  args: Readonly<Record<string, unknown>>,
) => {
  const moved = Object.assign(
    {},
    ...moves.map((m) => confirmedAs(m.confirmed, m.image)),
  ) as Readonly<Record<string, unknown>>;
  return [...stockArgs, ...stockOutArgs].every((k) => args[k] === moved[k]);
};

/** The unit's use once this is done, from what is recorded of it now. */
function usesOnce(
  uses: BookingUnitStock['uses'],
  asked: UseCorrection,
  evidenceId: string,
): UnitUse[] {
  return uses.flatMap((use) => {
    if (use.evidenceId !== evidenceId) return [use];
    if (asked.takeBack) return use.end === null ? [] : [{ ...use, end: null }];
    return [
      { start: asked.start ?? use.start, end: asked.end ?? use.end },
    ] as const;
  });
}

/** One unit's stock transfer, as read before BEGIN. */
interface UnitMove {
  readonly subject: CustodySubject;
  readonly image: CustodyImage | null;
  /** Null: it moves the same between the same places as the first. */
  readonly confirmed: typeof stockArgs | typeof stockOutArgs | null;
}
/** UNIT-STOCK-1: what a confirmed Hand over or Return moves, before BEGIN;
 * UNIT-EXCHANGE-1: an exchange moves the unit that comes back and the other. */
interface UnitStock {
  readonly binding: ReturnType<typeof custodyBinding>;
  readonly moves: readonly UnitMove[];
}

/**
 * Stock keeps milliseconds and a booking microseconds, so a stated time is cut
 * to three decimals of its seconds, as text. Everything else is passed on as it
 * was written: the booking engine alone judges it (0059,
 * `booking_effective_instant`), before anything moves.
 */
const FINER_THAN_MILLISECOND =
  /(:\d{2}\.\d{3})\d{1,3}(?=(?:Z|[+-]\d{2}:\d{2})$)/u;
function atMillisecond(value: ImmutableJsonValue): ImmutableJsonValue {
  return typeof value === 'string'
    ? value.replace(FINER_THAN_MILLISECOND, '$1')
    : value;
}

/** Everything else one press has to do, in its one transaction. */
const allOf = (
  settles: readonly (((client: PoolClient) => Promise<void>) | undefined)[],
) => {
  const all = settles.filter((one) => one !== undefined);
  return all.length
    ? async (client: PoolClient) => {
        for (const settle of all) await settle(client);
      }
    : undefined;
};

interface OwnerDate {
  readonly fieldId: string;
  /** The moment it is once the booking has these hours. */
  readonly at: number;
  readonly value: ImmutableJsonValue;
  readonly changes: boolean;
}
/** Both dates of the record once the booking has these hours. */
function ownerDatesOnce(
  declared: { readonly start: string; readonly end: string },
  interval: ImmutableJsonValue | undefined,
  live: {
    readonly agreed: { readonly start: string; readonly end: string };
    readonly zone: string | null;
  },
): readonly OwnerDate[] {
  const typed = BookingIntervalValue.safeParse(interval);
  const { zone } = live;
  if (!typed.success || !zone) return refused('booking.invalidInterval');
  return (['start', 'end'] as const).map((end) => {
    const at = resolveTypedEntry(
      typed.data[end].replace(/(\.\d{3})\d+$/u, '$1'),
      zone,
      typed.data[`${end}OffsetSeconds`],
    );
    if (at.status !== 'resolved') return refused('booking.unresolvedBoundary');
    return {
      fieldId: declared[end],
      at: Date.parse(at.instant),
      value: dateTimeWriteAt(at.instant, zone) as unknown as ImmutableJsonValue,
      changes: Date.parse(at.instant) !== Date.parse(live.agreed[end]),
    };
  });
}
/** The dates of the record that differ once the booking has these hours. */
const changedOwnerDates = (
  ...of: Parameters<typeof ownerDatesOnce>
): Record<string, ImmutableJsonValue> =>
  Object.fromEntries(
    ownerDatesOnce(...of)
      .filter(({ changes }) => changes)
      .map(({ fieldId, value }) => [fieldId, value]),
  );

class BookingCapabilityExecutor implements RegisteredCapabilityOperationExecutor {
  readonly capabilityId = BOOKING_CAPABILITY;
  private readonly prepared = new WeakMap<Authorization, Preparation>();
  constructor(
    private readonly service: PostgresCapabilityOperationExecutorContext,
  ) {}

  async prepareAuthorization(request: Preparation): Promise<Authorization> {
    const { booking } = request.definition;
    const input = request.input;
    if (
      !booking ||
      !object(input) ||
      typeof input.recordId !== 'string' ||
      typeof input.expectedRevision !== 'number' ||
      !Number.isSafeInteger(input.expectedRevision) ||
      input.expectedRevision < 1 ||
      !object(input.arguments) ||
      request.readBackDefinition.sourceEntityId !== booking.ownerEntity ||
      request.readBackDefinition.queryType !== 'get' ||
      (booking.bindingVersion === 'booking.exactSet/v1'
        ? !exactSetArguments(booking.operation, input.arguments).success
        : Object.keys(input.arguments).some(
            (key) =>
              !(
                booking.bindingVersion === 'booking.kit/v1'
                  ? ['members', 'groupId', 'reason']
                  : [
                      ...(callKeys[booking.operation] as readonly string[]),
                      ...(movesStock(booking)
                        ? booking.operation === 'swap'
                          ? [...stockArgs, ...stockOutArgs]
                          : stockArgs
                        : []),
                      ...(booking.operation === 'changeInterval'
                        ? [datesArg]
                        : []),
                      // GOING-OUT-1: the new end, once the booked one is over.
                      ...(booking.operation === 'start' && booking.lateEnd
                        ? ['interval', datesArg]
                        : []),
                    ]
              ).includes(key),
          ))
    )
      return refused();
    const storage = this.service.projection(PROJECTION_FAMILY_IDS.storageTarget)
      .payload as StorageTargetPayloadV1;
    const entity = storage.entities.find(
      (entry) =>
        entry.entityId === booking.ownerEntity && entry.lifecycle === 'active',
    );
    if (!entity || !/^[a-z_][a-z0-9_]{0,62}$/u.test(entity.physicalTableName))
      return refused();
    const scope = await withTrustedRequestTransaction(
      this.service.pool,
      request.context,
      (client) =>
        withModuleRuntimeRole(client, async () => {
          const owner = await client.query<{ company: string | null }>(
            `SELECT ${entity.legalEntity ? 'legal_entity_id' : 'NULL::uuid'} AS company
           FROM north_star_module."${entity.physicalTableName}" WHERE tenant_id=$1 AND environment_id=$2 AND record_id=$3 AND archived_at IS NULL`,
            [
              request.context.tenantId,
              request.context.environmentId,
              input.recordId,
            ],
          );
          return owner.rows[0] ?? refused();
        }),
    );
    if (
      booking.bindingVersion === 'booking.exactSet/v1' &&
      (!scope.company ||
        scope.company !== input.arguments.companyId ||
        (request.recordCompanyId !== undefined &&
          scope.company !== request.recordCompanyId))
    )
      return refused();
    const queryScope = request.readBackDefinition.legalEntityScope;
    if (Boolean(scope.company) !== Boolean(queryScope)) return refused();
    const authorization: Authorization = Object.freeze({
      decisionInput: scope.company
        ? { legalEntityId: scope.company }
        : Object.freeze({}),
      legalEntityReadScopeIds: scope.company ? [scope.company] : [],
      readBackArguments: {
        recordId: input.recordId,
        ...(queryScope && scope.company
          ? {
              [queryScope.operand.parameterId]:
                queryScope.cardinality === 'exactlyOne'
                  ? scope.company
                  : [scope.company],
            }
          : {}),
      },
    });
    this.prepared.set(authorization, request);
    return authorization;
  }

  async execute(request: Execution): Promise<SemanticOperationResultEnvelope> {
    const prepared = this.prepared.get(request.authorization);
    this.prepared.delete(request.authorization);
    if (
      !prepared ||
      prepared.context !== request.context ||
      prepared.view !== request.view ||
      prepared.definition !== request.definition ||
      prepared.input !== request.input ||
      prepared.inputDigest !== request.inputDigest ||
      prepared.readBackDefinition !== request.readBackDefinition ||
      !object(request.input) ||
      !object(request.input.arguments)
    )
      return refused();
    const input = request.input;
    // The reviewed stock is this executor's to check; the booking engine takes
    // the booking alone.
    const given = request.input.arguments as Readonly<
      Record<string, ImmutableJsonValue>
    >;
    const isStock = (key: string) =>
      ([...stockArgs, ...stockOutArgs] as readonly string[]).includes(key);
    const args = Object.fromEntries(
      Object.entries(given).filter(
        ([key]) => !isStock(key) && key !== datesArg,
      ),
    );
    const reviewed = Object.fromEntries(
      Object.entries(given).filter(([key]) => isStock(key)),
    );
    let command = buildBookingCommand(
      await asMade(request.definition.booking, args),
      input.recordId as string,
      input.expectedRevision as number,
    );
    // LOST-UNIT-1B: nothing comes back and nobody else is asked: only as a step
    // of an action, whose other steps take the unit out of stock or back in.
    if (records(request.definition.booking) === 'losses')
      return this.#applyLoss(request, command);
    // Before any approval is attested, so a refusal spends no grant.
    await askAhead(
      this.service.pool,
      request.context,
      request.view,
      request.definition.operationId,
      input.recordId,
      request.idempotencyKey,
    );
    await refuseHandedOverStart(this.service, request, command);
    await refuseSecondPossession(this.service, request);
    await refuseCancelledOwner(this.service, request);
    const storage = this.service.projection(PROJECTION_FAMILY_IDS.storageTarget)
      .payload as StorageTargetPayloadV1;
    refuseAsking(request, storage);
    const either = eitherSlot(request, storage);
    // BOOKING-EDGES-1: the record that booked has the other one from now on.
    const goesOut = await this.#settleGoingOut(request);
    const settle = allOf([
      (await this.#settleExchange(request, command)) ??
        (await this.#settleCorrection(request, command)) ??
        (await this.#settleDates(request, command, given[datesArg])),
      goesOut?.ask,
      either && ((client) => refuseBoth(client, request, either)),
    ]);
    const unitStock = await this.#unitStock(request, command, reviewed);
    const { effectiveAt } = command;
    if (unitStock && effectiveAt)
      command = { ...command, effectiveAt: atMillisecond(effectiveAt) };
    const actor = await this.service.actorIssuer.issue(request.context);
    let verifiedGrantId: string | undefined;
    let trial: string | undefined;
    // RECORD-FOLLOWS-2: as one part of a followed press the approval is bound to
    // that commit; its rehearsal needs none (0268), and leaves none behind.
    const attempt = recordWriterAttempt(this.service.pool, request.context);
    if (
      request.definition.confirmation === 'humanRequired' ||
      request.channel === 'WORKFLOW'
    ) {
      verifiedGrantId = this.service.verifyConfirmation?.(
        request.view,
        request.definition,
        request.input,
        request.confirmationGrant ?? null,
      );
      const human =
        actor.actor.approvingHumanId ??
        (actor.actor.executionPrincipal.kind === 'HUMAN'
          ? actor.actor.executionPrincipal.principalId
          : null);
      if (!this.service.approvalPool || !verifiedGrantId || !human)
        return refused('booking.approvalRequired');
      if (attempt?.mode === 'rehearsal') {
        trial = verifiedGrantId;
        verifiedGrantId = undefined;
      } else
        await this.service.approvalPool.query(
          `SELECT platform.attest_booking_approval($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11${attempt ? ',$12,$13' : ''})`,
          [
            verifiedGrantId,
            request.context.tenantId,
            request.context.environmentId,
            request.context.principalId,
            human,
            request.view.release.releaseId,
            request.view.pointer.fence,
            request.definition.operationId,
            request.idempotencyKey,
            command,
            request.channel,
            ...(attempt ? [attempt.mode, attempt.attemptId] : []),
          ],
        );
    }
    const bookingActor = {
      ...actor.actor,
      approvalGrantId: verifiedGrantId,
      requestId: actor.requestId,
      channel: request.channel,
      policyVersion: request.policyVersion,
    };
    const press = async (): Promise<AppliedBooking> =>
      unitStock
        ? await this.#moveUnitStock(
            request,
            command,
            unitStock,
            reviewed,
            actor,
            bookingActor,
            verifiedGrantId ?? trial,
            settle,
            trial !== undefined,
          )
        : await withIdempotentTransaction(
            this.service.pool,
            request.context,
            async (client) => {
              const response = await client.query<{ result: AppliedBooking }>(
                'SELECT platform.booking_apply($1,$2,$3,$4,$5,$6) AS result',
                [
                  request.view.release.releaseId,
                  request.view.pointer.fence,
                  request.definition.operationId,
                  request.idempotencyKey,
                  command,
                  bookingActor,
                ],
              );
              const applied = response.rows[0]!.result;
              if (settle && !applied.refused) await settle(client);
              await this.#asksLists(client, request, command, applied);
              return applied;
            },
          ).catch((error: unknown) => {
            throw error instanceof ExchangeMoveRefused ? error.cause : error;
          });
    // ASKED-SHORT-1: what it asked for, where that is why it is refused.
    const short = (error: unknown) => saidShort(request, command, error);
    const result = await press()
      .catch(async (error: unknown) => {
        // GOING-OUT-1: the same press again after it was done. It hands nothing
        // over a second time, so nothing is asked: the first one answers.
        if (!goesOut?.refused(error) || !(await this.#pressedBefore(request)))
          throw error;
        goesOut.done();
        return press();
      })
      .catch(async (error: unknown) => {
        throw short(await this.#withoutCalendar(request, command, error));
      });
    if (result.refused)
      throw short(
        await this.#withoutCalendar(request, command, refusal(result.refused)),
      );
    const missing = await this.#missingNow(request, command);
    let record: SemanticOperationResultEnvelope['readBack'] = null;
    try {
      const read = await this.service.queryGateway.invoke(request.view, {
        schemaVersion: SEMANTIC_QUERY_REQUEST_VERSION,
        queryId: request.readBackDefinition.queryId,
        arguments: request.authorization.readBackArguments,
      });
      if (
        read.outcome !== 'exact' ||
        read.records[0]?.recordId !== input.recordId
      )
        return refused();
      record = read.records[0]!;
    } catch (error) {
      if (!(error instanceof SemanticQueryPolicyDeniedError)) throw error;
    }
    return {
      kind: 'semanticOperationResult',
      schemaVersion: SEMANTIC_OPERATION_RESULT_VERSION,
      operationId: request.definition.operationId,
      outcome: 'succeeded',
      readBack: record,
      ...(record
        ? {
            capabilityResult: {
              ...bookingDecision(result),
              ...(missing === undefined ? {} : { missingOfKind: missing }),
            },
          }
        : {}),
      trust: {
        changeDocumentId: result.changeDocumentId,
        domainEventId: result.domainEventId,
        invocationId: result.invocationId,
        outboxId: result.outboxId,
      },
      unsupportedReason: null,
    };
  }

  /**
   * LOST-UNIT-1B: in the transaction of the list that runs it. Its approval is
   * good there alone (0105); in a review's rehearsal nobody approved anything,
   * and the engine writes its own, which can never be kept (0268).
   */
  async #applyLoss(
    request: Execution,
    command: Record<string, ImmutableJsonValue>,
  ): Promise<SemanticOperationResultEnvelope> {
    const attempt = recordWriterAttempt(this.service.pool, request.context);
    if (!attempt?.whole) return refused('booking.lossNeedsAction');
    const actor = await this.service.actorIssuer.issue(request.context);
    const grantId = this.service.verifyConfirmation?.(
      request.view,
      request.definition,
      request.input,
      request.confirmationGrant ?? null,
    );
    const human =
      actor.actor.approvingHumanId ??
      (actor.actor.executionPrincipal.kind === 'HUMAN'
        ? actor.actor.executionPrincipal.principalId
        : null);
    if (!this.service.approvalPool || !grantId || !human)
      return refused('booking.approvalRequired');
    const trial = attempt.mode === 'rehearsal';
    if (!trial)
      await this.service.approvalPool.query(
        'SELECT platform.attest_booking_approval($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13)',
        [
          grantId,
          request.context.tenantId,
          request.context.environmentId,
          request.context.principalId,
          human,
          request.view.release.releaseId,
          request.view.pointer.fence,
          request.definition.operationId,
          request.idempotencyKey,
          command,
          request.channel,
          attempt.mode,
          attempt.attemptId,
        ],
      );
    const result = await withIdempotentTransaction(
      this.service.pool,
      request.context,
      async (client) => {
        const { rows } = await client.query<{ result: AppliedBooking }>(
          'SELECT platform.booking_apply($1,$2,$3,$4,$5,$6) AS result',
          [
            request.view.release.releaseId,
            request.view.pointer.fence,
            request.definition.operationId,
            request.idempotencyKey,
            command,
            {
              ...actor.actor,
              ...(trial ? {} : { approvalGrantId: grantId }),
              requestId: actor.requestId,
              channel: request.channel,
              policyVersion: request.policyVersion,
            },
          ],
        );
        const applied = rows[0]!.result;
        await this.#asksLists(client, request, command, applied);
        return applied;
      },
    );
    if (result.refused) return refused(result.refused);
    return {
      kind: 'semanticOperationResult',
      schemaVersion: SEMANTIC_OPERATION_RESULT_VERSION,
      operationId: request.definition.operationId,
      outcome: 'succeeded',
      readBack: null,
      capabilityResult: bookingDecision(result),
      trust: {
        changeDocumentId: result.changeDocumentId,
        domainEventId: result.domainEventId,
        invocationId: result.invocationId,
        outboxId: result.outboxId,
      },
      unsupportedReason: null,
    };
  }

  /** CLOSE-LIST-1: the lists this press waits for, in its own transaction. */
  #asksLists(
    client: PoolClient,
    request: Execution,
    command: Readonly<Record<string, ImmutableJsonValue>>,
    applied: AppliedBooking,
  ): Promise<void> {
    return settlePress(this.service.pool, request.context, client, {
      operationId: request.definition.operationId,
      recordId: String(command.recordId),
      invocationId: applied.refused ? undefined : applied.invocationId,
    });
  }

  /**
   * KIND-COUNT-1: where a company wants to be told and not stopped, the answer
   * of the press says how many are missing for the record's own booking now;
   * its page names them. Undefined for every other booking.
   */
  async #missingNow(
    request: Execution,
    command: Readonly<Record<string, ImmutableJsonValue>>,
  ): Promise<number | undefined> {
    const { booking } = request.definition;
    const [company] = request.authorization.legalEntityReadScopeIds;
    if (booking?.kind !== 'class' || !company) return undefined;
    if (pickOf(request)?.short !== 'warn') return undefined;
    // Only told: a read that fails takes nothing back from a press that is made.
    return withTrustedRequestRead(
      this.service.pool,
      request.context,
      async (client) => {
        const { rows } = await client.query<{
          answer: {
            short: { missing: number }[];
            hidden: number;
            unsure: number;
            closed: number;
          } | null;
        }>(`SELECT platform.booking_kind_short($1,$2,$3,$4,NULL) AS answer`, [
          request.view.release.releaseId,
          request.view.pointer.fence,
          company,
          command.recordId,
        ]);
        const answer = rows[0]?.answer;
        // Nothing is said that is not known, or not for this person to know.
        if (!answer || answer.hidden || answer.unsure || answer.closed)
          return undefined;
        return answer.short.reduce((sum, one) => sum + one.missing, 0);
      },
    ).catch(() => undefined);
  }

  /**
   * UNIT-STOCK-1 (ruling K1): the unit's own stock operation, decided for this
   * person before any approval is attested. Undefined: this booking operation
   * moves no stock (its role is not linked, or this unit went out before its
   * role was; the database's pairing check has the last word on both).
   */
  async #unitStock(
    request: Execution,
    command: Readonly<Record<string, ImmutableJsonValue>>,
    reviewed: Readonly<Record<string, unknown>>,
  ): Promise<UnitStock | undefined> {
    if (!movesStock(request.definition.booking)) return undefined;
    const [company] = request.authorization.legalEntityReadScopeIds;
    if (!company || typeof command.bookingId !== 'string') return refused();
    // One booked unit comes back whole.
    if (
      command.returnedQuantity !== undefined &&
      Number(command.returnedQuantity) !== 1
    )
      return refused('booking.invalidQuantity');
    const decision = await request.authorizeUnitStock?.(company);
    if (decision === 'epoch') return refused('booking.tryAgain');
    if (decision !== 'allow') return refused('booking.stockNotPermitted');
    // A time that is none goes to the booking engine alone, which refuses it as
    // it does on any other role; the pairing check stands behind that.
    const effectiveAt = await this.#statedInstant(
      request.context,
      command.effectiveAt,
    );
    if (effectiveAt === undefined) return undefined;
    const asked =
      request.definition.booking!.operation === 'correctActuals'
        ? await this.#askedCorrection(request, command)
        : null;
    if (asked === undefined) return undefined;
    const found = await this.#stockOf(
      request,
      (request.input as { readonly recordId: string }).recordId,
      command.bookingId,
      company,
      effectiveAt,
      {
        revision: command.bookingRevision,
        replacement: command.replacementResourceId,
        ...(asked && { asked }),
      },
    );
    if (!found) return undefined;
    if (!asReviewed(found.moves, reviewed))
      return refused(
        [...stockArgs, ...stockOutArgs].some((k) => reviewed[k] !== undefined)
          ? 'booking.stockReviewChanged'
          : 'booking.stockReviewRequired',
      );
    const moves = found.moves.filter((m) => m.image);
    return moves.length ? { binding: found.binding, moves } : undefined;
  }

  /**
   * What this booking's Hand over, Return or Exchange moves now; null when the
   * booking holds no unit here, and a null image when a unit moves no stock.
   * An exchange before the hand-over moves none: no unit is listed.
   */
  async #stockOf(
    request: Pick<Execution, 'context' | 'definition' | 'view'>,
    recordId: string,
    bookingId: string,
    company: string,
    effectiveAt: string | null,
    /** The revision a press names; a review reads the one the booking has. */
    press: {
      readonly revision?: unknown;
      readonly replacement?: unknown;
      readonly asked?: UseCorrection;
    },
  ): Promise<
    | (UnitStock & {
        inUse: boolean;
        stretches?: readonly StockStretch[];
      })
    | null
  > {
    const storage = this.service.projection(PROJECTION_FAMILY_IDS.storageTarget)
      .payload as StorageTargetPayloadV1;
    const booking = request.definition.booking;
    const operationId = movesStock(booking);
    const transaction = stockTransactionEntity(storage);
    if (!operationId || !transaction) return refused();
    const binding = custodyBinding(storage, operationId);
    const exchange = booking!.operation === 'swap';
    const correction = booking!.operation === 'correctActuals';
    // The booking engine's state read answers for a Hand over or a Return.
    const booked = await this.#bookedUnit(
      request,
      exchange || correction
        ? binding.block.custody.back
        : request.definition.operationId,
      recordId,
      bookingId,
    );
    if (!booked) return null;
    const { unitId, inUse } = booked;
    // HIRE-FAULTS-2: a page read before the clock marked its booking presses
    // the same hand-over; the engine takes it so too (0292).
    const revision =
      booked.marked && press.revision === booked.revision - 1
        ? booked.revision
        : Number(press.revision ?? booked.revision);
    // The way out that stands: at the hand-over (no leg), at an exchange, or
    // since a return was taken back; up to the revision named.
    const lastOut = () =>
      withTrustedRequestTransaction(
        this.service.pool,
        request.context,
        (client) =>
          withModuleRuntimeRole(client, () =>
            unitStockLeg(
              client,
              request.context,
              binding,
              transaction,
              company,
              bookingId,
              revision,
            ),
          ),
      );
    const move = async (
      phase: CustodyPhase,
      unit: string,
      leg: number | null,
      confirmed: UnitMove['confirmed'],
      as: {
        readonly at?: string;
        readonly corrects?: CustodySubject['corrects'];
        readonly repeats?: string | undefined;
      } = {},
    ): Promise<UnitMove> => {
      const subject = unitStockSubject(binding, transaction, {
        company,
        unitId: unit,
        bookingId,
        phase,
        effectiveAt: as.at ?? effectiveAt,
        leg,
        ...(as.corrects && {
          corrects: as.corrects,
          repeats: as.repeats ?? refused(),
        }),
      });
      return {
        subject,
        image: await this.#readUnitImage(request, binding, subject),
        confirmed,
      };
    };
    // HIRE-CORRECT-1: a correction, and a hand-over or return after one, tell
    // stock whatever it does not say yet of the unit's use.
    let mayGoAgain = false;
    if (correction || !exchange) {
      const told = await this.#unitTold(request, recordId, company, bookingId);
      // It left before its role moved stock: there is none to correct.
      if (correction && !told?.stock) return { binding, inUse, moves: [] };
      mayGoAgain = told !== undefined;
      if (told?.stock && (correction || told.stock.corrected)) {
        // The booking went on since: the engine alone answers, with its stored
        // result for a press again, or a refusal.
        if (revision !== booked.revision) return null;
        const { asked } = press;
        const at = effectiveAt ?? new Date().toISOString();
        const { uses } = told.stock;
        const open = uses.at(-1);
        if (correction && (!asked || told.recorded?.bookingId !== bookingId))
          return refused('booking.correctionNotLast');
        const stretches = stretchesToCorrect(
          told.stock.steps,
          correction
            ? usesOnce(uses, asked!, told.recorded!.evidenceId)
            : booking!.operation === 'start'
              ? [...uses, { start: at, end: null }]
              : uses.map((use) => (use === open ? { ...use, end: at } : use)),
        );
        const last = await lastOut();
        const left = last
          ? unitTransferCompanionId(
              binding,
              transaction,
              bookingId,
              'out',
              last.leg,
            )
          : undefined;
        // The one that stays: a way out of its own leg, or the way back of the
        // leg that is out.
        const stays = stretches.at(-1);
        const moves: UnitMove[] = [];
        if (stays?.until === null)
          moves.push(
            await move(
              stays.phase,
              unitId,
              stays.phase === 'out' ? revision + 1 : (last?.leg ?? null),
              stockArgs,
              {
                ...(stays.from !== at && { at: stays.from }),
                ...(correction &&
                  stays.phase === 'out' && {
                    corrects: 'return',
                    repeats: left,
                  }),
              },
            ),
          );
        // Each pair has a leg of its own, which is no way out of the unit.
        let pair = 0;
        for (const { phase, from, until } of stretches) {
          if (until === null) continue;
          pair += 1;
          for (const [i, at] of [from, until].entries())
            moves.push(
              await move(
                i === 0 ? phase : phase === 'out' ? 'back' : 'out',
                unitId,
                -((revision + 1) * 1000 + pair),
                moves.length ? null : stockArgs,
                { at, corrects: 'time', repeats: left },
              ),
            );
        }
        // The whole time asked for is under a millisecond away.
        if (!moves.length) return refused('booking.invalidCorrection');
        return { binding, inUse, moves, ...(correction && { stretches }) };
      }
    }
    if (booking!.operation === 'start') {
      // It went out and came back on this booking, so that hand-over was taken
      // back; nothing tells this one from it where the choice is gone, or this
      // person may not read the bookings. HIRE-FAULTS-2: another unit than the
      // one that was taken back has moved nothing here yet: a way out of its own.
      const again =
        revision === booked.revision && (await lastOut())?.back === true;
      if (again && !mayGoAgain) return refused('booking.handedOverBefore');
      return {
        binding,
        inUse,
        moves: [
          await move('out', unitId, again ? revision + 1 : null, stockArgs),
        ],
      };
    }
    // UNIT-EXCHANGE-1: a press names the revision it saw. When the booking has
    // moved on since, the engine alone answers: its stored result for a retry,
    // or a refusal.
    if (exchange && revision !== booked.revision) return null;
    if (exchange && !inUse) return { binding, inUse, moves: [] };
    // The unit went out at its hand-over (no leg) or at an exchange: the last
    // of those, up to the revision named, that moved stock.
    const leg = (await lastOut())?.leg;
    const back =
      exchange && leg === undefined
        ? []
        : [await move('back', unitId, leg ?? null, stockArgs)];
    if (!exchange) return { binding, inUse, moves: back };
    if (typeof press.replacement !== 'string') return refused();
    if (press.replacement === unitId) return refused('booking.invalidSwap');
    return {
      binding,
      inUse,
      moves: [
        ...back,
        await move('out', press.replacement, revision + 1, stockOutArgs),
      ],
    };
  }

  /** UNIT-STOCK-2: the three records a review shows; the gateway has decided
   * both permissions, and the caller reads their names under the person's own.
   * Null only for the Return of a unit that is out and left before its role
   * moved stock, and for an exchange before the hand-over; any other booking
   * that moves none (a stale page: cancelled, or not this record's) is refused,
   * not described. An exchange also says what goes out (`goesOut`). */
  async previewUnitStock(
    request: UnitStockPreviewRequest,
  ): Promise<UnitStockPreview | null> {
    const found = await this.#stockOf(
      request,
      request.recordId,
      request.bookingId,
      request.company,
      null,
      {
        replacement: request.replacementResourceId,
        ...(request.correction && { asked: request.correction }),
      },
    );
    const moves = found?.moves.filter((m) => m.image) ?? [];
    const operation = request.definition.booking?.operation;
    const exchange = operation === 'swap';
    const correction = operation === 'correctActuals';
    if (!found || !moves.length)
      return found &&
        (found.inUse ||
          exchange ||
          correction ||
          // Own equipment goes out and moves no stock.
          found.moves.some((m) => m.subject.phase === 'out'))
        ? null
        : refused();
    const { binding } = found;
    const storage = this.service.projection(PROJECTION_FAMILY_IDS.storageTarget)
      .payload as StorageTargetPayloadV1;
    const reads = storage.documentStock?.operations.find(
      (o) => o.operationId === binding.operationId,
    )?.reads;
    const named = (entityId: string, recordId: string) => ({
      entityId,
      queryId:
        reads?.find((r) => r.entityId === entityId)?.queryId ?? refused(),
      recordId,
    });
    const shown = ({ line }: CustodyImage) => ({
      quantity: line.quantity,
      unit: line.unitId,
      item: named(binding.item.entity.entityId, line.itemId),
      from: named(binding.location.entity.entityId, line.fromLocationId),
      to: named(binding.outLocation.entity.entityId, line.toLocationId),
    });
    const [first, second] = moves;
    return {
      ...shown(first!.image!),
      ...(exchange && second && { goesOut: shown(second.image!) }),
      ...(found.stretches && {
        stretches: found.stretches.map(({ phase, from, until }) => ({
          counted: phase,
          from,
          // It closes a millisecond before a transfer that stands.
          until:
            until &&
            new Date(Math.ceil(Date.parse(until) / 10) * 10).toISOString(),
        })),
      }),
      arguments: Object.assign(
        {},
        ...moves.map((m) => confirmedAs(m.confirmed, m.image)),
      ) as Readonly<Record<string, string>>,
    };
  }

  /**
   * The stock movement's instant, read by the database's own parser, so it is
   * the one the booking engine reads from the same text. Null: none was stated.
   * Undefined: this is no time. Read on the host's connection where one is
   * open (a step that also opens a record): a second one from the pool would
   * be waited for for ever when enough people press at once.
   */
  async #statedInstant(
    context: Execution['context'],
    value: ImmutableJsonValue | undefined,
  ): Promise<string | null | undefined> {
    if (value === undefined || value === null) return null;
    const text = atMillisecond(value);
    if (typeof text !== 'string') return undefined;
    try {
      const { rows } = await withTrustedRequestRead(
        this.service.pool,
        context,
        (client) =>
          client.query<{ at: string }>(
            `SELECT to_char($1::text::timestamptz AT TIME ZONE 'UTC','YYYY-MM-DD"T"HH24:MI:SS.MS"Z"') AS at`,
            [text],
          ),
      );
      return rows[0]!.at;
    } catch (error) {
      // Class 22: the text is not a time, or names a day that does not exist.
      if (String((error as { code?: unknown }).code).startsWith('22'))
        return undefined;
      throw error;
    }
  }

  /** What a press of the correction asks, each time as one instant; undefined
   * when it is none the engine could read: the engine alone refuses it. */
  async #askedCorrection(
    request: Execution,
    command: Readonly<Record<string, ImmutableJsonValue>>,
  ): Promise<UseCorrection | undefined> {
    if (command.takeBack === true) return { takeBack: true };
    const given = (['start', 'end'] as const).filter(
      (key) => command[key] !== undefined,
    );
    if (given.length !== 1) return refused('booking.invalidCorrection');
    const at = await this.#statedInstant(request.context, command[given[0]!]);
    return at ? { [given[0]!]: at } : undefined;
  }

  /** What stock and the booking say of this unit's use, by the person's own
   * read of the bookings of this record. Asked only where the owner lets the
   * role be corrected; undefined anywhere else. */
  async #unitTold(
    request: Pick<Execution, 'view' | 'definition'>,
    recordId: string,
    company: string,
    bookingId: string,
  ) {
    const booking = request.definition.booking!;
    const corrected = parsePinnedOperationCatalog(
      request.view.projections.operation.payload,
    ).some(
      (op) =>
        op.lifecycle === 'active' &&
        'booking' in op &&
        op.booking?.slotId === booking.slotId &&
        op.booking.operation === 'correctActuals' &&
        op.booking.records === undefined &&
        movesStock(op.booking) !== undefined,
    );
    if (!corrected) return undefined;
    const answer = await this.#ownerBookings(request, booking, recordId, [
      company,
    ]).catch((error: unknown) => {
      // Whoever may hand over but not see the bookings goes on as before; if
      // something was put right before, the database refuses what is not enough.
      if (
        error instanceof SemanticQueryPolicyDeniedError &&
        booking.operation !== 'correctActuals'
      )
        return undefined;
      throw error;
    });
    return (
      answer && {
        stock: answer.stock?.find((s) => s.bookingId === bookingId),
        recorded: answer.corrections?.find((c) => c.slotId === booking.slotId),
      }
    );
  }

  #readUnitImage(
    request: Pick<Execution, 'context'>,
    binding: UnitStock['binding'],
    subject: CustodySubject,
  ) {
    return withTrustedRequestTransaction(
      this.service.pool,
      request.context,
      (client) =>
        withModuleRuntimeRole(client, () =>
          readCustodyImage(client, request.context, binding, subject),
        ),
    ).catch((error: unknown) => {
      if (error instanceof CustodyBookingRefused) return refused(error.reason);
      throw error;
    });
  }

  /**
   * The attestations, then one posting; for an exchange one for each unit
   * (UNIT-EXCHANGE-1). Each stock grant is derived from the person's one verified
   * grant and this request, as a linked step's is; each engine consumes its own,
   * in the one transaction.
   */
  async #moveUnitStock(
    request: Execution,
    command: Readonly<Record<string, ImmutableJsonValue>>,
    unitStock: UnitStock,
    reviewed: Readonly<Record<string, unknown>>,
    actor: Awaited<
      ReturnType<
        PostgresCapabilityOperationExecutorContext['actorIssuer']['issue']
      >
    >,
    bookingActor: Readonly<Record<string, unknown>>,
    verifiedGrantId: string | undefined,
    settle: ((client: PoolClient) => Promise<void>) | undefined,
    /** A review's rehearsal: no approval is written that would stay (0281). */
    trial: boolean,
  ): Promise<AppliedBooking> {
    const { context, view } = request;
    const { binding } = unitStock;
    const { subject } = unitStock.moves[0]!;
    const human =
      actor.actor.approvingHumanId ??
      (actor.actor.executionPrincipal.kind === 'HUMAN'
        ? actor.actor.executionPrincipal.principalId
        : null);
    const approvals = this.service.approvalPool;
    if (!approvals || !verifiedGrantId || !human)
      return refused('booking.approvalRequired');
    const projection = this.service.projection(
      PROJECTION_FAMILY_IDS.storageTarget,
    );
    const release = {
      pool: this.service.pool,
      approvalPool: approvals,
      releaseId: this.service.releaseId,
      releaseContentHash: this.service.releaseContentHash,
      storage: projection.payload as StorageTargetPayloadV1,
      releaseOperations: view.projections.operation.payload,
      storageTargetContentHash: projection.contentHash,
      currentInstant: this.service.currentInstant,
    };
    const kernel = unitStockKernel(release, binding);
    const slotId = request.definition.booking!.slotId;
    const exchange = request.definition.booking!.operation === 'swap';
    const correction =
      request.definition.booking!.operation === 'correctActuals';
    const corrects = correction || unitStock.moves.length > (exchange ? 2 : 1);
    const prepared = async ({ subject, image }: UnitMove) => {
      const move = { subject, image: image! };
      const press = {
        context,
        view,
        channel: request.channel,
        human,
        grantId: uuidV5(
          verifiedGrantId,
          `${request.idempotencyKey}\u0000${binding.operationId}\u0000${move.image.digest}`,
        ),
        requestKey: request.idempotencyKey,
      };
      if (!trial) await attestUnitStock(release, binding, move, press);
      return unitTransferRequest(move, {
        ...press,
        ...(trial
          ? { trial: approvedMovement(binding, move, press.requestKey) }
          : {}),
        // The unit that comes back in an exchange has a receipt of its own, and
        // so has each transfer of a correction after the first.
        ...(exchange && subject.phase === 'back'
          ? {
              idempotencyKey: uuidV5(
                request.idempotencyKey,
                'exchange\u0000back',
              ),
            }
          : corrects && subject !== unitStock.moves[0]!.subject
            ? {
                idempotencyKey: uuidV5(
                  request.idempotencyKey,
                  `correction\u0000${subject.phase}\u0000${String(subject.leg)}`,
                ),
              }
            : {}),
        booking: {
          operationId: request.definition.operationId,
          command,
          actor: bookingActor,
          ...((exchange || corrects) && { moves: slotId }),
        },
        authorization: {
          decision: 'ALLOW',
          evaluatorVersion: request.policyEvaluatorVersion,
          policyVersion: request.policyVersion,
        },
      });
    };
    const post = async (moves: readonly UnitMove[]) => {
      const halves: UnitTransferRequest[] = [];
      for (const move of moves) halves.push(await prepared(move));
      if (corrects)
        return kernel.postUnitCorrection(context, actor, halves, settle);
      const half = (phase: CustodyPhase) =>
        halves.find((h) => h.subject.phase === phase) ?? null;
      return exchange
        ? kernel.postUnitExchange(
            context,
            actor,
            half('out') ?? refused(),
            half('back'),
            settle,
          )
        : (
            await kernel.postUnitTransfer(context, actor, {
              ...halves[0]!,
              within: settle,
            })
          ).booking;
    };
    // The unit was edited, or this same request committed, between the read
    // and the locks: read once more and try once, only if the same item still
    // moves between the same two places as the person confirmed.
    const reread = async (error: unknown) => {
      if (!(error instanceof CustodyImageChanged)) throw error;
      const moves: UnitMove[] = [];
      for (const move of unitStock.moves)
        moves.push({
          ...move,
          image: await this.#readUnitImage(request, binding, move.subject),
        });
      if (moves.some((m) => !m.image)) return refused('booking.tryAgain');
      return asReviewed(moves, reviewed)
        ? post(moves)
        : refused('booking.stockReviewChanged');
    };
    try {
      return (await post(unitStock.moves).catch(
        reread,
      )) as unknown as AppliedBooking;
    } catch (error) {
      if (error instanceof ExchangeMoveRefused) throw error.cause;
      // BOOKED-STOCK-1: which order's reservation stands in the way.
      if (
        error instanceof InventoryPostingError &&
        error.code === 'FULFILLMENT_RESERVATION_SHORTAGE'
      )
        throw await reservedUnitRefusal(
          this.service.queryGateway,
          view,
          // An order's hold stands in the way of the unit that goes out.
          unitStock.moves.at(-1)!.subject,
          error,
        );
      if (correction && error instanceof InventoryPostingError) {
        if (error.code === 'INVENTORY_PERIOD_CLOSED')
          return refused('booking.correctionPeriodClosed');
        if (error.code === 'INVENTORY_BACKDATE_LIMIT_EXCEEDED')
          return refused('booking.correctionStockTooLate');
      }
      const reason = unitStockRefusal(error, subject.effectiveAt !== null);
      if (reason) return refused(reason);
      throw error;
    }
  }

  /**
   * BOOKING-EDGES-1: which stage the unit that goes out takes over: the one
   * into which this record's own action put the unit it has, as its hold says,
   * so its next action finds the other where it starts. Where the first is by
   * now decides nothing: one that broke down does not make the other broken.
   * Null where this record has none, both stand alike, or this is an earlier
   * press again.
   */
  async #exchangeStage(
    request: Pick<Execution, 'context' | 'view' | 'definition'>,
    recordId: string,
    bookingId: string,
    unitId: string,
    bookingRevision?: unknown,
  ) {
    const { booking } = request.definition;
    if (booking?.operation !== 'swap') return null;
    const catalog = parsePinnedOperationCatalog(
      request.view.projections.operation.payload,
    );
    const links = exchangedLinks(catalog, booking);
    const back = catalog.find(
      (op) =>
        op.lifecycle === 'active' &&
        'booking' in op &&
        op.booking?.slotId === booking.slotId &&
        op.booking.operation === 'return',
    );
    if (!links.length || !back) return null;
    const booked = await this.#bookedUnit(
      request,
      back.operationId,
      recordId,
      bookingId,
    );
    if (
      !booked ||
      booked.unitId === unitId ||
      (bookingRevision !== undefined && booked.revision !== bookingRevision)
    )
      return null;
    return withTrustedRequestRead(
      this.service.pool,
      request.context,
      async (client) =>
        this.#stageToTake(client, request, {
          recordId,
          // Asked before the exchange: the record has the first one.
          heldId: booked.unitId,
          firstId: booked.unitId,
          unitId,
        }),
    );
  }

  /** `#exchangeStage` on one connection. `heldId` is the unit the record has
   * at that moment: the first before the exchange, the other once it is
   * written; then the other is locked for its move. */
  async #stageToTake(
    client: PoolClient,
    request: Pick<Execution, 'view' | 'definition'>,
    given: {
      readonly recordId: string;
      readonly heldId: string;
      readonly firstId: string;
      readonly unitId: string;
    },
  ) {
    const catalog = parsePinnedOperationCatalog(
      request.view.projections.operation.payload,
    );
    const links = exchangedLinks(catalog, request.definition.booking);
    const [link] = links;
    if (!link) return null;
    const storage = this.service.projection(PROJECTION_FAMILY_IDS.storageTarget)
      .payload as StorageTargetPayloadV1;
    const at = { entity: link.heldEntityId, field: link.heldStateFieldId };
    const { by } = await readHolds(
      client,
      request.view.release.releaseId,
      links,
      given.heldId,
      { recordId: given.recordId, relationId: link.relationId },
    );
    if (!by) return null;
    const [was, now] = await withModuleRuntimeRole(client, async () => [
      await readStage(client, storage, at, given.firstId),
      await readStage(
        client,
        storage,
        at,
        given.unitId,
        given.heldId === given.unitId ? 'update' : false,
      ),
    ]);
    const toStateId = stagePutBy(catalog, by) ?? was?.state;
    if (!toStateId || !now?.state || toStateId === now.state) return null;
    const ways = catalog.filter(
      (op) =>
        op.lifecycle === 'active' &&
        op.effect.kind === 'transitionStateEffect' &&
        op.effect.entity.targetId === at.entity &&
        op.effect.stateFieldId === at.field &&
        op.effect.fromStateId === now.state &&
        op.effect.toStateId === toStateId,
    );
    const operationIds = ways
      .filter((op) => ordinaryMove(op))
      .map((op) => op.operationId);
    return {
      stage: {
        entityId: at.entity,
        fromStateId: now.state,
        toStateId,
        firstStateId: was?.state ?? null,
        operationId: operationIds[0] ?? null,
        ...(operationIds.length ? { operationIds } : {}),
        ...(ways[0] && !operationIds.length
          ? { notHere: ways[0].operationId }
          : {}),
      } satisfies ExchangeStage,
      firstId: given.firstId,
      revision: now.revision,
    };
  }

  async previewExchangeStage(
    request: UnitStockPreviewRequest,
  ): Promise<ExchangeStage | null> {
    const planned = await this.#exchangeStage(
      request,
      request.recordId,
      request.bookingId,
      request.replacementResourceId ?? '',
    );
    return planned?.stage ?? null;
  }

  /** GOING-OUT-1: what the company asks before a booking is handed over, or
   * what is out is exchanged for another one, once it is written and before it
   * is kept. `refused`: whether that is why a press failed. */
  async #settleGoingOut(request: Execution): Promise<
    | {
        readonly ask: (client: PoolClient) => Promise<void>;
        readonly refused: (error: unknown) => boolean;
        readonly done: () => void;
      }
    | undefined
  > {
    const { recordId } = request.input as { readonly recordId: string };
    const [company] = request.authorization.legalEntityReadScopeIds;
    const ask = await this.#asksBeforeOut(request, recordId, company);
    if (!ask) return undefined;
    let [asked, why]: [boolean, unknown] = [true, undefined];
    return {
      refused: (error) => why !== undefined && error === why,
      done: () => {
        asked = false;
      },
      ask: async (client) => {
        const missing =
          asked &&
          (await ask(
            client,
            { entityId: request.definition.booking!.ownerEntity, recordId },
            true,
          ));
        if (!missing) return;
        try {
          refused('booking.notPaid', { why: missing });
        } catch (error) {
          why = error;
          throw new ExchangeMoveRefused(error);
        }
      },
    };
  }
  /** Whether this key's press is already done, by the engine's own receipt. */
  async #pressedBefore(request: Execution): Promise<boolean> {
    const { rows } = await withTrustedRequestRead(
      this.service.pool,
      request.context,
      (client) =>
        client.query<{ state: string }>(
          'SELECT north_star_internal.booking_possession_state($1,$2,$3,$4,NULL) AS state',
          [
            request.view.release.releaseId,
            request.definition.operationId,
            (request.input as { readonly recordId: string }).recordId,
            request.idempotencyKey,
          ],
        ),
    );
    return rows[0]?.state === 'replay';
  }
  /** The question, where this press puts something out: a hand-over does, and
   * an exchange of what is out. One that is only booked stays where it is. */
  async #asksBeforeOut(
    request: Pick<Execution, 'view' | 'context' | 'definition'>,
    recordId: string,
    company: string | undefined,
  ) {
    const { booking } = request.definition;
    if (booking?.operation !== 'start' && booking?.operation !== 'swap')
      return undefined;
    const ask = await goingOut(
      readableHere(this.service.queryGateway, request.view, company ?? null),
      request.view,
      this.service.projection(PROJECTION_FAMILY_IDS.storageTarget)
        .payload as StorageTargetPayloadV1,
      company ?? null,
      booking.ownerEntity,
    );
    if (!ask || booking.operation === 'start') return ask;
    // The booking engine's state read answers for a Hand over or a Return.
    const back = parsePinnedOperationCatalog(
      request.view.projections.operation.payload,
    ).find(
      (op) =>
        op.lifecycle === 'active' &&
        'booking' in op &&
        op.booking?.slotId === booking.slotId &&
        op.booking.operation === 'return',
    );
    const state =
      back && (await this.#linkedState(request, back.operationId, recordId));
    return !state || state.live?.state === 'inUse' ? ask : undefined;
  }
  /** The same before the yes: why it may not go out now, or null. */
  async previewGoingOut(
    request: Pick<Execution, 'view' | 'context' | 'definition'> & {
      readonly recordId: string;
      readonly company: string;
    },
  ): Promise<string | null> {
    const ask = await this.#asksBeforeOut(
      request,
      request.recordId,
      request.company,
    );
    return ask
      ? withTrustedRequestRead(this.service.pool, request.context, (client) =>
          ask(
            client,
            {
              entityId: request.definition.booking!.ownerEntity,
              recordId: request.recordId,
            },
            false,
          ),
        )
      : null;
  }

  /**
   * HIRE-CORRECT-1: what a correction must leave alone. A record billed by
   * meter readings keeps them as they were read, so it is refused; and a return
   * that opened a record about the unit is taken back only once that one is
   * cancelled, asked in the correction's own transaction.
   */
  async #settleCorrection(
    request: Execution,
    command: Readonly<Record<string, ImmutableJsonValue>>,
  ): Promise<((client: PoolClient) => Promise<void>) | undefined> {
    const { booking } = request.definition;
    // PAUSE-RENT-1: taking down time off corrects no hand-over and no return.
    if (booking?.operation !== 'correctActuals' || booking.records)
      return undefined;
    const { recordId } = request.input as { readonly recordId: string };
    const surface = request.view.projections.surface.payload;
    const plans =
      object(surface) && 'billingPlans' in surface
        ? BillingPlansSchema.parse(surface.billingPlans)
        : [];
    if (
      plans.some(
        ({ bindings }) =>
          bindings?.meterReadings &&
          registeredSemanticQueryFromPinnedView(
            request.view,
            bindings.evidenceQueryId,
          )?.sourceEntityId === booking.ownerEntity,
      )
    )
      return refused('booking.correctionMeterReadings');
    if (command.takeBack !== true) return undefined;
    const catalog = request.view.projections.operation.payload;
    const opens = parsePinnedOperationCatalog(catalog).find(
      (op) =>
        op.lifecycle === 'active' &&
        op.opens &&
        'booking' in op &&
        op.booking?.slotId === booking.slotId &&
        op.booking.operation === 'return',
    )?.opens;
    if (!opens) return undefined;
    const answer = await this.#ownerBookings(
      request,
      booking,
      recordId,
      request.authorization.legalEntityReadScopeIds,
    );
    const last = answer.corrections?.find((c) => c.slotId === booking.slotId);
    if (!last?.pressed || last.bookingId !== command.bookingId)
      return undefined;
    const field = compiledStateField(catalog, opens.entityId);
    const cancelled = field
      ? cancelledOnlyStates(catalog, opens.entityId, field)
      : new Set<string>();
    const openedId = openedRecordKey(last.pressed, 'record');
    const storage = this.service.projection(PROJECTION_FAMILY_IDS.storageTarget)
      .payload as StorageTargetPayloadV1;
    const entity = storage.entities.find((e) => e.entityId === opens.entityId);
    const column = entity?.columns.find((c) => c.canonicalFieldId === field);
    if (!entity) return refused();
    const open = async (client: PoolClient) => {
      const { rows } = await withModuleRuntimeRole(client, () =>
        client.query<{ state: string | null }>(
          `SELECT ${column ? quoteFulfillmentIdentifier(column.physicalName) : 'NULL'}::text AS state FROM ${fulfillmentTable(entity)}
            WHERE (tenant_id,environment_id,record_id)=($1,$2,$3) AND archived_at IS NULL`,
          [request.context.tenantId, request.context.environmentId, openedId],
        ),
      );
      const [opened] = rows;
      return !!opened && !(opened.state && cancelled.has(opened.state));
    };
    // Said before the engine is asked, and asked again in its transaction.
    if (
      await withTrustedRequestTransaction(
        this.service.pool,
        request.context,
        open,
      )
    )
      return refused('booking.correctionOpened');
    return async (client) => {
      if (!(await open(client))) return;
      try {
        refused('booking.correctionOpened');
      } catch (error) {
        throw new ExchangeMoveRefused(error);
      }
    };
  }

  /**
   * HIRE-CORRECT-1: the two dates of the record that follow its booking, where
   * the owner chose them, by that record's own edit in the booking's one
   * transaction. Only an end that this changes is written, so an agreed start
   * that differs from the booked one stays. Whether they follow is what the
   * person read: anything else is refused before an approval is spent.
   */
  async #settleDates(
    request: Execution,
    command: Readonly<Record<string, ImmutableJsonValue>>,
    reviewed: ImmutableJsonValue | undefined,
  ): Promise<((client: PoolClient) => Promise<void>) | undefined> {
    const { booking } = request.definition;
    if (booking?.bindingVersion === 'booking.exactSet/v1')
      return this.#settleSetDates(request, command, reviewed);
    // GOING-OUT-1: a hand-over after the booked end changes them as well.
    const late = booking?.operation === 'start' && command.interval;
    const declared =
      booking && (booking.operation === 'changeInterval' || late)
        ? ownerDatesOf(request.view, booking.slotId)
        : null;
    if (!booking || !declared) return undefined;
    if (typeof reviewed !== 'boolean')
      return refused('booking.datesReviewRequired');
    const { recordId } = request.input as { readonly recordId: string };
    const live = await this.#liveBooking(request, booking, recordId);
    // The booking moved on: the engine answers alone, with its stored result
    // for a press again (its dates were written with it) or a refusal.
    if (
      !live ||
      live.bookingId !== command.bookingId ||
      !(
        live.revision === command.bookingRevision ||
        // The clock said "over" since the page was read, and nothing else did.
        (live.over && live.revision - 1 === command.bookingRevision)
      )
    )
      return undefined;
    const values = changedOwnerDates(declared, command.interval, live);
    if (!(await this.#datesFollow(request, values, reviewed))) return undefined;
    // Two bookings by one pair of dates: they would no longer say the same.
    const shared = rolesByDates(
      request.view,
      booking.slotId,
      Object.keys(values),
    );
    if (live.others.some((b) => shared.has(b.slotId)))
      return refused('booking.datesShared');
    return this.#editDates(request, values);
  }

  /**
   * ROUTES-3B: the same for a set whose times change: the record has one pair
   * of dates, written once. Members that are booked by the same date have to
   * get the same moment, and nothing else on the record may be booked by it.
   */
  async #settleSetDates(
    request: Execution,
    command: Readonly<Record<string, ImmutableJsonValue>>,
    reviewed: ImmutableJsonValue | undefined,
  ): Promise<((client: PoolClient) => Promise<void>) | undefined> {
    const { booking } = request.definition;
    if (!booking || booking.operation !== 'changeInterval') return undefined;
    const slots = new Map(
      parsePinnedOperationCatalog(
        request.view.projections.operation.payload,
      ).flatMap((op) =>
        'booking' in op && op.booking
          ? [[op.operationId, op.booking.slotId] as const]
          : [],
      ),
    );
    const members = (Array.isArray(command.members) ? command.members : [])
      .filter(object)
      .map((member) => ({
        slotId: slots.get(String(member.operationId)) ?? refused(),
        bookingId: member.bookingId,
        bookingRevision: member.bookingRevision,
        interval: member.interval as ImmutableJsonValue | undefined,
      }));
    const dated = members.flatMap((member) => {
      const declared = ownerDatesOf(request.view, member.slotId);
      return declared ? [{ ...member, declared }] : [];
    });
    if (!dated.length) return undefined;
    if (typeof reviewed !== 'boolean')
      return refused('booking.datesReviewRequired');
    const { recordId } = request.input as { readonly recordId: string };
    const { bookings, zone } = await this.#ownerBookings(
      request,
      booking,
      recordId,
      request.authorization.legalEntityReadScopeIds,
    );
    const once = new Map<string, OwnerDate>();
    for (const member of dated) {
      const live = bookings.find((b) => b.bookingId === member.bookingId);
      // It moved on: the writer answers alone, as for one booking.
      if (!live || live.revision !== member.bookingRevision) return undefined;
      for (const date of ownerDatesOnce(member.declared, member.interval, {
        ...live,
        zone,
      })) {
        const known = once.get(date.fieldId);
        if (known && known.at !== date.at)
          return refused('booking.datesShared');
        once.set(date.fieldId, {
          ...date,
          changes: date.changes || known?.changes === true,
        });
      }
    }
    const values = Object.fromEntries(
      [...once.values()]
        .filter(({ changes }) => changes)
        .map(({ fieldId, value }) => [fieldId, value]),
    );
    if (!(await this.#datesFollow(request, values, reviewed))) return undefined;
    const shared = rolesByDates(request.view, '', Object.keys(values));
    const follows = new Set(dated.map(({ bookingId }) => bookingId));
    if (bookings.some((b) => shared.has(b.slotId) && !follows.has(b.bookingId)))
      return refused('booking.datesShared');
    return this.#editDates(request, values);
  }

  /** Whether the record's dates follow, which is what the person read. */
  async #datesFollow(
    request: Execution,
    values: Readonly<Record<string, ImmutableJsonValue>>,
    reviewed: boolean,
  ): Promise<boolean> {
    const { recordId } = request.input as { readonly recordId: string };
    const read = await this.service.queryGateway.invoke(request.view, {
      schemaVersion: SEMANTIC_QUERY_REQUEST_VERSION,
      queryId: request.readBackDefinition.queryId,
      arguments: request.authorization.readBackArguments,
    });
    const record = read.records[0];
    if (read.outcome !== 'exact' || record?.recordId !== recordId)
      return refused();
    const follows =
      Object.keys(values).length > 0 &&
      wayToEdit(
        request.view,
        request.definition.booking!.ownerEntity,
        record.values,
      ) === null;
    if (follows !== reviewed) return refused('booking.datesReviewChanged');
    return follows;
  }

  /** These dates, by the record's own edit in the booking's transaction. */
  #editDates(
    request: Execution,
    values: Readonly<Record<string, ImmutableJsonValue>>,
  ): (client: PoolClient) => Promise<void> {
    const { recordId } = request.input as { readonly recordId: string };
    const [company] = request.authorization.legalEntityReadScopeIds;
    const { editOwnerDates } = request;
    if (!company || !editOwnerDates) return refused();
    if (
      !ownerDatesUpdate(
        parsePinnedOperationCatalog(request.view.projections.operation.payload),
        request.definition.booking!.ownerEntity,
        Object.keys(values),
      )
    )
      return refused();
    return async (client) => {
      try {
        await joinRecordWrites(this.service.pool, request.context, client, () =>
          editOwnerDates(
            values,
            recordId,
            (request.input as { readonly expectedRevision: number })
              .expectedRevision,
            company,
            ownerDatesKey(request.idempotencyKey),
          ),
        );
      } catch (error) {
        throw new ExchangeMoveRefused(error);
      }
    };
  }

  /** The live booking of a role on this record, by the person's own read. */
  async #liveBooking(
    request: Pick<Execution, 'view' | 'authorization'>,
    booking: Booking,
    recordId: string,
  ) {
    const answer = await this.#ownerBookings(
      request,
      booking,
      recordId,
      request.authorization.legalEntityReadScopeIds,
    );
    const own = (b: { readonly slotId: string }) => b.slotId === booking.slotId;
    // GOING-OUT-1: or the one whose end is over, for the hand-over alone.
    const over =
      booking.operation === 'start' && !answer.bookings.some(own)
        ? answer.lapsed?.find(own)
        : undefined;
    const live = answer.bookings.find(own) ?? over;
    return (
      live && {
        ...live,
        over: over !== undefined,
        zone: answer.zone,
        others: answer.bookings.filter((b) => b !== live),
      }
    );
  }

  /** The bookings of a record, by the person's own read of them. */
  async #ownerBookings(
    request: Pick<Execution, 'view'>,
    booking: Booking,
    recordId: string,
    companies: readonly string[],
  ) {
    const queryId = ownerBookingsQuery(request.view, booking.ownerEntity);
    const query = queryId
      ? registeredSemanticQueryFromPinnedView(request.view, queryId)
      : undefined;
    const field =
      query && 'readModel' in query
        ? query.readModel?.resultFields.usage
        : undefined;
    if (!query || !field) return refused();
    const [company] = companies;
    const { records } = await this.service.queryGateway.invoke(request.view, {
      schemaVersion: SEMANTIC_QUERY_REQUEST_VERSION,
      queryId: query.queryId,
      arguments: {
        recordId,
        usage: { live: true },
        ...(query.legalEntityScope &&
          company && {
            [query.legalEntityScope.operand.parameterId]:
              query.legalEntityScope.cardinality === 'exactlyOne'
                ? company
                : [company],
          }),
      },
    });
    return BookingOwnerLiveSchema.parse(records[0]?.values[field]);
  }

  /** What an exchange writes beside the booking and the stock, in their
   * transaction: who has the units, and the stage of the one that goes out. */
  async #settleExchange(
    request: Execution,
    command: Readonly<Record<string, ImmutableJsonValue>>,
  ): Promise<((client: PoolClient) => Promise<void>) | undefined> {
    const passed = exchangedHold(request, command);
    if (!passed) return undefined;
    const planned = await this.#exchangeStage(
      request,
      passed.holderId,
      passed.bookingId,
      passed.unitId,
      command.bookingRevision,
    );
    if (planned && !planned.stage.operationId)
      return refused('booking.exchangeNoStage');
    const [company] = request.authorization.legalEntityReadScopeIds;
    const { pressUnitMove, mayPressUnitMove } = request;
    // One this person may not press is still asked for, and refused as such.
    const operationId =
      planned &&
      ((company
        ? await mayPressUnitMove?.(planned.stage.operationIds!, company)
        : null) ??
        planned.stage.operationId);
    return async (client) => {
      if (!(await writeExchange(client, passed))) return;
      // Asked again now that the hold went over: the record may have taken its
      // unit, or done its next step, since the stage was looked at.
      const now = await this.#stageToTake(client, request, {
        recordId: passed.holderId,
        heldId: passed.unitId,
        firstId: planned?.firstId ?? passed.unitId,
        unitId: passed.unitId,
      });
      if (!now && !planned) return;
      try {
        if (
          !now ||
          !operationId ||
          now.stage.fromStateId !== planned.stage.fromStateId ||
          now.stage.toStateId !== planned.stage.toStateId ||
          !company ||
          !pressUnitMove
        )
          return refused('booking.tryAgain');
        await joinRecordWrites(this.service.pool, request.context, client, () =>
          pressUnitMove(
            operationId,
            passed.unitId,
            now.revision,
            company,
            uuidV5(request.idempotencyKey, 'exchange\u0000stage'),
          ),
        );
      } catch (error) {
        throw new ExchangeMoveRefused(error);
      }
    };
  }

  /**
   * The unit this record's booking holds, from the booking engine's own state
   * read (0132). Null when that booking is neither live nor the one last
   * returned: the engine then refuses it, or answers a retry, on its own.
   * HIRE-FAULTS-2: for a Hand over once the hours are over, the revision is
   * the one after the clock's own step (`marked`), whether it was taken yet or
   * is taken by this press: the way out of the unit is numbered from there.
   */
  async #bookedUnit(
    request: Pick<Execution, 'context' | 'view'>,
    operationId: string,
    recordId: string,
    bookingId: string,
  ): Promise<{
    readonly unitId: string;
    readonly inUse: boolean;
    readonly revision: number;
    readonly marked: boolean;
  } | null> {
    const state = await this.#linkedState(request, operationId, recordId);
    const { live, latest } = withLapsedBooking(state);
    const booked = [live, latest].find((b) => b?.bookingId === bookingId);
    return booked?.resourceId
      ? {
          unitId: booked.resourceId,
          inUse: booked === live && live.state === 'inUse',
          revision: booked.revision,
          marked: booked === live && live.revision !== state.live?.revision,
        }
      : null;
  }

  /** WORDS-PLAIN: hours were refused, and the business has no time zone to read
   * them in. The engine's own word for it is that of a dozen other causes. */
  async #withoutCalendar(
    request: Execution,
    command: Readonly<Record<string, ImmutableJsonValue>>,
    error: unknown,
  ): Promise<unknown> {
    if (
      !(error instanceof Error) ||
      error.message !== 'booking.endpointUnavailable' ||
      !(object(command.interval) || Array.isArray(command.members))
    )
      return error;
    const { rowCount } = await withTrustedRequestRead(
      this.service.pool,
      request.context,
      (client) =>
        client.query(
          'SELECT 1 FROM platform.business_calendar_of(transaction_timestamp())',
        ),
    );
    return rowCount === 0 ? refusal('booking.noCalendar') : error;
  }

  /** The booking engine's own state read (0132), by a role's Hand over or
   * Return. */
  async #linkedState(
    request: Pick<Execution, 'context' | 'view'>,
    operationId: string,
    recordId: string,
  ): Promise<LinkedStepState> {
    try {
      return await withTrustedRequestRead(
        this.service.pool,
        request.context,
        async (client) =>
          (
            await client.query<{ state: LinkedStepState }>(
              'SELECT north_star_internal.booking_linked_state($1,$2,$3) AS state',
              [request.view.release.releaseId, operationId, recordId],
            )
          ).rows[0]!.state,
      );
    } catch (error) {
      const { code, message } = error as { code?: unknown; message?: unknown };
      if (
        code === 'P0001' &&
        typeof message === 'string' &&
        /^booking\.[A-Za-z]+$/u.test(message)
      )
        return refused(message);
      throw error;
    }
  }
}

export const BOOKING_CAPABILITY_EXECUTOR_FACTORY: PostgresCapabilityOperationExecutorFactory =
  {
    capabilityId: BOOKING_CAPABILITY,
    singleUseConfirmation: true,
    verificationRefusal: {
      code: 'SEMANTIC_OPERATION_INPUT_INVALID',
      reason: 'booking.endpointUnavailable',
    },
    create: (service) => new BookingCapabilityExecutor(service),
  };

export function registerBookingDueWork(
  pool: Pick<Pool, 'query'>,
): ScheduledWorker {
  const batchSize = 16;
  return {
    async poll() {
      await pool.query('SELECT platform.booking_sweep_due($1)', [batchSize]);
    },
  };
}
