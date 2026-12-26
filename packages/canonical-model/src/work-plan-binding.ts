import {
  derivedStateFieldId,
  selectedFieldIds,
  type BoardSource,
} from './board.js';
import type {
  PlannedWorkSource,
  PlanSays,
  SurfaceTimeline,
  TimelineBody,
} from './resource-timeline-schema.js';
import { BOOKING_WINDOW_BINDING } from './booking.js';
import type { BookingResourcePlanValue } from './booking-binding-schema.js';

/** SHOP-PLAN-1: what a declared work plan needs of the model it names. */
type Row = Record<string, unknown>;
const ref = (value: unknown) =>
  (value as { targetId?: string } | undefined)?.targetId;
const active = (row: Row | undefined): row is Row =>
  !!row && row.lifecycle !== 'retired';

const SAYS = ['booleanFieldType', 'enumFieldType'];
/** SHOP-PLAN-2: every place of the work: its first resource, then the others. */
export type PlanPlace = Pick<
  PlannedWorkSource,
  | 'resourceEntityId'
  | 'resourceListQueryId'
  | 'resourceGetQueryId'
  | 'resourceTitle'
  | 'relationId'
  | 'windowQueryId'
  | 'resourceHoursFieldId'
  | 'anyOf'
> & { readonly hoursFieldId?: string | undefined };
export const planPlaces = (source: PlannedWorkSource): readonly PlanPlace[] => [
  source,
  ...(source.also ?? []),
];
/** Whether the plan has to know the time of day of its work. */
export const plansByTime = (source: PlannedWorkSource): boolean =>
  !!(source.also ?? source.anyOf ?? source.whole);

/** Dates that something else reads or writes: a booking, a price or billing
 * rule, or a rule by which this record follows another. */
export function datesHeldElsewhere(model: unknown): ReadonlySet<string> {
  const held = new Set<string>();
  const all = (value: unknown): void => {
    if (typeof value === 'string') held.add(value);
    else if (value !== null && typeof value === 'object')
      Object.values(value).forEach(all);
  };
  const look = (value: unknown): void => {
    if (value === null || typeof value !== 'object') return;
    for (const [key, below] of Object.entries(value)) {
      if (['billingPlans', 'periodFrom', 'booking'].includes(key)) all(below);
      else if (key === 'recordFollowers' && Array.isArray(below))
        for (const one of below as { date?: { to?: string } }[])
          all(one.date?.to);
      else look(below);
    }
  };
  look(model);
  return held;
}

/** SHOP-PLAN-2: the stages in which this record type can be edited, where its
 * own page keeps others closed; null: in all of them. */
export function stagesOpenForEdit(
  surfaces: readonly unknown[] | undefined,
  entityId: string,
): readonly string[] | null {
  const page = `:surface.${entityId.slice(entityId.indexOf(':entity.') + 8)}_form`;
  const editor = ((surfaces ?? []) as Row[]).find(
    (s) => active(s) && String(s.surfaceId).endsWith(page),
  )?.documentEditor as
    { readonly editableStateIds?: readonly string[] } | undefined;
  return editor?.editableStateIds ?? null;
}

/** The fields a plan reads of the work itself, each with the kinds it takes. */
export function workPlanFields(
  source: PlannedWorkSource,
): { readonly fieldId: string; readonly kinds: readonly string[] }[] {
  const hours = ['exactDecimalFieldType', 'integerFieldType'];
  const day = ['dateFieldType'];
  const whole = typeof source.whole === 'object' ? source.whole : undefined;
  return (
    [
      [source.neededFieldId, hours],
      [source.earliestFieldId, day],
      [source.fixedFieldId, day],
      [source.dueFieldId, day],
      [source.priorityFieldId, ['integerFieldType']],
      [source.sinceFieldId, day],
      [source.startFieldId, day],
      [source.endFieldId, day],
      [whole?.fieldId, SAYS],
      ...(source.also ?? []).map((p) => [p.hoursFieldId, hours] as const),
    ] as const
  ).flatMap(([fieldId, kinds]) => (fieldId ? [{ fieldId, kinds }] : []));
}

