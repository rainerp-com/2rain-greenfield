/**
 * HIRE-CORRECT-1: the dates of a booking are changed from the record that
 * carries it. What the person reads before the yes: another booking in the
 * way, by its name; whether the record's own dates follow; and the price for
 * the old and for the new dates, worked out by the calculation that bills.
 * The booking engine decides again, under its locks, when it is confirmed.
 */
import { balanceWords } from '../../../packages/canonical-model/src/charge-balance.js';
import type {
  DatesPrice,
  DatesPriceRequest,
} from '../../../packages/canonical-model/src/billing-running-charge.js';
import { GIVES_BACK } from './booking-correction-review.js';
import {
  BookingFreeAnswer,
  type LiveBooking,
} from '../../../packages/canonical-model/src/booking-binding-schema.js';
import { zoneOffsetSeconds } from '../../../packages/canonical-model/src/date-time-field.js';
import {
  BOOKING_AVAILABILITY_BINDING,
  type SurfaceComposition,
} from '../../../packages/canonical-model/src/index.js';
import { rolesByDates } from '../../../packages/runtime/src/booking-dates.js';
import { pinnedRecordReadQuery } from '../../../packages/runtime/src/record-read-state.js';
import type {
  ImmutableJsonValue,
  RequestRuntimeView,
} from '../../../packages/runtime/src/request-runtime-view.js';
import {
  registeredSemanticQueryFromPinnedView,
  SEMANTIC_QUERY_REQUEST_VERSION,
  SemanticQueryPolicyDeniedError,
  type SemanticQueryGateway,
  type SemanticRecordDto,
} from '../../../packages/runtime/src/semantic-query-gateway.js';
import { wayToEdit } from '../../../packages/runtime/src/way-to-edit.js';
import {
  intervalInstants,
  intervalValue,
  periodWords,
  recordTitle,
  repeatedOffsets,
  slotBinding,
  zoned,
  type IntervalEntry,
  type LiveBookings,
  type Period,
} from './booking-task.js';

type Action = SurfaceComposition['actions'][number];
type Input = Action['inputs'][number];

const liveOf = (
  bookings: LiveBookings | undefined,
  slotId: string,
): LiveBooking | undefined =>
  bookings?.status === 'ready' ? bookings.slots.get(slotId) : undefined;

/** An instant as the wall time of a zone, with every digit it has. */
function wallOf(instant: string, zone: string) {
  const at = Date.parse(instant);
  const offset = zoneOffsetSeconds(zone, at);
  const civil = new Date(at + offset * 1000).toISOString().slice(0, 19);
  const minute = civil.slice(0, 16);
  return {
    minute,
    exact: civil + (/\.\d+/u.exec(instant)?.[0] ?? ''),
    offset: repeatedOffsets(minute, zone).length ? offset : undefined,
  };
}

/** What the form opens with: the dates the booking has now. */
export function bookedEntry(
  input: Input,
  bookings: LiveBookings | undefined,
): IntervalEntry | null {
  const live = input.periodOf && liveOf(bookings, input.periodOf.slotId);
  const zone = bookings?.status === 'ready' ? bookings.zone : null;
  if (!live || !zone) return null;
  const [start, end] = [live.agreed.start, live.agreed.end].map((i) =>
    wallOf(i, zone),
  ) as [ReturnType<typeof wallOf>, ReturnType<typeof wallOf>];
  return {
    start: start.minute,
    end: end.minute,
    startOffset: start.offset === undefined ? '' : String(start.offset),
    endOffset: end.offset === undefined ? '' : String(end.offset),
  };
}

/** An end the person left alone is the booking's own, to its last digit: the
 * form shows minutes, and a start moved by seconds would be a new start. */
export function keptEnds(
  input: Input,
  value: string,
  bookings: LiveBookings | undefined,
): string {
  const live = input.periodOf && liveOf(bookings, input.periodOf.slotId);
  const typed = intervalValue(value);
  const zone = bookings?.status === 'ready' ? bookings.zone : null;
  if (!live || !typed || !zone) return value;
  const kept = { ...typed };
  for (const end of ['start', 'end'] as const) {
    const was = wallOf(live.agreed[end], zone);
    if (
      typed[end].slice(0, 16) === was.minute &&
      typed[`${end}OffsetSeconds`] === was.offset &&
      /[1-9]/u.test(was.exact.slice(16))
    )
      kept[end] = was.exact;
  }
  return JSON.stringify(kept);
}

