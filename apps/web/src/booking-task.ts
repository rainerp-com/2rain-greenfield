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
import {
  offsetLabel,
  resolveTypedEntry,
} from '../../../packages/canonical-model/src/date-time-field.js';
import type { SurfaceComposition } from '../../../packages/canonical-model/src/index.js';
import {
  BookingOwnerLiveSchema,
  BookingIntervalValue,
  type LiveBooking,
} from '../../../packages/canonical-model/src/booking-binding-schema.js';
import {
  registeredSemanticQueryFromPinnedView,
  SEMANTIC_QUERY_REQUEST_VERSION,
  SemanticQueryPolicyDeniedError,
  type SemanticQueryGateway,
} from '../../../packages/runtime/src/semantic-query-gateway.js';
import { parsePinnedOperationCatalog } from '../../../packages/runtime/src/semantic-operation-gateway.js';
import type { RequestRuntimeView } from '../../../packages/runtime/src/request-runtime-view.js';

const BOOKING_USAGE_BINDING = 'northstar.booking:protocol.owner_usage_v1';

export type BookingReadCause = 'permission' | 'usageLimit' | 'failed';
export type LiveBookings =
  | {
      readonly status: 'ready';
      readonly zone: string | null;
      readonly slots: ReadonlyMap<string, LiveBooking>;
      /** The unit's title under the person's own resource read, by booking. */
      readonly titles: ReadonlyMap<string, string>;
    }
  | { readonly status: 'unavailable'; readonly cause: BookingReadCause };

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

interface SlotBinding {
  readonly ownerEntity: string;
  readonly resourceEntity: string;
  readonly resourceReadPermission: string;
  readonly roleLabel: string;
}
/** The slot's declared booking binding, from its active Hold operation. */
export function slotBinding(
  view: RequestRuntimeView,
  slotId: string,
): SlotBinding | null {
  for (const op of parsePinnedOperationCatalog(
    view.projections.operation.payload,
  )) {
    const b = (op as { booking?: Record<string, unknown> }).booking;
    if (
      op.lifecycle === 'active' &&
      b?.bindingVersion === 'booking.commitment/v1' &&
      b.slotId === slotId &&
      b.operation === 'hold'
    )
      return {
        ownerEntity: String(b.ownerEntity),
        resourceEntity: String(b.resourceEntity),
        resourceReadPermission: String(b.resourceReadPermission),
        roleLabel: (op.label ?? '').replace(/^Hold\s+/u, ''),
      };
  }
  return null;
}

type RawQuery = Record<string, unknown>;
function rawQueries(view: RequestRuntimeView): RawQuery[] {
  const payload = view.projections.query.payload as { queries?: unknown };
  return Array.isArray(payload.queries) ? (payload.queries as RawQuery[]) : [];
}
/** The owner's one bookings read (§3.2.1); the compiler requires exactly one. */
export function ownerBookingsQuery(
  view: RequestRuntimeView,
  ownerEntity: string,
): string | null {
  const ids = rawQueries(view)
    .filter(
      (q) =>
        q.lifecycle === 'active' &&
        q.sourceEntityId === ownerEntity &&
        q.queryType === 'get' &&
        (q.readModel as RawQuery | undefined)?.binding ===
          BOOKING_USAGE_BINDING,
    )
    .map((q) => String(q.queryId));
  return ids.length === 1 ? ids[0]! : null;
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
  for (let e: unknown = error, depth = 0; e && depth < 4; depth++) {
    const message = (e as { message?: unknown }).message;
    if (typeof message === 'string' && /^booking\.[A-Za-z]+$/u.test(message))
      return message;
    e = (e as { cause?: unknown }).cause;
  }
  return null;
}

/** BOOKING-START-GUARD-1: the hand-over instant a refusal carries, if any. */
export function bookingHandedOverAt(error: unknown): string | null {
  for (let e: unknown = error, depth = 0; e && depth < 4; depth++) {
    const at = (e as { handedOverAt?: unknown }).handedOverAt;
    if (typeof at === 'string' && Number.isFinite(Date.parse(at))) return at;
    e = (e as { cause?: unknown }).cause;
  }
  return null;
}

type Invoke = SemanticQueryGateway['invoke'];
/**
 * Reads the owner's live bookings once for the record. A permission refusal,
 * a usage limit and any other failure each keep their own cause (§3.2.4).
 */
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
    const queryId = ownerBookingsQuery(view, [...owners][0]!);
    const query = queryId
      ? registeredSemanticQueryFromPinnedView(view, queryId)
      : undefined;
    const usageField =
      query && 'readModel' in query
        ? query.readModel?.resultFields.usage
        : undefined;
    if (!query || !usageField)
      return { status: 'unavailable', cause: 'failed' };
    const scopeArgument = query.legalEntityScope
      ? {
          [query.legalEntityScope.operand.parameterId]:
            query.legalEntityScope.cardinality === 'exactlyOne'
              ? scope
              : [scope],
        }
      : {};
    if (query.legalEntityScope && !scope)
      return { status: 'unavailable', cause: 'failed' };
    const result = await invoke(view, {
      schemaVersion: SEMANTIC_QUERY_REQUEST_VERSION,
      queryId: query.queryId,
      arguments: { recordId, ...scopeArgument, usage: { live: true } },
    });
    const row = result.records[0];
    if (result.outcome !== 'exact' || !row || row.archived)
      return { status: 'unavailable', cause: 'failed' };
    const answer = BookingOwnerLiveSchema.parse(row.values[usageField]);
    if (answer.ownerRef.recordId !== recordId)
      return { status: 'unavailable', cause: 'failed' };
    const live = new Map<string, LiveBooking>();
    for (const booking of answer.bookings) {
      if (live.has(booking.slotId))
        return { status: 'unavailable', cause: 'failed' };
      live.set(booking.slotId, booking);
    }
    const titles = new Map<string, string>();
    for (const [slotId, booking] of live) {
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
    return { status: 'ready', zone: answer.zone, slots: live, titles };
  } catch (error) {
    return { status: 'unavailable', cause: bookingReadCause(error) };
  }
}

