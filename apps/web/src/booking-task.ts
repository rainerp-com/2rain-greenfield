/**
 * BOOKING-SLOT-UI slice 1 (docs/design-notes/BOOKING-SLOT-UI.md §2.1, §3.2,
 * §3.4, §3.5): the generic record Task's booking pieces. Nothing here is a
 * booking screen; each piece is a Task block any Customize-built type reuses.
 *
 * - T3: a Task condition or step value read from the owner's bookings read in
 *   its live mode (`usage: {live: true}`, answer `booking.ownerLive/v1`), read
 *   once per record render and shared by every Task of the page. An unreadable
 *   read makes every booking value unavailable (it throws), never null.
 * - T1: the interval input. Start and End are wall times in the business
 *   calendar's zone; a repeated local time asks which offset and is never
 *   resolved silently (S6).
 * - T6: plain sentences for booking refusals; marked rows return the Task to
 *   its entry step keeping the inputs.
 */
import { followsRole } from '../../../packages/canonical-model/src/booking-kind.js';
import { momentsOf, pauseNotice, pauseValue } from './booking-pauses.js';
import { stateLabelFromId } from './linked-step-review.js';
import {
  calledByNumber,
  labelOrName,
} from '../../../packages/canonical-model/src/called-by-number.js';
import { bookingStateLimit } from '../../../packages/canonical-model/src/booking.js';
import { boundFollowersOf } from '../../../packages/canonical-model/src/record-follower.js';
import {
  offsetLabel,
  resolveTypedEntry,
  zoneOffsetSeconds,
} from '../../../packages/canonical-model/src/date-time-field.js';
import {
  BOOKING_AVAILABILITY_BINDING,
  type SurfaceComposition,
} from '../../../packages/canonical-model/src/index.js';
import {
  BookingFreeAnswer,
  BookingOwnerLiveSchema,
  BookingIntervalValue,
  ResourceAvailabilityAnswer,
  type BookingExchange,
  type BookingExchangeReason,
  type BookingLost,
  type BookingRecorded,
  type BookingPauses,
  type LiveBooking,
  type ResourceAvailability,
} from '../../../packages/canonical-model/src/booking-binding-schema.js';
import {
  registeredSemanticQueryFromPinnedView,
  SEMANTIC_QUERY_REQUEST_VERSION,
  SemanticQueryPolicyDeniedError,
  type SemanticQueryGateway,
} from '../../../packages/runtime/src/semantic-query-gateway.js';
import { ownerBookingsQuery } from '../../../packages/runtime/src/booking-dates.js';
import { pinnedRecordReadQuery } from '../../../packages/runtime/src/record-read-state.js';
import {
  parsePinnedOperationCatalog,
  type SemanticOperationGateway,
  type ExchangeStage,
  type UnitStockPreview,
  type UnitStockRecord,
} from '../../../packages/runtime/src/semantic-operation-gateway.js';
import type { RequestRuntimeView } from '../../../packages/runtime/src/request-runtime-view.js';
import {
  bookingVerb,
  refusalCode,
  zoned,
} from '../../../packages/runtime/src/refusal-sentences.js';
// BOOKING-START-GUARD-1 fix round 1: the refusal sentences moved to the
// runtime package so the operations assistant reads the same table.
export {
  BOOKING_REFUSALS,
  LATE_RECORD_NOTE,
  bookingHandedOverAt,
  bookingRefusal,
  zoned,
  type BookingRefusalWords,
} from '../../../packages/runtime/src/refusal-sentences.js';

export type BookingReadCause = 'permission' | 'usageLimit' | 'failed';
export interface BookingRoleFact {
  readonly label: string;
  /** Name from the resource's own authorized read, never its id. */
  readonly name?: string;
  readonly state: string;
}

export type LiveBookings =
  | {
      readonly status: 'ready';
      readonly zone: string | null;
      readonly slots: ReadonlyMap<string, LiveBooking>;
      /** The unit's title under the person's own resource read, by booking. */
      readonly titles: ReadonlyMap<string, string>;
      /** Ordinary role facts derived from this same authorized read. */
      readonly facts?: readonly BookingRoleFact[];
      /** UNIT-EXCHANGE-1: its bookings that were exchanged, live or over. */
      readonly exchanged?: readonly BookingExchange[];
      /** EXCHANGE-ASKS-1: each exchange with the reason that was typed. */
      readonly exchangeReasons?: readonly BookingExchangeReason[];
      /** LOST-UNIT-1B: its bookings that ended because what they had is lost. */
      readonly lost?: readonly BookingLost[];
      /** HIRE-RIGHT-1: bookings that ended without a hand-over, and the Tasks
       * that may still record one. */
      readonly lapsed?: {
        readonly slots: ReadonlyMap<string, LiveBooking>;
        readonly actionIds: ReadonlySet<string>;
      };
      /** HIRE-CORRECT-1: what is recorded of a role's last use, by role. */
      readonly recorded?: readonly BookingRecorded[];
      /** PAUSE-RENT-1: by role that records them, when it did not work. */
      readonly pauses?: ReadonlyMap<string, BookingPauses>;
    }
  | { readonly status: 'unavailable'; readonly cause: BookingReadCause };

export { ownerBookingsQuery };
type Action = SurfaceComposition['actions'][number];
type Value = Action['steps'][number]['bindings'][number]['value'];
type BookingValue = Extract<Value, { source: 'booking' }>;

const actionBookingValues = (action: Action): BookingValue[] =>
  [
    ...action.conditions.map((c) => c.value),
    ...action.steps.flatMap((s) => s.bindings.map((b) => b.value)),
  ].filter((v): v is BookingValue => v.source === 'booking');

/** Whether any Task of the page reads a booking value (so the read is made). */
export function usesBookingValues(composition: SurfaceComposition): boolean {
  return composition.actions.some((a) => actionBookingValues(a).length > 0);
}

/** The slot an action reads its booking from (its first booking value). */
export function actionBookingSlot(action: Action): string | null {
  return actionBookingValues(action)[0]?.slotId ?? null;
}

/** The live state of the booking a Task acts on, or null. */
export function actionBookingState(
  bookings: LiveBookings | undefined,
  action: Action,
): string | null {
  const slotId = actionBookingSlot(action);
  return slotId && bookings?.status === 'ready'
    ? (bookings.slots.get(slotId)?.state ?? null)
    : null;
}

/**
 * SMALL-FIXES-1: what a Task by kind asks for nothing on a record that takes
 * one only (`neverAnswered` has its "change how many"): the box for another
 * line, which refuses every one, and "how many", which can be 1 alone. The
 * design keeps both; the first is not asked, the second is sent as 1.
 */
export function needlessInputs(
  view: RequestRuntimeView,
  action: Action,
): { readonly into?: string; readonly count?: string } {
  const never = view.neverAnswered;
  if (!never?.length) return {};
  const booked = new Map(
    parsePinnedOperationCatalog(view.projections.operation.payload).map(
      (op) => [op.operationId, 'booking' in op ? op.booking : undefined],
    ),
  );
  const one = new Set(never.map((id) => booked.get(id)?.slotId));
  for (const { operation, bindings } of action.steps) {
    const by = booked.get(operation.targetId);
    if (by?.kind !== 'class' || !one.has(by.slotId)) continue;
    const typed = (key: string) => {
      const value = bindings.find(
        ({ path }) => path.join('.') === `arguments.${key}`,
      )?.value;
      return value?.source === 'input' ? value.inputId : undefined;
    };
    const into =
      by.operation === 'chooseUnit' ? typed('intoRecordId') : undefined;
    const count = by.operation === 'hold' ? typed('quantity') : undefined;
    return { ...(into && { into }), ...(count && { count }) };
  }
  return {};
}

interface SlotBinding {
  readonly ownerEntity: string;
  readonly resourceEntity: string;
  readonly resourceReadPermission: string;
  readonly roleLabel: string;
  /** The field whose value stops bookings, where the owner chose one. */
  readonly blockFieldId?: string;
  /** KIND-COUNT-1: a booking that no longer fits its kind is only said. */
  readonly onlyTold?: true;
  /** The Hold by kind whose rule says which things suit the record that asks. */
  readonly suits?: string;
}
/** The slot's declared booking binding, from its active Hold operation. */
export function slotBinding(
  view: RequestRuntimeView,
  slotId: string,
): SlotBinding | null {
  const catalog = parsePinnedOperationCatalog(
    view.projections.operation.payload,
  );
  for (const op of catalog) {
    const b = (op as { booking?: Record<string, unknown> }).booking;
    if (
      op.lifecycle === 'active' &&
      b?.bindingVersion === 'booking.commitment/v1' &&
      b.slotId === slotId &&
      b.operation === 'hold'
    ) {
      // One operation of the booked type carries its block, whichever it is.
      const blockFieldId = catalog
        .filter((one) => one.lifecycle === 'active')
        .map(
          (one) =>
            (
              one as {
                booking?: {
                  resourceEntity?: string;
                  resourceBlocks?: { fieldId: string };
                };
              }
            ).booking,
        )
        .find(
          (one) =>
            one?.resourceEntity === b.resourceEntity && one?.resourceBlocks,
        )?.resourceBlocks?.fieldId;
      return {
        ownerEntity: String(b.ownerEntity),
        resourceEntity: String(b.resourceEntity),
        resourceReadPermission: String(b.resourceReadPermission),
        roleLabel: (op.label ?? '').replace(/^Hold\s+/u, ''),
        ...(blockFieldId ? { blockFieldId } : {}),
        ...(catalog.some((one) => {
          const pick = (one as { booking?: Record<string, unknown> }).booking;
          return (
            one.lifecycle === 'active' &&
            pick?.operation === 'chooseUnit' &&
            pick.short === 'warn' &&
            [pick.resourceEntity, pick.memberEntity].includes(b.resourceEntity)
          );
        }) && { onlyTold: true as const }),
        ...(b.kind === 'class' && b.resourceEligibility
          ? { suits: op.operationId }
          : {}),
      };
    }
  }
  return null;
}

