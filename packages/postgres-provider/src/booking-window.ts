import {
  createHash,
  createHmac,
  randomBytes,
  timingSafeEqual,
} from 'node:crypto';
import type { PoolClient } from 'pg';
import { z } from 'zod';
import {
  BOOKING_WINDOW_QUERY_READER,
  canonicalize,
} from '@north-star/canonical-model';
import { placedRoles, readPlaces } from './booking-places.js';
import { calendarWindow, civilDay } from '../../runtime/src/calendar-window.js';
import {
  BookingWindowAnswerSchema,
  WindowPositionSchema,
  WindowRequestSchema,
  WINDOW_SEGMENTS,
  type ResourceWindowPage,
} from '../../canonical-model/src/resource-window.js';
import {
  SEMANTIC_QUERY_RESULT_VERSION,
  type SemanticQueryExecutionRequest,
  type SemanticQueryResultEnvelope,
} from '../../runtime/src/semantic-query-gateway.js';

const secret = randomBytes(32);
export const traversalHash = (value: unknown) =>
  createHash('sha256').update(canonicalize(value)).digest('hex');
export function sealWindow(value: unknown) {
  const body = Buffer.from(JSON.stringify(value)).toString('base64url');
  return (
    body + '.' + createHmac('sha256', secret).update(body).digest('base64url')
  );
}
export function openWindow(token: string): unknown {
  const [body, sig, extra] = token.split('.');
  if (!body || !sig || extra !== undefined) return null;
  const actual = Buffer.from(sig, 'base64url'),
    expected = createHmac('sha256', secret).update(body).digest();
  if (actual.length !== expected.length || !timingSafeEqual(actual, expected))
    return null;
  try {
    return JSON.parse(Buffer.from(body, 'base64url').toString()) as unknown;
  } catch {
    return null;
  }
}
const cursorSchema = z.strictObject({
  binding: z.string(),
  snapshot: z.string(),
  rowAfter: z.uuid().nullable(),
  rows: z.int().min(1).max(20),
  position: WindowPositionSchema.nullable(),
});