/**
 * The working hours, days off and "how many at once" of a resource type: the
 * plan its unit Holds carry (0197; the compiler keeps every one equal). Reads
 * an authored model and a served operation catalog alike.
 */
export function resourcePlanOf(
  operations: readonly unknown[] | undefined,
  resourceEntity: string,
): BookingResourcePlanValue | null {
  for (const op of (operations ?? []) as Row[]) {
    const b = op.booking as Row | undefined;
    if (
      active(op) &&
      b?.bindingVersion === 'booking.commitment/v1' &&
      b.operation === 'hold' &&
      b.kind === 'unit' &&
      b.resourceEntity === resourceEntity &&
      b.overbook === undefined &&
      b.resourcePlan
    )
      return b.resourcePlan as BookingResourcePlanValue;
  }
  return null;
}

/** Every active work plan of a model or served manifest. */
export function workPlansOf(surfaces: readonly unknown[] | undefined): {
  readonly surfaceId: string;
  readonly body: TimelineBody;
  readonly source: PlannedWorkSource;
}[] {
  return ((surfaces ?? []) as Row[]).flatMap((s) => {
    const body = (s.calendarResourceRows as SurfaceTimeline | undefined)?.body;
    const source = body?.sources[0];
    return active(s) && body && source?.kind === 'plannedWork'
      ? [{ surfaceId: String(s.surfaceId), body, source }]
      : [];
  });
}