type RawQuery = Record<string, unknown>;
function rawQueries(view: RequestRuntimeView): RawQuery[] {
  const payload = view.projections.query.payload as { queries?: unknown };
  return Array.isArray(payload.queries) ? (payload.queries as RawQuery[]) : [];
}
/** The resource's plain get under the slot's resource read permission. */
function resourceGet(view: RequestRuntimeView, binding: SlotBinding) {
  const q = rawQueries(view).find(
    (q) =>
      q.lifecycle === 'active' &&
      q.sourceEntityId === binding.resourceEntity &&
      q.queryType === 'get' &&
      q.tier === 'q0' &&
      q.permissionId === binding.resourceReadPermission &&
      !q.readModel,
  );
  return q
    ? registeredSemanticQueryFromPinnedView(view, String(q.queryId))
    : undefined;
}

export function bookingCode(error: unknown): string | null {
  return refusalCode(error, 'booking');
}

type Invoke = SemanticQueryGateway['invoke'];
/** The live bookings of one record, under this person's own read of them;
 * null where the release has no such read, or it finds no such record. */
export async function ownerLive(
  view: RequestRuntimeView,
  ownerEntity: string,
  recordId: string,
  scope: string | null,
  invoke: Invoke,
) {
  const queryId = ownerBookingsQuery(view, ownerEntity);
  const query = queryId
    ? registeredSemanticQueryFromPinnedView(view, queryId)
    : undefined;
  const usageField =
    query && 'readModel' in query
      ? query.readModel?.resultFields.usage
      : undefined;
  if (!query || !usageField) return null;
  const scopeArgument = query.legalEntityScope
    ? {
        [query.legalEntityScope.operand.parameterId]:
          query.legalEntityScope.cardinality === 'exactlyOne' ? scope : [scope],
      }
    : {};
  if (query.legalEntityScope && !scope) return null;
  const result = await invoke(view, {
    schemaVersion: SEMANTIC_QUERY_REQUEST_VERSION,
    queryId: query.queryId,
    arguments: { recordId, ...scopeArgument, usage: { live: true } },
  });
  const row = result.records[0];
  if (result.outcome !== 'exact' || !row || row.archived) return null;
  const answer = BookingOwnerLiveSchema.parse(row.values[usageField]);
  return answer.ownerRef.recordId === recordId ? answer : null;
}

/**
 * Reads the owner's live bookings once for the record. A permission refusal,
 * a usage limit and any other failure each keep their own cause (§3.2.4).
 */
/** Compact, faithful role facts from the owner's already-authorized live
 * booking answer and the separately governed resource names. Nothing assigned
 * is inferred from the promised order, a stock location, or a raw identifier. */
export function bookedRoleFacts(
  roles: ReadonlyMap<string, string>,
  bookings: Extract<LiveBookings, { status: 'ready' }>,
  byKind: ReadonlySet<string> = new Set(),
): readonly BookingRoleFact[] {
  return [...roles].map(([slotId, label]) => {
    const live = bookings.slots.get(slotId);
    const lapsed = bookings.lapsed?.slots.get(slotId);
    const last = bookings.recorded?.find((one) => one.slotId === slotId);
    const lost = bookings.lost?.find((one) => one.slotId === slotId);
    if (live) {
      if (live.unitLost) return { label, state: 'Unit lost' };
      const state = { hold: 'Held', confirmed: 'Booked', inUse: 'In use' }[
        live.state
      ];
      if (live.groupId) return { label, state: `${state} in a group` };
      const name = bookings.titles.get(live.bookingId);
      if (byKind.has(slotId))
        return {
          label,
          ...(name ? { name } : {}),
          state: `${state} · ${live.quantity ?? '1'} requested by kind`,
        };
      return {
        label,
        ...(name ? { name } : {}),
        state: state + (name ? '' : ' · Name not shown'),
      };
    }
    if (lapsed) {
      const name = bookings.titles.get(lapsed.bookingId);
      return {
        label,
        ...(name ? { name } : {}),
        state: 'Previous booking lapsed',
      };
    }
    if (lost) return { label, state: 'Previous unit lost' };
    if (last) {
      const name = !last.exchanged && bookings.titles.get(last.bookingId);
      // A returned/exchanged role is historical, not a new assignment.
      return {
        label,
        ...(name ? { name } : {}),
        state: last.state === 'returned' ? 'Returned' : 'Previous use recorded',
      };
    }
    return { label, state: 'Unassigned' };
  });
}

export async function loadLiveBookings(
  view: RequestRuntimeView,
  composition: SurfaceComposition,
  recordId: string,
  scope: string | null,
  invoke: Invoke,
  /** Whether a field is plain text (the unit's title is its name field). */
  isText: (fieldId: string) => boolean,
): Promise<LiveBookings> {
  const slots = [
    ...new Set(
      composition.actions.flatMap((a) =>
        actionBookingValues(a).map((v) => v.slotId),
      ),
    ),
  ];
  try {
    const bindings = new Map<string, SlotBinding | null>(
      slots.map((s) => [s, slotBinding(view, s)]),
    );
    const owners = new Set([...bindings.values()].map((b) => b?.ownerEntity));
    if (owners.size !== 1 || owners.has(undefined))
      return { status: 'unavailable', cause: 'failed' };
    const answer = await ownerLive(
      view,
      [...owners][0]!,
      recordId,
      scope,
      invoke,
    );
    if (!answer) return { status: 'unavailable', cause: 'failed' };
    const live = new Map<string, LiveBooking>();
    for (const booking of answer.bookings) {
      if (live.has(booking.slotId))
        return { status: 'unavailable', cause: 'failed' };
      live.set(booking.slotId, booking);
    }
    // Its booking stands as it was agreed: the engine takes it up from there.
    const lapsed = new Map<string, LiveBooking>();
    for (const booking of answer.lapsed ?? [])
      if (!live.has(booking.slotId))
        lapsed.set(booking.slotId, { ...booking, state: 'confirmed' });
    const titles = new Map<string, string>();
    for (const [slotId, booking] of [...live, ...lapsed]) {
      const binding = bindings.get(slotId);
      if (!binding || !booking.resourceId || booking.groupId) continue;
      const title = await resourceTitle(
        view,
        binding,
        booking.resourceId,
        scope,
        invoke,
        isText,
      ).catch(() => null);
      if (title) titles.set(booking.bookingId, title);
    }
    // A returned unit may still be named as history, under the same
    // resource query and scope as a live unit. Never guess after exchange.
    for (const returned of answer.corrections ?? []) {
      const binding = bindings.get(returned.slotId);
      if (
        !binding ||
        returned.state !== 'returned' ||
        !returned.resourceId ||
        returned.exchanged ||
        live.has(returned.slotId) ||
        titles.has(returned.bookingId)
      )
        continue;
      const title = await resourceTitle(
        view,
        binding,
        returned.resourceId,
        scope,
        invoke,
        isText,
      ).catch(() => null);
      if (title) titles.set(returned.bookingId, title);
    }
    const result: Extract<LiveBookings, { status: 'ready' }> = {
      status: 'ready',
      zone: answer.zone,
      slots: live,
      titles,
      ...(answer.exchanged && { exchanged: answer.exchanged }),
      ...(answer.exchangeReasons && {
        exchangeReasons: answer.exchangeReasons,
      }),
      ...(answer.lost && { lost: answer.lost }),
      ...(lapsed.size && {
        lapsed: {
          slots: lapsed,
          actionIds: new Set(
            composition.actions
              .filter(
                (a) =>
                  a.steps.length === 1 &&
                  firstStepBooking(view, a)?.operation === 'start',
              )
              .map((a) => a.actionId),
          ),
        },
      }),
      ...(answer.corrections && { recorded: answer.corrections }),
      ...(answer.pauses && {
        pauses: new Map(answer.pauses.map((one) => [one.slotId, one])),
      }),
    };
    return {
      ...result,
      facts: bookedRoleFacts(
        new Map(
          [...bindings].flatMap(([slot, binding]) =>
            binding ? [[slot, binding.roleLabel] as const] : [],
          ),
        ),
        result,
        new Set(
          slots.filter((slotId) =>
            followsRole(view.projections.operation.payload, {
              slotId,
              kind: 'class',
            }),
          ),
        ),
      ),
    };
  } catch (error) {
    return { status: 'unavailable', cause: bookingReadCause(error) };
  }
}

/**
 * HIRE-RIGHT-1: the bookings as one Task sees them. Where a role's last booking
 * ended without a hand-over, Hand over still acts on it; every other Task
 * finds nothing booked, so a new booking may be made as before.
 */
export function bookingsFor<T extends LiveBookings | undefined>(
  bookings: T,
  action: Action,
): T {
  if (bookings?.status !== 'ready' || !bookings.lapsed) return bookings;
  const slotId = actionBookingSlot(action);
  const lapsed = slotId && bookings.lapsed.slots.get(slotId);
  return lapsed && bookings.lapsed.actionIds.has(action.actionId)
    ? { ...bookings, slots: new Map([...bookings.slots, [slotId, lapsed]]) }
    : bookings;
}

/** The pages of the release, as the surface runtime reads them. */
type ListedSurfaces = readonly {
  readonly dataSourceQueryId: string;
  readonly list?:
    | {
        readonly columns: readonly {
          readonly field: string;
          readonly statusRoles?:
            | readonly { readonly value: string; readonly role: string }[]
            | undefined;
        }[];
      }
    | null
    | undefined;
}[];

/**
 * GREEN-TAG-1: a stage the owner marked "attention" on a type that is booked:
 * its records may be booked and handed over, and the person is told so first.
 * Read from the type's own lists, where the owner's stage roles stand.
 */
