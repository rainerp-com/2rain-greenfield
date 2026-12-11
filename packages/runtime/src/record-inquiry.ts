import type { RequestRuntimeView } from './request-runtime-view.js';
import { registeredQueryFromPinnedView } from './semantic-query-gateway.js';

/**
 * A released get anchored to the displayed record can contribute a tabular
 * inquiry. A page that reads its record through the company's home-currency
 * clone (ME-1a) keeps the inquiries of the get that clone reads.
 */
export function recordInquiries(view: RequestRuntimeView, owner: string) {
  const payload = view.projections.query.payload;
  if (
    !payload ||
    typeof payload !== 'object' ||
    !('queries' in payload) ||
    !Array.isArray(payload.queries)
  )
    return [];
  const through = payload.queries.find((raw) => raw?.queryId === owner)
    ?.readModel?.queries?.companyRecord?.targetId;
  const anchor = typeof through === 'string' ? through : owner;
  return payload.queries.flatMap((raw) => {
    if (raw?.readModel?.queries?.inquiryOwner?.targetId !== anchor) return [];
    const q = registeredQueryFromPinnedView(view, raw.queryId);
    return q?.queryType === 'get' &&
      q.lifecycle === 'active' &&
      q.legalEntityScope?.cardinality === 'exactlyOne'
      ? [q]
      : [];
  });
}
export {
  RecordInquirySchema,
  type RecordInquiry,
} from '../../canonical-model/src/read-model-dependencies.js';
