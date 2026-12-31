import type { TimelineBody } from './resource-timeline-schema.js';
export * from './resource-timeline-schema.js';
import { planPlaces, workPlanProblem } from './work-plan-binding.js';
import { inspectPredicateForExecution } from './predicate-kernel.js';
import {
  collectionBindingConflicts,
  selectedFieldIds,
  type BoardSource,
} from './board.js';
import {
  calendarBindingConflicts,
  calendarEndpointProblem,
} from './calendar-view.js';
import { canonicalizeAndHash } from './canonicalize.js';
import { BOOKING_WINDOW_BINDING } from './booking.js';

export const RESOURCE_TIMELINE_READER = 79;
export const BOOKING_TIMELINE_READER = 80;
/** SHOP-PLAN-1: a timeline whose bars are worked out, not typed. An older
 * runtime does not know the source and is refused by the floor. */
export const WORK_PLAN_READER = 207;
/** SCREENS-UPGRADE-1: bars that also say how far along, what they wait for or
 * that they overlap. */
export const TIMELINE_DETAIL_SURFACE_READER = 277;
/** The kinds of number that read as percent done. */
export const PROGRESS_FIELD_KINDS: readonly string[] = [
  'integerFieldType',
  'exactDecimalFieldType',
];
/** PLAN-DATES-1: only for a plan whose work can start together. */
export const WORK_PLAN_TOGETHER_READER = 236;
/** SHOP-PLAN-2: only for a plan with several places, a choice of its own, work
 * that is not cut, or dates to write. */
export const WORK_PLAN_PLACES_READER = 248;
/** SHOP-PLAN-3: only for a plan whose work waits for several, for
 * time, or for a place to stand. */
export const WORK_PLAN_WAITS_SURFACE_READER = 421;
export const timelineDigest = (body: TimelineBody) =>
  canonicalizeAndHash(body).contentHash;
export function timelineReader(body: TimelineBody) {
  const source = body.sources[0];
  const kind = source?.kind;
  if (
    source?.kind === 'relatedInterval' &&
    (source.progress || source.afterRelationId || source.overlap)
  )
    return TIMELINE_DETAIL_SURFACE_READER;
  return source?.kind === 'plannedWork'
    ? source.afterRows ||
      source.intoRelationId ||
      source.passing ||
      planPlaces(source).some((p) => p.stands)
      ? WORK_PLAN_WAITS_SURFACE_READER
      : source.also ||
          source.anyOf ||
          source.whole ||
          source.startFieldId ||
          source.endFieldId
        ? WORK_PLAN_PLACES_READER
        : source.withRelationId === undefined
          ? WORK_PLAN_READER
          : WORK_PLAN_TOGETHER_READER
    : kind === 'bookingSlot'
      ? BOOKING_TIMELINE_READER
      : RESOURCE_TIMELINE_READER;
}
export function timelineProblem(
  model: BoardSource & { relations?: readonly Record<string, unknown>[] },
  body: TimelineBody,
) {
  const bars = body.sources[0];
  const progress = bars?.kind === 'relatedInterval' ? bars.progress : undefined;
  if (progress && !PROGRESS_FIELD_KINDS.includes(progress.fieldType))
    return progress.fieldId;
  const fields = [body.title, ...body.facts, ...(progress ? [progress] : [])];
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
    inspectPredicateForExecution(q.filter).outcome === 'accepted';
  const owner = query(body.getQueryId);
  if (
    !direct(owner, 'get', body.entityId) ||
    !owner ||
    fields.some((f) => !selectedFieldIds(owner).includes(f.fieldId))
  )
    return body.getQueryId;
  if (
    body.sources[0]?.kind === 'bookingSlot' &&
    !direct(query(body.listQuery.queryId), 'list', body.entityId)
  )
    return body.listQuery.queryId;
  const slots = new Set<string>(),
    types = new Map<string, string>();
  const resourceProblem = (s: {
    readonly resourceListQueryId: string;
    readonly resourceGetQueryId: string;
    readonly resourceEntityId: string;
    readonly resourceTitle: TimelineBody['title'];
  }) => {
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
    return null;
  };
  for (const s of body.sources) {
    for (const place of s.kind === 'plannedWork' ? planPlaces(s) : [s]) {
      const problem = resourceProblem(place);
      if (problem) return problem;
    }
    if (s.kind === 'plannedWork') {
      const problem = workPlanProblem(model, body, s);
      if (problem) return problem;
    } else if (s.kind === 'relatedInterval') {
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
      if (s.afterRelationId) {
        const after = model.relations?.find(
          (r) => r.relationId === s.afterRelationId && r.lifecycle === 'active',
        );
        if (
          !after ||
          after.cardinality !== 'manyToOne' ||
          after.joinEligibility !== 'query' ||
          ref(after.sourceEntity) !== body.entityId ||
          ref(after.targetEntity) !== body.entityId
        )
          return s.afterRelationId;
      }
      if (calendarEndpointProblem(s.interval)) return s.interval.end.fieldId;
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

/** The order a type's own list has, by the fields its columns read; a column
 * worked out or named by a link gives none. */
export function ownListOrder(
  surfaces: unknown,
  queryId: string,
): readonly { readonly fieldId: string; readonly descending: boolean }[] {
  const list = (
    (Array.isArray(surfaces) ? surfaces : []) as {
      archetype?: string;
      lifecycle?: string;
      dataSource?: { targetId?: string };
      list?: {
        source?: unknown;
        columns: { columnId: string; field: string }[];
        defaultSort: { columnId: string; direction: string }[];
      };
    }[]
  ).find(
    (one) =>
      one.archetype === 'list' &&
      one.lifecycle !== 'retired' &&
      one.list &&
      !one.list.source &&
      one.dataSource?.targetId === queryId,
  )?.list;
  return (list?.defaultSort ?? []).flatMap(({ columnId, direction }) => {
    const column = list!.columns.find((one) => one.columnId === columnId);
    return column
      ? [{ fieldId: column.field, descending: direction === 'descending' }]
      : [];
  });
}