export function attentionState(
  view: RequestRuntimeView,
  surfaces: ListedSurfaces,
  entityId: string,
  value: (fieldId: string) => unknown,
): string | null {
  for (const surface of surfaces) {
    if (
      registeredSemanticQueryFromPinnedView(view, surface.dataSourceQueryId)
        ?.sourceEntityId !== entityId
    )
      continue;
    for (const column of surface.list?.columns ?? []) {
      const now = value(column.field);
      if (
        typeof now === 'string' &&
        column.statusRoles?.some(
          (entry) => entry.value === now && entry.role === 'attention',
        )
      )
        return now;
    }
  }
  return null;
}

/** The caution on a hand-over: what goes out is in such a stage now. */
export async function handOverCaution(
  view: RequestRuntimeView,
  surfaces: ListedSurfaces,
  action: Action,
  bookings: LiveBookings | undefined,
  scope: string | null,
  invoke: Invoke,
  stateWords: (stateId: string, entityId: string) => string,
): Promise<string | null> {
  const booking = firstStepBooking(view, action) as
    (StepBooking & { slotId?: string }) | undefined;
  if (booking?.operation !== 'start' || !booking.slotId) return null;
  const binding = slotBinding(view, booking.slotId);
  const live =
    bookings?.status === 'ready'
      ? bookings.slots.get(booking.slotId)
      : undefined;
  const get = binding && resourceGet(view, binding);
  if (!binding || !get || !live?.resourceId) return null;
  const { records } = await invoke(view, {
    schemaVersion: SEMANTIC_QUERY_REQUEST_VERSION,
    queryId: get.queryId,
    arguments: {
      recordId: live.resourceId,
      includeArchived: false,
      ...(get.legalEntityScope
        ? {
            [get.legalEntityScope.operand.parameterId]:
              get.legalEntityScope.cardinality === 'exactlyOne'
                ? scope
                : [scope],
          }
        : {}),
    },
  });
  const state = attentionState(
    view,
    surfaces,
    binding.resourceEntity,
    (fieldId) => records[0]?.values[fieldId],
  );
  return state
    ? cautionSentence(
        (bookings?.status === 'ready'
          ? bookings.titles.get(live.bookingId)
          : undefined) ?? 'It',
        stateWords(state, binding.resourceEntity),
      )
    : null;
}

export const cautionSentence = (what: string, state: string): string =>
  `${what} is marked: ${state}. You can still confirm.`;

/** §3.2.4: a permission refusal, a usage limit, or any other failure. */
export function bookingReadCause(error: unknown): BookingReadCause {
  if (error instanceof SemanticQueryPolicyDeniedError) return 'permission';
  if (bookingCode(error) === 'booking.usageLimit') return 'usageLimit';
  return 'failed';
}

export async function resourceTitle(
  view: RequestRuntimeView,
  binding: SlotBinding,
  resourceId: string,
  scope: string | null,
  invoke: Invoke,
  isText: (fieldId: string) => boolean,
): Promise<string | null> {
  const get = resourceGet(view, binding);
  return get ? recordTitle(view, get, resourceId, scope, invoke, isText) : null;
}

/** A record's title under the person's own read: its name, else its first text. */
export async function recordTitle(
  view: RequestRuntimeView,
  get: NonNullable<ReturnType<typeof registeredSemanticQueryFromPinnedView>>,
  resourceId: string,
  scope: string | null,
  invoke: Invoke,
  isText: (fieldId: string) => boolean,
): Promise<string | null> {
  const result = await invoke(view, {
    schemaVersion: SEMANTIC_QUERY_REQUEST_VERSION,
    queryId: get.queryId,
    arguments: {
      recordId: resourceId,
      includeArchived: false,
      ...(get.legalEntityScope
        ? {
            [get.legalEntityScope.operand.parameterId]:
              get.legalEntityScope.cardinality === 'exactlyOne'
                ? scope
                : [scope],
          }
        : {}),
    },
  });
  const record = result.records[0];
  if (result.outcome !== 'exact' || record?.recordId !== resourceId)
    return null;
  if (get.queryType === 'aggregate') return null;
  const textFields = get.selections
    .map((s: { fieldId: string }) => s.fieldId)
    .filter((f: string) => isText(f));
  // NUMBER-OWN-1: a type its owner calls by its number says so in its keys.
  const catalog = view.projections.query.payload;
  const called = calledByNumber(catalog, get.sourceEntityId)?.numberFieldId;
  const field =
    textFields.find((f: string) => f === called) ??
    textFields.find((f: string) => f.endsWith('_name')) ??
    textFields[0];
  const value = field
    ? labelOrName(catalog, record, field, record.values[field] ?? null)
    : undefined;
  return typeof value === 'string' && value ? value : null;
}

/**
 * T3: one field of the slot's live booking. `state` is null only when the
 * read succeeded and nothing is live, and 'group' for a set's booking, which
 * these Tasks ignore. Any other field of a missing or group booking, and every
 * field of an unreadable read, is unavailable (throws).
 */
export function bookingValue(
  bookings: LiveBookings | undefined,
  slotId: string,
  field: BookingValue['field'],
): string | number | null {
  if (!bookings || bookings.status !== 'ready')
    throw new Error('The bookings read is unavailable.');
  const last = bookings.recorded?.find((r) => r.slotId === slotId);
  if (field === 'recordedBookingId') return last?.bookingId ?? null;
  if (field === 'recordedRevision') return last?.revision ?? null;
  if (field === 'evidenceId' || field === 'evidenceRevision')
    return last?.[field] ?? null;
  if (field === 'recorded') {
    return !last ? null : last.state === 'inUse' ? 'out' : 'returned';
  }
  switch (field) {
    case 'pauseState':
    case 'pausedBookingId':
    case 'pausedRevision':
    case 'lastPauseId':
    case 'lastPauseRevision':
    case 'stopState':
    case 'collectedState':
    case 'stopId':
    case 'stopRevision':
    case 'collectedId':
    case 'collectedRevision':
    case 'momentId':
    case 'momentRevision':
    case 'stopEntry':
    case 'collectedEntry':
      return pauseValue(bookings.pauses?.get(slotId), field);
  }
  const booking = bookings.slots.get(slotId);
  if (field === 'state')
    return booking ? (booking.groupId ? 'group' : booking.state) : null;
  if (!booking || booking.groupId)
    throw new Error('No booking of this role is live.');
  switch (field) {
    case 'bookingId':
      return booking.bookingId;
    case 'revision':
      return booking.revision;
    case 'start':
      return booking.agreed.start;
    case 'end':
      return booking.agreed.end;
    case 'holdUntil':
      if (!booking.deadline) throw new Error('The hold has no deadline.');
      return booking.deadline;
    case 'resource': {
      const title = bookings.titles.get(booking.bookingId);
      if (!title) throw new Error('The unit cannot be shown.');
      return title;
    }
  }
}

/** §3.2.4: the page's sentence when the bookings read cannot be had. */
export function bookingReadSentence(
  cause: BookingReadCause,
  owner: string,
): string {
  return cause === 'permission'
    ? `You cannot see this ${owner}'s bookings.`
    : cause === 'usageLimit'
      ? `This ${owner} has more booking records than can be shown here, so booking is switched off on this page. Ask your administrator.`
      : `This ${owner}'s bookings could not be read just now. Try again.`;
}

/** Wall time as shown: `2031-03-04 09:00`, without seconds. */
const wall = (value: string) => value.replace('T', ' ').slice(0, 16);

/** The past participle a review refusal names, per operation. */
function bookingReviewVerb(operation: string): string {
  return (
    (
      {
        start: 'handed over',
        return: 'returned',
        cancel: 'cancelled',
        changeInterval: 'changed',
        swap: 'exchanged',
      } as Record<string, string>
    )[operation] ?? 'confirmed'
  );
}

/**
 * §3.2.5-6: what Confirm and Cancel act on, pinned at review: the unit's
 * title, the hours and the state. Without the title it is a refusal (S9), so
 * nobody confirms a booking whose unit they cannot see.
 */
export function bookingReview(
  bookings: LiveBookings | undefined,
  slotId: string,
  resource: string,
  operation = 'confirm',
):
  | {
      readonly unit: string;
      readonly hours: string;
      readonly held: string;
      readonly deadline: string | null;
    }
  | { readonly refusal: string } {
  const unit = (() => {
    try {
      return String(bookingValue(bookings, slotId, 'resource'));
    } catch {
      return null;
    }
  })();
  if (!unit || !bookings || bookings.status !== 'ready')
    return {
      refusal: `You cannot see which ${resource} this booking holds, so it cannot be ${bookingReviewVerb(operation)} here.`,
    };
  const booking = bookings.slots.get(slotId)!;
  return {
    unit,
    hours: `${zoned(booking.agreed.start, bookings.zone)} – ${zoned(booking.agreed.end, bookings.zone)}`,
    held:
      booking.state === 'hold' && booking.deadline
        ? `held until ${zoned(booking.deadline, bookings.zone).slice(11)}`
        : booking.state === 'confirmed'
          ? 'confirmed'
          : booking.state === 'inUse'
            ? 'handed over'
            : booking.state,
    deadline: booking.state === 'hold' ? booking.deadline : null,
  };
}

/**
 * UNIT-STOCK-2: what each step of a Task moves in stock, read when the person
 * reviews it: the item and both places by name, under their own reads, and the
 * three records the confirmed input carries. Another item or place at the
 * confirmation is refused. A name the person may not see is a refusal, so
 * nobody confirms a movement they cannot read.
 */