/** GOING-OUT-1: the booking's own start, to its last digit, and a new end. */
export function withNewEnd(
  input: Input,
  bookings: LiveBookings | undefined,
  end: { readonly at: string; readonly offset: string },
  zone: string,
): string | null {
  const booked = bookedEntry(input, bookings);
  if (!booked) return null;
  const repeated = repeatedOffsets(end.at, zone).length > 0;
  return keptEnds(
    input,
    JSON.stringify({
      kind: 'time',
      start: booked.start,
      end: end.at,
      ...(booked.startOffset && {
        startOffsetSeconds: Number(booked.startOffset),
      }),
      ...(repeated && { endOffsetSeconds: Number(end.offset) }),
    }),
    bookings,
  );
}

export interface DatesReview {
  readonly lines: readonly string[];
  /** Added to the step's arguments when it is confirmed. */
  readonly arguments: Readonly<Record<string, ImmutableJsonValue>>;
  /** RECORD-FOLLOWS-2: what it does to records that follow this one. */
  readonly follows?: {
    readonly sentences: readonly string[];
    readonly digest: string;
  };
  /** The record's own dates once it is confirmed, where they follow. */
  readonly record: Readonly<Record<string, string>>;
}

/** What happens to what is invoiced already when these dates are taken. */
function issuedWords({
  balances,
  givesBack,
  earlier,
}: Extract<DatesPrice, { status: 'price' }>): string {
  if (balances === 'withheld')
    return 'An invoice that was issued does not change; ask somebody who may see it whether a credit is needed.';
  // The sum's own answer, whatever it is: Generate and the record say the same.
  const said = [
    ...(givesBack ? [GIVES_BACK] : []),
    ...(earlier ?? []),
    ...(balances ?? []).map((balance) => balanceWords(balance, true).words),
  ];
  if (!said.length)
    return 'An invoice that was issued does not change; the next charge settles the difference.';
  return `${givesBack ? '' : 'An invoice that was issued does not change. '}${said.join(' ')}`;
}

/** The price before and after, in words; the amounts are the engine's. */
export function datesPriceWords(price: DatesPrice, back: string): string {
  switch (price.status) {
    case 'none':
      return 'No price rule bills this record, so no price is worked out.';
    case 'withheld':
      return 'You may not see its price. Ask somebody who may before you confirm.';
    case 'refused':
      return `The price for these dates could not be worked out. ${price.reason}`;
    case 'price': {
      const [now, then] = price.amounts as [string, string];
      const amount = (cents: string) => `${price.currency} ${cents}`;
      return `${price.byUse ? `Price if it comes back on ${back}` : 'Price for the new dates'}: ${amount(then)} before tax. ${now === then ? 'That is the same as for the dates now.' : `For the dates now: ${amount(now)}.`}${price.byUse ? ' It is billed by when it really goes out and comes back.' : ''} ${issuedWords(price)}`;
    }
  }
}

