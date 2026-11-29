import type { RequestRuntimeView } from './request-runtime-view.js';
import { registeredQueryFromPinnedView } from './semantic-query-gateway.js';

/** A released get anchored to the displayed record can contribute a tabular inquiry. */
export function recordInquiries(view: RequestRuntimeView, owner: string) {
  const payload = view.projections.query.payload;
  if (
    !payload ||
    typeof payload !== 'object' ||
    !('queries' in payload) ||
    !Array.isArray(payload.queries)
  )
    return [];
  return payload.queries.flatMap((raw) => {
    if (raw?.readModel?.queries?.inquiryOwner?.targetId !== owner) return [];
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