export interface StockReview {
  readonly lines: readonly string[];
  /** By step: added to that step's arguments when it is confirmed. */
  readonly arguments: Readonly<Record<string, UnitStockPreview['arguments']>>;
}
export async function stockReview(
  view: RequestRuntimeView,
  action: Action,
  bookings: LiveBookings | undefined,
  recordId: string,
  scope: string | null,
  gateways: {
    readonly operationGateway: Pick<
      SemanticOperationGateway,
      'previewUnitStock'
    >;
    readonly queryGateway: Pick<SemanticQueryGateway, 'invoke'>;
  },
  isText: (fieldId: string) => boolean,
  /** What the person entered: the other unit of an exchange. */
  inputs: Readonly<Record<string, string>> = {},
): Promise<StockReview | { readonly refusal: string } | null> {
  const catalog = parsePinnedOperationCatalog(
    view.projections.operation.payload,
  );
  const lines: string[] = [];
  const args: Record<string, UnitStockPreview['arguments']> = {};
  for (const step of action.steps) {
    const booking = (
      catalog.find((op) => op.operationId === step.operation.targetId) as
        | {
            booking?: {
              slotId?: string;
              operation?: string;
              stock?: { operationId: string };
            };
          }
        | undefined
    )?.booking;
    // A correction says its own (`correctionReview`).
    if (
      !booking?.stock ||
      !booking.slotId ||
      !scope ||
      booking.operation === 'correctActuals'
    )
      continue;
    const moved = await gateways.operationGateway.previewUnitStock(
      view as never,
      step.operation.targetId,
      recordId,
      String(bookingValue(bookings, booking.slotId, 'bookingId')),
      scope,
      exchangedFor(action, inputs) ?? undefined,
    );
    if (!moved) {
      lines.push(
        booking.operation === 'swap'
          ? 'This moves no stock: nothing was handed over yet. The hand-over will move the other one.'
          : booking.operation === 'start'
            ? 'This moves no stock: it is own equipment.'
            : 'This moves no stock: the unit went out before its role moved stock, or as own equipment.',
      );
      continue;
    }
    // An exchange says both: the one that comes back, then the one that goes.
    for (const move of [moved, ...(moved.goesOut ? [moved.goesOut] : [])]) {
      const names = await stockNames(
        view,
        move,
        scope,
        gateways.queryGateway.invoke.bind(gateways.queryGateway),
        isText,
      );
      if (!names)
        return {
          refusal:
            'You cannot see the item or the places this moves stock between, so it cannot be confirmed here. Ask whoever manages roles.',
        };
      const [item, from, to] = names;
      lines.push(
        `${booking.operation !== 'swap' ? 'Stock' : move === moved && moved.goesOut ? 'Comes back to stock' : 'Leaves stock'}: ${move.quantity} ${move.unit} of ${item} moves from ${from} to ${to}.`,
      );
    }
    args[step.stepId] = moved.arguments;
  }
  return lines.length ? { lines, arguments: args } : null;
}

/** The item, where it leaves and where it goes, by name, under the person's own
 * reads; null when one of them cannot be seen. */
export async function stockNames(
  view: RequestRuntimeView,
  move: Pick<UnitStockPreview, 'item' | 'from' | 'to'>,
  scope: string | null,
  invoke: Invoke,
  isText: (fieldId: string) => boolean,
): Promise<readonly [string, string, string] | null> {
  const name = async (of: UnitStockRecord) => {
    const get = registeredSemanticQueryFromPinnedView(view, of.queryId);
    return get
      ? await recordTitle(view, get, of.recordId, scope, invoke, isText).catch(
          () => null,
        )
      : null;
  };
  const [item, from, to] = [
    await name(move.item),
    await name(move.from),
    await name(move.to),
  ];
  return item && from && to ? [item, from, to] : null;
}

/** The other unit an exchange Task names: what its input holds, or null. */
export function exchangedFor(
  action: Action,
  inputs: Readonly<Record<string, string>>,
): string | null {
  const value = action.steps[0]?.bindings.find(
    (b) => b.path.join('.') === 'arguments.replacementResourceId',
  )?.value;
  return value?.source === 'input' ? inputs[value.inputId] || null : null;
}

/**
 * UNIT-EXCHANGE-1: an exchange in words before anybody confirms it: what goes
 * out, what comes back, for how long, and that nothing else changes. Another
 * unit that is not free for the rest of the booking is refused here with its
 * reason. The booking engine decides again when it is confirmed; a person who
 * may not read availability is told that it is checked then.
 */
export async function exchangeReview(
  view: RequestRuntimeView,
  action: Action,
  bookings: LiveBookings | undefined,
  recordId: string,
  scope: string | null,
  inputs: Readonly<Record<string, string>>,
  invoke: Invoke,
  isText: (fieldId: string) => boolean,
  now: number,
  mayRead: (queryId: string) => Promise<boolean>,
  statedAt: string | null,
  /** BOOKING-EDGES-1: which stage the other one takes over, if any. */
  stageOf: (
    operationId: string,
    bookingId: string,
    other: string,
  ) => Promise<ExchangeStage | null> = () => Promise.resolve(null),
  /** EXCHANGE-ASKS-1: what the company wants to know of it. */
  asks?: (
    operationId: string,
    booking: {
      readonly id: string;
      readonly revision: number;
      readonly resourceId: string;
    },
    other: string,
    names: { readonly first: string; readonly other: string },
  ) => Promise<{ readonly refusal: string } | { readonly line: string } | null>,
): Promise<
  | {
      readonly lines: readonly string[];
      /** What the owner's rules on the other one's action warn of. */
      readonly warnings?: readonly string[];
    }
  | { readonly refusal: string }
  | null
> {
  const other = exchangedFor(action, inputs);
  const slotId = actionBookingSlot(action);
  if (!other || !slotId || bookings?.status !== 'ready') return null;
  const booking = bookings.slots.get(slotId);
  const binding = slotBinding(view, slotId);
  if (!booking || !binding) return null;
  const title = await resourceTitle(
    view,
    binding,
    other,
    scope,
    invoke,
    isText,
  ).catch(() => null);
  if (!title)
    return {
      refusal:
        'The other one can no longer be found, or you cannot see it. Choose another one.',
    };
  if (booking.resourceId === other)
    return {
      refusal: `${title} is the one this booking has already. Choose another one.`,
    };
  const operationId = action.steps[0]?.operation.targetId;
  const asked =
    operationId && booking.resourceId
      ? await asks?.(
          operationId,
          {
            id: booking.bookingId,
            revision: booking.revision,
            resourceId: booking.resourceId,
          },
          other,
          {
            first: bookings.titles.get(booking.bookingId) ?? 'The first one',
            other: title,
          },
        )
      : null;
  if (asked && 'refusal' in asked) return asked;
  const out = booking.state === 'inUse';
  const { from, end, overdue, seenUntil } = exchangeWindow(
    booking,
    now,
    statedAt,
  );
  const ask = (until: Date) =>
    freeFor(view, binding, slotId, other, recordId, scope, {
      from,
      end: until,
      invoke,
      mayRead,
    });
  const free = await ask(end);
  // Past its agreed end only this moment is asked, as the engine does; what is
  // booked in the days after it is said, not refused.
  const later =
    overdue && free === true
      ? await ask(new Date(now + OVERDUE_LOOK_MS))
      : null;
  const words = exchangeWords({
    free,
    overdue,
    later,
    seenUntil,
    first: bookings.titles.get(booking.bookingId) ?? 'The first one',
    other: title,
    out,
    until: booking.agreed.end,
    zone: bookings.zone,
  });
  if ('refusal' in words || !operationId) return words;
  const lines = [...words.lines, ...(asked ? [asked.line] : [])];
  const stage = await stageOf(operationId, booking.bookingId, other);
  if (!stage) return { lines };
  const said = exchangeStageWords(
    stage,
    bookings.titles.get(booking.bookingId) ?? 'The first one',
    title,
    parsePinnedOperationCatalog(view.projections.operation.payload).find(
      (op) => op.operationId === (stage.operationId ?? stage.notHere),
    )?.label ?? 'its own action',
  );
  return 'refusal' in said
    ? said
    : {
        lines: [...lines, said.line],
        ...(stage.warnings ? { warnings: stage.warnings } : {}),
      };
}

/** BOOKING-EDGES-1: the record goes on having one at the stage its own action
 * put the first at, or the exchange is refused before the yes, with what to do
 * instead; a rule of the owner's in its own words. */
export function exchangeStageWords(
  stage: ExchangeStage,
  first: string,
  other: string,
  action: string,
): { readonly line: string } | { readonly refusal: string } {
  const at = (id: string) => stateLabelFromId(id, stage.entityId);
  const [from, to] = [at(stage.fromStateId), at(stage.toStateId)];
  const has = `This record has ${first} as ${to}.`;
  const instead = `Choose another one, or press Return for ${first} and book ${other} by itself.`;
  if (!stage.operationId)
    return {
      refusal: stage.notHere
        ? `${has} ${action} moves ${other} from ${from} to ${to}, but it cannot be pressed inside an exchange: it needs an approval, asks for more, or does a step of its own. ${instead}`
        : `${has} No action moves ${other} from ${from} to ${to}, so ${other} cannot take its place. ${instead}`,
    };
  if (stage.denied)
    return {
      refusal: `${has} ${other} would have to be moved to ${to} too (${action}), which you may not do. Ask somebody who may.`,
    };
  if (stage.refusal)
    return {
      refusal: `${other} would have to be moved to ${to} too (${action}). ${stage.refusal}`,
    };
  const stays = stage.firstStateId === null ? '' : ` ${at(stage.firstStateId)}`;
  return {
    line: `This record has ${other} from then on, and ${other} moves from ${from} to ${to} (${action}), where this record had ${first}. ${first} stays${stays} until somebody moves it on its own page.`,
  };
}

type FreeAnswer =
  true | (ResourceAvailability & { readonly ineligible?: true }) | null;
/** How far ahead an overdue booking looks for who has the other one next. */
const OVERDUE_LOOK_MS = 14 * 86_400_000;
/** The longest stretch one availability read answers (0131). */
const LONGEST_LOOK_MS = 400 * 86_400_000;

/** The time the other one has to be free for: from the stated time, or now, to
 * the agreed end; a booking past its end asks about the moment itself. */
