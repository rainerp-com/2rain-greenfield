/**
 * LOST-UNIT-1B: which bookings of one record ended because the booked one was
 * lost, under the reader's own right to its bookings. Asked only where the
 * release has a role that can be lost, so every other record costs no query.
 */
import {
  BookingOwnerLiveSchema,
  type BookingLost,
} from '../../canonical-model/src/booking-binding-schema.js';
import { BOOKING_USAGE_BINDING } from '../../canonical-model/src/booking.js';
import type { RequestRuntimeView } from '../../runtime/src/request-runtime-view.js';
import { parsePinnedOperationCatalog } from '../../runtime/src/semantic-operation-gateway.js';
import {
  registeredSemanticQueryFromPinnedView,
  SEMANTIC_QUERY_REQUEST_VERSION,
  type SemanticQueryGateway,
} from '../../runtime/src/semantic-query-gateway.js';

export async function bookingLosses(
  view: RequestRuntimeView,
  gateway: Pick<SemanticQueryGateway, 'invoke'>,
  of: {
    readonly entityId: string;
    readonly recordId: string;
    readonly company: string;
  },
): Promise<readonly BookingLost[]> {
  if (
    !parsePinnedOperationCatalog(view.projections.operation.payload).some(
      (op) =>
        op.lifecycle === 'active' &&
        'booking' in op &&
        !!op.booking &&
        'records' in op.booking &&
        op.booking.records === 'losses' &&
        op.booking.ownerEntity === of.entityId,
    )
  )
    return [];
  const { queries } = view.projections.query.payload as {
    readonly queries?: readonly {
      readonly queryId: string;
      readonly lifecycle?: string;
      readonly sourceEntityId?: string;
      readonly readModel?: { readonly binding?: string };
    }[];
  };
  const found = queries?.find(
    (one) =>
      one.lifecycle === 'active' &&
      one.sourceEntityId === of.entityId &&
      one.readModel?.binding === BOOKING_USAGE_BINDING,
  );
  const query =
    found &&
    registeredSemanticQueryFromPinnedView(view as never, found.queryId);
  const field =
    query && 'readModel' in query
      ? query.readModel?.resultFields.usage
      : undefined;
  if (!query || !field) return [];
  const { records } = await gateway.invoke(view as never, {
    schemaVersion: SEMANTIC_QUERY_REQUEST_VERSION,
    queryId: query.queryId,
    arguments: {
      recordId: of.recordId,
      usage: { live: true },
      ...(query.legalEntityScope && {
        [query.legalEntityScope.operand.parameterId]:
          query.legalEntityScope.cardinality === 'exactlyOne'
            ? of.company
            : [of.company],
      }),
    },
  });
  // An answer that cannot be read is no "nothing lost": the charge stops.
  return records[0]
    ? (BookingOwnerLiveSchema.parse(records[0].values[field]).lost ?? [])
    : [];
}
