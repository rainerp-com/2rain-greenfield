/** A bounded ordinary-list view of a booked unit, under both normal read
 * policies. No query reads a raw identity for display; a refused or stale
 * read cannot tell the absence of a booking. */
import {
  bookingRoleFigureId,
  BOOKING_ROLE_FIGURE_PAGE,
  type BookingRoleFigureDetail,
} from '../../canonical-model/src/booking-facts-source.js';
import { BookingOwnerLiveSchema } from '../../canonical-model/src/booking-binding-schema.js';
import { BOOKING_USAGE_BINDING } from '../../canonical-model/src/booking.js';
import { ownerBookingsQuery } from '../../runtime/src/booking-dates.js';
import { parsePinnedOperationCatalog } from '../../runtime/src/semantic-operation-gateway.js';
import {
  registeredSemanticQueryFromPinnedView,
  SEMANTIC_QUERY_REQUEST_VERSION,
  type RegisteredQueryDefinition,
} from '../../runtime/src/semantic-query-gateway.js';
import {
  registerEngineSourceReader,
  type EngineShownAt,
  type EngineRow,
} from './engine-source-reads.js';
import {
  readRecordLabel,
  recordLabelFields,
  UNOPENABLE_RECORD,
  UNTITLED_RECORD,
} from './record-labels.js';

const scopeArgs = (query: RegisteredQueryDefinition, company: string) =>
  query.legalEntityScope
    ? {
        [query.legalEntityScope.operand.parameterId]:
          query.legalEntityScope.cardinality === 'exactlyOne'
            ? company
            : [company],
      }
    : {};

function bindingOf(at: EngineShownAt, figureId: string) {
  const figure = at.view.engines?.figures.find(
    (one) => one.figureId === figureId,
  );
  const detail = figure?.detail as Partial<BookingRoleFigureDetail> | undefined;
  if (
    !figure ||
    typeof detail?.slotId !== 'string' ||
    bookingRoleFigureId(detail.slotId) !== figureId ||
    typeof detail.ownerQueryId !== 'string' ||
    typeof detail.resourceQueryId !== 'string'
  )
    return null;
  const matches = parsePinnedOperationCatalog(
    at.view.projections.operation.payload,
  ).filter(
    (one) =>
      one.lifecycle === 'active' &&
      one.booking?.bindingVersion === 'booking.commitment/v1' &&
      one.booking.operation === 'hold' &&
      one.booking.kind === 'unit' &&
      one.booking.slotId === detail.slotId,
  );
  if (matches.length !== 1) return null;
  const booking = matches[0]!.booking!;
  if (
    booking.bindingVersion !== 'booking.commitment/v1' ||
    booking.ownerEntity !== figure.ofTypeId ||
    ownerBookingsQuery(at.view, booking.ownerEntity) !== detail.ownerQueryId
  )
    return null;
  const owner = registeredSemanticQueryFromPinnedView(
    at.view,
    detail.ownerQueryId,
  );
  const resource = registeredSemanticQueryFromPinnedView(
    at.view,
    detail.resourceQueryId,
  );
  if (
    !owner ||
    owner.queryType !== 'get' ||
    owner.sourceEntityId !== booking.ownerEntity ||
    owner.legalEntityScope?.cardinality !== 'exactlyOne' ||
    owner.readModel?.binding !== BOOKING_USAGE_BINDING ||
    !owner.readModel.resultFields.usage ||
    !resource ||
    resource.queryType !== 'get' ||
    resource.sourceEntityId !== booking.resourceEntity ||
    resource.readModel ||
    resource.permissionId !== booking.resourceReadPermission
  )
    return null;
  return {
    booking,
    owner,
    resource,
    usage: owner.readModel.resultFields.usage,
  };
}

export async function mayReadBookingRoleFigure(
  at: EngineShownAt,
  figureId: string,
): Promise<boolean> {
  try {
    const bound = bindingOf(at, figureId);
    return (
      !!bound &&
      (await at.queryGateway.previewEligibility(
        at.view,
        bound.owner.queryId,
        at.company,
      )) === 'eligible' &&
      (await at.queryGateway.previewEligibility(
        at.view,
        bound.resource.queryId,
        bound.resource.legalEntityScope ? at.company : null,
      )) === 'eligible'
    );
  } catch {
    return false;
  }
}