export function exchangeWindow(
  booking: Pick<LiveBooking, 'state' | 'agreed'>,
  now: number,
  statedAt: string | null,
): {
  readonly from: Date;
  readonly end: Date;
  readonly overdue: boolean;
  /** The booking goes on longer than one read answers: seen until here. */
  readonly seenUntil: string | null;
} {
  const out = booking.state === 'inUse';
  const ends = Date.parse(booking.agreed.end);
  const from = out
    ? statedAt
      ? Math.min(now, Date.parse(statedAt))
      : now
    : Math.max(now, Date.parse(booking.agreed.start));
  const wanted = Math.max(from + 60_000, out ? now : from, ends);
  const end = new Date(Math.min(wanted, from + LONGEST_LOOK_MS));
  return {
    from: new Date(from),
    end,
    overdue: out && ends <= now,
    seenUntil: end.getTime() < wanted ? end.toISOString() : null,
  };
}

/** What is said of an exchange once it is known whether the other is free. */
export function exchangeWords(of: {
  /** Free, why not, or null when this person may not read it. */
  readonly free: FreeAnswer;
  /** The agreed end has passed and the first one is still out. */
  readonly overdue?: boolean;
  /** For an overdue booking: whether the other is free in the days to come. */
  readonly later?: FreeAnswer;
  /** Set when the end of the booking is further away than could be read. */
  readonly seenUntil?: string | null;
  readonly first: string;
  readonly other: string;
  readonly out: boolean;
  readonly until: string;
  readonly zone: string | null;
}): { readonly lines: readonly string[] } | { readonly refusal: string } {
  const { free, first, other, out, zone } = of;
  const until = zoned(of.until, zone);
  if (free !== null && free !== true) {
    const taken = free.segments?.find((s) => Number(s.remaining) <= 0);
    return {
      refusal: free.ineligible
        ? `${other} is not allowed for this record. Choose another one.`
        : free.blocked
          ? `${other} is marked unavailable and cannot be booked. Choose another one.`
          : `${other} is not free for the rest of this booking, until ${until}: it is taken${taken ? ` from ${zoned(taken.start, zone)}` : ''} by another booking. Choose another one.`,
    };
  }
  const soon =
    of.later && of.later !== true
      ? of.later.segments?.find((s) => Number(s.remaining) <= 0)
      : undefined;
  return {
    lines: [
      out
        ? `${first} comes back and ${other} goes out. ${of.overdue ? `This booking was to end ${until} and goes on until ${other} is returned.` : `The booking goes on until ${until}.`}`
        : `This booking takes ${other} instead of ${first}, for the same hours. Nothing is handed over yet.`,
      ...(soon
        ? [
            `${other} is ${of.later && of.later !== true && of.later.blocked ? 'marked unavailable' : 'booked by somebody else'} from ${zoned(soon.start, zone)}. It has to be back before then.`,
          ]
        : []),
      'The hours, the price and this record do not change. Time is billed as one stretch.',
      ...(out
        ? [
            `If ${first} needs a check or a repair, set that on its own page afterwards.`,
          ]
        : []),
      ...(free === true && of.seenUntil
        ? [
            `${other} is free until ${zoned(of.seenUntil, zone)}. Whether it is free after that is checked when you confirm.`,
          ]
        : []),
      ...(free === null
        ? [
            `You cannot see when ${other} is booked. Whether it is free is checked when you confirm.`,
          ]
        : []),
    ],
  };
}

/** Whether one unit is free for a stretch of time, under the person's own
 * reads: true, why not, or null when they may not read it. */
async function freeFor(
  view: RequestRuntimeView,
  binding: SlotBinding,
  slotId: string,
  unit: string,
  recordId: string,
  scope: string | null,
  ask: {
    readonly from: Date;
    readonly end: Date;
    readonly invoke: Invoke;
    readonly mayRead: (queryId: string) => Promise<boolean>;
  },
): Promise<
  | true
  | (ResourceAvailability & {
      readonly ineligible?: true;
    })
  | null
> {
  const raw = rawQueries(view).find(
    (q) =>
      q.lifecycle === 'active' &&
      q.sourceEntityId === binding.resourceEntity &&
      (q.readModel as RawQuery | undefined)?.binding ===
        BOOKING_AVAILABILITY_BINDING,
  );
  const query = raw
    ? registeredSemanticQueryFromPinnedView(view, String(raw.queryId))
    : undefined;
  if (!query || !('readModel' in query) || !query.readModel) return null;
  if (!(await ask.mayRead(query.queryId))) return null;
  const hold = parsePinnedOperationCatalog(
    view.projections.operation.payload,
  ).find((op) => {
    const b = (op as { booking?: { slotId?: string; operation?: string } })
      .booking;
    return (
      op.lifecycle === 'active' &&
      b?.slotId === slotId &&
      b.operation === 'hold'
    );
  });
  const operand = query.legalEntityScope;
  try {
    const result = await ask.invoke(view, {
      schemaVersion: SEMANTIC_QUERY_REQUEST_VERSION,
      queryId: query.queryId,
      arguments: {
        recordId: unit,
        ...(operand && {
          [operand.operand.parameterId]:
            operand.cardinality === 'exactlyOne' ? scope : [scope],
        }),
        availability: {
          from: ask.from.toISOString(),
          until: ask.end.toISOString(),
          // The role's own rules on which record may use which unit.
          ...(hold && {
            work: {
              operationId: hold.operationId,
              recordId,
              ...(scope && { companyId: scope }),
            },
          }),
        },
      },
    });
    const answer = ResourceAvailabilityAnswer.parse(
      result.records[0]?.values[query.readModel.resultFields.availability!],
    ).resources.find((r) => r.recordId === unit);
    // Left out: the role's own rules do not allow it for this record.
    if (!answer) return { recordId: unit, ineligible: true };
    return answer.fits === false ? answer : true;
  } catch (error) {
    if (error instanceof SemanticQueryPolicyDeniedError) return null;
    throw error;
  }
}

/** HIRE-CORRECT-1: why the dates of a live booking cannot be changed in the
 * record's present stage, where the owner limits the stages; or null. The
 * button is withheld there; the limit itself is not widened. */
function datesStageNotice(
  view: RequestRuntimeView,
  composition: SurfaceComposition,
  booking: LiveBooking,
  role: string,
  owner: string,
  value: (fieldId: string) => unknown,
): string | null {
  const action = composition.actions.find((a) =>
    a.inputs.some((i) => i.periodOf?.slotId === booking.slotId),
  );
  const operation =
    action &&
    parsePinnedOperationCatalog(view.projections.operation.payload).find(
      (op) => op.operationId === action.steps[0]?.operation.targetId,
    );
  const limit = operation && bookingStateLimit(operation.precondition);
  const entity = slotBinding(view, booking.slotId)?.ownerEntity;
  if (!limit || !entity) return null;
  const now = value(limit.fieldId);
  if (typeof now !== 'string' || limit.states.includes(now)) return null;
  const words = limit.states.map((s) => stateLabelFromId(s, entity));
  return `The dates of ${role} can be changed only while this ${owner} is ${words.join(' or ')}. It is ${stateLabelFromId(now, entity)} now.`;
}

/** The page's booking notices: an unreadable read's sentence, and each role
 * booked by a group (the record Tasks of that role do not show). */
export function bookingNotices(
  view: RequestRuntimeView,
  composition: SurfaceComposition,
  bookings: LiveBookings | undefined,
  owner: string,
  /** BOOKING-EDGES-1: reads a value of the page's own record. */
  value: (fieldId: string) => unknown = () => null,
  labelOf: (fieldId: string) => string | undefined = () => undefined,
): readonly { readonly kind: string; readonly sentence: string }[] {
  if (!usesBookingValues(composition)) return [];
  if (!bookings || bookings.status !== 'ready') {
    const cause = bookings?.cause ?? 'failed';
    return [{ kind: cause, sentence: bookingReadSentence(cause, owner) }];
  }
  // PAUSE-RENT-1: when it did not work, also after it came back.
  const down = [...(bookings.pauses ?? [])].flatMap(([slotId, of]) => {
    const said = pauseNotice(of, bookings.zone);
    const role = slotBinding(view, slotId)?.roleLabel ?? 'This role';
    return said ? [{ kind: 'downTime', sentence: `${role}: ${said}` }] : [];
  });
  // RENT-STOPS-1: a day of the record says when it is fetched, not when the
  // charge ends: as long as it is out and nothing is said, it is charged on.
  const charged = [...(bookings.pauses ?? [])].flatMap(([slotId, of]) => {
    const { stop, collected } = momentsOf(of);
    if (of.state !== 'inUse' || stop || collected) return [];
    const planned = boundFollowersOf(view.projections.surface.payload).find(
      ({ date }) => date?.stopOf === slotId && date.from !== undefined,
    )?.date?.from;
    if (!planned || !value(planned)) return [];
    const role = slotBinding(view, slotId)?.roleLabel ?? 'It';
    const label = labelOf(planned) ?? 'That date';
    return [
      {
        kind: 'chargedOn',
        sentence: `${role} is charged until its charge is stopped, or it is collected or back. “${label}” does not end the charge.`,
      },
    ];
  });
  const others = [...bookings.slots.values()].flatMap((b) => {
    const role = slotBinding(view, b.slotId)?.roleLabel ?? 'This role';
    if (b.groupId)
      return [
        {
          kind: 'group',
          sentence: `${role} is booked with a group; change it from the group.`,
        },
      ];
    const some = followsRole(view.projections.operation.payload, {
      slotId: b.slotId,
      kind: 'class',
    });
    // KIND-COUNT-1: what a price on this page is for, before one is picked.
    if (some)
      return [
        {
          kind: 'byKind',
          sentence: `${b.quantity ?? '1'} of ${bookings.titles.get(b.bookingId) ?? 'a kind'} ${b.quantity === undefined || Number(b.quantity) === 1 ? 'is' : 'are'} asked for by kind, ${periodWords(b.agreed, bookings.zone)}, and not picked yet. A price shown here is for one; it is known, and billed, from the pick on.`,
        },
      ];
    const locked = datesStageNotice(view, composition, b, role, owner, value);
    const stage = locked ? [{ kind: 'dates', sentence: locked }] : [];
    // BOOKING-EDGES-1 (N3): the record's dates and the booked hours no longer
    // agree. Said, never acted on.
    const from = composition.actions
      .filter((a) => actionBookingSlot(a) === b.slotId)
      .flatMap((a) => a.inputs)
      .find((i) => i.periodFrom)?.periodFrom;
    if (!from) return stage;
    const { period, problem } = recordHours(from, value, bookings.zone);
    if (period && samePeriod(period, b.agreed)) return stage;
    const said = problem ?? `says ${periodWords(period!, bookings.zone)}`;
    // HIRE-CORRECT-1: where the page can change the dates, it says so.
    const change = composition.actions.find((a) =>
      a.inputs.some((i) => i.periodOf?.slotId === b.slotId),
    );
    const next =
      change && !locked
        ? `To book other hours, press “${change.label}”.`
        : b.state === 'inUse'
          ? 'It is handed over already and keeps its hours.'
          : `To book other hours, ${problem ? `correct the dates of this ${owner}, ` : ''}cancel the booking and hold again.`;
    return [
      ...stage,
      {
        kind: 'period',
        sentence: `${role} is booked for ${periodWords(b.agreed, bookings.zone)}, but this ${owner} ${said}. The booking was not moved. ${next}`,
      },
    ];
  });
  return [...others, ...down, ...charged];
}