/** The first ID a plan names that the model does not hold as it needs it. */
export function workPlanProblem(
  model: BoardSource & { relations?: readonly Row[] },
  body: TimelineBody,
  source: PlannedWorkSource,
): string | null {
  const record = model.queries.find((q) => q.queryId === body.getQueryId);
  const reads = record ? selectedFieldIds(record) : [];
  const fieldOf = (fieldId: string, entity: string, kinds: readonly string[]) =>
    model.fields?.some(
      (f) =>
        f.fieldId === fieldId &&
        active(f) &&
        ref(f.entity) === entity &&
        kinds.includes(String((f.fieldType as Row | undefined)?.kind)),
    );
  const single = (relationId: string, target: string) =>
    model.relations?.some(
      (r) =>
        r.relationId === relationId &&
        active(r) &&
        r.cardinality === 'manyToOne' &&
        ref(r.sourceEntity) === body.entityId &&
        ref(r.targetEntity) === target,
    );
  if (
    body.axis.kind !== 'companyBusinessCalendar' ||
    source.resourceEntityId === body.entityId ||
    !single(source.relationId, source.resourceEntityId)
  )
    return source.relationId;
  if (
    source.afterRelationId !== undefined &&
    !single(source.afterRelationId, body.entityId)
  )
    return source.afterRelationId;
  if (
    source.withRelationId !== undefined &&
    (source.withRelationId === source.afterRelationId ||
      !single(source.withRelationId, body.entityId))
  )
    return source.withRelationId;
  for (const { fieldId, kinds } of workPlanFields(source))
    if (!fieldOf(fieldId, body.entityId, kinds) || !reads.includes(fieldId))
      return fieldId;
  const optionIn = ({ fieldId, optionId }: PlanSays) => {
    const type = model.fields?.find((f) => f.fieldId === fieldId)?.fieldType as
      Row | undefined;
    return type?.kind === 'enumFieldType'
      ? ((type.options ?? []) as Row[]).some((o) => o.optionId === optionId)
      : optionId === undefined;
  };
  if (typeof source.whole === 'object' && !optionIn(source.whole))
    return source.whole.fieldId;
  const links = [
    source.afterRelationId,
    source.withRelationId,
    ...planPlaces(source).map((p) => p.relationId),
  ].filter((relationId) => relationId !== undefined);
  const twice = links.find((one, n) => links.indexOf(one) !== n);
  if (twice !== undefined) return twice;
  for (const [n, place] of planPlaces(source).entries()) {
    const { resourceEntityId: type } = place;
    if (type === body.entityId || !single(place.relationId, type))
      return place.relationId;
    if (
      place.resourceHoursFieldId !== undefined &&
      !fieldOf(place.resourceHoursFieldId, type, [
        'exactDecimalFieldType',
        'integerFieldType',
      ])
    )
      return place.resourceHoursFieldId;
    if (place.anyOf) {
      // Who can do it is read as the machine or person itself is.
      const get = model.queries.find(
        (q) => q.queryId === place.resourceGetQueryId,
      );
      if (
        !fieldOf(place.anyOf.fieldId, type, SAYS) ||
        !optionIn(place.anyOf) ||
        !get ||
        !selectedFieldIds(get).includes(place.anyOf.fieldId) ||
        (n > 0 && place.hoursFieldId === undefined)
      )
        return place.anyOf.fieldId;
    }
  }
  const written = [source.startFieldId, source.endFieldId].filter(
    (fieldId) => fieldId !== undefined,
  );
  if (written.length) {
    const held = datesHeldElsewhere(model);
    const read = [
      source.earliestFieldId,
      source.fixedFieldId,
      source.dueFieldId,
      source.sinceFieldId,
    ];
    const bad = written.find(
      (fieldId, n) =>
        read.includes(fieldId) ||
        held.has(fieldId) ||
        written.indexOf(fieldId) !== n,
    );
    if (bad !== undefined) return bad;
  }
  const { machineId, quoted, agreed, started, done } = source.stages;
  const machine = model.stateMachines?.find((m) => m.machineId === machineId);
  if (
    !active(machine) ||
    ref(machine.entity) !== body.entityId ||
    !reads.includes(derivedStateFieldId(machineId)) ||
    agreed.length + started.length === 0
  )
    return machineId;
  const states = ((machine.states ?? []) as Row[])
    .filter(active)
    .map((s) => String(s.stateId));
  const seen = new Set<string>();
  for (const stateId of [...quoted, ...agreed, ...started, ...done]) {
    if (seen.has(stateId) || !states.includes(stateId)) return stateId;
    seen.add(stateId);
  }
  for (const place of planPlaces(source)) {
    // The diary its booked time is read from, of this very resource type.
    const diary = model.queries.find((q) => q.queryId === place.windowQueryId);
    const diaryReads = diary?.readModel as
      { binding?: string; queries?: Row } | undefined;
    if (
      !active(diary) ||
      diaryReads?.binding !== BOOKING_WINDOW_BINDING ||
      ref(diary.sourceEntity) !== place.resourceEntityId ||
      ref(diaryReads.queries?.resource) !== place.resourceListQueryId ||
      ref(diaryReads.queries?.resourceGet) !== place.resourceGetQueryId ||
      !selectedFieldIds(diary).includes(place.resourceTitle.fieldId)
    )
      return place.windowQueryId;
    // Without working hours nothing says what a day holds.
    if (!resourcePlanOf(model.operations, place.resourceEntityId)?.calendar)
      return place.resourceEntityId;
  }
  // One plan per record type: two would plan the same work twice.
  if (
    workPlansOf(model.surfaces).filter((p) => p.body.entityId === body.entityId)
      .length > 1
  )
    return body.entityId;
  return null;
}

/** The unit roles by which `ownerEntity` books the resource type. */
export function bookingRolesOf(
  operations: readonly unknown[] | undefined,
  resourceEntity: string,
): { readonly slotId: string; readonly ownerEntity: string }[] {
  const roles = new Map<string, string>();
  for (const op of (operations ?? []) as Row[]) {
    const b = op.booking as Row | undefined;
    if (
      active(op) &&
      b?.bindingVersion === 'booking.commitment/v1' &&
      b.operation === 'hold' &&
      b.kind === 'unit' &&
      b.resourceEntity === resourceEntity
    )
      roles.set(String(b.slotId), String(b.ownerEntity));
  }
  return [...roles]
    .map(([slotId, ownerEntity]) => ({ slotId, ownerEntity }))
    .sort((x, y) => (x.slotId < y.slotId ? -1 : 1));
}
