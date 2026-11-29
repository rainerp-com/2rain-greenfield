import { z } from 'zod';
import type { RequestRuntimeView } from './request-runtime-view.js';
import { registeredQueryFromPinnedView } from './semantic-query-gateway.js';

/** A released get anchored to the displayed record can contribute a tabular inquiry. */
export function recordInquiries(view: RequestRuntimeView, owner: string) {
  const payload = view.projections.query.payload;
  if (!payload || typeof payload !== 'object' || !('queries' in payload) || !Array.isArray(payload.queries)) return [];
  return payload.queries.flatMap(raw => {
    if (raw?.readModel?.queries?.inquiryOwner?.targetId !== owner) return [];
    const q = registeredQueryFromPinnedView(view,raw.queryId);
    return q?.queryType==='get' && q.lifecycle==='active' && q.legalEntityScope?.cardinality==='exactlyOne' ? [q] : [];
  });
}
const drill = z.object({queryId:z.string(), parameters:z.record(z.string(),z.string())});
const table = z.object({label:z.string(), columns:z.array(z.string()),rows:z.array(z.object({cells:z.array(z.string()),drill:drill.optional()}))});
export const RecordInquirySchema = z.object({
  title:z.string(), inputs:z.array(z.object({name:z.string(),label:z.string(),type:z.enum(['date','text','checkbox']),value:z.string()})),
  notes:z.array(z.string()), tables:z.array(table), next:z.string().nullable(),
});
export type RecordInquiry = z.infer<typeof RecordInquirySchema>;