// ---- BOOKING-EDGES-1 (N3): the hours the record itself says ----

export interface Period {
  readonly start: string;
  readonly end: string;
}
/** The record's two dates as instants, to the minute, and in words why they
 * are no period; the words follow "this order". Never silent: a date that was
 * emptied, turned round or cannot be read is a difference like any other. */
export function recordHours(
  from: Period,
  value: (fieldId: string) => unknown,
  zone: string | null,
): { readonly period: Period | null; readonly problem: string | null } {
  const read = (fieldId: string): number | 'empty' | 'unreadable' => {
    try {
      // A date-and-time value is one saved object; its instant is what counts.
      const stored = value(fieldId) as { instant?: unknown } | string | null;
      const instant =
        stored && typeof stored === 'object' ? stored.instant : stored;
      if (instant === null || instant === undefined || instant === '')
        return 'empty';
      const at = typeof instant === 'string' ? Date.parse(instant) : Number.NaN;
      return Number.isNaN(at) ? 'unreadable' : at - (at % 60_000);
    } catch {
      return 'unreadable';
    }
  };
  const [start, end] = [read(from.start), read(from.end)];
  const none = (problem: string) => ({ period: null, problem });
  if (start === 'unreadable' || end === 'unreadable')
    return none('has dates that cannot be read here');
  const at = (one: number) => zoned(new Date(one).toISOString(), zone);
  if (start === 'empty')
    return none(
      end === 'empty'
        ? 'has no start and no end'
        : `has no start (its end is ${at(end)})`,
    );
  if (end === 'empty') return none(`has no end (its start is ${at(start)})`);
  if (end <= start)
    return none(
      `${end === start ? 'starts and ends at the same time' : 'ends before it starts'}: ${at(start)} to ${at(end)}`,
    );
  return {
    period: {
      start: new Date(start).toISOString(),
      end: new Date(end).toISOString(),
    },
    problem: null,
  };
}
/** The record's hours with the wall times the form shows; null while they are
 * no period. */
export function recordPeriod(
  from: Period,
  value: (fieldId: string) => unknown,
  zone: string | null,
): (Period & { readonly entry: IntervalEntry }) | null {
  const { period } = recordHours(from, value, zone);
  if (!zone || !period) return null;
  const typed = (at: number) => {
    const offset = zoneOffsetSeconds(zone, at);
    const civil = new Date(at + offset * 1000).toISOString().slice(0, 16);
    return {
      civil,
      offset: repeatedOffsets(civil, zone).length ? String(offset) : '',
    };
  };
  const [s, e] = [
    typed(Date.parse(period.start)),
    typed(Date.parse(period.end)),
  ];
  return {
    ...period,
    entry: {
      start: s.civil,
      end: e.civil,
      startOffset: s.offset,
      endOffset: e.offset,
    },
  };
}
const minuteOf = (instant: string) => Math.floor(Date.parse(instant) / 60_000);
export const samePeriod = (a: Period, b: Period): boolean =>
  minuteOf(a.start) === minuteOf(b.start) &&
  minuteOf(a.end) === minuteOf(b.end);
export const periodWords = (p: Period, zone: string | null): string =>
  `${zoned(p.start, zone)} to ${zoned(p.end, zone)}`;

/** What the review says when the person chose other hours than the record's,
 * or the record's dates are no period; null when they are the same. */
export function periodCompared(
  from: Period | undefined,
  value: (fieldId: string) => unknown,
  chosen: string,
  zone: string | null,
  owner: string,
): string | null {
  const typed = intervalValue(chosen);
  if (!from || !typed || !zone) return null;
  const { period: says, problem } = recordHours(from, value, zone);
  const at = (civil: string, offset?: number) => {
    const read = resolveTypedEntry(civil, zone, offset);
    return read.status === 'resolved' ? read.instant : null;
  };
  const start = at(typed.start, typed.startOffsetSeconds);
  const end = at(typed.end, typed.endOffsetSeconds);
  if (!start || !end || (says && samePeriod(says, { start, end }))) return null;
  return `This ${owner} ${problem ?? `says ${periodWords(says!, zone)}`}. You chose ${periodWords({ start, end }, zone)}. The ${owner}'s own dates are not changed.`;
}

// ---- T1: the interval input ----

export interface IntervalEntry {
  readonly start: string;
  readonly end: string;
  readonly startOffset: string;
  readonly endOffset: string;
}
export const intervalField = (inputId: string, part: keyof IntervalEntry) =>
  `${inputId}:${part}`;
export function intervalEntry(
  inputId: string,
  submission: Readonly<Record<string, string>>,
): IntervalEntry {
  const read = (part: keyof IntervalEntry) =>
    (submission[intervalField(inputId, part)] ?? '').trim();
  return {
    start: read('start'),
    end: read('end'),
    startOffset: read('startOffset'),
    endOffset: read('endOffset'),
  };
}
export type IntervalOutcome =
  | { readonly kind: 'empty' }
  | { readonly kind: 'value'; readonly value: string }
  | {
      readonly kind: 'problem';
      readonly problem: string;
      readonly offsets: {
        readonly start?: readonly number[];
        readonly end?: readonly number[];
      };
    };

/**
 * Resolves Start and End in the business calendar's zone. A repeated local
 * time needs its offset chosen ("Which 01:30?"); a missing one is refused, not
 * guessed (S6). The value is the booking interval as booking takes it, wall
 * time with an offset only where the person chose one.
 */
export function resolveInterval(
  entry: IntervalEntry,
  zone: string | null,
): IntervalOutcome {
  if (!entry.start && !entry.end) return { kind: 'empty' };
  if (!zone)
    return {
      kind: 'problem',
      problem:
        'The business calendar has no time zone yet; booking cannot be entered.',
      offsets: {},
    };
  const offsets: { start?: readonly number[]; end?: readonly number[] } = {};
  const problems: string[] = [];
  const resolved: Record<
    'start' | 'end',
    { civil: string; instant: string; offset?: number } | null
  > = {
    start: null,
    end: null,
  };
  for (const part of ['start', 'end'] as const) {
    const civil = entry[part];
    const label = part === 'start' ? 'Start' : 'End';
    if (!civil) {
      problems.push(`Enter ${label}.`);
      continue;
    }
    const chosen = entry[part === 'start' ? 'startOffset' : 'endOffset'];
    const offset = /^-?\d+$/u.test(chosen) ? Number(chosen) : undefined;
    const result = resolveTypedEntry(civil, zone, offset);
    if (result.status === 'resolved') {
      const ambiguous = resolveTypedEntry(civil, zone);
      resolved[part] = {
        civil: result.civil.slice(0, 16),
        instant: result.instant,
        ...(ambiguous.status === 'refused'
          ? { offset: result.offsetSeconds }
          : {}),
      };
      continue;
    }
    const time = wall(civil).slice(11);
    if (
      result.code === 'DATE_TIME_AMBIGUOUS' ||
      result.code === 'DATE_TIME_OFFSET_INVALID'
    ) {
      offsets[part] =
        'offsets' in result && result.offsets ? result.offsets : [];
      problems.push(
        `Which ${time}? It happens twice on that day in ${zone}; choose ${offsets[part]!.map(offsetLabel).join(' or ')}.`,
      );
    } else if (result.code === 'DATE_TIME_NONEXISTENT')
      problems.push(`${time} does not exist on that day in ${zone}.`);
    else problems.push(`Enter ${label} as a date and time.`);
  }
  if (problems.length)
    return { kind: 'problem', problem: problems.join(' '), offsets };
  const { start, end } = resolved as Record<
    'start' | 'end',
    { civil: string; instant: string; offset?: number }
  >;
  if (Date.parse(end.instant) <= Date.parse(start.instant))
    return {
      kind: 'problem',
      problem: 'End must be after Start.',
      offsets: {},
    };
  return {
    kind: 'value',
    value: JSON.stringify({
      kind: 'time',
      start: start.civil,
      end: end.civil,
      ...(start.offset === undefined
        ? {}
        : { startOffsetSeconds: start.offset }),
      ...(end.offset === undefined ? {} : { endOffsetSeconds: end.offset }),
    }),
  };
}

/** The stored interval value as booking takes it, or null. */
export function intervalValue(value: string) {
  try {
    return BookingIntervalValue.parse(JSON.parse(value));
  } catch {
    return null;
  }
}

// ---- BOOKING-TIMES-1: when a hand-over or a return happened ----

/** The form fields of the stated time. They are the Task's own, not declared
 * inputs, so every bookable record has them without a new release. */