export async function datesReview(
  view: RequestRuntimeView,
  action: Action,
  bookings: LiveBookings | undefined,
  record: SemanticRecordDto,
  scope: string | null,
  inputs: Readonly<Record<string, string>>,
  ask: {
    readonly invoke: SemanticQueryGateway['invoke'];
    readonly mayRead: (queryId: string) => Promise<boolean>;
    readonly isText: (fieldId: string) => boolean;
    readonly typeLabel: (entityId: string) => string;
    readonly fieldLabel: (fieldId: string) => string;
    readonly owner: string;
    readonly forDates:
      ((request: DatesPriceRequest) => Promise<DatesPrice>) | undefined;
    /** GOING-OUT-1: when it goes out with these dates, after its booked end. */
    readonly outAt?: string | undefined;
  },
): Promise<DatesReview | { readonly refusal: string } | null> {
  const input = action.inputs.find((i) => i.periodOf);
  const { slotId, record: dates } = input?.periodOf ?? {};
  const live = slotId ? liveOf(bookings, slotId) : undefined;
  if (!input || !slotId) return null;
  if (!live || bookings?.status !== 'ready')
    return {
      refusal:
        'This booking cannot be read here now, so its dates cannot be changed. Nothing was changed. Open the record again.',
    };
  const { zone } = bookings;
  const next = intervalInstants(toMillis(inputs[input.inputId] ?? ''), zone);
  if (!next) return { refusal: 'Enter a start and an end.' };
  const now: Period = live.agreed;
  const same = (end: 'start' | 'end') =>
    Date.parse(next[end]) === Date.parse(now[end]);
  const unit = bookings.titles.get(live.bookingId) ?? 'The booked one';
  if (same('start') && same('end'))
    return {
      refusal: `${unit} is booked for these dates already. Change the start or the end.`,
    };
  if (live.state === 'inUse' && !same('start'))
    return {
      refusal: `${unit} was handed over, so the start of its booking can no longer change. Change only the end. To change when it really went out, correct the hand-over.`,
    };
  const taken = await inTheWay(
    view,
    slotId,
    live.resourceId,
    record.recordId,
    next,
    scope,
    ask,
  );
  if (taken?.length)
    return {
      refusal: `${unit} is not free for these dates: ${taken.map((t) => `${t.state} ${wall(t.start)} to ${wall(t.end)}${t.by ? ` by ${t.by}` : ' by another booking'}`).join('; ')}. Nothing was changed. Choose other dates.`,
    };
  const lines = [
    `The booking of ${unit} changes from ${periodWords(now, zone)} to ${periodWords(next, zone)}.`,
  ];
  if (taken === null)
    lines.push(
      `You cannot see here when ${unit} is booked by others. Whether it is free is checked when you confirm.`,
    );
  // Only an end that changes is written on the record (the executor's rule).
  const changed = (['start', 'end'] as const).filter((end) => !same(end));
  const locked =
    dates && wayToEdit(view, record.entityId, record.values) !== null;
  const follows = !!dates && !locked;
  const written: Record<string, string> = {};
  if (dates && follows)
    for (const end of changed) written[dates[end]] = iso(next[end]);
  const shared = rolesByDates(view, slotId, Object.keys(written));
  const behind = [...bookings.slots.values()].filter((b) =>
    shared.has(b.slotId),
  );
  if (behind.length)
    return {
      refusal: `The dates of this ${ask.owner} are also those of ${behind.map((b) => `${bookings.titles.get(b.bookingId) ?? slotBinding(view, b.slotId)?.roleLabel ?? 'another booking'} (booked ${periodWords(b.agreed, zone)})`).join(' and ')}, which would be left behind. Nothing was changed. Cancel that booking first, change the dates, and hold it again.`,
    };
  if (dates)
    for (const end of changed)
      lines.push(
        locked
          ? `“${ask.fieldLabel(dates[end])}” of this ${ask.owner} stays as it is, because the ${ask.owner} cannot be edited in its present stage. Only the booking changes.`
          : `“${ask.fieldLabel(dates[end])}” of this ${ask.owner} changes with it, to ${zoned(next[end], zone)}.`,
      );
  else lines.push(`The own dates of this ${ask.owner} do not change with it.`);
  if (ask.forDates && scope) {
    const price = await ask
      .forDates({
        entityId: record.entityId,
        recordId: record.recordId,
        company: scope,
        slotId,
        dates: [
          { record: {}, booked: isoPeriod(now) },
          {
            record: written,
            booked: isoPeriod(next),
            ...(ask.outAt && {
              use: { start: ask.outAt, end: iso(next.end) },
            }),
          },
        ],
        billed: true,
        bookingId: live.bookingId,
      })
      .catch((): DatesPrice => ({
        status: 'refused',
        reason: 'Try again, or ask somebody who may see the prices.',
      }));
    lines.push(datesPriceWords(price, zoned(next.end, zone)));
  }
  return {
    lines,
    arguments: dates ? { ownerDates: follows } : {},
    record: written,
  };
}
/** The availability answer states wall times of the business calendar. */
const wall = (civil: string) => civil.replace('T', ' ').slice(0, 16);
/** A booking keeps microseconds; a wall time is read to the millisecond. */
const toMillis = (value: string) => value.replace(/(:\d{2}\.\d{3})\d+/gu, '$1');
const isoPeriod = (p: Period) => ({ start: iso(p.start), end: iso(p.end) });
const iso = (instant: string) => new Date(instant).toISOString();

