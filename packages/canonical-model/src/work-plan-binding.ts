import {
  derivedStateFieldId,
  selectedFieldIds,
  type BoardSource,
} from './board.js';
import type {
  PlannedWorkSource,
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

/** The fields a plan reads of the work itself, each with the kinds it takes. */
export function workPlanFields(
  source: PlannedWorkSource,
): { readonly fieldId: string; readonly kinds: readonly string[] }[] {
  const hours = ['exactDecimalFieldType', 'integerFieldType'];
  const day = ['dateFieldType'];
  return (
    [
      [source.neededFieldId, hours],
      [source.earliestFieldId, day],
      [source.fixedFieldId, day],
      [source.dueFieldId, day],
      [source.priorityFieldId, ['integerFieldType']],
      [source.sinceFieldId, day],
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
  if (
    source.resourceHoursFieldId !== undefined &&
    !fieldOf(source.resourceHoursFieldId, source.resourceEntityId, [
      'exactDecimalFieldType',
      'integerFieldType',
    ])
  )
    return source.resourceHoursFieldId;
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
  // The diary its booked time is read from, of this very resource type.
  const diary = model.queries.find((q) => q.queryId === source.windowQueryId);
  const diaryReads = diary?.readModel as
    { binding?: string; queries?: Row } | undefined;
  if (
    !active(diary) ||
    diaryReads?.binding !== BOOKING_WINDOW_BINDING ||
    ref(diary.sourceEntity) !== source.resourceEntityId ||
    ref(diaryReads.queries?.resource) !== source.resourceListQueryId ||
    ref(diaryReads.queries?.resourceGet) !== source.resourceGetQueryId ||
    !selectedFieldIds(diary).includes(source.resourceTitle.fieldId)
  )
    return source.windowQueryId;
  // Without working hours nothing says what a day holds.
  if (!resourcePlanOf(model.operations, source.resourceEntityId)?.calendar)
    return source.resourceEntityId;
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