export const WHEN_AT = 'bookingWhen';
export const WHEN_OFFSET = 'bookingWhenOffset';
/** GOING-OUT-1: the new end of what goes out after its booked one. */
export const NEW_END = 'bookingNewEnd';
export const NEW_END_OFFSET = 'bookingNewEndOffset';

/** The booking a Task's first step acts on, from the live release. */
/** WORDS-PLAIN: the hours a hand-over was refused for, as the page read them
 * for this person; nothing where it may not read the bookings. */
export const startWords = (
  bookings: LiveBookings | null | undefined,
  slot: string | null,
  startsAt: number,
) => {
  const live =
    bookings?.status === 'ready' && slot ? bookings.slots.get(slot) : undefined;
  return (
    live && {
      booked: {
        from: live.agreed.start,
        until: live.agreed.end,
        confirmed: live.state !== 'hold',
      },
      startsAt: new Date(startsAt).toISOString(),
    }
  );
};

export interface StepBooking {
  readonly bindingVersion?: string;
  readonly kind?: string;
  readonly operation?: string;
  readonly slotId?: string;
  readonly stock?: { readonly operationId: string };
  readonly records?: string;
}
export function firstStepBooking(
  view: RequestRuntimeView,
  action: Action,
): StepBooking | undefined {
  return (
    parsePinnedOperationCatalog(view.projections.operation.payload).find(
      (op) => op.operationId === action.steps[0]?.operation.targetId,
    ) as { booking?: StepBooking } | undefined
  )?.booking;
}

/** The hand-over or return whose time a person may state, and the input that
 * carries the note a late record needs. */
export interface StatableMove {
  readonly stepId: string;
  readonly operation:
    | 'start'
    | 'return'
    | 'swap'
    | 'correctStart'
    | 'correctEnd'
    | 'pause'
    | 'resume'
    | 'stop'
    | 'goOn'
    | 'collected'
    | 'correctStop'
    | 'correctCollected';
  readonly noteInputId: string;
  /** HIRE-CORRECT-1: the input of the Task that takes the moment itself; its
   * step binds it. Left out, the moment is the step's `effectiveAt`. */
  readonly inputId?: string;
}
/** HIRE-CORRECT-1: what a Task that puts a hand-over or return right asks:
 * another moment for one, or that the last of them never happened. */
export function correctionOf(
  action: Action,
  booking: StepBooking | undefined,
): {
  readonly what: 'start' | 'end' | 'takeBack';
  readonly slotId: string;
  readonly inputId?: string;
  readonly stocked: boolean;
} | null {
  const [step, ...others] = action.steps;
  if (
    !step ||
    others.length ||
    booking?.bindingVersion !== 'booking.fulfilment/v1' ||
    booking.operation !== 'correctActuals' ||
    booking.records === 'moments' ||
    !booking.slotId
  )
    return null;
  const { slotId, stock } = booking;
  for (const what of ['start', 'end', 'takeBack'] as const) {
    const value = step.bindings.find(
      (b) => b.path.join('.') === `arguments.${what}`,
    )?.value;
    if (value)
      return {
        what,
        slotId,
        stocked: stock !== undefined,
        ...(value.source === 'input' && { inputId: value.inputId }),
      };
  }
  return null;
}
/** RENT-STOPS-1: what a Task that puts the stop or the collection right is
 * about: one of them with another time (`inputId`), or the last one taken
 * back. */
export function momentCorrectionOf(
  action: Action,
  booking: StepBooking | undefined,
): {
  readonly of: 'stop' | 'collected' | 'moment';
  readonly slotId: string;
  readonly inputId?: string;
} | null {
  const [step, ...others] = action.steps;
  if (
    !step ||
    others.length ||
    booking?.operation !== 'correctActuals' ||
    booking.records !== 'moments' ||
    !booking.slotId
  )
    return null;
  const bound = (key: string) =>
    step.bindings.find((b) => b.path.join('.') === `arguments.${key}`)?.value;
  const [named, start] = [bound('evidenceId'), bound('start')];
  const of =
    named?.source === 'booking' &&
    ({ stopId: 'stop', collectedId: 'collected', momentId: 'moment' } as const)[
      named.field as 'stopId'
    ];
  return of
    ? {
        of,
        slotId: booking.slotId,
        ...(start?.source === 'input' && { inputId: start.inputId }),
      }
    : null;
}
/**
 * A Task that does one hand-over or return and nothing else, and does not set
 * the time itself. A class is handed over as of now only (0221), and a Task of
 * several steps does each as of now, so neither is asked; nor is a Task whose
 * own confirmation layout would not show the time. An exchange is asked only
 * while the unit is out: before that nothing happened yet (UNIT-EXCHANGE-1).
 */
export function statableMove(
  action: Action,
  booking: StepBooking | undefined,
  state?: string | null,
): StatableMove | null {
  const [step, ...others] = action.steps;
  if (!step || others.length || step.each || action.rows) return null;
  if (action.presentation?.task) return null;
  const bound = (key: string) =>
    step.bindings.find((b) => b.path.join('.') === `arguments.${key}`)?.value;
  const note = bound('reason');
  const corrected = correctionOf(action, booking);
  if (corrected)
    return corrected.inputId && note?.source === 'input'
      ? {
          stepId: step.stepId,
          operation: corrected.what === 'start' ? 'correctStart' : 'correctEnd',
          noteInputId: note.inputId,
          inputId: corrected.inputId,
        }
      : null;
  const moment = momentCorrectionOf(action, booking);
  if (moment)
    return moment.inputId && note?.source === 'input'
      ? {
          stepId: step.stepId,
          operation: moment.of === 'stop' ? 'correctStop' : 'correctCollected',
          noteInputId: note.inputId,
          inputId: moment.inputId,
        }
      : null;
  return booking?.bindingVersion === 'booking.fulfilment/v1' &&
    booking.kind !== 'class' &&
    (booking.operation === 'start' ||
      booking.operation === 'return' ||
      // PAUSE-RENT-1: when it stopped working, and when it worked again.
      booking.operation === 'pause' ||
      booking.operation === 'resume' ||
      (booking.operation === 'swap' && state === 'inUse')) &&
    note?.source === 'input' &&
    !bound('effectiveAt')
    ? {
        stepId: step.stepId,
        operation:
          booking.records === 'moments'
            ? 'collected'
            : booking.records !== 'chargeStops'
              ? booking.operation
              : booking.operation === 'pause'
                ? 'stop'
                : 'goOn',
        noteInputId: note.inputId,
      }
    : null;
}

export type WhenOutcome =
  | { readonly kind: 'empty' }
  | { readonly kind: 'value'; readonly instant: string }
  | { readonly kind: 'problem'; readonly problem: string };
/** The offsets to choose from when a wall time happens twice; else none. */
export function repeatedOffsets(
  civil: string,
  zone: string | null,
): readonly number[] {
  const read = civil && zone ? resolveTypedEntry(civil, zone) : null;
  return read?.status === 'refused' && read.code === 'DATE_TIME_AMBIGUOUS'
    ? (read.offsets ?? [])
    : [];
}
/** The typed wall time as one instant of the business calendar's zone. A time
 * that happens twice is asked about, never guessed (S6). */
export function resolveWhen(
  civil: string,
  offset: string,
  zone: string | null,
): WhenOutcome {
  if (!civil) return { kind: 'empty' };
  const problem = (sentence: string) => ({
    kind: 'problem' as const,
    problem: sentence,
  });
  if (!zone)
    return problem(
      'The business calendar has no time zone yet, so a time cannot be entered.',
    );
  // An offset counts only for a time that happens twice and has that offset.
  const offsets = repeatedOffsets(civil, zone);
  const result = resolveTypedEntry(
    civil,
    zone,
    offsets.find((o) => String(o) === offset),
  );
  if (result.status === 'resolved')
    return { kind: 'value', instant: result.instant };
  const time = wall(civil).slice(11);
  if (offsets.length)
    return problem(
      `Which ${time}? It happens twice on that day in ${zone}; choose ${offsets.map(offsetLabel).join(' or ')}.`,
    );
  return problem(
    result.code === 'DATE_TIME_NONEXISTENT'
      ? `${time} does not exist on that day in ${zone}.`
      : 'Enter a date and time.',
  );
}

/** When the move is confirmed to have happened: read back from the instant
 * that is sent, never from what was typed. With none stated it says so, since
 * a browser sends a half-typed time as an empty one. */
export function whenWords(
  operation: StatableMove['operation'],
  instant: string | null,
  zone: string | null,
): string {
  const verb = {
    start: 'Handed over',
    return: 'Came back',
    swap: 'Exchanged',
    correctStart: 'Really handed over',
    correctEnd: 'Really came back',
    pause: 'Down',
    resume: 'Works again',
    stop: 'The charge stops',
    goOn: 'The charge goes on',
    collected: 'Collected',
    correctStop: 'The charge really stopped',
    correctCollected: 'Really collected',
  }[operation];
  if (!instant || !zone) return `${verb} at the moment this is confirmed.`;
  return `${verb} ${momentWords(instant, zone)}.`;
}
/** "on Tuesday 5 May 2026 at 09:00 (America/Denver)", from the instant. */
export function momentWords(instant: string, zone: string): string {
  const at = zoned(instant, zone);
  const day = new Intl.DateTimeFormat('en-GB', {
    timeZone: zone,
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  })
    .format(new Date(instant))
    // Some ICU versions write a comma after the weekday; the words do not vary.
    .replace(',', '');
  const civil = at.replace(' ', 'T');
  const which = repeatedOffsets(civil, zone).find((o) => {
    const one = resolveTypedEntry(civil, zone, o);
    return one.status === 'resolved' && one.instant === instant;
  });
  return `on ${day} at ${at.slice(11)}${which === undefined ? '' : ` ${offsetLabel(which)}`} (${zone})`;
}