interface InTheWay extends Period {
  readonly state: string;
  readonly by: string | null;
}
/** The longest time one read of what is free looks at (`booking_availability`). */
const LOOKED_AT = 400 * 86_400_000;
/** The other bookings of one unit inside some dates, each by its record's name
 * where this person may read it; null when they may not see, or it is too long
 * to look at in one read. */
async function inTheWay(
  view: RequestRuntimeView,
  slotId: string,
  unit: string | null,
  recordId: string,
  dates: Period,
  scope: string | null,
  ask: Pick<
    Parameters<typeof datesReview>[6],
    'invoke' | 'mayRead' | 'isText' | 'typeLabel'
  >,
): Promise<InTheWay[] | null> {
  const binding = slotBinding(view, slotId);
  const payload = view.projections.query.payload as { queries?: unknown };
  const raw = (
    Array.isArray(payload.queries)
      ? (payload.queries as Record<string, unknown>[])
      : []
  ).find(
    (q) =>
      q.lifecycle === 'active' &&
      q.sourceEntityId === binding?.resourceEntity &&
      (q.readModel as { binding?: string } | undefined)?.binding ===
        BOOKING_AVAILABILITY_BINDING,
  );
  const query = raw
    ? registeredSemanticQueryFromPinnedView(view, String(raw.queryId))
    : undefined;
  const field =
    query && 'readModel' in query
      ? query.readModel?.resultFields.availability
      : undefined;
  if (!unit || !query || !field || !(await ask.mayRead(query.queryId)))
    return null;
  // What is over cannot be in the way; the engine looks at it by itself.
  const from = Math.max(Date.now(), Date.parse(dates.start));
  if (Date.parse(dates.end) <= from) return [];
  // GOING-OUT-1: longer than one read looks at. What is in the way in the part
  // that is read is named; of the rest it is said that nobody looked.
  const until = Math.min(Date.parse(dates.end), from + LOOKED_AT);
  try {
    const { records } = await ask.invoke(view, {
      schemaVersion: SEMANTIC_QUERY_REQUEST_VERSION,
      queryId: query.queryId,
      arguments: {
        recordId: unit,
        ...(query.legalEntityScope && {
          [query.legalEntityScope.operand.parameterId]:
            query.legalEntityScope.cardinality === 'exactlyOne'
              ? scope
              : [scope],
        }),
        availability: {
          from: new Date(from).toISOString(),
          until: new Date(until).toISOString(),
          taken: true,
        },
      },
    });
    const others = (
      BookingFreeAnswer.parse(records[0]?.values[field]).taken.find(
        (t) => t.recordId === unit,
      )?.bookings ?? []
    ).filter((b) => b.by?.recordId !== recordId);
    if (!others.length && until < Date.parse(dates.end)) return null;
    return await Promise.all(
      others.slice(0, 3).map(async (b) => {
        const read = b.by && pinnedRecordReadQuery(view, b.by.entityId);
        const title =
          read &&
          (await recordTitle(
            view,
            read,
            b.by!.recordId,
            scope,
            ask.invoke,
            ask.isText,
          ).catch(() => null));
        return {
          start: b.start,
          end: b.end,
          state:
            b.state === 'hold'
              ? 'held'
              : b.state === 'inUse'
                ? 'out'
                : 'booked',
          by: title ? `${ask.typeLabel(b.by!.entityId)} ${title}` : null,
        };
      }),
    );
  } catch (error) {
    if (error instanceof SemanticQueryPolicyDeniedError) return null;
    throw error;
  }
}