/** Actual one-unit role and state, in ordinary human words. */
export async function bookingRoleFigureRows(
  at: EngineShownAt,
  figureId: string,
  records: readonly { readonly recordId: string; readonly revision: number }[],
): Promise<ReadonlyMap<string, EngineRow>> {
  const unavailable = Object.fromEntries([[figureId, null]]);
  const absent = new Map(
    records.map(({ recordId }) => [recordId, unavailable] as const),
  );
  if (
    records.length > BOOKING_ROLE_FIGURE_PAGE ||
    !(await mayReadBookingRoleFigure(at, figureId))
  )
    return absent;
  const bound = bindingOf(at, figureId);
  if (!bound) return absent;
  const { booking, owner, resource, usage } = bound;
  const labels = recordLabelFields(at.view, booking.resourceEntity);
  // Reuse a name within this page only; each query uses the same person,
  // company and resource query. Never carry a name between requests.
  const titles = new Map<string, Promise<string | null>>();
  const named = (resourceId: string) => {
    let title = titles.get(resourceId);
    if (!title) {
      title = readRecordLabel(
        at.queryGateway,
        at.view,
        resource,
        labels,
        resourceId,
        at.company,
        false,
        false,
      ).then((name) =>
        name === UNOPENABLE_RECORD || name === UNTITLED_RECORD ? null : name,
      );
      titles.set(resourceId, title);
    }
    return title;
  };
  const result = new Map<string, EngineRow>();
  for (const { recordId, revision } of records) {
    try {
      const read = await at.queryGateway.invoke(at.view, {
        schemaVersion: SEMANTIC_QUERY_REQUEST_VERSION,
        queryId: owner.queryId,
        arguments: {
          recordId,
          ...scopeArgs(owner, at.company),
          usage: { live: true },
        },
      });
      const row = read.records[0];
      if (
        read.outcome !== 'exact' ||
        read.records.length !== 1 ||
        row?.recordId !== recordId ||
        row.revision !== revision ||
        row.archived ||
        row.withheldFieldIds?.includes(usage)
      ) {
        result.set(recordId, unavailable);
        continue;
      }
      const answer = BookingOwnerLiveSchema.safeParse(row.values[usage]);
      if (
        !answer.success ||
        answer.data.ownerRef.recordId !== recordId ||
        answer.data.ownerRef.entityId !== booking.ownerEntity ||
        answer.data.ownerScope.kind !== 'company' ||
        answer.data.ownerScope.companyId !== at.company
      ) {
        result.set(recordId, unavailable);
        continue;
      }
      const live = answer.data.bookings.filter(
        (one) => one.slotId === booking.slotId,
      );
      if (live.length > 1) {
        result.set(recordId, unavailable);
        continue;
      }
      const current = live[0];
      let text: string;
      if (current) {
        const state = { hold: 'Held', confirmed: 'Booked', inUse: 'In use' }[
          current.state
        ];
        if (current.unitLost) text = 'Unit lost';
        else if (current.groupId) text = state + ' in a group';
        else {
          const name = current.resourceId
            ? await named(current.resourceId)
            : null;
          text = name ? name + ' · ' + state : state + ' · Name not shown';
        }
      } else {
        // The owner's booked history can describe a previous unit; don't
        // imply it is still out or assign it from remembered order fields.
        const lapsed = answer.data.lapsed?.find(
          (one) => one.slotId === booking.slotId,
        );
        const returned = answer.data.corrections?.find(
          (one) => one.slotId === booking.slotId && one.state === 'returned',
        );
        const lost = answer.data.lost?.find(
          (one) => one.slotId === booking.slotId,
        );
        if (lost) text = 'Previous unit lost';
        else if (lapsed) text = 'Previous booking lapsed';
        else if (returned) {
          const name =
            returned.resourceId && !returned.exchanged
              ? await named(returned.resourceId)
              : null;
          text = name ? name + ' · Returned' : 'Returned';
        } else text = 'No current booking';
      }
      result.set(recordId, { [figureId]: text });
    } catch {
      result.set(recordId, unavailable);
    }
  }
  return result;
}

registerEngineSourceReader({
  provider: 'northstar.booking',
  mayFigure: mayReadBookingRoleFigure,
  shownFigure: bookingRoleFigureRows,
});