/** How a reviewed interval reads: both wall times, offsets when chosen, the zone by name. */
export function shownInterval(value: string, zone: string | null): string {
  const v = intervalValue(value);
  if (!v) return value;
  const at = (civil: string, offset?: number) =>
    wall(civil) + (offset === undefined ? '' : ` (${offsetLabel(offset)})`);
  return `${at(v.start, v.startOffsetSeconds)} – ${at(v.end, v.endOffsetSeconds)}${zone ? ` (${zone})` : ''}`;
}

// ---- T6: booking refusals in plain words ----

/** The verb a refusal sentence names ("there is nothing to hand over"). */
export const bookingVerbWords = bookingVerb;

// ---- BOOKING-EDGES-1 (N7): which records are free for the chosen hours ----

const AVAILABILITY_BINDING = 'northstar.booking:protocol.availability_v1';
/** One availability read takes this many records; at most this many reads. */
const AVAILABILITY_BATCH = 16;
const AVAILABILITY_BATCHES = 10;
/** The Hold a Task makes, and the two inputs that choose its record and hours. */
export interface HoldInputs {
  readonly slotId: string;
  readonly resourceInputId: string;
  readonly intervalInputId: string;
  /** KIND-COUNT-1: how many of a kind, where the Hold asks. */
  readonly quantityInputId?: string;
}
export function holdInputs(
  view: RequestRuntimeView,
  action: Action,
): HoldInputs | null {
  const [step, ...others] = action.steps;
  const booking = firstStepBooking(view, action) as
    (StepBooking & { slotId?: string }) | undefined;
  if (
    !step ||
    others.length ||
    step.each ||
    booking?.bindingVersion !== 'booking.commitment/v1' ||
    booking.operation !== 'hold' ||
    !booking.slotId
  )
    return null;
  const input = (key: string) => {
    const value = step.bindings.find(
      (b) => b.path.join('.') === `arguments.${key}`,
    )?.value;
    return value?.source === 'input' ? value.inputId : null;
  };
  const [resourceInputId, intervalInputId] = [
    input('resourceId'),
    input('interval'),
  ];
  const quantityInputId = input('quantity');
  return resourceInputId && intervalInputId
    ? {
        slotId: booking.slotId,
        resourceInputId,
        intervalInputId,
        ...(quantityInputId && { quantityInputId }),
      }
    : null;
}

/** A stored interval value as the two instants booking would take. */
export function intervalInstants(
  value: string,
  zone: string | null,
): Period | null {
  const typed = intervalValue(value);
  if (!typed || !zone) return null;
  const at = (civil: string, offset?: number) => {
    const read = resolveTypedEntry(civil, zone, offset);
    return read.status === 'resolved' ? read.instant : null;
  };
  const start = at(typed.start, typed.startOffsetSeconds);
  const end = at(typed.end, typed.endOffsetSeconds);
  return start && end ? { start, end } : null;
}

/**
 * Why each record that is not free for these hours is not, by record ID, as
 * the booking engine decides it now. A record that is free is not in it. With
 * no hours chosen only a blocked record is named. Null when this person may
 * not see availability, or it could not be read: nothing is then said to be
 * free, and Confirm still refuses. HIRE-RIGHT-1: `atPresent` is filled with
 * the records free for these later hours whose status blocks them now.
 */
export async function notAvailable(
  view: RequestRuntimeView,
  slotId: string,
  resources: readonly string[],
  /** The words of the state a record is blocked by ("In repair"). */
  blockedState: (value: string, fieldId: string) => string | null,
  hours: Period | null,
  scope: string | null,
  invoke: Invoke,
  isText: (fieldId: string) => boolean,
  typeLabel: (entityId: string) => string,
  atPresent?: Map<string, string>,
  /** KIND-COUNT-1: how many are wanted; filled with how many of each kind are
   * free, and with what is short only for its kind, which a company may take
   * as a warning. */
  counted?: {
    readonly wanted: string;
    /** The record that asks. */
    readonly recordId: string;
    readonly free: Map<string, number>;
    readonly told: Set<string>;
  },
): Promise<ReadonlyMap<string, string> | null> {
  const binding = slotBinding(view, slotId);
  const raw = rawQueries(view).find(
    (q) =>
      q.lifecycle === 'active' &&
      q.sourceEntityId === binding?.resourceEntity &&
      (q.readModel as RawQuery | undefined)?.binding === AVAILABILITY_BINDING,
  );
  const query = raw
    ? registeredSemanticQueryFromPinnedView(view, String(raw.queryId))
    : undefined;
  const field =
    query && 'readModel' in query
      ? query.readModel?.resultFields.availability
      : undefined;
  if (!binding || !query || !field) return null;
  if (resources.length > AVAILABILITY_BATCH * AVAILABILITY_BATCHES) return null;
  // Without hours a status that lets a later booking be made stops nothing yet.
  const now = Date.now() + 300_000;
  const window = hours ?? {
    start: new Date(now).toISOString(),
    end: new Date(now + 3_600_000).toISOString(),
  };
  const reasons = new Map<string, string>();
  const titles = new Map<string, Promise<string | null>>();
  const name = (entityId: string, recordId: string) => {
    const key = `${entityId}:${recordId}`;
    const known = titles.get(key);
    if (known) return known;
    // READ-RIGHT-1: the read of the record itself, never of its bookings.
    const definition = pinnedRecordReadQuery(view, entityId);
    const read = definition
      ? recordTitle(view, definition, recordId, scope, invoke, isText).catch(
          () => null,
        )
      : Promise.resolve(null);
    titles.set(key, read);
    return read;
  };
  try {
    for (let i = 0; i < resources.length; i += AVAILABILITY_BATCH) {
      const [anchor, ...among] = resources.slice(i, i + AVAILABILITY_BATCH);
      const result = await invoke(view, {
        schemaVersion: SEMANTIC_QUERY_REQUEST_VERSION,
        queryId: query.queryId,
        arguments: {
          recordId: anchor!,
          ...(query.legalEntityScope && scope
            ? {
                [query.legalEntityScope.operand.parameterId]:
                  query.legalEntityScope.cardinality === 'exactlyOne'
                    ? scope
                    : [scope],
              }
            : {}),
          availability: {
            from: window.start,
            until: window.end,
            taken: true,
            ...(among.length ? { among } : {}),
            ...(binding.suits && counted
              ? {
                  work: {
                    operationId: binding.suits,
                    recordId: counted.recordId,
                    ...(scope ? { companyId: scope } : {}),
                  },
                }
              : {}),
          },
        },
      });
      const answer = BookingFreeAnswer.parse(result.records[0]?.values[field]);
      for (const one of answer.resources) {
        const marked = () => {
          const state = answer.taken.find(
            (t) => t.recordId === one.recordId,
          )?.state;
          const says =
            state && binding.blockFieldId
              ? blockedState(state, binding.blockFieldId)
              : null;
          return says ? `${says} now` : 'marked unavailable now';
        };
        if (one.blockedNow) atPresent?.set(one.recordId, marked());
        if (one.kind === 'class' && !one.blocked) {
          const free = Number(one.available ?? 0);
          if (!hours) continue;
          counted?.free.set(one.recordId, free);
          const wanted = Number(counted?.wanted ?? '1');
          if (free >= (wanted > 0 ? wanted : 1)) continue;
          reasons.set(
            one.recordId,
            free === 0
              ? 'none is free then'
              : `only ${String(free)} ${free === 1 ? 'is' : 'are'} free then`,
          );
          if (binding.onlyTold) counted?.told.add(one.recordId);
          continue;
        }
        if (one.fits && !one.blocked) continue;
        if (one.blocked) {
          reasons.set(one.recordId, marked());
          continue;
        }
        if (!hours) continue;
        const words = [];
        for (const b of (
          answer.taken.find((t) => t.recordId === one.recordId)?.bookings ?? []
        ).slice(0, 2)) {
          const title = b.by && (await name(b.by.entityId, b.by.recordId));
          words.push(
            `${b.state === 'hold' ? 'held' : b.state === 'inUse' ? 'out' : 'booked'} ${wall(b.start)} to ${wall(b.end)}${title ? ` by ${typeLabel(b.by!.entityId)} ${title}` : ''}`,
          );
        }
        // KIND-COUNT-1: nobody has it, but somebody asked for one of its kind.
        const byKind = !words.length && one.classMember === true;
        if (byKind && binding.onlyTold) counted?.told.add(one.recordId);
        reasons.set(
          one.recordId,
          words.join('; ') ||
            (byKind
              ? 'it is needed for what others asked for by kind'
              : 'not free then'),
        );
      }
    }
  } catch {
    return null;
  }
  return reasons;
}

/**
 * GOING-OUT-1: the booking a hand-over acts on, where its booked end has passed
 * and its role goes out all the same with a new one; else null.
 */
export function endPassed(
  view: RequestRuntimeView,
  action: Action,
  bookings: LiveBookings | undefined,
  now: number,
): LiveBooking | null {
  const booking = firstStepBooking(view, action) as
    (StepBooking & { slotId?: string; lateEnd?: boolean }) | undefined;
  const live =
    booking?.operation === 'start' &&
    booking.lateEnd &&
    booking.slotId &&
    bookings?.status === 'ready'
      ? bookings.slots.get(booking.slotId)
      : undefined;
  // The clock of the bookings said so already, or it is said now.
  const over =
    live &&
    ((bookings?.status === 'ready' &&
      bookings.lapsed?.slots.has(live.slotId)) ||
      Date.parse(live.agreed.end) <= now);
  return live?.state === 'confirmed' && over ? live : null;
}
/** The record's own Change dates of that role, whose review the hand-over
 * shows, with the interval it would send: the same start, the new end. */
export function newEndAs(
  actions: SurfaceComposition['actions'],
  slotId: string,
): { readonly action: Action; readonly inputId: string } | null {
  for (const action of actions) {
    const input = action.inputs.find((i) => i.periodOf?.slotId === slotId);
    if (input) return { action, inputId: input.inputId };
  }
  return null;
}