export async function readBookingWindow(
  client: PoolClient,
  req: SemanticQueryExecutionRequest,
): Promise<SemanticQueryResultEnvelope> {
  const args = req.arguments as Record<string, unknown>;
  const ask = WindowRequestSchema.parse(args.resourceWindow);
  const { days = 1, rows: requestedRows = 20, segments = 100 } = ask;
  const d = req.definition;
  if (
    !req.windowAuthority ||
    req.list ||
    req.companyListScope ||
    req.filterPlans.length ||
    req.view.projections.query.requiredRuntimeCapability!.minimumVersion <
      BOOKING_WINDOW_QUERY_READER ||
    req.legalEntityReadScope?.legalEntityIds.length !== 1 ||
    req.legalEntityReadScope.legalEntityIds[0] !== ask.company
  )
    throw new Error('booking.invalidResourceWindow');
  const {
    rows: [cal],
  } = await client.query<{
    id: string;
    version: number;
    zone: string;
    boundary: string;
    clock: Date;
  }>(
    'SELECT calendar_id AS id,version,time_zone AS zone,business_day_boundary::text AS boundary,transaction_timestamp() AS clock FROM platform.business_calendar_read($1)',
    [ask.company],
  );
  if (!cal) throw new Error('calendar.undeclared');
  const day = calendarWindow(
    'day',
    ask.date,
    cal.zone,
    cal.boundary,
    cal.clock.valueOf(),
  );
  const shift = (n: number) =>
    civilDay(Date.parse(day.date + 'T00:00:00Z') + 86400000 * n);
  const end = calendarWindow(
    'day',
    shift(days),
    cal.zone,
    cal.boundary,
    cal.clock.valueOf(),
  ).startInstant;
  const binding = traversalHash([
    req.view.tenantId,
    req.view.environmentId,
    req.view.principalId,
    req.view.release.contentHash,
    req.view.pointer.fence,
    req.view.entryPolicyVersion,
    d.queryId,
    cal.id,
    cal.version,
    ask.company,
    day.date,
    days,
    ask.slots,
    ask.ids ?? null,
    ask.ownerFields,
    ask.resourceLabel,
    ask.filters,
    ask.viewRevision ?? null,
  ]);
  const decoded = ask.cursor
    ? cursorSchema.safeParse(openWindow(ask.cursor))
    : null;
  const cursor =
    decoded?.success && decoded.data.binding === binding ? decoded.data : null;
  const page: ResourceWindowPage = {
    resources: [],
    segments: [],
    cursor: null,
    incompleteFrom: null,
    partial: false,
    restart: false,
    calendarId: cal.id,
    calendarVersion: cal.version,
    boundary: cal.boundary,
    zone: cal.zone,
    date: day.date,
    start: new Date(day.startInstant).toISOString(),
    end: new Date(end).toISOString(),
    previous: shift(-days),
    nextDate: shift(days),
    readInstant: cal.clock.toISOString(),
  };
  const result = (): SemanticQueryResultEnvelope => ({
    kind: 'semanticQueryResult',
    outcome: 'exact',
    queryId: d.queryId,
    records: [],
    schemaVersion: SEMANTIC_QUERY_RESULT_VERSION,
    unsupportedReason: null,
    resourceWindow: page,
  });
  if (ask.cursor && !cursor) {
    page.restart = true;
    return result();
  }
  const load = async (
    after: string | null,
    pos: typeof WindowPositionSchema._output | null,
    rows: number,
  ) => {
    const {
      rows: [value],
    } = await client.query<{ answer: unknown }>(
      'SELECT platform.booking_resource_window($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17,$18,$19) AS answer',
      [
        req.view.release.releaseId,
        req.view.pointer.fence,
        d.queryId,
        ask.company,
        ask.ids ?? null,
        ask.slots,
        page.start,
        page.end,
        pos?.recordId ?? null,
        pos?.at ?? null,
        pos?.key ?? null,
        // Only a work plan is let through with more (the query gateway).
        segments > WINDOW_SEGMENTS
          ? segments
          : Math.min(d.maximumResultCount, segments),
        after,
        rows,
        ask.resourceLabel,
        ask.ownerFields,
        JSON.stringify(ask.filters),
        req.windowAuthority!.detail,
        req.windowAuthority!.owner,
      ],
    );
    return BookingWindowAnswerSchema.parse(value?.answer);
  };
  let rowAfter = cursor?.rowAfter ?? null;
  let rows = cursor?.rows ?? Math.min(d.maximumResultCount, requestedRows);
  let answer = await load(rowAfter, cursor?.position ?? null, rows);
  const snapshot = (a: typeof answer) =>
    traversalHash([
      a.fingerprint ?? null,
      a.resources,
      a.moreResources,
      cal.id,
      cal.version,
    ]);
  if (cursor && cursor.snapshot !== snapshot(answer)) {
    page.restart = true;
    return result();
  }
  if (cursor && !cursor.position) {
    rowAfter = answer.resources.at(-1)?.recordId ?? null;
    rows = Math.min(d.maximumResultCount, requestedRows);
    answer = await load(rowAfter, null, rows);
  }
  page.resources = answer.resources;
  page.segments = answer.segments;
  // RENT-STOPS-1: one that is on its way back is said to be; only of a booking
  // this person may read, for the others are nothing but busy here.
  const placed = placedRoles(req.view).filter(
    ({ resourceEntity }) => resourceEntity === d.sourceEntityId,
  );
  if (placed.length) {
    const back = new Map(
      (
        await readPlaces(client, d.sourceEntityId, [
          ...new Set(page.segments.map(({ recordId }) => recordId)),
        ])
      ).flatMap(({ record_id, slot_id, place }) =>
        place === 'onTheWay' ? [[record_id, slot_id] as const] : [],
      ),
    );
    page.segments = page.segments.map((one) =>
      one.kind === 'booking' &&
      one.state === 'inUse' &&
      back.get(one.recordId) === one.slotId
        ? {
            ...one,
            place: placed.find(({ slotId }) => slotId === one.slotId)!.names
              .onTheWay,
          }
        : one,
    );
  }
  page.readInstant = answer.asOf;
  if (answer.partial) page.partial = true;
  else if (answer.next || answer.moreResources || ask.viewRevision) {
    const continuation = sealWindow({
      binding,
      snapshot: snapshot(answer),
      rowAfter,
      rows,
      position: answer.next,
    });
    if (answer.next || answer.moreResources) page.cursor = continuation;
    else page.endCursor = continuation;
    page.incompleteFrom = answer.next
      ? { recordId: answer.next.recordId, at: answer.next.at }
      : null;
  }
  return result();
}
