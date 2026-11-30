import { z } from 'zod';
import {
  BoardBodySchema,
  collectionBindingConflicts,
  selectedFieldIds,
  type BoardSource,
} from './board.js';
import {
  CalendarAxisSchema,
  CalendarSourceSchema,
  CalendarBodySchema,
  calendarBindingConflicts,
} from './calendar-view.js';
import { canonicalizeAndHash } from './canonicalize.js';
import { BOOKING_WINDOW_BINDING } from './booking.js';

export const RESOURCE_TIMELINE_READER = 76;
export const BOOKING_TIMELINE_READER = 77;
const id = BoardBodySchema.shape.entityId;
const resource = z.strictObject({
  resourceEntityId: id,
  resourceListQueryId: id,
  resourceGetQueryId: id,
  resourceTitle: BoardBodySchema.shape.title,
});
const slot = resource.extend({
  kind: z.literal('bookingSlot'),
  version: z.literal(1),
  slotId: id,
  roleLabel: z.string().trim().min(1).max(120),
  windowQueryId: id,
});
const interval = resource.extend({
  kind: z.literal('relatedInterval'),
  version: z.literal(1),
  relationId: id,
  interval: CalendarSourceSchema.options[2],
});
export const TimelineBodySchema = CalendarBodySchema.omit({
  sources: true,
}).extend({
  sources: z.union([z.tuple([interval]), z.array(slot).min(1).max(20)]),
  axis: CalendarAxisSchema,
});
export const SurfaceTimelineSchema = z.strictObject({
  revisionId: z.uuid(),
  predecessor: z.uuid().nullable(),
  body: TimelineBodySchema,
  resultDigest: z.string().regex(/^[0-9a-f]{64}$/u),
});
export type SurfaceTimeline = z.infer<typeof SurfaceTimelineSchema>;
export type TimelineBody = SurfaceTimeline['body'];
export type TimelineSource = TimelineBody['sources'][number];
export const timelineDigest = (body: TimelineBody) =>
  canonicalizeAndHash(body).contentHash;
export function timelineReader(body: TimelineBody) {
  return body.sources[0]?.kind === 'bookingSlot'
    ? BOOKING_TIMELINE_READER
    : RESOURCE_TIMELINE_READER;
}
/** Direct timeline reads support a released, unconditional collection predicate. */
export function unconditionalTimelineFilter(filter: unknown) {
  return (
    typeof filter === 'object' &&
    filter !== null &&
    'kind' in filter &&
    filter.kind === 'booleanPredicate' &&
    'value' in filter &&
    filter.value === true
  );
}
export function timelineProblem(
  model: BoardSource & { relations?: readonly Record<string, unknown>[] },
  body: TimelineBody,
) {
  const fields = [body.title, ...body.facts];
  const collection = collectionBindingConflicts(model, body, fields)[0];
  if (collection) return collection.subject;
  const query = (id: string) =>
    model.queries.find((q) => q.queryId === id && q.lifecycle === 'active');
  const ref = (value: unknown) =>
    (value as { targetId?: string } | undefined)?.targetId;
  const direct = (q: ReturnType<typeof query>, kind: string, entity: string) =>
    q &&
    q.queryType === kind &&
    q.tier === 'q0' &&
    !q.readModel &&
    ref(q.sourceEntity) === entity &&
    unconditionalTimelineFilter(q.filter);
  const owner = query(body.getQueryId);
  if (
    !direct(owner, 'get', body.entityId) ||
    !owner ||
    fields.some((f) => !selectedFieldIds(owner).includes(f.fieldId))
  )
    return body.getQueryId;
  const slots = new Set<string>(),
    types = new Map<string, string>();
  for (const s of body.sources) {
    const list = query(s.resourceListQueryId),
      get = query(s.resourceGetQueryId);
    if (
      !direct(list, 'list', s.resourceEntityId) ||
      !list ||
      !selectedFieldIds(list).includes(s.resourceTitle.fieldId)
    )
      return s.resourceListQueryId;
    if (
      !direct(get, 'get', s.resourceEntityId) ||
      !get ||
      !selectedFieldIds(get).includes(s.resourceTitle.fieldId)
    )
      return s.resourceGetQueryId;
    const field = model.fields?.find(
      (f) => f.fieldId === s.resourceTitle.fieldId,
    );
    if (
      !field ||
      field.lifecycle !== 'active' ||
      ref(field.entity) !== s.resourceEntityId ||
      (field.fieldType as { kind?: string }).kind !== s.resourceTitle.fieldType
    )
      return s.resourceTitle.fieldId;
    if (s.kind === 'relatedInterval') {
      const rel = model.relations?.find(
        (r) => r.relationId === s.relationId && r.lifecycle === 'active',
      );
      if (
        !rel ||
        rel.cardinality !== 'manyToOne' ||
        rel.joinEligibility !== 'query' ||
        ref(rel.sourceEntity) !== body.entityId ||
        ref(rel.targetEntity) !== s.resourceEntityId
      )
        return s.relationId;
      const conflict = calendarBindingConflicts(model, {
        ...body,
        sources: [s.interval],
      })[0];
      if (conflict) return conflict.subject;
    } else {
      const w = query(s.windowQueryId);
      const bind = w?.readModel as
        { binding?: string; queries?: Record<string, unknown> } | undefined;
      if (
        body.axis.kind !== 'companyBusinessCalendar' ||
        !w ||
        bind?.binding !== BOOKING_WINDOW_BINDING ||
        ref(w.sourceEntity) !== s.resourceEntityId ||
        ref(bind.queries?.resource) !== s.resourceListQueryId ||
        ref(bind.queries?.resourceGet) !== s.resourceGetQueryId ||
        ref(bind.queries?.owner) !== body.getQueryId ||
        !selectedFieldIds(w).includes(s.resourceTitle.fieldId)
      )
        return s.windowQueryId;
      if (
        slots.has(s.slotId) ||
        !model.operations?.some((op) => {
          const b = op.booking as Record<string, unknown> | undefined;
          return (
            op.lifecycle === 'active' &&
            b?.bindingVersion === 'booking.commitment/v1' &&
            b.operation === 'hold' &&
            b.kind === 'unit' &&
            b.ownerEntity === body.entityId &&
            b.resourceEntity === s.resourceEntityId &&
            b.slotId === s.slotId
          );
        })
      )
        return s.slotId;
      slots.add(s.slotId);
      const key = JSON.stringify([s.windowQueryId, s.resourceTitle]);
      if (
        types.has(s.resourceEntityId) &&
        types.get(s.resourceEntityId) !== key
      )
        return s.resourceEntityId;
      types.set(s.resourceEntityId, key);
    }
  }
  return null;
}
