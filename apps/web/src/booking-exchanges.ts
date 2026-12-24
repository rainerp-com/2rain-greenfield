/**
 * UNIT-EXCHANGE-1: what an exchange looks like afterwards. The page of the
 * record that booked says which units it had and when, and the page of a unit
 * says on which exchanged bookings it was out. Both come with reads the page
 * may already make (the owner's bookings, the unit's availability), and a
 * record is named and linked only under the reader's own read of it. A page
 * whose bookings were never exchanged shows nothing new.
 */
import type {
  BookingExchange,
  BookingLost,
  LiveBooking,
} from '../../../packages/canonical-model/src/booking-binding-schema.js';
import { UnitExchangesAnswer } from '../../../packages/canonical-model/src/booking-binding-schema.js';
import { BOOKING_AVAILABILITY_BINDING } from '../../../packages/canonical-model/src/index.js';
import type { RequestRuntimeView } from '../../../packages/runtime/src/request-runtime-view.js';
import { zoned } from '../../../packages/runtime/src/refusal-sentences.js';
import { parsePinnedOperationCatalog } from '../../../packages/runtime/src/semantic-operation-gateway.js';
import {
  registeredSemanticQueryFromPinnedView,
  SEMANTIC_QUERY_REQUEST_VERSION,
  type SemanticQueryGateway,
} from '../../../packages/runtime/src/semantic-query-gateway.js';
import { recordTitle, slotBinding } from './booking-task.js';

type Invoke = SemanticQueryGateway['invoke'];
type Row = Record<string, unknown>;
interface Named {
  /** Null: the reader may not open it. */
  readonly title: string | null;
  readonly href: string | null;
}
export interface ExchangeNote {
  readonly lead: string;
  readonly uses: readonly (Named & { readonly when: string })[];
  readonly after?: string;
}

const rows = (payload: unknown, key: string): Row[] => {
  const value = (payload as Row | null)?.[key];
  return Array.isArray(value) ? (value as Row[]) : [];
};
/** A record's name and page, under the reader's own get. */
async function named(
  view: RequestRuntimeView,
  record: { readonly entityId: string; readonly recordId: string | null },
  scope: string | null,
  invoke: Invoke,
  isText: (fieldId: string) => boolean,
): Promise<Named> {
  const unseen = { title: null, href: null };
  const get = registeredSemanticQueryFromPinnedView(
    view,
    `${record.entityId.replace(':entity.', ':query.')}_get`,
  );
  if (!record.recordId || !get) return unseen;
  const title = await recordTitle(
    view,
    get,
    record.recordId,
    scope,
    invoke,
    isText,
  ).catch(() => null);
  if (!title) return unseen;
  const page = rows(view.projections.surface.payload, 'surfaces').find(
    (s) =>
      s.surfaceRole === 'record' &&
      s.surfaceId ===
        `${record.entityId.replace(':entity.', ':surface.')}_detail`,
  );
  if (!page) return { title, href: null };
  const query = new URLSearchParams({
    surface: String(page.surfaceId),
    record: record.recordId,
  });
  if (get.legalEntityScope && scope)
    query.set(get.legalEntityScope.operand.parameterId, scope);
  return { title, href: `/?${query.toString()}` };
}
const during = (
  use: { readonly from: string; readonly until: string | null },
  zone: string | null,
) =>
  use.until
    ? `from ${zoned(use.from, zone)} to ${zoned(use.until, zone)}`
    : `since ${zoned(use.from, zone)}`;

/** For the record that booked: every unit of an exchanged booking, in order. */
export async function ownerExchangeNotes(
  view: RequestRuntimeView,
  exchanged: readonly BookingExchange[],
  zone: string | null,
  scope: string | null,
  invoke: Invoke,
  isText: (fieldId: string) => boolean,
): Promise<readonly ExchangeNote[]> {
  const notes: ExchangeNote[] = [];
  for (const booking of exchanged) {
    const binding = slotBinding(view, booking.slotId);
    if (!binding) continue;
    const uses = [];
    for (const use of booking.uses)
      uses.push({
        ...(await named(
          view,
          { entityId: binding.resourceEntity, recordId: use.resourceId },
          scope,
          invoke,
          isText,
        )),
        when: during(use, zone),
      });
    notes.push({
      lead: `${binding.roleLabel} was exchanged:`,
      uses,
      ...(booking.uses.some((u) => !u.until) && {
        after:
          'Open the one that came back to set what it needs, such as a check or a repair.',
      }),
    });
  }
  return notes;
}

