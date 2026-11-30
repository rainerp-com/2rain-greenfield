import {
  canonicalize,
  SurfaceTimelineSchema,
  SURFACE_SLOTS,
  timelineDigest,
  timelineReader,
  RESOURCE_TIMELINE_READER,
  BOOKING_TIMELINE_READER,
  BOOKING_WINDOW_BINDING,
} from '@north-star/canonical-model';
type Row = Record<string, unknown>;
const row = (x: unknown): Row =>
  x && typeof x === 'object' && !Array.isArray(x) ? (x as Row) : {};
const rows = (x: unknown): Row[] => (Array.isArray(x) ? x.map(row) : []);
const timelines = (model: unknown) =>
  rows(row(model).surfaces).filter((s) =>
    Object.hasOwn(s, 'calendarResourceRows'),
  );
export const hasTimelineDeclaration = (model: unknown) =>
  timelines(model).length > 0;
export function timelineDeclarationProblem(model: unknown, manifest: unknown) {
  const bindings = (value: unknown) =>
    timelines(value)
      .map((s) => [
        s.surfaceId,
        s.archetype,
        s.lifecycle,
        s.calendarResourceRows,
      ])
      .sort((a, b) => String(a[0]).localeCompare(String(b[0])));
  return canonicalize(bindings(model)) === canonicalize(bindings(manifest))
    ? null
    : 'Resource timeline declaration differs from the served manifest.';
}
export function timelineBindingsProblem(
  manifest: unknown,
  floor: number,
  catalog: unknown,
) {
  const surfaces = rows(row(manifest).surfaces),
    queries = rows(row(catalog).queries);
  let required = 0;
  for (const s of timelines(manifest)) {
    const parsed = SurfaceTimelineSchema.safeParse(s.calendarResourceRows);
    if (
      !parsed.success ||
      s.archetype !== 'calendar' ||
      Object.hasOwn(s, 'calendar')
    )
      return 'Malformed resource timeline.';
    const { body, resultDigest, revisionId, predecessor } = parsed.data;
    required = Math.max(required, timelineReader(body));
    if (
      timelineDigest(body) !== resultDigest ||
      revisionId === predecessor ||
      rows(s.slots)
        .map((slot) => slot.slot)
        .join() !== SURFACE_SLOTS.calendar.join() ||
      row(s.workspace).membership !== 'contextual' ||
      row(s.workspace).ownerSurfaceId !== body.listSurfaceId ||
      s.dataSourceQueryId !== body.listQuery.queryId
    )
      return 'Invalid resource timeline bindings.';
    if (s.lifecycle === 'retired') continue;
    const query = (id: string, entity: string, kind: string) =>
      queries.find(
        (q) =>
          q.queryId === id &&
          q.sourceEntityId === entity &&
          q.queryType === kind &&
          q.lifecycle === 'active',
      );
    const owner = surfaces.find(
      (o) =>
        o.surfaceId === body.listSurfaceId &&
        o.archetype === 'list' &&
        o.lifecycle === 'active',
    );
    if (
      !owner ||
      !surfaces.some(
        (o) =>
          o.lifecycle === 'active' &&
          o.surfaceId === body.recordSurfaceId &&
          o.dataSourceQueryId === body.getQueryId &&
          o.surfaceRole === 'record',
      ) ||
      !query(body.getQueryId, body.entityId, 'get') ||
      !query(body.listQuery.queryId, body.entityId, 'list')
    )
      return 'Resource timeline job collection unavailable.';
    for (const source of body.sources) {
      if (
        !query(source.resourceListQueryId, source.resourceEntityId, 'list') ||
        !query(source.resourceGetQueryId, source.resourceEntityId, 'get')
      )
        return 'Resource timeline collection unavailable.';
      if (source.kind === 'bookingSlot') {
        const model = row(
          query(source.windowQueryId, source.resourceEntityId, 'list')
            ?.readModel,
        );
        const dep = (key: string) => row(row(model.queries)[key]).targetId;
        if (
          model.binding !== BOOKING_WINDOW_BINDING ||
          dep('owner') !== body.getQueryId ||
          dep('resource') !== source.resourceListQueryId ||
          dep('resourceGet') !== source.resourceGetQueryId
        )
          return 'Resource timeline Booking dependency changed.';
      }
    }
  }
  return required > floor ||
    ((floor === RESOURCE_TIMELINE_READER ||
      floor === BOOKING_TIMELINE_READER) &&
      required !== floor)
    ? 'Resource timeline reader floor disagrees with its bindings.'
    : null;
}