/** §3.2.4: a permission refusal, a usage limit, or any other failure. */
export function bookingReadCause(error: unknown): BookingReadCause {
  if (error instanceof SemanticQueryPolicyDeniedError) return 'permission';
  if (bookingCode(error) === 'booking.usageLimit') return 'usageLimit';
  return 'failed';
}

async function resourceTitle(
  view: RequestRuntimeView,
  binding: SlotBinding,
  resourceId: string,
  scope: string | null,
  invoke: Invoke,
  isText: (fieldId: string) => boolean,
): Promise<string | null> {
  const get = resourceGet(view, binding);
  if (!get) return null;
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
  const field =
    textFields.find((f: string) => f.endsWith('_name')) ?? textFields[0];
  const value = field ? record.values[field] : undefined;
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

/** The past participle a review refusal names, per operation. */
function bookingReviewVerb(operation: string): string {
  return (
    (
      {
        start: 'handed over',
        return: 'returned',
        cancel: 'cancelled',
        changeInterval: 'changed',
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

/** The page's booking notices: an unreadable read's sentence, and each role
 * booked by a group (the record Tasks of that role do not show). */
export function bookingNotices(
  view: RequestRuntimeView,
  composition: SurfaceComposition,
  bookings: LiveBookings | undefined,
  owner: string,
): readonly { readonly kind: string; readonly sentence: string }[] {
  if (!usesBookingValues(composition)) return [];
  if (!bookings || bookings.status !== 'ready') {
    const cause = bookings?.cause ?? 'failed';
    return [{ kind: cause, sentence: bookingReadSentence(cause, owner) }];
  }
  return [...bookings.slots.values()]
    .filter((b) => b.groupId)
    .map((b) => ({
      kind: 'group',
      sentence: `${slotBinding(view, b.slotId)?.roleLabel ?? 'This role'} is booked with a group; change it from the group.`,
    }));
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
export function bookingVerbWords(operation: string): string {
  return (
    (
      {
        changeInterval: 'change',
        start: 'hand over',
        return: 'return',
      } as Record<string, string>
    )[operation] ?? operation
  );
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
}
interface RefusalRow {
  readonly sentence: (w: BookingRefusalWords) => string;
  /** T6: return to "1 · Enter details" keeping the inputs. */
  readonly returnsToEntry: boolean;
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
    'booking.staleRevision': {
      sentence: () =>
        'This booking changed since you opened it. Check it and try again.',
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
      sentence: (w) => `${w.unit} is marked unavailable and cannot be booked.`,
      returnsToEntry: true,
    },
    'booking.resourceIneligible': {
      sentence: (w) => `${w.unit} is not allowed for this ${w.owner}.`,
      returnsToEntry: true,
    },
    'booking.calendarChanged': {
      sentence: () =>
        'Those times do not fit the business calendar. Check Start and End.',
      returnsToEntry: true,
    },
    // BOOKING-SLOT-2: the hand-over (Start) and the return.
    'booking.invalidStart': {
      sentence: (w) =>
        `${w.unit} can be handed over only during its booked hours, once the booking is confirmed.`,
      returnsToEntry: false,
    },
    'booking.capacityTaken': {
      sentence: (w) =>
        `${w.unit} is still out on another booking, so it cannot be handed over yet.`,
      returnsToEntry: false,
    },
    'booking.effectiveTimeOutsideBound': {
      sentence: () =>
        'That time is too far back for this role, or in the future. Nothing was changed.',
      returnsToEntry: false,
    },
    'booking.backdateReasonRequired': {
      sentence: () => 'Recording this late needs a note saying why.',
      returnsToEntry: false,
    },
    // BOOKING-START-GUARD-1: a booking handed over keeps its start; the end
    // can still move.
    'booking.startHandedOver': {
      sentence: (w) =>
        `This booking was handed over${w.handedOverAt ? ` on ${zoned(w.handedOverAt, w.zone)}` : ''}; its start can no longer change. Correct the hand-over instead.`,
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
    'booking.approvalRequired': {
      sentence: () =>
        'This needs your confirmation; open the task again and confirm.',
      returnsToEntry: false,
    },
  });

/**
 * The sentence for a booking refusal of a Task's first step, or null when the
 * code has none (the ordinary refusal then stands). Two codes depend on the
 * step: `booking.closed` is "ran out" when the deadline pinned at review is at
 * or before the refusal (check-3 N2: no history read), and
 * `booking.endpointUnavailable` reads differently for Hold (the hours) and for
 * Confirm/Cancel (the booking is not this record's).
 */
export function bookingRefusal(
  code: string,
  operation: string,
  words: BookingRefusalWords,
  refusedAt: number,
): { readonly sentence: string; readonly returnsToEntry: boolean } | null {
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
  return row
    ? { sentence: row.sentence(words), returnsToEntry: row.returnsToEntry }
    : null;
}