/**
 * LOST-UNIT-1B: for the record that booked, a booking that ended because the
 * booked one is lost; and one still to come whose booked one is lost: it keeps
 * its hours and its stage, and a person gives it another one.
 */
export async function ownerLossNotes(
  view: RequestRuntimeView,
  {
    slots,
    lapsed,
    lost,
    zone,
  }: {
    readonly slots: ReadonlyMap<string, LiveBooking>;
    /** Over without a hand-over, which may still be typed in. */
    readonly lapsed?: {
      readonly slots: ReadonlyMap<string, LiveBooking>;
    };
    readonly lost?: readonly BookingLost[];
    readonly zone: string | null;
  },
  scope: string | null,
  invoke: Invoke,
  isText: (fieldId: string) => boolean,
): Promise<readonly ExchangeNote[]> {
  const ended = (lost ?? []).map((loss) => ({
    ...loss,
    lead: (role: string) => `${role} is lost:`,
    when: `was out ${during({ from: loss.since, until: loss.until }, zone)}, when it was lost`,
    after:
      'The booking ended there. If money is held for this record, it stays held until somebody releases it. Was it reported by mistake? Take the report back here: moving the lost one by hand puts nothing back in stock.',
  }));
  const waiting = [...slots.values(), ...(lapsed?.slots.values() ?? [])]
    .filter(({ unitLost }) => unitLost)
    .map((booking) => ({
      ...booking,
      lead: (role: string) => `Needs another ${role}:`,
      when: `is lost, and is booked here ${during({ from: booking.agreed.start, until: booking.agreed.end }, zone)}`,
      after:
        'The booking keeps its hours. Cancel it and book another one, before it is to go out.',
    }));
  const notes: ExchangeNote[] = [];
  for (const { slotId, resourceId, lead, when, after } of [
    ...ended,
    ...waiting,
  ]) {
    const binding = slotBinding(view, slotId);
    if (!binding) continue;
    const of = { entityId: binding.resourceEntity, recordId: resourceId };
    notes.push({
      lead: lead(binding.roleLabel),
      uses: [{ ...(await named(view, of, scope, invoke, isText)), when }],
      after,
    });
  }
  return notes;
}

/** For a unit: the exchanged bookings it was out on. Null when its type cannot
 * be exchanged, or the reader may not read when it is booked. */
export async function unitExchangeNote(
  view: RequestRuntimeView,
  entityId: string,
  recordId: string,
  scope: string | null,
  invoke: Invoke,
  isText: (fieldId: string) => boolean,
  now: number,
  /** Asked before the read, so a reader without it leaves no denial behind. */
  mayRead: (queryId: string) => Promise<boolean>,
): Promise<ExchangeNote | null> {
  const exchanges = parsePinnedOperationCatalog(
    view.projections.operation.payload,
  ).some((op) => {
    const b = (op as { booking?: Row }).booking;
    return b?.operation === 'swap' && b.resourceEntity === entityId;
  });
  if (!exchanges) return null;
  const raw = rows(view.projections.query.payload, 'queries').find(
    (q) =>
      q.lifecycle === 'active' &&
      q.sourceEntityId === entityId &&
      (q.readModel as Row | undefined)?.binding ===
        BOOKING_AVAILABILITY_BINDING,
  );
  const query = raw
    ? registeredSemanticQueryFromPinnedView(view, String(raw.queryId))
    : undefined;
  if (!query || !('readModel' in query) || !query.readModel) return null;
  if (!(await mayRead(query.queryId))) return null;
  const { legalEntityScope } = query;
  const result = await invoke(view, {
    schemaVersion: SEMANTIC_QUERY_REQUEST_VERSION,
    queryId: query.queryId,
    arguments: {
      recordId,
      ...(legalEntityScope && {
        [legalEntityScope.operand.parameterId]:
          legalEntityScope.cardinality === 'exactlyOne' ? scope : [scope],
      }),
      // The answer about exchanges does not depend on these hours.
      availability: {
        from: new Date(now).toISOString(),
        until: new Date(now + 3_600_000).toISOString(),
      },
    },
  });
  const answer = UnitExchangesAnswer.parse(
    result.records[0]?.values[query.readModel.resultFields.availability!],
  );
  if (!answer.exchanged?.length) return null;
  const uses = [];
  for (const use of answer.exchanged)
    uses.push({
      ...(await named(view, use, scope, invoke, isText)),
      when: during(use, answer.zone ?? null),
    });
  return { lead: 'Out on bookings that were exchanged:', uses };
}
